/* global io */
(() => {
  const el = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  if (typeof io !== 'function') {
    el('connection').textContent = '通信の準備ができませんでした。ページを再読み込みしてください。';
    el('watch-form').hidden = true;
    return;
  }
  const options = { autoConnect: false };
  const sync = window.QuizRoomSync;
  const socket = io(sync ? sync.options(options) : options);
  const onState = sync ? handler => sync.listen(socket, handler) : handler => socket.on('state', handler);
  // A failed effect download should not take the live question off the screen.
  const show = window.QuizArt && window.QuizShow?.mount(socket, { projector: true });
  const motion = window.QuizItemArt && window.QuizItemMotion?.mount(document.querySelector('[data-item-motion]'));
  const answerBoard = window.QuizAnswerFormats && window.QuizAnswerBoard?.mount(el('answer-board'));
  const teams = window.QuizTeams && window.QuizTeamStage;
  const question = el('question');
  const normalizeCode = value => value.normalize('NFKC').replace(/\s/g, '');
  let code = normalizeCode(params.get('code') || '');
  let state = null;
  let timer = null;
  let shownCharacters = 0;
  let joined = false;
  let inviteReady = false;
  let drawings = new WeakMap();

  // Preserve the existing faces and list positions when the server sends
  // unrelated changes, such as another team's submission or the clock.
  function changed(node, fields) {
    const key = JSON.stringify(fields);
    if (drawings.get(node) === key) return false;
    drawings.set(node, key);
    return true;
  }
  function portrait(node, p, size) {
    if (p && window.QuizAvatar) node.prepend(QuizAvatar.badge(p, size));
  }

  function notice(message) {
    const entry = document.body.dataset.view === 'entry';
    for (const id of ['connection', 'live-notice']) {
      const node = el(id);
      node.hidden = !message || (id === 'connection') !== entry;
      const text = node.hidden ? '' : message;
      if (node.textContent !== text) node.textContent = text;
    }
  }
  function showEntry(message, focus = true) {
    document.body.dataset.view = 'entry';
    teams?.clear();
    el('welcome').hidden = false;
    el('lobby').hidden = true;
    el('reaction-layer').replaceChildren();
    motion?.clear();
    answerBoard?.update(null, 0, null, null);
    joined = false;
    inviteReady = false;
    state = null;
    drawings = new WeakMap();
    shownCharacters = 0;
    clearInterval(timer);
    socket.disconnect();
    const url = new URL(location.href);
    url.searchParams.delete('code');
    history.replaceState(null, '', url);
    notice(message);
    el('room-input').value = code;
    el('watch-form').hidden = false;
    el('broadcast').hidden = true;
    el('final-results').hidden = true;
    el('scores').hidden = true;
    el('aud-room').hidden = true;
    el('aud-answer').hidden = true;
    renderJudgement(null);
    explanation(null);
    for (const id of ['question', 'queue', 'score-list', 'podium', 'attendee-list', 'winner-line']) el(id).replaceChildren();
    if (focus) {
      el('room-input').focus();
      el('room-input').select();
    }
  }
  function connectRoom() {
    const url = new URL(location.href);
    url.searchParams.set('code', code);
    history.replaceState(null, '', url);
    el('watch-form').hidden = true;
    el('room-code').textContent = code;
    el('join-code').textContent = code;
    el('aud-room').hidden = false;
    notice('会場に接続しています。');
    socket.connect();
  }
  el('watch-form').addEventListener('submit', event => {
    event.preventDefault();
    code = normalizeCode(el('room-input').value);
    if (!/^\d{4}$/.test(code)) {
      el('room-input').setAttribute('aria-invalid', 'true');
      notice('4桁の部屋番号を入力してください。');
      el('room-input').focus();
      return;
    }
    el('room-input').removeAttribute('aria-invalid');
    el('room-input').value = code;
    connectRoom();
  });
  el('room-input').addEventListener('input', () => el('room-input').removeAttribute('aria-invalid'));
  function watch() {
    const connection = socket.id;
    socket.timeout(7000).emit('watchRoom', { code }, (error, res) => {
      // A delayed timeout from the old transport must not empty a new room.
      if (!socket.connected || socket.id !== connection) return;
      if (error) {
        if (!state) return showEntry('部屋の応答がありません。もう一度お試しください。');
        // The projection may be unattended. Rejoin the same room on the
        // existing connection, without opening a second transport.
        notice('会場からの応答を待っています。自動で再接続します。');
        return watch();
      }
      if (!res?.ok) {
        el('room-input').setAttribute('aria-invalid', 'true');
        showEntry(res?.error === 'rate_limited' ? '時間を置いてからもう一度お試しください。' : '部屋が見つかりません。番号を確認してください。');
        return;
      }
      joined = true;
    });
  }
  socket.on('connect', watch);
  socket.on('disconnect', reason => {
    motion?.clear();
    joined = false;
    clearInterval(timer);
    el('aud-answer').hidden = true;
    if (reason === 'io server disconnect') showEntry('接続が終了しました。もう一度お試しください。');
    else if (reason !== 'io client disconnect') notice('通信が途切れました。再接続しています。');
  });
  socket.on('connect_error', () => notice('接続を待っています。自動で再接続します。'));
  socket.on('roomClosed', () => showEntry('この部屋の観覧は終了しました。'));
  socket.on('reaction', ({ emoji, nickname, count }) => {
    if (joined) window.QuizReactions?.play(emoji, nickname, count);
  });
  socket.on('itemAnimation', event => motion?.play(event));
  for (const event of ['questionPrepared', 'nextQuestion', 'quizReplayed', 'showResults']) {
    socket.on(event, () => motion?.clear());
  }
  function row(label, name, value) {
    const li = document.createElement('li');
    for (const part of [label, name, value]) {
      const span = document.createElement('span');
      span.textContent = part;
      li.append(span);
    }
    return li;
  }
  function list(id, rows, emptyMessage) {
    const ol = el(id);
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'empty-row';
      li.textContent = emptyMessage;
      rows.push(li);
    }
    ol.replaceChildren(...rows);
  }
  function peopleList(id, players, emptyMessage) {
    const ol = el(id);
    const waiting = id === 'attendee-list';
    const sorted = waiting ? players : [...players].sort((a, b) => b.score - a.score);
    if (!sorted.length) {
      if (!ol.querySelector('.empty-row')) list(id, [], emptyMessage);
      return;
    }
    let rank = 0;
    sorted.forEach((p, i) => {
      if (!waiting && (i === 0 || p.score !== sorted[i - 1].score)) rank = i + 1;
      const old = ol.children[i];
      const key = JSON.stringify([p.nickname, p.avatar, waiting ? null : p.score, rank]);
      if (old && drawings.get(old) === key) return;
      const item = waiting ? document.createElement('li') : row(rank + '位', p.nickname, p.score + ' 点');
      if (waiting) {
        item.textContent = p.nickname;
        portrait(item, p, '1.72em');
      } else {
        item.dataset.rank = rank;
        item.children[1].className = 'nick';
        portrait(item.children[1], p, '1.46em');
      }
      drawings.set(item, key);
      if (old) old.replaceWith(item);
      else ol.append(item);
    });
    while (ol.children.length > sorted.length) ol.lastElementChild.remove();
  }
  function showResults(players) {
    const active = Array.isArray(players);
    el('final-results').hidden = !active;
    el('broadcast').hidden = active || !joined;
    if (active) {
      const teamGame = Boolean(state.teams?.length);
      if (!changed(el('podium'), [teamGame, players])) return;
      const leaders = players.filter(p => p.score === players[0].score);
      const winner = el('winner-line');
      if (teamGame && teams) {
        teams.showWinners(state, leaders);
        list('podium', teams.raceRows(state, players, true), '参加チームはありません。');
      } else {
        winner.textContent = !leaders.length ? '' : leaders.length === 1 ? leaders[0].nickname + (teamGame ? 'が優勝' : 'さんが優勝')
          : leaders.length + (teamGame ? 'チームが同点優勝' : '人が同点優勝');
        if (leaders.length === 1 && !teamGame) portrait(winner, leaders[0], '1.6em');
        peopleList('podium', players, '参加者はいません。');
      }
    }
    else if (el('podium').childElementCount) {
      drawings.delete(el('podium'));
      el('podium').replaceChildren();
    }
  }
  function explanation(data) {
    el('explanation').hidden = !data?.answer && !data?.explanation;
    el('explanation').classList.toggle('show', !el('explanation').hidden);
    el('explanation').querySelector('h2').textContent = !data?.answer ? '解説' : data?.explanation ? '正解と解説' : '正解';
    el('exp-answer').textContent = data?.answer || '';
    el('exp-text').textContent = data?.explanation || '';
  }
  function renderJudgement(judgement) {
    const note = el('judge-note');
    note.hidden = !judgement;
    if (!judgement) {
      drawings.delete(note);
      note.textContent = '';
      return;
    }
    const player = state?.players.find(p => p.id === judgement.socketId);
    const team = teams?.find(state, judgement.teamId || player?.teamId);
    const name = (team ? team.name + '　' : '') + (judgement.nickname || player?.nickname || '回答者');
    const correct = judgement.type === 'correct';
    const verdict = correct ? '正解' : judgement.auto ? '時間切れ・不正解' : '不正解';
    const showPoints = correct && state?.showScoreToPlayers && Number.isFinite(judgement.points);
    note.dataset.kind = correct ? 'correct' : 'wrong';
    const text = name + '　' + verdict + (showPoints ? '　' + (judgement.points >= 0 ? '+' : '') + judgement.points + ' 点' : '');
    if (changed(note, [text, player?.avatar])) {
      note.textContent = text;
      if (player && window.QuizAvatar?.has(player)) portrait(note, player, '1.55em');
    }
  }

  function phaseName(s) {
    if (!s.hostConnected && (!s.race || s.questionSettled)) return '司会の接続待ち';
    if (s.race) return s.questionSettled ? '一斉回答終了' : s.questionStartedAt ? '一斉回答中' : '一斉回答';
    if (s.answeringId) return '回答中';
    if (s.questionSettled) return '受付終了';
    if (s.revealing) return '出題中';
    if (s.buzzOpen) return '早押し受付中';
    return s.questionActive ? '出題開始' : '待機中';
  }
  function displayText(text) {
    if (question.textContent === text) return;
    const follow = question.scrollHeight - question.clientHeight - question.scrollTop < 3;
    question.textContent = text;
    if (follow) question.scrollTop = question.scrollHeight;
  }
  function countdown(s) {
    clearInterval(timer);
    const racing = s.race && s.questionStartedAt && !s.questionSettled && !s.results;
    const who = s.players.find(p => p.id === s.answeringId);
    const deadline = racing ? s.race.deadline : who ? s.answerDeadline : s.autoAdvanceDeadline;
    el('aud-answer').hidden = !deadline || (!racing && !s.hostConnected) || !joined;
    if (el('aud-answer').hidden) return;
    const team = teams?.find(s, who?.teamId);
    const label = el('aud-who');
    if (racing) drawings.delete(label);
    else if (changed(label, [team?.name, who?.nickname, who?.avatar])) {
      label.textContent = who ? (team ? team.name + '　' : '') + who.nickname + 'さんが回答中' : '次の問題まで';
      portrait(label, who, '1.7em');
    }
    const start = performance.now();
    const duration = deadline - (s.serverNow ?? Date.now());
    const limit = racing ? Math.max(1, deadline - s.questionStartedAt) : who ? s.answerMs || 10000 : 30000;
    const tick = () => {
      const ms = Math.max(0, duration - (performance.now() - start));
      const remain = Math.ceil(ms / 1000);
      if (racing) {
        // Teammates stop being eligible once their team scores. Items can
        // also give a participant an earlier deadline than the room's.
        const open = s.race.eligibleIds.filter(id => s.race.deadlines[id] > deadline - ms).length;
        const status = '提出' + s.race.submittedIds.length + '人　受付中' + open + '人';
        if (el('aud-who').textContent !== status) el('aud-who').textContent = status;
      } else if (ms <= 3000 && ms > 0) show?.countdown(deadline, ms);
      el('aud-answer').style.setProperty('--remaining', Math.min(100, ms * 100 / limit) + '%');
      el('aud-answer').classList.toggle('closing', remain <= 3);
      el('aud-timer').textContent = String(remain);
      if (!remain) clearInterval(timer);
    };
    tick();
    if (duration > 0) timer = setInterval(tick, 250);
  }
  function studioView(s) {
    if (s.results) return 'results';
    if (!s.questionActive) return s.qNumber ? 'standby' : 'waiting';
    if (s.questionSettled) return 'solution';
    if (s.answeringId) return 'answering';
    return s.questionStartedAt ? 'asking' : 'intro';
  }
  function changeScene(s, previous) {
    const view = studioView(s);
    const waiting = view === 'waiting';
    if (waiting && !inviteReady) {
      inviteReady = true;
      if (window.QuizInvite) window.QuizInvite.forAudience(s.code);
      else el('site-address').textContent = '司会が案内したアドレス';
    }
    const mode = s.answerFormat?.type || 'oral';
    if (document.body.dataset.view !== view) document.body.dataset.view = view;
    if (document.body.dataset.mode !== mode) document.body.dataset.mode = mode;
    // On a phone the roster and standings may run several screens below
    // the board. Bring the question into view once, not on every update.
    if (previous && (s.qNumber !== previous.qNumber || Boolean(s.results) !== Boolean(previous.results))) {
      window.scrollTo(0, 0);
    }
    question.classList.toggle('revealing', Boolean(s.revealing));
    el('welcome').hidden = !waiting;
    el('lobby').hidden = !waiting;
    const attendees = el('attendees');
    const wasHidden = attendees.hidden;
    attendees.hidden = !waiting || teams?.active(s) === true;
    el('buzz-order').hidden = waiting;
    if (!attendees.hidden && (wasHidden || previous?.players !== s.players)) {
      const players = s.players.filter(p => p.connected !== false);
      el('aud-count').textContent = players.length + '人';
      peopleList('attendee-list', players, '参加者を待っています。');
    }
  }
  function buzzOrder(s) {
    const people = s.buzzes.map(b => s.players.find(p => p.id === b.socketId));
    if (!changed(el('queue'), [s.buzzes, s.answeringId, s.missed,
      people.map(p => p?.avatar), s.teams?.map(t => t.name)])) return;
    list('queue', s.buzzes.map((b, i) => {
      const li = row(i + 1, b.nickname, b.time.toFixed(2) + ' 秒');
      li.classList.toggle('answering', b.socketId === s.answeringId);
      li.classList.toggle('missed', s.missed.includes(b.socketId));
      const name = li.children[1];
      name.className = 'nick';
      portrait(name, people[i], '1.42em');
      const team = teams?.find(s, b.teamId);
      if (team) name.prepend(teams.tag(team));
      return li;
    }), 'まだ押した人はいません。');
  }
  const visibleFormat = s => s.questionActive && !s.results ? s.answerFormat : null;
  const visibleSolution = s => s.questionSettled ? s.explanation : null;
  onState(s => {
    if (!joined || s.code !== code) return;
    const previous = state;
    show?.update(s, previous);
    state = s;
    changeScene(s, previous);
    teams?.sync(s, previous);
    const format = visibleFormat(s);
    const solution = visibleSolution(s);
    if (!previous || s.qNumber !== previous.qNumber ||
        format !== visibleFormat(previous) || solution !== visibleSolution(previous)) {
      answerBoard?.update(format, s.qNumber, null, solution);
    }
    motion?.setEnabled(s.itemsEnabled && s.hostConnected !== false && !s.results);
    if (!s.hostConnected) notice(s.race && !s.questionSettled
      ? '司会が再接続中です。一斉回答は続いています。' : '司会の再接続を待っています。');
    else if (!answerBoard && ['choice', 'boolean', 'point'].includes(format?.type)) {
      notice('画像や選択肢を表示できません。ページを再読み込みしてください。');
    } else if (!teams && s.teams?.length) notice('チーム表示を読み込めませんでした。ページを再読み込みしてください。');
    else notice('');
    el('q-index').textContent = s.questionActive && s.qNumber ? '第' + s.qNumber + '問' : s.qNumber ? '次の問題' : '問題';
    el('phase-label').textContent = phaseName(s);
    showResults(s.results);
    if (!s.questionVisible) question.scrollTop = 0;
    displayText(s.questionVisible || '');
    shownCharacters = s.revealIndex || 0;
    el('board-wait').hidden = Boolean(s.questionVisible);
    el('board-wait').textContent = !s.race && s.buzzes.length && !s.revealIndex && !s.revealing ? '問題文が出る前に早押しがありました。'
      : s.questionSettled ? 'この問題の受付は終了しました。'
      : s.questionActive ? '問題文を表示します。' : s.qNumber ? '次の出題を待っています。' : '最初の問題を待っています。';
    if (!teams) {
      el('queue-title').textContent = s.race ? '正解順' : '早押し順';
      el('queue-limit').textContent = s.race ? '' : s.teams?.length ? '各組1人・先着5組' : '先着5人';
    }
    if (s.race && teams) {
      drawings.delete(el('queue'));
      teams.finishOrder(s, previous);
    } else buzzOrder(s);
    if (!s.teams?.length) {
      const scores = el('scores');
      const wasHidden = scores.hidden;
      scores.hidden = !s.showScoreToPlayers || !s.qNumber;
      if (scores.hidden) {
        if (!wasHidden) el('score-list').replaceChildren();
      } else if (wasHidden || previous?.players !== s.players) {
        peopleList('score-list', s.players, '参加者を待っています。');
      }
    }
    if (!previous || previous.explanation !== s.explanation) explanation(s.explanation);
    renderJudgement(s.lastJudgement);
    countdown(s);
    const queue = el('queue');
    const active = queue.querySelector('.answering');
    if (active) {
      const row = active.getBoundingClientRect();
      const frame = queue.getBoundingClientRect();
      if (row.top < frame.top) queue.scrollTop -= frame.top - row.top;
      else if (row.bottom > frame.bottom) queue.scrollTop += row.bottom - frame.bottom;
    } else if (!s.buzzes.length) queue.scrollTop = 0;
  });
  socket.on('reveal', ({ char, index }) => {
    if (!joined || !state || index <= shownCharacters) return;
    displayText(question.textContent + char);
    shownCharacters = index;
    el('board-wait').hidden = true;
  });
  const full = el('fullscreen');
  full.hidden = !document.fullscreenEnabled;
  full.setAttribute('aria-pressed', 'false');
  full.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { notice('全画面表示に切り替えられませんでした。'); }
  });
  document.addEventListener('fullscreenchange', () => {
    full.querySelector('span').textContent = document.fullscreenElement ? '全画面を終了' : '全画面表示';
    full.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
  });
  window.addEventListener('pagehide', () => socket.disconnect());
  window.addEventListener('pageshow', e => { if (e.persisted && !el('watch-form').hidden) socket.connect(); });
  if (/^\d{4}$/.test(code)) connectRoom();
  else showEntry(code ? '4桁の部屋番号を入力してください。' : '', Boolean(code));
})();
