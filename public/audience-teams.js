/* global QuizTeams */
// The projection follows the server's team totals. An individual contribution
// need not equal the team's score after a transfer or a departure.
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const representatives = s => s?.teamRule === 'relay' || s?.teamRule === 'random';
  const active = s => s?.teamRule === 'open' || representatives(s);
  const find = (s, id) => active(s) && s.teams.find(team => team.id === id);
  const online = (s, team) => s.players.filter(p => p.teamId === team.id && p.connected !== false);
  const nextTurn = s => !s.questionActive || s.questionSettled;
  const node = (type, cls, text) => {
    const element = document.createElement(type);
    element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  let raceTimer, boardKey, rosterKey, lineupKey;
  const repOf = (s, team) => s.players.find(p => p.id === team.representativeId);
  function repKey(s, team) {
    const p = repOf(s, team);
    return [nextTurn(s), team.representativeId, p?.nickname, p?.avatar];
  }

  function tag(team) {
    const label = node('strong', 'race-tag');
    label.style.setProperty('--race-color', QuizTeams.color(team));
    label.append(QuizTeams.mark(team), node('b', 'race-name', team.name));
    label.title = team.name;
    return label;
  }

  function roster(s) {
    const key = JSON.stringify([s.teamRule, s.teamScoring, s.teams.map(t => [t.id, t.name, t.representativeId]),
      s.players.map(p => [p.id, p.teamId, p.nickname, p.avatar, p.connected])]);
    if (key === rosterKey) return;
    rosterKey = key;
    const relay = representatives(s);
    const members = el('team-members');
    const connected = s.players.filter(p => p.connected !== false).length;
    el('team-count').textContent = s.teams.length + 'チーム　' + connected + '人';
    const rule = el('team-rule');
    const mode = !relay ? '全員参加' : s.teamRule === 'random' ? '代表はランダムに交代' : '代表は順番に交代';
    rule.textContent = mode + (s.teamScoring === 'race' ? '・一斉回答' : '・早押し');
    rule.append(node('small', '', s.teamScoring === 'race' ? '各組の最初の正解で得点。口頭問題は早押しです。'
      : relay ? '各組の代表が1問ごとに交代します。' : '各組で最初に押した人が回答します。'));
    members.classList.toggle('crowded', s.teams.length > 6 || connected > 40);
    members.replaceChildren(...s.teams.map(team => {
      const players = online(s, team);
      const card = node('section', 'roster-team');
      card.style.setProperty('--race-color', QuizTeams.color(team));
      const heading = node('h3', 'roster-heading');
      heading.append(tag(team), node('small', '', players.length + '人'));
      const names = node('div', 'roster-names');
      for (const p of players) {
        const member = node('span', '', p.nickname);
        if (window.QuizAvatar) member.prepend(QuizAvatar.badge(p, '1.65em'));
        if (relay && p.id === team.representativeId) {
          member.className = 'roster-starter';
          member.prepend(node('small', '', '代表'));
        }
        names.append(member);
      }
      if (!players.length) names.append(node('span', 'roster-empty', '参加待ち'));
      card.append(heading, names);
      return card;
    }));
  }

  function representative(s, team) {
    const player = repOf(s, team);
    const caption = nextTurn(s) ? '次の代表' : '代表';
    const rep = node('small', 'race-relay');
    const label = node('span', 'rep-caption', caption);
    label.dataset.short = nextTurn(s) ? '次' : '今';
    rep.append(label, player?.nickname || '待機中');
    rep.title = rep.textContent;
    if (window.QuizAvatar?.has(player)) rep.prepend(QuizAvatar.badge(player, '1.22em'));
    return rep;
  }

  // Give the class a neutral, unsorted lineup while totals are private.
  function lineup(s) {
    const relay = representatives(s);
    const key = JSON.stringify(s.teams.map(t => [t.id, t.name, relay ? repKey(s, t) : online(s, t).length]));
    if (key === lineupKey) return;
    lineupKey = key;
    el('lineup-title').textContent = relay ? (nextTurn(s) ? '次の代表' : '今回の代表') : 'チーム';
    el('lineup-list').replaceChildren(...s.teams.map(team => {
      const item = node('li', 'lineup-team');
      const player = repOf(s, team);
      const name = relay ? player?.nickname || '待機中' : online(s, team).length + '人';
      const value = node('b', 'lineup-value', name);
      if (relay && window.QuizAvatar?.has(player)) value.prepend(QuizAvatar.badge(player, '1.38em'));
      value.title = name;
      item.append(tag(team), value);
      return item;
    }));
  }

  // This question's correct answers are separate from cumulative team scores.
  function finishOrder(s, previous) {
    const queue = el('queue');
    const sameQuestion = previous?.race && s.qNumber === previous.qNumber;
    const added = sameQuestion && s.buzzes.length > previous.buzzes.length;
    if (!s.buzzes.length) {
      queue.replaceChildren(node('li', 'empty-row', s.questionSettled ? '正解したチームはありません。' : '各組で最初に正解した人を表示します。'));
      return;
    }
    // Keep an entrance animation running when another participant submits.
    const rows = s.buzzes.map((b, i) => {
      const team = find(s, b.teamId);
      const points = s.showScoreToPlayers && Number.isFinite(b.points) ? b.points : null;
      const player = s.players.find(p => p.id === b.socketId);
      const key = JSON.stringify([b.teamId, team?.name, b.nickname, player?.avatar, b.time, points]);
      const current = queue.children[i];
      if (sameQuestion && current?.dataset.key === key) return current;
      const row = node('li', 'finish-row');
      row.dataset.key = key;
      row.dataset.team = b.teamId;
      row.dataset.place = i + 1;
      row.style.setProperty('--race-color', QuizTeams.color(team));
      const person = node('div', 'finish-person');
      if (window.QuizAvatar?.has(player)) person.append(QuizAvatar.badge(player, '1.94em'));
      if (team) person.append(tag(team));
      person.append(node('small', 'finish-name', b.nickname));
      const result = node('div', 'finish-value');
      if (points !== null) result.append(node('strong', 'finish-gain', (points > 0 ? '+' : '') + points + '点'));
      result.append(node('small', 'finish-time', b.time.toFixed(3) + '秒'));
      row.append(node('b', 'finish-place', i + 1 + '位'), person, result);
      if (added && i >= previous.buzzes.length) row.classList.add('finish-new');
      return row;
    });
    // Append only new arrivals in the common case. Rebuild altered rows if
    // the host toggles score visibility or changes the team names.
    for (const [i, row] of rows.entries()) {
      const old = queue.children[i];
      if (old !== row) old ? old.replaceWith(row) : queue.append(row);
    }
    while (queue.children.length > rows.length) queue.lastElementChild.remove();
    if (!sameQuestion || s.questionSettled && !previous.questionSettled) queue.scrollTop = 0;
    else if (added) queue.scrollTop = queue.scrollHeight;
  }

  function raceRows(s, ranked, final = false) {
    const floor = Math.min(0, ...ranked.map(team => team.score));
    const ceiling = Math.max(0, ...ranked.map(team => team.score));
    const spread = ceiling - floor || 1;
    let rank;
    return ranked.map((entry, i) => {
      if (!i || ranked[i - 1].score !== entry.score) rank = i + 1;
      const team = find(s, entry.id) || { id: entry.id, name: entry.nickname };
      const item = node('li', 'race-row');
      item.dataset.team = team.id;
      item.dataset.rank = rank;
      item.style.setProperty('--race-color', QuizTeams.color(team));
      const body = node('div', 'race-body');
      body.append(tag(team));
      if (!final && representatives(s)) body.append(representative(s, team));
      const points = node('b', 'race-points', entry.score + ' 点');
      item.append(node('b', 'race-rank', rank + '位'), body, points);
      // Positive and negative scores grow away from the same zero axis.
      const track = node('div', 'race-track');
      const fill = node('i', 'race-fill');
      fill.style.left = 100 * (Math.min(entry.score, 0) - floor) / spread + '%';
      fill.style.width = 100 * Math.abs(entry.score) / spread + '%';
      track.style.setProperty('--race-zero', -100 * floor / spread + '%');
      track.append(fill);
      item.append(track);
      return item;
    });
  }

  function updateLead(teams, before, delay) {
    const note = el('race-note');
    clearTimeout(raceTimer);
    note.classList.remove('race-overtake');
    note.hidden = teams.length < 2;
    note.textContent = '';
    if (note.hidden) return;
    const gap = teams[0].score - teams[1].score;
    const count = teams.filter(t => t.score === teams[0].score).length;
    const comparison = gap ? '首位と2位は' + gap + '点差' :
      count === teams.length ? '全チーム同点' : count + 'チームが同点首位';
    const leader = before.find(t => t.id === teams[0].id);
    if (gap && leader && leader.score < before[0].score) {
      note.textContent = teams[0].name + 'が逆転！';
      note.style.animationDelay = delay + 'ms';
      note.classList.add('race-overtake');
      raceTimer = setTimeout(() => {
        note.classList.remove('race-overtake');
        note.textContent = comparison;
      }, 2800 + delay);
    } else note.textContent = comparison;
  }

  function race(s, previous) {
    const board = el('score-list');
    const teams = QuizTeams.standings(s);
    // Do not restart a score animation on a buzz, reconnect, or timer update.
    const key = JSON.stringify(teams.map(t => [t.id, t.name, t.score,
      representatives(s) ? repKey(s, t) : null]));
    if (key === boardKey) return;
    const before = boardKey && previous?.showScoreToPlayers ? QuizTeams.standings(previous) : [];
    boardKey = key;
    const rows = raceRows(s, teams);
    const animate = before.length && !reduced.matches && typeof board.animate === 'function';
    const old = new Map();
    if (animate) for (const li of board.querySelectorAll('.race-row')) {
      const fill = li.querySelector('.race-fill');
      old.set(li.dataset.team, { top: li.offsetTop, left: fill.style.left, width: fill.style.width });
    }
    // Let the scoreboard move just as the full-screen correct-answer cue ends.
    const delay = document.querySelector('.quiz-show.full[data-cue="correct"]') ? 1160 : 0;
    updateLead(teams, before, delay);
    if (!rows.length) rows.push(node('li', 'empty-row', '参加者を待っています。'));
    board.replaceChildren(...rows);
    if (!animate) return;
    for (const li of rows) {
      const id = li.dataset.team;
      const prior = old.get(id);
      if (!prior) continue;
      const distance = prior.top - li.offsetTop;
      if (distance) {
        li.animate([{ transform: 'translateY(' + distance + 'px)' }, { transform: 'none' }],
          { delay, fill: 'backwards', duration: 420, easing: 'cubic-bezier(.22,.8,.28,1)' });
      }
      const fill = li.querySelector('.race-fill');
      fill.animate([{ left: prior.left, width: prior.width }, { left: fill.style.left, width: fill.style.width }],
        { delay, fill: 'backwards', duration: 650, easing: 'ease-out' });
      const change = find(s, id).score - find(previous, id)?.score;
      if (change) {
        li.querySelector('.race-points').animate([
          { transform: 'scale(.88)' },
          { transform: 'scale(1.22)', color: change > 0 ? '#ffe36d' : '#ffa998', offset: .32 },
          { transform: 'scale(1)' }
        ], { delay, duration: 700, easing: 'ease-out' });
      }
    }
  }

  function showWinners(s, leaders) {
    const winner = el('winner-line');
    winner.replaceChildren();
    if (!leaders.length) return;
    const best = find(s, leaders[0].id);
    if (leaders.length === 1 && best) {
      winner.append(tag(best), document.createTextNode('が優勝！'));
    } else {
      winner.textContent = leaders.length + 'チームが同点優勝！';
    }
  }

  function clearRace() {
    boardKey = null;
    clearTimeout(raceTimer);
    el('scores').hidden = el('race-note').hidden = true;
    el('score-list').replaceChildren();
    el('race-note').textContent = '';
  }

  function clear() {
    clearRace();
    rosterKey = lineupKey = null;
    document.body.classList.remove('team-show');
    el('team-roster').hidden = el('team-rule').hidden = el('team-lineup').hidden = true;
    el('team-members').replaceChildren();
    el('lineup-list').replaceChildren();
    el('queue-title').textContent = '早押し順';
    el('queue-limit').textContent = '先着5人';
    el('score-title').textContent = '得点';
    el('result-title').textContent = '結果発表';
  }

  function sync(s, previous) {
    if (!active(s)) {
      if (active(previous)) clear();
      return;
    }
    document.body.classList.add('team-show');
    const waiting = document.body.dataset.view === 'waiting';
    el('team-roster').hidden = el('team-rule').hidden = !waiting;
    if (waiting) roster(s);
    el('queue-title').textContent = s.race ? '正解順' : '早押し順';
    el('queue-limit').textContent = !s.race ? '各組1人・先着5組'
      : s.questionSettled || s.buzzes.length ? s.buzzes.length + 'チーム正解'
      : s.showScoreToPlayers ? '先着ボーナス ＋3・＋2・＋1点' : '1人1回答';
    el('score-title').textContent = 'チーム得点';
    el('result-title').textContent = 'チーム戦　結果発表';
    const live = !waiting && !s.results;
    el('team-lineup').hidden = !live || s.showScoreToPlayers;
    if (!el('team-lineup').hidden) lineup(s);
    if (live && s.showScoreToPlayers) {
      el('scores').hidden = false;
      race(s, previous);
    } else clearRace();
  }

  window.QuizTeamStage = { active, find, tag, finishOrder, raceRows, showWinners, clear, sync };
})();
