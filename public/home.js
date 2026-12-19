(() => {
  const byId = id => document.getElementById(id);
  const code = byId('code');
  const nick = byId('nick');
  const join = byId('btn-join');
  const create = byId('btn-create');
  let socket;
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
  if (location.hash === '#host') byId('host-entry').open = true;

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
  });
  nick.addEventListener('input', () => fieldError(nick, ''));
  function request(event, payload) {
    return new Promise((resolve, reject) => {
      checkStorage();
      if (!socket && typeof window.io === 'function') socket = window.io();
      if (!socket) {
        reject(new Error('接続を確認して、もう一度お試しください。'));
        return;
      }
      let connectionTimer;
      function send() {
        clearTimeout(connectionTimer);
        socket.timeout(7000).emit(event, payload, (timeout, result) => {
          if (timeout || !result) reject(new Error('応答がありません。通信状況を確認してもう一度お試しください。'));
          else resolve(result);
        });
      }
      if (socket.connected) {
        send();
        return;
      }
      socket.once('connect', send);
      connectionTimer = setTimeout(() => {
        socket.off('connect', send);
        reject(new Error('接続できませんでした。通信状況を確認してもう一度お試しください。'));
      }, 15000);
    });
  }

  function setPending(action) {
    join.disabled = create.disabled = Boolean(action);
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
      if (!result.ok) {
        setPending(null);
        fieldError(code, errors[result.error] || '部屋を確認できませんでした。');
        return;
      }
      sessionStorage.setItem('playerRoom', room);
      sessionStorage.setItem('playerNick', nickname);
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
    if (event.persisted) setPending(null);
    formatCode();
  });

  let release;
  const practice = byId('practice-buzz');
  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
        event.target.closest('a,button,summary,input,textarea,select,[contenteditable]')) return;
    const position = practice.getBoundingClientRect();
    if (position.bottom < 0 || position.top >= innerHeight) return;
    event.preventDefault();
    if (!event.repeat) practice.click();
  });
  practice.addEventListener('click', () => {
    const deck = document.querySelector('.practice');
    deck.classList.add('is-pressed');
    byId('practice-feedback').textContent = '早押し成功！　本番は自分の番で回答します。';
    clearTimeout(release);
    release = setTimeout(() => deck.classList.remove('is-pressed'), 240);
  });
})();
