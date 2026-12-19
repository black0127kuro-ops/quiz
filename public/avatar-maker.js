// Shared between the entry form and the live seat. Edits stay local until confirmed.
window.QuizAvatarMaker = (() => {
  'use strict';
  const art = window.QuizAvatarArt;
  const key = 'hayaoshia:avatar';
  // New parts use one base-36 character apiece. Keep old designs byte-for-byte.
  const part = (code, slot) => parseInt(code[slot] || '0', 36);
  const compact = code => code.endsWith('00') && art.valid(code.slice(0, 4)) ? code.slice(0, 4) : code;
  function replacePart(code, slot, index) {
    const full = code.padEnd(6, '0');
    return compact(full.slice(0, slot) + index.toString(36) + full.slice(slot + 1));
  }
  const categories = [
    { slot: 0, name: 'キャラ', groups: [
      ['動物', [0, 1, 2, 3, 4, 7, 10, 11, 12, 13]],
      ['水辺', [5, 8, 9, 14, 15, 19]],
      ['ロボット', [6, 20, 21, 22, 23]],
      ['空想・恐竜', [16, 17, 18]]
    ] },
    { slot: 4, name: '体の色' },
    { slot: 1, name: '表情' },
    { slot: 2, name: '飾り', groups: [
      ['帽子・王冠', [0, 1, 3, 5, 8, 12, 13, 15]],
      ['小物・メカ', [2, 4, 6, 7, 9, 10, 11, 14]]
    ] },
    { slot: 3, name: '背景' }
  ];
  function read() {
    try {
      const value = localStorage.getItem(key);
      return art?.valid(value) ? value : '';
    } catch { return ''; }
  }
  function remember(value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch { /* The entry form can still pass the design to this tab. */ }
  }
  const icons = {
    add: '<path d="M12 4v16M4 12h16"/>',
    edit: '<path d="M14 5l5 5M4 20l5-1L21 7l-4-4L5 15z"/>',
    close: '<path d="M6 6l12 12M6 18L18 6"/>',
    shuffle: '<path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-4m4-6c1-2 2-2 4-2h3m-3-3 3 3-3 3"/>',
    save: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
    undo: '<path d="M8 4 3 9l5 5M4 9h10a6 6 0 0 1 0 12h-3"/>',
    tick: '<path d="M4 12l5 5L20 6"/>'
  };
  const icon = id => '<svg viewBox="0 0 24 24" class="av-line" aria-hidden="true">' + icons[id] + '</svg>';

  async function download(code) {
    const image = new Image();
    image.src = QuizAvatar.source(code);
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    canvas.getContext('2d').drawImage(image, 0, 0, 1024, 1024);
    const file = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!file) throw new Error('PNG');
    const link = document.createElement('a');
    link.download = 'ハヤオシア-' + art.faces[part(code, 0)] + '-' + code + '.png';
    link.href = URL.createObjectURL(file);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  function mount({ trigger, nickname, value = read(), save }) {
    const entry = trigger.id === 'entry-avatar';
    let current = '', draft = '', interrupted = '', pending = false, category = 0;
    let dialog, portrait, tabs, grid, error, commit, reset, undo, caption, announce;
    const history = [];
    const sets = [art.faces, art.expressions, art.extras, art.colors.map(c => c.name),
      art.coats.map(c => c.name), art.patterns];
    let groups, patterns, panel, removeExtra;
    function labels(code) {
      const [face, expression, extra, color, coat, pattern] = sets.map((names, i) => names[part(code, i)]);
      return [face, part(code, 4) && coat, expression, part(code, 2) && extra,
        color + 'の背景', part(code, 5) && pattern].filter(Boolean);
    }
    function sync(code) {
      current = art.valid(code) ? code : '';
      const title = current ? 'アバターを変更' : 'アバターを作る';
      trigger.title = title;
      trigger.setAttribute('aria-label', title + (current ? '（' + labels(current).join('、') + '）' : ''));
      trigger.classList.toggle('has-avatar', Boolean(current));
      const preview = QuizAvatar.badge({ avatar: current, nickname: nickname() }, entry ? 45 : 40);
      if (entry && !current && !nickname().trim()) {
        preview.innerHTML = '<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M9 22Q18 32 27 22" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><g fill="currentColor"><ellipse cx="12" cy="14" rx="2.2" ry="3.4"/><ellipse cx="24" cy="14" rx="2.2" ry="3.4"/></g></svg>';
      }
      const pencil = document.createElement('span');
      pencil.className = 'av-pencil';
      pencil.innerHTML = icon(current ? 'edit' : 'add');
      trigger.replaceChildren(preview, pencil);
    }
    sync(value);
    function drawPreview(pop = false) {
      portrait.replaceChildren(QuizAvatar.badge({ avatar: draft }, '100%'));
      const parts = labels(draft);
      announce.textContent = parts.join('、');
      undo.disabled = !history.length;
      error.textContent = '';
      if (pop && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        portrait.animate?.([
          { transform: 'rotate(-5deg) scale(.88)' }, { transform: 'rotate(3deg) scale(1.07)', offset: .54 },
          { transform: 'rotate(-1deg) scale(.99)', offset: .83 }, { transform: 'none' }
        ], { duration: 340, easing: 'ease-out' });
      }
    }
    function highlight() {
      for (const cell of panel.querySelectorAll('[data-choice]')) {
        const active = Number(cell.dataset.choice) === part(draft, Number(cell.dataset.slot));
        cell.setAttribute('aria-pressed', String(active));
      }
      removeExtra.hidden = categories[category].slot !== 2;
      removeExtra.disabled = !part(draft, 2);
    }
    function choose(code, refresh = false, record = true) {
      if (pending || draft === code) return;
      if (record) {
        if (history.length >= 30) history.shift();
        history.push(draft);
      }
      draft = code;
      drawPreview(true);
      if (refresh) drawOptions(category);
      else highlight();
    }
    function tile(slot, i) {
      const name = sets[slot][i];
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.dataset.slot = slot;
      cell.dataset.choice = i;
      cell.title = name;
      if (slot === 3) {
        const swatch = document.createElement('i');
        swatch.style.background = art.colors[i].hex;
        cell.append(swatch);
      } else if (slot === 5) {
        const color = part(draft, 3);
        // Show the whole pattern, including the centre normally hidden by the face.
        const fill = art.colors[color].hex;
        cell.innerHTML = '<svg class="av-pattern" viewBox="0 0 100 100" aria-hidden="true">' +
          '<circle cx="50" cy="50" r="49" fill="' + fill + '"/>' + QuizAvatarDetails.pattern(color, i) + '</svg>';
      } else {
        const avatar = replacePart(draft, slot, i);
        cell.append(QuizAvatar.badge({ avatar }, '100%'));
      }
      const text = document.createElement('span');
      text.textContent = name;
      cell.append(text);
      cell.addEventListener('click', () => {
        choose(replacePart(draft, slot, i));
        if (slot === 3) drawPatterns();
      });
      return cell;
    }
    function drawPatterns() {
      patterns.replaceChildren(...sets[5].map((_, i) => tile(5, i)));
      highlight();
    }
    function showGroup(groupIndex) {
      const { slot, groups: ranges } = categories[category];
      const choices = ranges ? ranges[groupIndex][1] : [...sets[slot].keys()];
      [...groups.children].forEach((item, i) => item.setAttribute('aria-pressed', String(i === groupIndex)));
      grid.dataset.columns = slot === 3 ? 6 : choices.length === 8 ? 4 : choices.length <= 6 ? 3 : 5;
      grid.replaceChildren(...choices.map(i => tile(slot, i)));
      highlight();
    }
    function drawOptions(index) {
      category = index;
      const { slot, groups: ranges } = categories[index];
      [...tabs.children].forEach((tab, i) => {
        tab.tabIndex = i === index ? 0 : -1;
        tab.setAttribute('aria-selected', String(i === index));
      });
      panel.setAttribute('aria-labelledby', tabs.children[index].id);
      panel.dataset.slot = slot;
      groups.replaceChildren();
      groups.hidden = !ranges;
      if (ranges) ranges.forEach(([title], i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = title;
        button.onclick = () => showGroup(i);
        groups.append(button);
      });
      patterns.parentElement.hidden = slot !== 3;
      patterns.replaceChildren();
      showGroup(ranges?.findIndex(([, choices]) => choices.includes(part(draft, slot))));
      if (slot === 3) drawPatterns();
    }
    async function accept(code) {
      if (pending) return;
      pending = true;
      error.textContent = '';
      dialog.setAttribute('aria-busy', 'true');
      try {
        if (save && code !== current) await save(code);
        sync(code);
        remember(code);
        interrupted = '';
        dialog.close();
      } catch (err) {
        error.textContent = err.message || '保存できませんでした。もう一度お試しください。';
      } finally {
        pending = false;
        dialog.removeAttribute('aria-busy');
      }
    }
    function build() {
      dialog = document.createElement('dialog');
      dialog.id = 'avatar-maker';
      dialog.setAttribute('aria-labelledby', 'av-title');
      dialog.innerHTML = `
        <header class="av-header"><h2 id="av-title" tabindex="-1" autofocus>アバターを作る</h2>
          <button id="av-close" type="button" aria-label="閉じる">${icon('close')}</button>
        </header>
        <div class="av-body">
          <div class="av-stage">
            <div class="av-orbit"><div id="av-face"></div></div>
            <strong id="av-name"></strong>
            <div class="av-tools">
              <button type="button" id="av-shuffle">${icon('shuffle')}おまかせ</button>
              <button type="button" id="av-undo" aria-label="ひとつ戻す" title="ひとつ戻す">${icon('undo')}</button>
              <button type="button" id="av-download" aria-label="画像を保存（PNG）" title="画像を保存（PNG）">${icon('save')}画像保存</button>
            </div>
          </div>
          <div class="av-parts">
            <div class="av-tabs" role="tablist" aria-label="編集するパーツ"></div>
            <div id="av-panel" role="tabpanel">
              <div class="av-subnav">
                <div id="av-groups" role="group" aria-label="種類"></div>
                <button type="button" id="av-remove-extra" hidden>飾りを外す</button>
              </div>
              <div id="av-grid"></div>
              <div class="av-patterns" hidden>
                <h3>背景の柄</h3>
                <div id="av-patterns" role="group" aria-label="背景の柄"></div>
              </div>
            </div>
            <p id="av-current" class="av-sr" role="status"></p>
          </div>
        </div>
        <p id="av-error" role="alert"></p>
        <footer class="av-actions">
          <button id="av-clear" type="button"><span>頭文字のアイコンに戻す</span></button>
          <button id="av-confirm" type="button">${icon('tick')}これに決定</button>
        </footer>`;
      document.body.append(dialog);
      const el = id => dialog.querySelector('#' + id);
      portrait = el('av-face');
      caption = el('av-name');
      grid = el('av-grid');
      panel = el('av-panel');
      groups = el('av-groups');
      patterns = el('av-patterns');
      removeExtra = el('av-remove-extra');
      removeExtra.onclick = () => choose(replacePart(draft, 2, 0), true);
      tabs = dialog.querySelector('.av-tabs');
      announce = el('av-current');
      error = el('av-error');
      commit = el('av-confirm');
      reset = el('av-clear');
      undo = el('av-undo');
      categories.forEach(({ name, slot }, i) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.id = 'av-tab-' + slot;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', panel.id);
        tab.textContent = name;
        tab.addEventListener('click', () => drawOptions(i));
        tabs.append(tab);
      });
      tabs.addEventListener('keydown', e => {
        const count = categories.length;
        const next = { ArrowLeft: (category + count - 1) % count, ArrowRight: (category + 1) % count, Home: 0, End: count - 1 }[e.key];
        if (!Number.isInteger(next)) return;
        e.preventDefault();
        drawOptions(next);
        tabs.children[next].focus();
      });
      el('av-shuffle').onclick = () => {
        let next = compact(sets.map(names => Math.floor(Math.random() * names.length).toString(36)).join(''));
        if (next === draft) next = replacePart(draft, 0, (part(draft, 0) + 1) % art.faces.length);
        choose(next, true);
      };
      undo.onclick = () => { if (history.length && !pending) choose(history.pop(), true, false); };
      el('av-download').onclick = async () => {
        error.textContent = '';
        try { await download(draft); }
        catch { error.textContent = '画像を保存できませんでした。別のブラウザでお試しください。'; }
      };
      commit.onclick = () => accept(draft);
      reset.onclick = () => accept('');
      el('av-close').onclick = () => { if (!pending) dialog.close(); };
      dialog.addEventListener('cancel', e => { if (pending) e.preventDefault(); });
      dialog.addEventListener('close', () => {
        if (entry && location.hash === '#avatar') window.history.replaceState(null, '', location.pathname + location.search);
      });
    }
    function open() {
      if (trigger.disabled || pending || dialog?.open) return;
      if (!dialog) build();
      draft = interrupted || current || '0000';
      interrupted = '';
      history.length = 0;
      reset.hidden = !current;
      reset.querySelector('.avatar-badge')?.remove();
      if (current && nickname().trim()) reset.prepend(QuizAvatar.badge({ nickname: nickname() }, 26));
      caption.textContent = nickname().trim() || 'あなた';
      drawPreview();
      drawOptions(0);
      dialog.showModal();
      dialog.scrollTop = 0;
    }
    trigger.addEventListener('click', open);
    return {
      open, sync,
      get value() { return current; },
      get active() { return Boolean(dialog?.open); },
      pause() {
        if (!dialog?.open) return;
        interrupted = draft;
        dialog.close();
      }
    };
  }
  return { mount, read };
})();
