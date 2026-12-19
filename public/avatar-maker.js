// Shared between the entry form and the live seat. Edits stay local until confirmed.
window.QuizAvatarMaker = (() => {
  'use strict';
  const art = window.QuizAvatarArt;
  const key = 'hayaoshia:avatar';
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
    link.download = 'ハヤオシア-' + art.faces[Number(code[0])] + '-' + code + '.png';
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
    const sets = [art.faces, art.expressions, art.extras, art.colors.map(c => c.name)];
    const headings = ['顔', '表情', '飾り', '背景'];
    const labels = code => sets.map((names, i) => names[code[i]]);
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
      for (const cell of grid.children) cell.setAttribute('aria-pressed', String(cell.dataset.choice === draft[category]));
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
    function drawOptions(index) {
      category = index;
      [...tabs.children].forEach((tab, i) => {
        tab.tabIndex = i === index ? 0 : -1;
        tab.setAttribute('aria-selected', String(i === index));
      });
      grid.setAttribute('aria-labelledby', tabs.children[index].id);
      grid.dataset.category = index;
      const options = sets[index].map((name, i) => {
        const code = draft.slice(0, index) + i + draft.slice(index + 1);
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.dataset.choice = i;
        cell.title = name;
        if (index === 3) {
          const swatch = document.createElement('i');
          swatch.style.background = art.colors[i].hex;
          cell.append(swatch);
        } else cell.append(QuizAvatar.badge({ avatar: code }, '100%'));
        const text = document.createElement('span');
        text.textContent = name;
        cell.append(text);
        cell.addEventListener('click', () => choose(code));
        return cell;
      });
      grid.replaceChildren(...options);
      highlight();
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
            <div id="av-grid" role="tabpanel"></div>
            <p id="av-current" class="av-sr" role="status"></p>
          </div>
        </div>
        <p id="av-error" role="alert"></p>
        <footer class="av-actions">
          <button id="av-clear" type="button">頭文字に戻す</button>
          <button id="av-confirm" type="button">${icon('tick')}これに決定</button>
        </footer>`;
      document.body.append(dialog);
      const el = id => dialog.querySelector('#' + id);
      portrait = el('av-face');
      caption = el('av-name');
      grid = el('av-grid');
      tabs = dialog.querySelector('.av-tabs');
      announce = el('av-current');
      error = el('av-error');
      commit = el('av-confirm');
      reset = el('av-clear');
      undo = el('av-undo');
      headings.forEach((label, i) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.id = 'av-tab-' + i;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', grid.id);
        tab.textContent = label;
        tab.addEventListener('click', () => drawOptions(i));
        tabs.append(tab);
      });
      tabs.addEventListener('keydown', e => {
        const next = { ArrowLeft: (category + 3) % 4, ArrowRight: (category + 1) % 4, Home: 0, End: 3 }[e.key];
        if (!Number.isInteger(next)) return;
        e.preventDefault();
        drawOptions(next);
        tabs.children[next].focus();
      });
      el('av-shuffle').onclick = () => {
        let next = sets.map(names => Math.floor(Math.random() * names.length)).join('');
        if (next === draft) next = (Number(draft[0]) + 1) % 10 + draft.slice(1);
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
