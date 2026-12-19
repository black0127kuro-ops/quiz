/* The player's team card, relay turn and spectator controls. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const card = $('my-team');
  const support = $('squad-support');
  const heading = $('scoreboard').querySelector('h2');
  const roster = $('squad-roster');
  const cue = document.createElement('span');
  cue.className = 'squad-cue';
  let priorRoster;
  let current;
  const personKeys = new WeakMap();

  function showPerson(label, text, player) {
    const key = JSON.stringify([text, player?.avatar]);
    if (personKeys.get(label) === key) return;
    personKeys.set(label, key);
    label.textContent = text;
    if (window.QuizAvatar?.has(player)) label.prepend(QuizAvatar.badge(player, 26));
  }

  // Use the same eight-sticker system and room broadcast as the reaction drawer.
  for (const button of support.querySelectorAll('[data-cheer]')) {
    const reaction = $('reaction-bar').querySelector('[data-emoji="' + button.dataset.cheer + '"]');
    const icon = reaction.querySelector('svg');
    if (icon) button.prepend(icon.cloneNode(true));
    button.addEventListener('click', () => reaction.click());
  }

  function describe(state, id) {
    if (!state.teamRule || state.teamRule === 'off') return null;
    const team = QuizTeams.teamOf(state, id);
    if (!team) return null;
    const members = state.players.filter(p => p.teamId === team.id);
    const rep = members.find(p => p.id === team.representativeId);
    const random = state.teamRule === 'random';
    const relay = state.teamRule === 'relay' || random;
    const order = state.buzzes.findIndex(b => b.teamId === team.id) + 1;
    const buzz = state.buzzes[order - 1];
    const used = Boolean(buzz || state.usedTeamIds?.includes(team.id));
    const eligible = !relay || rep?.id === id;
    const live = state.questionActive && !state.questionSettled && !state.results;
    const repName = rep ? (eligible ? 'あなた' : rep.nickname + 'さん') : '';
    const racing = Boolean(state.race || (state.teamScoring === 'race' &&
      (!state.questionActive || (state.answerFormat && state.answerFormat.type !== 'oral'))));
    const submitted = state.race?.submittedIds.includes(id);
    const late = state.race?.deadline && !Object.hasOwn(state.race.deadlines, id);
    return { team, members, rep, relay, random, repName, live, buzz, order, used, eligible,
      racing, submitted, late, canBuzz: !racing && eligible && !used };
  }

  function drawRoster(state, myTeam) {
    // Keep the list stable when only the question clock or the scores change.
    const key = JSON.stringify([myTeam.id, state.teams.map(t => [t.id, t.name, t.representativeId]),
      state.players.map(p => [p.id, p.teamId, p.connected, p.nickname, p.avatar])]);
    if (key === priorRoster) return;
    priorRoster = key;
    const rows = [];
    for (const team of state.teams) {
      const members = state.players.filter(p => p.teamId === team.id);
      if (!members.length) continue;
      const li = document.createElement('li');
      const names = document.createElement('div');
      for (const p of members) {
        const el = document.createElement('span');
        el.textContent = p.nickname + (!p.connected ? '（再接続待ち）' :
          p.id === team.representativeId ? '（代表）' : '');
        if (window.QuizAvatar) el.prepend(QuizAvatar.badge(p, 27));
        names.append(el);
      }
      const head = document.createElement('strong');
      head.append(QuizTeams.badge(team), members.length + '人');
      li.classList.toggle('ours', team.id === myTeam.id);
      li.append(head, names);
      rows.push(li);
    }
    $('squad-list').replaceChildren(...rows);
    roster.querySelector('summary').textContent = 'チーム一覧　' + rows.length + 'チーム・' + state.players.length + '人';
  }

  function standing(state, view) {
    const { team, members, relay, random } = view;
    const rank = $('squad-rank');
    const gap = $('squad-gap');
    const points = $('squad-points');
    const show = state.showScoreToPlayers && Number.isFinite(team.score);
    rank.hidden = !show;
    if (!show) {
      rank.textContent = '';
      points.textContent = members.length + '人';
      gap.textContent = '得点非公開';
      return;
    }
    const teams = QuizTeams.standings(state);
    const place = 1 + teams.filter(other => other.score > team.score).length;
    const margin = teams[0]?.score - team.score;
    points.textContent = team.score + '点';
    rank.textContent = place + '位';
    gap.textContent = !state.qNumber || teams.length < 2
      ? members.length + '人・' + (random ? 'ランダム代表' : relay ? '順番代表' : '全員参加')
      : margin > 0 ? '首位まであと' + margin + '点'
      : teams[1].score === team.score ? '同点首位' : '2位と' + (team.score - teams[1].score) + '点差';
  }

  function raceDisplay(state, view, id) {
    const outcome = $('race-outcome');
    const racing = view?.racing;
    $('buzz-row').classList.toggle('race-question', Boolean(racing));
    $('buzz-order').textContent = racing ? '正解順' : '早押し順';
    $('buzz-limit').textContent = racing ? '各チーム最初の正解' : view ? '先着5チーム' : '先着5人';
    $('race-reward').hidden = !racing || !state.showScoreToPlayers || !!state.results;
    const first = racing && view.buzz;
    outcome.hidden = !first || !!state.results;
    if (outcome.hidden) {
      showPerson(outcome, '');
      return;
    }
    const points = state.showScoreToPlayers && Number.isFinite(first.points) ? (first.points > 0 ? '　＋' : '　') + first.points + '点' : '';
    const who = first.socketId === id ? 'あなた' : first.nickname + 'さん';
    const text = who + 'が' + view.order + '番目に正解！' + points;
    showPerson(outcome, text, view.members.find(p => p.id === first.socketId));
    outcome.dataset.kind = 'correct';
    outcome.classList.toggle('first', view.order === 1);
  }

  function update(state, previous, id) {
    const view = describe(state, id);
    const changed = current?.team.id !== view?.team.id;
    if (changed) {
      card.hidden = roster.hidden = $('squad-members').hidden = $('squad-items').hidden = $('contribution').hidden = !view;
      document.body.classList.toggle('squad-mode', Boolean(view));
      heading.textContent = view ? 'チーム得点' : '得点';
      $('results-title').textContent = view ? 'チーム戦結果' : '結果発表';
      roster.open = false;
      priorRoster = null;
    }
    current = view;
    raceDisplay(state, view, id);
    const flag = $('team-flag');
    const cheering = view && !view.racing && !state.results && !state.questionSettled &&
      ((view.relay && !view.eligible) || (view.buzz && view.buzz.socketId !== id && !state.missed.includes(view.buzz.socketId)));
    flag.toggleAttribute('hidden', !cheering);
    if (!view) {
      support.hidden = true;
      cue.remove();
      return;
    }
    const { team, members, relay, eligible, repName, live, used, buzz, racing, random } = view;
    if (changed) {
      card.style.setProperty('--squad', QuizTeams.color(team));
      const emblem = QuizTeams.mark(team);
      $('squad-emblem').replaceChildren(emblem);
      flag.style.setProperty('--flag', QuizTeams.color(team));
      $('team-flag-mark').setAttribute('d', emblem.querySelector('path').getAttribute('d'));
    }
    $('squad-name').textContent = team.name;
    $('squad-members').textContent = 'チームメンバー　' + members.length + '人';
    const duty = state.results ? 'チーム戦 終了'
      : !relay ? (racing ? '全員参加・1人1回' : 'チームで先着1人が回答')
      : !repName ? (random ? '代表を抽選します' : '代表を決めています')
      : live ? '今回の代表は' + repName : '次の代表は' + repName;
    if ($('squad-duty').textContent !== duty) $('squad-duty').textContent = duty;
    card.classList.toggle('representing', relay && eligible && !state.results);
    standing(state, view);
    drawRoster(state, team);
    if (live && !previous?.questionActive) roster.open = false;
    if ((relay || racing) && live && $('title-overlay').classList.contains('show')) {
      cue.textContent = !relay ? '一斉回答・1人1回' :
        eligible ? 'あなたが代表です！' : repName ? repName + 'が代表です' : '代表交代';
      if (!cue.isConnected) $('title-overlay').append(cue);
    } else cue.remove();

    support.hidden = Boolean(!state.hostConnected || state.results || state.answeringId === id ||
      (live && state.race?.eligibleIds.includes(id)));
    const cheeringBuzz = live && used && buzz && buzz.socketId !== id && !state.missed?.includes(buzz.socketId);
    const cheeringRep = live && relay && !eligible && repName && !used;
    const cheer = racing && buzz ? 'チームの正解に拍手！'
      : cheeringBuzz ? buzz.nickname + 'さんを応援しよう'
      : cheeringRep ? repName + 'を応援しよう' : '仲間に声援を送ろう';
    const teammate = cheeringBuzz || (racing && buzz) ? members.find(p => p.id === buzz.socketId)
      : cheeringRep ? view.rep : null;
    showPerson($('squad-cheer'), cheer, teammate);

    const won = racing ? Boolean(buzz) : state.lastJudgement?.type === 'correct' && state.lastJudgement.teamId === team.id;
    const scored = won && !state.results && !changed && previous?.qNumber === state.qNumber &&
      previous?.lastJudgement?.type !== 'correct';
    if (scored) card.classList.add('scored');
    if (!won || changed) card.classList.remove('scored');
  }

  function raceStatus(state, turn) {
    const { relay, random, repName, eligible, live, buzz, submitted, used, late } = current;
    if (!state.questionActive) {
      const mode = random ? '毎問、代表を抽選。' : relay ? '代表は順番に交代。' : '';
      return ['一斉回答・1人1回', mode + 'チームで最初の正解が得点になります。口頭問題は早押しです。'];
    }
    if (buzz || state.questionSettled || used) {
      const hint = relay && state.questionSettled && repName ? '次の代表は' + repName + 'です。' :
        state.questionSettled ? '次の出題をお待ちください。' : '全チームの回答を待っています。';
      return [buzz ? 'チーム正解！' : submitted ? '今回は不正解' : used ? '代表が回答済み' : '受付終了', hint];
    }
    if (turn) {
      const action = { choice: '選択肢を押す', boolean: '○か×を押す', text: '答えを入力して送信する', point: '画像で位置を選んで送信する' };
      return ['一斉回答・1人1回', action[state.answerFormat.type] + 'と回答が確定します。'];
    }
    if (late) return ['次の問題から参加', 'この問題は出題が始まっています。仲間を応援しよう。'];
    if (submitted) return ['今回は不正解', '回答は1人1回です。'];
    if (live && !eligible) return ['仲間を応援しよう', repName ? repName + 'が代表です。' : '代表を決めています。'];
    if (!state.questionStartedAt) return ['もうすぐ一斉回答', '早押しなしで回答できます。'];
    return ['受付終了', '全チームの回答を待っています。'];
  }

  window.QuizTeamSeat = { update, raceStatus, get current() { return current; } };
})();
