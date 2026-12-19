/* global ITEM_CATALOG, QuizItemArt */
(() => {
  const catalog = new Map(ITEM_CATALOG.map(item => [item.id, item]));
  const phases = new Set(['use', 'activate', 'block']);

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
    copy.append(label, name);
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

    function paint(event, progress) {
      lastProgress = progress;
      if (!ctx || !window.QuizItemArt) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / 120, canvas.height / 64);
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, (canvas.width - 120 * scale) / 2, (canvas.height - 64 * scale) / 2);
      QuizItemArt.draw(ctx, event.itemId, progress, event.phase);
      ctx.restore();
    }

    function caption(event) {
      let action;
      if (event.phase === 'use') action = event.itemId === 'shield' ? '装備しました' : '次の問題に予約しました';
      else if (event.phase === 'block') action = '妨害を防ぎました';
      else action = '発動';
      const who = event.actorName ? event.actorName + 'さん' : '';
      return [who, action, event.count > 1 ? '×' + event.count : ''].filter(Boolean).join(' · ');
    }

    function show(event) {
      root.hidden = false;
      root.dataset.item = event.itemId;
      root.dataset.phase = event.phase;
      name.textContent = catalog.get(event.itemId).name;
      label.textContent = caption(event);
      resizeCanvas();
    }

    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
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
        paint(preview, 0.68);
      } else {
        root.hidden = true;
        delete root.dataset.item;
        delete root.dataset.phase;
      }
    }

    function next() {
      cancel();
      const now = performance.now();
      // Discard old announcements when a background tab returns to the game.
      while (waiting.length && waiting[0].background && now - waiting[0].time > 6000) waiting.shift();
      if (!waiting.length) { rest(); return; }
      const event = waiting.shift();
      current = event;
      show(event);
      root.dataset.playing = '';
      const duration = waiting.length > 1 ? 1050 : event.phase === 'use' ? 1350 : 1800;
      function draw(time) {
        if (current !== event) return;
        const progress = Math.min(1, Math.max(0, (time - now) / duration));
        paint(event, reduced.matches ? 0.68 : progress);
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
        if (!enabled && (current || waiting.length || preview)) clear();
      },
      play(event) {
        if (!enabled || !event || !catalog.has(event.itemId) || !phases.has(event.phase)) return;
        const now = performance.now();
        const sameBurst = entry => entry && entry.itemId === event.itemId && entry.phase === event.phase && now - entry.time < 220;
        const group = sameBurst(current) ? current : waiting.find(sameBurst);
        if (group) {
          group.count++;
          if (event.actorName !== group.actorName) group.actorName = '';
          if (group === current) label.textContent = caption(group);
          return;
        }
        waiting.push({ itemId: event.itemId, phase: event.phase, actorName: event.actorName, time: now, count: 1, background: document.hidden });
        if (!current) next();
      },
      showPreview(itemId, phase) {
        if (!catalog.has(itemId) || !phases.has(phase)) return;
        clear();
        preview = { itemId, phase };
        rest();
      }
    };
  }

  window.QuizItemMotion = { mount };
})();
