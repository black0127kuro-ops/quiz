/* global ITEM_CATALOG, QuizItemArt */
(() => {
  const catalog = new Map(typeof ITEM_CATALOG === 'undefined' ? [] : ITEM_CATALOG.map(item => [item.id, item]));
  const phases = new Set(['use', 'activate', 'block']);
  const attacks = new Set(['delay5', 'flip', 'flash', 'slow2x', 'timestop', 'mirror']);
  const rewards = new Set(['bonusQ', 'lucky3', 'jackpot', 'underdog2x', 'steal_stealth']);
  const summaries = {
    delay5: ['問題文の表示を5秒遅らせる', '表示が5秒遅れます'],
    flip: ['問題文を上下反転', '問題文がさかさまに'],
    mirror: ['問題文を左右反転', '問題文が鏡文字に'],
    flash: ['一瞬だけ全文を表示', '全文が約1秒だけ見えます'],
    slow2x: ['問題文の速さを半分に', '文字の速さが半分に'],
    timestop: ['回答時間を3秒短縮', '持ち時間が3秒短くなります'],
    shield: ['妨害を1回防ぎます', '妨害を防ぎました'],
    steal_stealth: ['首位からひそかに1点', 'ひそかに1点獲得'],
    steal_loud: ['首位から1点奪取', '持ち点から1点移動'],
    snipe: ['すぐ上の人から2点奪取', '持ち点から2点移動'],
    tax_leader: ['首位の得点を分配', '持ち点を分配'],
    swap_leader: ['首位と得点を交換', '持ち点が入れ替わりました'],
    lucky3: ['正解するとさらに3点', 'ボーナス ＋3点'],
    bonusQ: ['正解すると問題番号分を加点', '問題番号分を加点'],
    jackpot: ['正解すると得点が2倍', '獲得点が2倍に'],
    underdog2x: ['4位以下で予約すると2倍', '獲得点が2倍に']
  };

  function perspective(event, example) {
    const { itemId, phase, viewerId, actorId, targetId } = event;
    if (phase === 'use') return 'use';
    if (phase === 'block') return 'block';
    if (rewards.has(itemId)) return 'reward';
    // Harm events go to the caster, affected players and observers only.
    // Score transfers, on the other hand, are announced to the entire room.
    const victim = attacks.has(itemId) ? actorId && actorId !== viewerId : targetId === viewerId;
    return example || (viewerId && victim) ? 'incoming' : 'outgoing';
  }
  function describe(event, example) {
    const kind = perspective(event, example);
    const hit = kind === 'incoming' || kind === 'block' || kind === 'reward';
    const amount = Number.isSafeInteger(event.amount) && event.amount > 0 ? event.amount : null;
    const itemId = event.itemId;
    let summary = summaries[itemId]?.[hit ? 1 : 0] || '';
    if (amount && kind === 'reward' && itemId === 'bonusQ') summary = 'ボーナス ＋' + amount + '点';
    if (amount && kind === 'incoming' && itemId === 'tax_leader') summary = '持ち点から' + amount + '点分配';
    return { itemId, phase: event.phase, kind, hit, amount, summary,
      own: Boolean(event.viewerId && event.actorId === event.viewerId), actorName: event.actorName };
  }

  function mount(root) {
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 64;
    canvas.className = 'item-motion__art';
    canvas.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('div');
    copy.className = 'item-motion__copy';
    const label = document.createElement('span');
    label.className = 'item-motion__label';
    const name = document.createElement('strong');
    name.className = 'item-motion__name';
    const detail = document.createElement('span');
    detail.className = 'item-motion__detail';
    copy.append(label, name, detail);
    root.classList.add('item-motion');
    root.replaceChildren(canvas, copy);
    root.hidden = true;

    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let enabled = false;
    let current = null;
    let preview = null;
    let frame = 0;
    let timer = 0;
    let lastProgress = 0.68;
    const waiting = [];
    const example = root.id === 'animation-sample';
    let warmed = false;

    function paint(event, progress) {
      lastProgress = progress;
      if (!ctx || !window.QuizItemArt) return;
      QuizItemArt.frame(ctx, event, progress);
    }
    function warm() {
      if (warmed || !window.QuizItemArt?.prepare) return;
      warmed = true;
      QuizItemArt.prepare()?.then(() => {
        const event = current || preview;
        if (event && !root.hidden) paint(event, lastProgress);
      });
    }

    function caption(event) {
      let action;
      if (event.phase === 'use') action = event.itemId === 'shield' ? '装備しました' : '次の問題に予約しました';
      else if (event.kind === 'block') action = '防御成功';
      else if (event.kind === 'incoming') action = example ? '効果を受けたとき' : 'あなたに発動';
      else if (event.kind === 'reward') action = event.itemId === 'steal_stealth' ? '成功' : '正解ボーナス';
      else action = '発動';
      const who = event.own ? 'あなた' : event.actorName ? event.actorName + 'さん' : '';
      return [action, event.count > 1 ? '×' + event.count : '', who].filter(Boolean).join(' · ');
    }

    function show(event) {
      root.hidden = false;
      root.dataset.item = event.itemId;
      root.dataset.phase = event.phase;
      root.dataset.view = event.kind;
      name.textContent = catalog.get(event.itemId).name;
      label.textContent = caption(event);
      detail.textContent = event.summary;
      resizeCanvas();
    }

    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 3, 960 / (rect.width || 120));
      const width = Math.round((rect.width || 120) * ratio);
      const height = Math.round((rect.height || 64) * ratio);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }

    function cancel() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      frame = timer = 0;
      current = null;
      delete root.dataset.playing;
    }

    function rest() {
      if (enabled && preview) {
        show(preview);
        label.textContent = preview.phase === 'block' ? '防御時' : preview.phase === 'use' ? '使用時' : '発動時';
        paint(preview, poster(preview));
      } else {
        root.hidden = true;
        delete root.dataset.item;
        delete root.dataset.phase;
        delete root.dataset.view;
      }
    }
    function poster(event) {
      // Avoid showing the shutter at the instant it covers the whole board.
      return event.itemId === 'flash' && event.hit ? .28 : .73;
    }

    function next() {
      cancel();
      const now = performance.now();
      // A burst of items should never still be playing several questions later.
      while (waiting.length && now - waiting[0].time > 5200) waiting.shift();
      if (!waiting.length) { rest(); return; }
      const event = waiting.shift();
      current = event;
      show(event);
      root.dataset.playing = '';
      const duration = waiting.length > 1 ? 1080 : event.phase === 'use' ? 1650 : 1920;
      function draw(time) {
        if (current !== event) return;
        const progress = Math.min(1, Math.max(0, (time - now) / duration));
        paint(event, reduced.matches ? poster(event) : progress);
        if (!reduced.matches && progress < 1) frame = requestAnimationFrame(draw);
      }
      draw(now);
      timer = setTimeout(next, duration);
    }

    function clear() {
      cancel();
      waiting.length = 0;
      preview = null;
      rest();
    }

    if (example && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect();
          warm();
        }
      }, { rootMargin: '250px' });
      observer.observe(root);
    }
    reduced.addEventListener('change', () => {
      if (!reduced.matches || !current) return;
      cancelAnimationFrame(frame);
      paint(current, poster(current));
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      cancel();
      waiting.length = 0;
      rest();
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => {
        const event = current || preview;
        if (event && !root.hidden) {
          resizeCanvas();
          paint(event, lastProgress);
        }
      }).observe(canvas);
    }

    return {
      clear,
      setEnabled(value) {
        enabled = Boolean(value);
        if (enabled) root.dataset.enabled = '';
        else delete root.dataset.enabled;
        if (enabled && !example) warm();
        if (!enabled && (current || waiting.length || preview)) clear();
      },
      play(event) {
        if (!enabled || document.hidden || !event || !catalog.has(event.itemId) || !phases.has(event.phase)) return;
        warm();
        const visual = describe(event, example);
        const now = performance.now();
        const sameBurst = entry => entry && entry.itemId === event.itemId && entry.kind === visual.kind &&
          entry.own === visual.own && now - entry.time < 300;
        const group = sameBurst(current) ? current : waiting.find(sameBurst);
        if (group) {
          group.count++;
          if (event.actorName !== group.actorName) group.actorName = '';
          if (group === current) label.textContent = caption(group);
          return;
        }
        const entry = { ...visual, time: now, count: 1 };
        // Put events affecting this seat ahead of room-wide announcements.
        const personal = item => item.own || item.kind === 'incoming';
        const ahead = personal(entry) ? waiting.findIndex(item => !personal(item)) : -1;
        if (ahead < 0) waiting.push(entry);
        else waiting.splice(ahead, 0, entry);
        if (!current) next();
      },
      showPreview(itemId, phase) {
        if (!catalog.has(itemId) || !phases.has(phase)) return;
        clear();
        preview = describe({ itemId, phase }, example);
        rest();
      }
    };
  }

  window.QuizItemMotion = { mount };
})();
