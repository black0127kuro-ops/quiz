(() => {
  const formats = window.QuizAnswerFormats;
  const titles = { choice: '選択肢', boolean: '○か×か', text: '答えを入力', point: '画像の位置' };
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  function localImage(source) {
    if (typeof source !== 'string' || !source) return '';
    try {
      const url = new URL(source, location.origin);
      if (url.origin === location.origin && /^https?:$/.test(url.protocol)) return url.href;
    } catch { /* No public image is available. */ }
    return '';
  }
  function place(marker, point) {
    marker.hidden = !point;
    if (!point) return;
    marker.style.left = point.x * 100 + '%';
    marker.style.top = point.y * 100 + '%';
    if (point.radius) {
      marker.style.width = point.radius * 200 + '%';
      marker.style.height = point.radius * 200 + '%';
    }
  }

  function mount(root, send, saveDraft) {
    const heading = el('h2', 'answer-board-title');
    heading.id = root.id + '-title';
    root.setAttribute('aria-labelledby', heading.id);
    const options = el('ol', 'answer-options');
    const map = el('div', 'answer-map');
    const viewport = el('div', 'answer-map-window');
    const toolbar = el('div', 'answer-board-tools');
    const zoom = el('button', 'answer-map-zoom', '拡大');
    zoom.type = 'button';
    zoom.setAttribute('aria-pressed', 'false');
    toolbar.append(heading, zoom);
    viewport.append(map);
    const image = el('img');
    const pick = el('button', 'answer-map-pick');
    pick.type = 'button';
    pick.setAttribute('aria-label', '画像の回答位置を指定');
    pick.setAttribute('aria-describedby', root.id + '-map-hint');
    const marks = el('div', 'answer-map-marks');
    marks.setAttribute('aria-hidden', 'true');
    const cursor = el('span', 'answer-map-cursor');
    cursor.setAttribute('aria-hidden', 'true');
    const solutions = el('div', 'answer-map-solutions');
    map.append(image, pick, marks, cursor, solutions);
    const imageError = el('p', 'answer-map-error', '出題画像を読み込めませんでした。');
    const retry = el('button', 'btn ghost answer-map-retry', '画像を再読み込み');
    retry.type = 'button';
    imageError.append(retry);
    const hint = el('p', 'answer-map-hint');
    hint.id = root.id + '-map-hint';
    const position = el('p', 'answer-position');
    position.setAttribute('aria-live', 'polite');
    const undo = el('button', 'btn ghost', '最後を取り消す');
    undo.type = 'button';
    const form = el('form', 'digital-answer-form');
    const input = el('input', 'answer-text-input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'あなたの答え');
    input.maxLength = 500;
    const submit = el('button', 'btn', '回答を送信');
    submit.type = 'submit';
    form.append(input, undo, submit);
    const status = el('p', 'answer-submit-status');
    status.setAttribute('role', 'status');
    root.append(toolbar, options, viewport, imageError, hint, position, form, status);

    let formatKey = '';
    let type = '';
    let turn = null;
    let busy = false;
    let imageReady = false;
    let points = [];
    let aim = null;
    let required = 1;
    let solutionKey = '';
    let confirmingComposition = false;
    let usingKeys = false;
    let buttons = [];
    let area = formats.answerArea(null);
    const inside = point => formats.inAnswerArea({ answerArea: area }, point);
    const centerOfArea = () => ({ x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 });
    function setZoom(enlarged) {
      viewport.classList.toggle('enlarged', enlarged);
      zoom.setAttribute('aria-pressed', String(enlarged));
      zoom.textContent = enlarged ? '縮小' : '拡大';
      const center = aim || points.at(-1) || centerOfArea();
      viewport.scrollLeft = enlarged ? image.clientWidth * center.x - viewport.clientWidth / 2 : 0;
      viewport.scrollTop = enlarged ? image.clientHeight * center.y - viewport.clientHeight / 2 : 0;
    }
    zoom.addEventListener('click', () => setZoom(!viewport.classList.contains('enlarged')));
    function controls() {
      const interactive = Boolean(send && turn);
      root.hidden = !type || (type === 'text' && !interactive);
      root.classList.toggle('answering', interactive);
      for (const button of buttons) if (button.tagName === 'BUTTON') button.disabled = !interactive || busy;
      const picking = interactive && type === 'point';
      zoom.hidden = type !== 'point' || !imageReady || !send;
      pick.hidden = !picking || !imageReady;
      pick.disabled = !picking || busy;
      hint.hidden = !picking || !imageReady || !usingKeys;
      position.hidden = !picking;
      form.hidden = !interactive || (type !== 'text' && !picking);
      input.hidden = type !== 'text';
      input.disabled = busy || !interactive || type !== 'text';
      undo.hidden = !picking;
      undo.disabled = busy || !points.length;
      submit.disabled = busy || !interactive || (picking ? points.length !== required || !imageReady : !input.value.trim());
      status.hidden = !interactive || !status.textContent;
    }
    function drawSelection() {
      marks.replaceChildren(...points.map((point, i) => {
        const marker = el('span', 'answer-map-marker', String(i + 1));
        place(marker, point);
        return marker;
      }));
      place(cursor, aim);
      const positionInfo = usingKeys && (aim || points.at(-1));
      position.textContent = '選択済み ' + points.length + '／' + required + 'か所' + (positionInfo ?
        '　左から' + Math.round(positionInfo.x * 100) + '%、上から' + Math.round(positionInfo.y * 100) + '%' : '');
      controls();
    }
    function storeSelection() {
      saveDraft?.(turn, { points });
      drawSelection();
      if (usingKeys && viewport.classList.contains('enlarged')) {
        const active = aim ? cursor : marks.lastElementChild;
        active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
    function outsideArea() {
      if (!turn || busy || !imageReady) return;
      status.textContent = area.left >= .5 ? '右の絵の中から選んでください。' : '回答範囲の中から選んでください。';
      controls();
    }
    image.addEventListener('click', outsideArea);
    function choosePoint(point) {
      if (!inside(point)) return outsideArea();
      status.textContent = '';
      if (required === 1) points = [point];
      else if (points.some(p => Math.hypot((p.x - point.x) * image.clientWidth, (p.y - point.y) * image.clientHeight) < 3)) {
        status.textContent = 'そこにはすでに印があります。';
      } else if (points.length < required) points.push(point);
      else status.textContent = '選び直すには「最後を取り消す」を押してください。';
      aim = null;
      storeSelection();
    }
    function commitCursor() {
      choosePoint(aim || (required === 1 && points[0]) || centerOfArea());
    }
    undo.addEventListener('click', () => {
      points.pop();
      aim = null;
      status.textContent = '';
      storeSelection();
    });
    image.addEventListener('load', () => {
      imageReady = image.naturalWidth > 0;
      if (imageReady) {
        map.style.setProperty('--native-width', image.naturalWidth + 'px');
        map.style.setProperty('--image-ratio', image.naturalWidth / image.naturalHeight);
      }
      imageError.hidden = imageReady || type !== 'point';
      controls();
    });
    image.addEventListener('error', () => {
      imageReady = false;
      imageError.hidden = type !== 'point';
      controls();
    });
    // A brief outage can interrupt the image even when the socket recovers.
    // Retry that image only, without losing the current turn or selected points.
    function retryImage() {
      if (type !== 'point' || imageError.hidden || !image.hasAttribute('src')) return;
      imageError.hidden = true;
      image.src = image.src;
    }
    retry.addEventListener('click', retryImage);
    pick.addEventListener('click', event => {
      if (!turn || busy || !imageReady) return;
      usingKeys = event.detail === 0;
      if (event.detail === 0) { commitCursor(); return; }
      const box = image.getBoundingClientRect();
      if (box.width && box.height) choosePoint({
        x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
        y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
      });
    });
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    pick.addEventListener('keydown', event => {
      usingKeys = true;
      if (event.key === 'Enter' && turn && !busy && imageReady) {
        event.preventDefault();
        if (!event.repeat) commitCursor();
        return;
      }
      const direction = arrows[event.key];
      if (!direction || !turn || busy || !imageReady) return;
      event.preventDefault();
      const step = event.shiftKey ? .1 : .01;
      const start = aim || points.at(-1) || centerOfArea();
      aim = {
        x: Math.max(area.left, Math.min(area.right, start.x + direction[0] * step)),
        y: Math.max(area.top, Math.min(area.bottom, start.y + direction[1] * step))
      };
      if (required === 1) choosePoint(aim);
      else storeSelection();
    });
    pick.addEventListener('focus', () => {
      usingKeys = pick.matches(':focus-visible');
      controls();
    });
    input.addEventListener('input', () => {
      saveDraft?.(turn, { text: input.value });
      controls();
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) {
        // Let the IME accept its candidate without submitting this form.
        confirmingComposition = true;
        setTimeout(() => { confirmingComposition = false; }, 0);
      }
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (confirmingComposition || submit.disabled || !turn || !send) return;
      send(type === 'point' ? (required === 1 ? points[0] : { points: points.slice() }) : input.value.trim());
    });
    function update(format, questionNumber, key, revealed, draft) {
      const nextType = titles[format?.type] ? format.type : '';
      const nextKey = nextType ? JSON.stringify([questionNumber, nextType, format.options, format.image, format.alt,
        format.requiredCount, format.answerArea]) : '';
      const changed = formatKey !== nextKey;
      if (changed) {
        formatKey = nextKey;
        type = nextType;
        heading.textContent = titles[type] || '';
        required = type === 'point' ? format.requiredCount || 1 : 1;
        if (type === 'point') {
          area = formats.answerArea(format);
          const rightPanel = area.left >= .5;
          heading.textContent = (rightPanel ? '右の絵で' : '画像で') + required + 'か所選択';
          pick.setAttribute('aria-label', rightPanel ? '右の絵で回答位置を指定' : '画像の回答位置を指定');
          // Clip actual hit testing as well as the crosshair. The image itself
          // remains scrollable, including when the reference side is enlarged.
          const inset = [area.top, 1 - area.right, 1 - area.bottom, area.left].map(v => v * 100 + '%').join(' ');
          pick.style.clipPath = 'inset(' + inset + ')';
          pick.style.setProperty('--pick-inset', inset);
          solutions.style.clipPath = 'inset(' + inset + ')';
          hint.textContent = required > 1 ? '矢印で移動、Enterで印を追加。Shift＋矢印で大きく移動できます。' :
            '矢印キーで1%、Shift＋矢印で10%ずつ移動できます。';
        }
        options.replaceChildren();
        const labels = type === 'boolean' ? ['○', '×'] : type === 'choice' ? format.options || [] : [];
        buttons = labels.map((label, i) => {
          const li = el('li');
          const button = el(send ? 'button' : 'div', 'answer-option');
          if (send) {
            button.type = 'button';
            button.addEventListener('click', () => {
              if (turn && !busy) send(type === 'boolean' ? i === 0 : i);
            });
          }
          if (type === 'choice') {
            const letter = el('span', 'answer-letter', letters[i]);
            letter.setAttribute('aria-hidden', 'true');
            button.append(letter);
          }
          button.append(el('span', 'answer-option-text', label));
          li.append(button);
          options.append(li);
          return button;
        });
        options.hidden = !labels.length;
        viewport.hidden = type !== 'point';
        setZoom(false);
        imageReady = false;
        imageError.hidden = true;
        const src = type === 'point' ? localImage(format.image) : '';
        retry.hidden = !src;
        if (src) {
          image.alt = format.alt || '出題画像';
          if (image.src !== src) image.src = src;
          else if (image.complete && image.naturalWidth) imageReady = true;
          else if (image.complete) image.src = src;
        } else {
          image.removeAttribute('src');
          imageError.hidden = type !== 'point';
        }
      }
      if (changed || turn !== key) {
        turn = key;
        points = key && type === 'point' && Array.isArray(draft?.points) ?
          draft.points.filter(inside).slice(0, required) : [];
        aim = null;
        usingKeys = false;
        busy = false;
        input.value = key && type === 'text' && typeof draft?.text === 'string' ? draft.text : '';
        position.textContent = status.textContent = '';
        drawSelection();
      }
      for (const button of buttons) {
        const label = button.querySelector('.answer-option-text').textContent;
        const correct = Boolean(revealed && label === revealed.answer);
        button.classList.toggle('answer-correct', correct);
        if (correct && !button.querySelector('.answer-correct-label')) button.append(el('span', 'answer-correct-label', '正解'));
        if (!correct) button.querySelector('.answer-correct-label')?.remove();
      }
      const targets = type === 'point' && revealed ? revealed.points || (revealed.point ? [revealed.point] : []) : [];
      const targetKey = JSON.stringify(targets);
      if (solutionKey !== targetKey) {
        solutionKey = targetKey;
        solutions.replaceChildren(...targets.map((point, i) => {
          const area = el('span', 'answer-map-solution');
          area.setAttribute('role', 'img');
          area.setAttribute('aria-label', '正解の範囲 ' + (i + 1) + '、左から' + Math.round(point.x * 100) + '%、上から' + Math.round(point.y * 100) + '%');
          place(area, point);
          return area;
        }));
      }
      controls();
    }
    return {
      update,
      retryImage,
      setStatus(message, locked) {
        busy = locked;
        status.textContent = message;
        controls();
      },
      focus() {
        if (!turn || busy) return;
        const target = type === 'text' ? input : type === 'point' ? pick : buttons[0];
        if (target && !target.hidden) target.focus();
      }
    };
  }
  window.QuizAnswerBoard = { mount };
})();
