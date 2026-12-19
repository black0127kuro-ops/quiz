/* global QuizTeams */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const node = (tag, text) => {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    return element;
  };
  const inTeams = state => !!state?.teams?.length && state.teamRule !== 'off';
  const ruleName = state => ({ open: '全員参加', relay: '順番代表', random: 'ランダム代表' })[state.teamRule];
  const scoringName = state => state.teamScoring === 'race' ? '一斉回答' : '通常早押し';
  const teamOf = (state, id) => state?.teams?.find(team => team.id === id);

  function mount(emit, open, close) {
    const dialog = byId('team-dialog');
    const trigger = byId('btn-teams');
    const count = byId('team-count');
    const radios = dialog.querySelectorAll('input[type=radio]');
    const roster = byId('team-roster');
    const namesByPlayer = new Map();
    const shuffle = byId('team-shuffle');
    const save = byId('team-save');
    const off = byId('team-off');
    const feedback = byId('team-feedback');
    let state, names, busy = false;
    const rule = () => dialog.querySelector('[name=team-rule]:checked').value;
    const scoring = () => dialog.querySelector('[name=team-scoring]:checked').value;
    const sameCount = () => inTeams(state) && state.teams.length === Number(count.value);
    const dirty = () => !sameCount() || rule() !== state.teamRule || scoring() !== (state.teamScoring || 'buzz') ||
      state.teams.some((team, i) => team.name !== names[i].trim());
    QuizTeams.defaults.forEach((_, i) => {
      if (i > 0) count.add(new Option((i + 1) + 'チーム', i + 1));
    });

    function notify(message, error = false) {
      feedback.textContent = message;
      feedback.classList.toggle('is-error', error);
    }
    function controls() {
      const active = inTeams(state);
      const locked = state.teamLocked;
      const editing = !locked && dirty();
      byId('team-options').hidden = locked;
      byId('team-players').textContent = state.players.length + '人参加';
      byId('team-title').textContent = locked && active ? 'チーム名簿' : 'チーム分け';
      count.disabled = busy;
      for (const radio of radios) radio.disabled = busy;
      byId('team-race-info').hidden = scoring() !== 'race';
      shuffle.hidden = !active || locked;
      shuffle.disabled = busy || editing || state.players.length < 2;
      off.hidden = !active || locked;
      save.disabled = off.disabled = busy;
      save.textContent = locked || !editing ? '完了' : active ? '変更を反映' : 'チーム戦にする';
      for (const input of roster.querySelectorAll('input')) input.disabled = busy;
      for (const select of roster.querySelectorAll('select')) select.disabled = busy || editing;
      const note = byId('team-instructions');
      if (locked) {
        note.textContent = (active ? ruleName(state) + '・' + scoringName(state) + 'で試合中です。' : '個人戦で試合中です。') +
          '結果発表後に「同じ問題でもう一度」を押すと、次の試合のチーム分けができます。';
      } else if (!active) {
        note.textContent = 'チーム戦にすると自動で組み分けします。第1問の前なら、人数をそろえず自由にメンバーを移動できます。';
      } else if (editing) {
        note.textContent = '「変更を反映」を押すと、新しい設定でメンバーを移動できます。';
      } else {
        note.textContent = '第1問の前なら「移動」で人数を自由に調整できます。「シャッフル」では各組の人数差が1人以内になります。';
      }
    }
    function send(event, data, message) {
      if (busy) return;
      busy = true;
      controls();
      notify('反映しています…');
      emit(event, data, res => {
        busy = false;
        if (!res?.ok) {
          notify(res?.message || '変更を反映できませんでした。接続と設定を確認してください。', true);
        } else if (data.rule === 'off') {
          close(dialog.id);
        } else {
          notify(message);
        }
        controls();
      });
    }
    function member(player, team) {
      const row = node('li');
      const name = node('span', player.nickname);
      if (window.QuizAvatar) {
        name.prepend(QuizAvatar.badge(player, 28));
        namesByPlayer.set(player.id, name);
      }
      row.append(name);
      if (!player.connected) {
        name.append(node('small', '接続待ち'));
        row.className = 'team-offline';
      } else if (team.representativeId === player.id) {
        name.append(node('small', '代表'));
      }
      if (!state.teamLocked) {
        const select = node('select');
        select.setAttribute('aria-label', team.name + 'の' + player.nickname + 'さんの移動先');
        select.add(new Option('移動', ''));
        for (const target of state.teams) {
          if (target.id !== team.id) select.add(new Option(target.name, target.id));
        }
        select.addEventListener('change', () => {
          const target = teamOf(state, select.value);
          select.value = '';
          if (!target || dirty()) return;
          send('host:movePlayer', { playerId: player.id, teamId: target.id },
            player.nickname + 'さんを' + target.name + 'に移動しました。');
        });
        row.append(select);
      }
      return row;
    }
    function renderMembers() {
      const current = sameCount();
      namesByPlayer.clear();
      Array.from(roster.children).forEach((card, index) => {
        const team = current && state.teams[index];
        const people = team ? state.players.filter(p => p.teamId === team.id) : [];
        const list = card.querySelector('ul');
        list.replaceChildren();
        list.hidden = !team;
        card.querySelector('strong').textContent = team ? people.length + '人' : '';
        if (team) {
          for (const p of people) list.append(member(p, team));
          if (!people.length) list.append(node('li', 'メンバーなし'));
        }
      });
      controls();
    }
    function renderCards() {
      roster.replaceChildren();
      const size = state.teamLocked && !inTeams(state) ? 0 : Number(count.value);
      for (let i = 0; i < size; i++) {
        const team = state.teams?.[i] || { id:'t' + (i + 1), name:names[i] };
        const card = node('section');
        card.style.setProperty('--group-color', QuizTeams.color(team));
        const heading = node('div');
        heading.append(QuizTeams.mark(team));
        if (state.teamLocked) {
          heading.append(node('b', team.name));
        } else {
          const field = node('input');
          field.type = 'text';
          field.maxLength = 12;
          field.autocomplete = 'off';
          field.setAttribute('aria-label', (i + 1) + '組目のチーム名');
          field.value = names[i];
          field.addEventListener('input', () => {
            names[i] = field.value;
            notify('');
            controls();
          });
          heading.append(field);
        }
        heading.append(node('strong'));
        card.append(heading, node('ul'));
        roster.append(card);
      }
      renderMembers();
    }
    function fromState() {
      names = QuizTeams.defaults.map((name, i) => state.teams?.[i]?.name || name);
      count.value = inTeams(state) ? state.teams.length : 2;
      const selected = {
        'team-rule': inTeams(state) ? state.teamRule : 'open',
        'team-scoring': inTeams(state) && state.teamScoring || 'buzz'
      };
      for (const radio of radios) radio.checked = radio.value === selected[radio.name];
      renderCards();
    }
    function apply(shuffleAll) {
      const chosen = names.slice(0, Number(count.value)).map(s => s.trim());
      const keys = chosen.map(name => name.normalize('NFKC').toLowerCase());
      const invalid = keys.findIndex((key, i) => !key || keys.indexOf(key) !== i);
      if (invalid >= 0) {
        notify(chosen[invalid] ? '同じ名前のチームがあります。別の名前にしてください。' : 'チーム名を入力してください。', true);
        roster.querySelectorAll('input')[invalid].focus();
        return;
      }
      let message = 'チーム分けを反映しました。';
      if (shuffleAll) message = '全員のチームをシャッフルしました。';
      else if (inTeams(state) && chosen.length > state.teams.length) {
        message = '組を追加しました。「移動」でメンバーを選ぶか、「シャッフル」で全員を組み直せます。';
      }
      send('host:setTeams', { rule: rule(), scoring: scoring(), names: chosen, shuffle: shuffleAll }, message);
    }
    trigger.addEventListener('click', () => {
      fromState();
      notify('');
      open(dialog.id);
      dialog.querySelector('.team-dialog-main').scrollTop = 0;
    });
    count.addEventListener('change', () => { notify(''); renderCards(); });
    for (const radio of radios) radio.addEventListener('change', () => { notify(''); controls(); });
    save.addEventListener('click', () => {
      if (state.teamLocked || !dirty()) close(dialog.id);
      else apply(false);
    });
    shuffle.addEventListener('click', () => apply(true));
    off.addEventListener('click', () => send('host:setTeams', { rule: 'off' }));

    return {
      unavailable() {
        trigger.disabled = true;
        if (dialog.open) close(dialog.id);
        busy = false;
      },
      update(next) {
        const prev = state;
        state = next;
        trigger.disabled = false;
        const active = inTeams(state);
        byId('host-team-label').textContent = active ? 'チーム戦・' + state.teams.length + '組' : 'チーム分け';
        trigger.classList.toggle('team-active', active);
        byId('score-title').textContent = active ? 'チーム得点' : '得点表';
        byId('btn-reset-scores').textContent = active ? '全チームの得点をリセット' : '全員の得点をリセット';
        byId('host-team-summary').hidden = !active;
        if (active) {
          const representative = state.teamRule === 'open' ? '' :
            state.questionActive && !state.questionSettled ? '　今回の代表' : '　次の代表';
          const oral = state.questionActive && state.teamScoring === 'race' && state.answerFormat?.type === 'oral';
          byId('host-team-summary').textContent = ruleName(state) + '・' +
            (oral ? '通常早押し' : scoringName(state)) + representative;
        }
        if (!dialog.open) return;
        if (prev.teamRule !== state.teamRule || prev.teamScoring !== state.teamScoring || prev.teamLocked !== state.teamLocked ||
            prev.teams?.length !== state.teams?.length || state.teams?.some((t, i) => t.name !== prev.teams[i].name)) {
          fromState();
        } else if (prev.players.length !== state.players.length ||
            state.players.some((p, i) => {
              const old = prev.players[i];
              return p.id !== old.id || p.teamId !== old.teamId || p.nickname !== old.nickname || p.connected !== old.connected;
            }) || state.teams?.some((t, i) => t.representativeId !== prev.teams[i].representativeId)) {
          renderMembers();
        } else if (namesByPlayer.size) {
          // Changing a portrait must not dismiss the host's open move menu.
          state.players.forEach((p, i) => {
            if (p.avatar !== prev.players[i].avatar) {
              namesByPlayer.get(p.id)?.firstElementChild.replaceWith(QuizAvatar.badge(p, 28));
            }
          });
        }
      }
    };
  }
  window.QuizHostTeams = { mount, inTeams, teamOf };
})();
