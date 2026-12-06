/* global io */
(() => {
  const el = id => document.getElementById(id);
  const socket = io({ autoConnect: false });
  let code = new URLSearchParams(location.search).get('code') || '';
  let state = null;
  let timer = null;
  let shownCharacters = 0;
  let joined = false;

  function notice(message) {
    el('connection').textContent = message;
    el('connection').hidden = !message;
  }
  function showEntry(message) {
    joined = false;
    state = null;
    clearInterval(timer);
    socket.disconnect();
    notice(message);
    el('room-input').value = code;
    el('watch-form').hidden = false;
    el('broadcast').hidden = true;
    el('final-results').hidden = true;
    el('aud-room').hidden = true;
  }
  function connectRoom() {
    el('watch-form').hidden = true;
    el('room-code').textContent = code;
    el('aud-room').hidden = false;
    notice('会場に接続しています。');
    socket.connect();
  }
  el('watch-form').addEventListener('submit', event => {
    event.preventDefault();
    code = el('room-input').value.normalize('NFKC').trim();
    if (!/^\d{4}$/.test(code)) { notice('4桁の部屋番号を入力してください。'); el('room-input').focus(); return; }
    const url = new URL(location.href);
    url.searchParams.set('code', code);
    history.replaceState(null, '', url);
    connectRoom();
  });
  socket.on('connect', () => {
    socket.emit('watchRoom', { code }, res => {
      if (!res?.ok) {
        showEntry(res?.error === 'rate_limited' ? '時間を置いてからもう一度お試しください。' : '部屋が見つかりません。番号を確認してください。');
        return;
      }
      joined = true;
      notice('');
      el('broadcast').hidden = false;
    });
  });
  socket.on('disconnect', () => {
    joined = false;
    clearInterval(timer);
    el('aud-answer').hidden = true;
    notice('通信が途切れました。再接続しています。');
  });
  socket.on('connect_error', () => notice('接続を待っています。自動で再接続します。'));
  socket.on('roomClosed', () => showEntry('この部屋の投影は終了しました。'));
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
  function scoreRows(players) {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    let rank = 0;
    return sorted.map((p, i) => {
      if (i === 0 || p.score !== sorted[i - 1].score) rank = i + 1;
      return row(rank + '位', p.nickname, p.score + ' 点');
    });
  }
  function showResults(players) {
    const active = Array.isArray(players);
    el('final-results').hidden = !active;
    el('broadcast').hidden = active || !joined;
    if (active) list('podium', scoreRows(players), '参加者はいません。');
  }
  function explanation(data) {
    el('explanation').classList.toggle('show', Boolean(data?.answer || data?.explanation));
    el('exp-answer').textContent = data?.answer || '';
    el('exp-text').textContent = data?.explanation || '';
  }
  function countdown(s) {
    clearInterval(timer);
    const who = s.players.find(p => p.id === s.answeringId);
    const deadline = who ? s.answerDeadline : s.autoAdvanceDeadline;
    el('aud-answer').hidden = !deadline || s.hostConnected === false || !joined;
    if (el('aud-answer').hidden) return;
    el('aud-who').textContent = who ? who.nickname + 'さんが回答中' : '次の問題まで';
    const tick = () => {
      const remain = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      el('aud-timer').textContent = String(remain);
      if (!remain) clearInterval(timer);
    };
    tick();
    timer = setInterval(tick, 250);
  }
  socket.on('state', s => {
    if (!joined) return;
    if (state?.qNumber !== s.qNumber || s.revealing) el('judge-note').hidden = true;
    state = s;
    notice(s.hostConnected === false ? '司会の再接続を待っています。' : '');
    el('q-index').textContent = s.qNumber ? '第' + s.qNumber + '問' : '問題';
    el('phase-label').textContent = s.answeringId ? '回答中' : s.questionSettled ? '受付終了' : s.buzzOpen ? '早押し受付中' : s.qNumber ? '出題準備' : '待機中';
    el('question').textContent = s.questionVisible || '';
    shownCharacters = s.revealIndex || 0;
    el('board-wait').hidden = Boolean(s.questionVisible);
    el('board-wait').textContent = s.qNumber ? '出題を待っています。' : '最初の問題を待っています。';
    list('queue', s.buzzes.map((b, i) => row(i + 1, b.nickname, b.time.toFixed(2) + ' 秒')), 'まだ押した人はいません。');
    el('scores').hidden = !s.showScoreToPlayers;
    if (s.showScoreToPlayers) list('score-list', scoreRows(s.players), '参加者を待っています。');
    else el('score-list').replaceChildren();
    explanation(s.explanation);
    showResults(s.results);
    countdown(s);
  });
  socket.on('reveal', ({ char, index }) => {
    if (!joined || !state || index <= shownCharacters) return;
    el('question').append(document.createTextNode(char));
    shownCharacters = index;
    el('board-wait').hidden = true;
  });
  socket.on('showExplanation', explanation);
  socket.on('hideExplanation', () => explanation(null));
  socket.on('showResults', ({ players }) => showResults(players));
  socket.on('hideResults', () => showResults(null));
  socket.on('judgement', ({ type, socketId, points }) => {
    const player = state?.players.find(p => p.id === socketId);
    const correct = type === 'correct';
    el('judge-note').dataset.kind = correct ? 'correct' : 'wrong';
    el('judge-note').textContent = (player?.nickname || '回答者') + (correct ? '　正解' : '　不正解') +
      (correct && Number.isFinite(points) ? '　' + (points >= 0 ? '+' : '') + points + ' 点' : '');
    el('judge-note').hidden = false;
  });
  const full = el('fullscreen');
  full.hidden = !document.fullscreenEnabled;
  full.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { notice('全画面表示に切り替えられませんでした。'); }
  });
  document.addEventListener('fullscreenchange', () => {
    full.textContent = document.fullscreenElement ? '全画面を終了' : '全画面表示';
  });
  if (/^\d{4}$/.test(code)) connectRoom();
  else showEntry('投影する部屋の番号を入力してください。');
})();
