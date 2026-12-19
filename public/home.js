(() => {
  const byId = id => document.getElementById(id);
  const code = byId('code');
  const nick = byId('nick');
  const join = byId('btn-join');
  const create = byId('btn-create');
  let cancelRequest;
  const params = new URLSearchParams(location.search);
  const errors = {
    room_not_found: 'その部屋は見つかりません。司会に番号を確認してください。',
    room_full: 'この部屋は満員です。司会に確認してください。',
    rate_limited: 'しばらく時間をおいて、もう一度お試しください。',
    server_busy: 'ただいま部屋が混み合っています。時間をおいてお試しください。'
  };

  function normalizeCode(value) {
    return value.normalize('NFKC').replace(/\s/g, '');
  }
  const storageMessage = 'このブラウザでは入室情報を保存できません。サイトデータの保存を許可してから、もう一度お試しください。';
  code.value = normalizeCode(params.get('code') || '');
  try {
    if (!code.value) code.value = sessionStorage.getItem('playerRoom') || '';
    nick.value = sessionStorage.getItem('playerNick') || '';
    if (!params.has('code') || code.value === sessionStorage.getItem('playerRoom')) {
      byId('join-notice').textContent = sessionStorage.getItem('joinError') || '';
    }
    sessionStorage.removeItem('joinError');
  } catch {
    byId('join-notice').textContent = storageMessage;
  }
  const portrait = byId('entry-avatar');
  let edited = false;
  const maker = window.QuizAvatar && window.QuizAvatarArt && window.QuizAvatarMaker?.mount({
    trigger: portrait, nickname: () => nick.value, save: () => { edited = true; }
  });
  if (!maker) document.querySelector('.entry-identity').classList.add('no-avatar');
  byId('host-entry').addEventListener('toggle', event => {
    if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' });
  });
  function openSection() {
    if (location.hash === '#avatar') maker?.open();
    if (location.hash === '#host') byId('host-entry').open = true;
  }
  window.addEventListener('hashchange', openSection);
  openSection();
  let expiryTimer;
  function refreshReturnLinks() {
    clearTimeout(expiryTimer);
    const panel = byId('return-seats');
    panel.replaceChildren();
    let delay = Infinity;
    try {
      for (const role of ['host', 'player']) {
        const saved = sessionStorage.getItem(role === 'host' ? 'hostRoomCode' : 'playerRoom');
        if (!/^\d{4}$/.test(saved) || !sessionStorage.getItem(role + 'Token:' + saved)) continue;
        const remaining = Number(sessionStorage.getItem(role + 'ReturnUntil:' + saved)) - Date.now();
        if (!(remaining > 0) || (params.has('code') && saved !== code.value)) continue;
        delay = Math.min(delay, remaining);
        const link = document.createElement('a');
        link.href = '/' + role + '?code=' + saved;
        link.textContent = saved + ' の' + (role === 'host' ? '司会席' : '回答席') + 'に戻る';
        panel.append(link);
      }
    } catch {}
    panel.hidden = !panel.childElementCount;
    if (Number.isFinite(delay)) expiryTimer = setTimeout(refreshReturnLinks, delay + 10);
  }

  function checkStorage() {
    try {
      sessionStorage.setItem('quiz:storageCheck', '1');
      sessionStorage.removeItem('quiz:storageCheck');
    } catch {
      throw new Error(storageMessage);
    }
  }

  function fieldError(input, message) {
    byId(input.id + '-error').textContent = message;
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    } else {
      input.removeAttribute('aria-invalid');
    }
  }
  function formatCode() {
    const clean = normalizeCode(code.value);
    if (code.value !== clean) code.value = clean;
    byId('watch-entry').href = /^\d{4}$/.test(clean) ? '/audience?code=' + clean : '/audience';
  }
  formatCode();
  code.addEventListener('compositionend', formatCode);
  code.addEventListener('input', event => {
    if (!event.isComposing) formatCode();
    fieldError(code, '');
    byId('join-notice').textContent = '';
  });
  code.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && !nick.value.trim() && /^\d{4}$/.test(normalizeCode(code.value))) {
      event.preventDefault();
      nick.focus();
    }
  });
  nick.addEventListener('input', () => {
    fieldError(nick, '');
    if (maker && !maker.value) maker.sync('');
  });
  function request(event, payload) {
    return new Promise((resolve, reject) => {
      checkStorage();
      if (typeof window.io !== 'function') throw new Error('接続を確認して、もう一度お試しください。');
      // This socket is only for the entry form. Stop retries when the user
      // navigates away, or when the room check is already finished.
      const socket = window.io();
      let connectionTimer;
      function finish(result, message) {
        if (cancelRequest !== cancel) return;
        cancelRequest = null;
        clearTimeout(connectionTimer);
        socket.off('connect', send);
        socket.disconnect();
        if (message) reject(new Error(message));
        else resolve(result);
      }
      function cancel() { finish(null); }
      function send() {
        clearTimeout(connectionTimer);
        socket.timeout(7000).emit(event, payload, (timeout, result) => {
          if (timeout || !result) finish(null, '応答がありません。通信状況を確認してもう一度お試しください。');
          else finish(result);
        });
      }
      cancelRequest = cancel;
      if (socket.connected) {
        send();
        return;
      }
      socket.once('connect', send);
      connectionTimer = setTimeout(() => {
        finish(null, '接続できませんでした。通信状況を確認してもう一度お試しください。');
      }, 15000);
    });
  }

  function setPending(action) {
    join.disabled = create.disabled = portrait.disabled = Boolean(action);
    code.readOnly = nick.readOnly = action === 'join';
    join.firstElementChild.textContent = action === 'join' ? '部屋を確認中…' : '参加する';
    create.textContent = action === 'host' ? '準備中…' : '部屋をつくる';
  }

  byId('join-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (join.disabled) return;
    formatCode();
    const room = code.value;
    const nickname = nick.value.trim();
    byId('join-notice').textContent = '';
    if (!/^\d{4}$/.test(room)) return fieldError(code, '部屋番号を数字4桁で入力してください。');
    if (!nickname) return fieldError(nick, 'クイズで使う名前を入力してください。');
    setPending('join');
    try {
      const result = await request('checkRoom', {
        code: room, playerToken: sessionStorage.getItem('playerToken:' + room)
      });
      if (!result) return;
      if (!result.ok) {
        setPending(null);
        fieldError(code, errors[result.error] || '部屋を確認できませんでした。');
        return;
      }
      sessionStorage.setItem('playerRoom', room);
      sessionStorage.setItem('playerNick', nickname);
      if (maker) sessionStorage.setItem('entryAvatar', JSON.stringify({ room, avatar: maker.value, edited }));
      location.assign('/player?code=' + encodeURIComponent(room));
    } catch (error) {
      byId('join-notice').textContent = error instanceof DOMException ? storageMessage : error.message;
      setPending(null);
    }
  });

  byId('host-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (create.disabled || !byId('agree-terms').checked) return;
    setPending('host');
    byId('create-notice').textContent = '';
    try {
      const result = await request('createRoom', {});
      if (!result) return;
      if (!result.ok || !result.hostToken) throw new Error(errors[result.error] || '部屋を作成できませんでした。');
      sessionStorage.setItem('hostRoomCode', result.code);
      sessionStorage.setItem('hostToken:' + result.code, result.hostToken);
      location.assign('/host?code=' + encodeURIComponent(result.code));
    } catch (error) {
      byId('create-notice').textContent = error instanceof DOMException ? storageMessage : error.message;
      setPending(null);
    }
  });
  // A cached page can be restored after the host navigates back.
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      setPending(null);
      edited = false;
      maker?.sync(QuizAvatarMaker.read());
    }
    formatCode();
    refreshReturnLinks();
  });
  window.addEventListener('pagehide', () => {
    clearTimeout(expiryTimer);
    cancelRequest?.();
  });

  // Measure from the first paint of the visual cue. No score leaves this device.
  const practice = byId('practice-buzz');
  const pressPractice = window.bindBuzzerPress?.(practice);
  const stage = practice.closest('.practice');
  const bestKey = 'quiz:reactionBestMs';
  let best = 0, timer, frame, started;
  let pressedKey = false;
  const seconds = ms => (ms / 1000).toFixed(3);
  try {
    const saved = Number(localStorage.getItem(bestKey));
    if (Number.isInteger(saved) && saved > 0 && saved < 10000) best = saved;
  } catch { /* Session-only practice is available with storage disabled. */ }
  if (best) byId('practice-best').textContent = seconds(best);
  if (window.QuizBuzzerArt) practice.append(window.QuizBuzzerArt.create('default'));
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const burst = stage.querySelector('.practice-burst');
  function celebrate() {
    if (quiet.matches || !burst.animate) return;
    const colors = ['#ffdb43', '#ff7052', '#7cedff', '#ffffff'];
    for (let i = 0; i < 36; i++) {
      const paper = document.createElement('i');
      paper.style.background = colors[i % 4];
      burst.append(paper);
      const vx = ((i * 19 % 37) / 36 - .64) * 110;
      const vy = -28 - (i * 17 % 38);
      const frames = Array.from({length: 17}, (_, k) => {
        const t = k / 16;
        const x = vx * (1 - Math.exp(-t * 3.2));
        const y = vy * t * 3 + 170 * t * t;
        return { transform: 'translate(' + x + 'cqw,' + y + 'cqw) rotate(' + (i * 71 + t * 420) + 'deg) rotateY(' + (t * 760) + 'deg)',
          opacity: Math.min(1, 5 * (1-t)) };
      });
      const animation = paper.animate(frames, { duration: 900 + i % 6 * 86, easing: 'linear' });
      animation.onfinish = () => paper.remove();
    }
  }

  function signal(phase, feedback, label = 'もう一度練習する') {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    stage.dataset.phase = phase;
    if (phase === 'best') celebrate();
    if (phase === 'waiting') burst.replaceChildren();
    byId('practice-feedback').textContent = feedback;
    practice.setAttribute('aria-label', label);
  }
  function resetPractice() {
    if (['go', 'waiting'].includes(stage.dataset.phase)) {
      signal('idle', '赤いボタンで練習スタート', '早押しの練習を始める');
    }
    pressedKey = false;
  }
  function press(event) {
    const phase = stage.dataset.phase;
    pressPractice?.(event);
    if (phase === 'waiting') {
      signal('early', 'フライング！　もう一度押して再挑戦');
    } else if (phase === 'go') {
      // Compare the actual input timestamp, even if a busy browser delivered it late.
      const elapsed = Math.round((event.timeStamp || performance.now()) - started);
      if (elapsed <= 0) return signal('early', '少し早かった！　押して再挑戦');
      if (elapsed >= 10000) return signal('idle', '時間切れ　押して再挑戦');
      byId('practice-last').textContent = seconds(elapsed);
      if (!best || elapsed < best) {
        const first = !best;
        best = elapsed;
        byId('practice-best').textContent = seconds(best);
        try { localStorage.setItem(bestKey, String(best)); } catch {}
        signal('best', first ? seconds(elapsed) + ' 秒！　押して再挑戦' : '自己ベスト更新！');
      } else {
        signal('done', elapsed === best ? '自己ベストと同タイム！' : 'ベストまであと ' + seconds(elapsed - best) + ' 秒');
      }
    } else {
      signal('waiting', '緑に変わったら押して！', '合図を待って押す');
      timer = setTimeout(() => {
        frame = requestAnimationFrame(() => {
          signal('go', '今だ！　押して！', '今すぐ押す');
          started = performance.now();
          timer = setTimeout(() => signal('idle', '時間切れ　押して再挑戦'), 10000);
        });
      }, 1450 + Math.random() * 2450);
    }
  }
  document.addEventListener('keydown', event => {
    if (maker?.active) return;
    const onButton = event.target === practice;
    if ((!onButton && event.code !== 'Space') || (onButton && !['Space', 'Enter'].includes(event.code)) ||
        event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
        event.shiftKey || (!onButton && event.target.closest('a,button,summary,input,textarea,select,[contenteditable]'))) return;
    const pos = practice.getBoundingClientRect();
    if (pos.bottom <= 0 || pos.top >= innerHeight) return;
    event.preventDefault();
    if (pressedKey || event.repeat) return;
    pressedKey = true;
    press(event);
  });
  document.addEventListener('keyup', event => {
    if (event.code === 'Space' || event.code === 'Enter') pressedKey = false;
  });
  practice.addEventListener('pointerdown', event => {
    if (event.button === 0 && event.isPrimary) press(event);
  });
  practice.addEventListener('click', event => {
    if (event.detail === 0) press(event);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetPractice(); });
  window.addEventListener('pagehide', resetPractice);
  window.addEventListener('blur', () => { pressedKey = false; });
})();
