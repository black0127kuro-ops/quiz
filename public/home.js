(() => {
  const byId = id => document.getElementById(id);
  const code = byId('code');
  const nick = byId('nick');
  const join = byId('btn-join');
  const create = byId('btn-create');
  const socket = typeof window.io === 'function' ? window.io() : null;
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
  code.value = normalizeCode(params.get('code') || sessionStorage.getItem('playerRoom') || '');
  nick.value = sessionStorage.getItem('playerNick') || '';
  byId('join-notice').textContent = sessionStorage.getItem('joinError') || '';
  sessionStorage.removeItem('joinError');
  if (location.hash === '#host') byId('host-entry').open = true;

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
  }
  code.addEventListener('compositionend', formatCode);
  code.addEventListener('input', event => {
    if (!event.isComposing) formatCode();
    fieldError(code, '');
  });
  nick.addEventListener('input', () => fieldError(nick, ''));
  function request(event, payload) {
    return new Promise((resolve, reject) => {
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

  byId('join-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (join.disabled) return;
    formatCode();
    const room = code.value;
    const nickname = nick.value.trim();
    byId('join-notice').textContent = '';
    if (!/^\d{4}$/.test(room)) return fieldError(code, '部屋番号を数字4桁で入力してください。');
    if (!nickname) return fieldError(nick, 'クイズで使う名前を入力してください。');
    join.disabled = true;
    join.firstElementChild.textContent = '部屋を確認中…';
    try {
      const result = await request('checkRoom', {
        code: room, playerToken: sessionStorage.getItem('playerToken:' + room)
      });
      if (!result.ok) {
        fieldError(code, errors[result.error] || '部屋を確認できませんでした。');
        return;
      }
      sessionStorage.setItem('playerRoom', room);
      sessionStorage.setItem('playerNick', nickname);
      location.assign('/player?code=' + encodeURIComponent(room));
    } catch (error) {
      byId('join-notice').textContent = error.message;
    } finally {
      join.disabled = false;
      join.firstElementChild.textContent = '参加する';
    }
  });

  byId('host-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (create.disabled || !byId('agree-terms').checked) return;
    create.disabled = true;
    create.textContent = '準備中…';
    byId('create-notice').textContent = '';
    try {
      const result = await request('createRoom', {});
      if (!result.ok || !result.hostToken) throw new Error(errors[result.error] || '部屋を作成できませんでした。');
      sessionStorage.setItem('hostRoomCode', result.code);
      sessionStorage.setItem('hostToken:' + result.code, result.hostToken);
      location.assign('/host?code=' + encodeURIComponent(result.code));
    } catch (error) {
      byId('create-notice').textContent = error.message;
      create.disabled = false;
      create.textContent = '部屋をつくる';
    }
  });
  // A cached page can be restored after the host navigates back.
  window.addEventListener('pageshow', () => {
    create.disabled = false;
    create.textContent = '部屋をつくる';
  });

  let release;
  byId('practice-buzz').addEventListener('click', () => {
    const deck = document.querySelector('.practice');
    deck.classList.add('is-pressed');
    byId('practice-feedback').textContent = '押せました。本番では声に出して答えます。';
    clearTimeout(release);
    release = setTimeout(() => deck.classList.remove('is-pressed'), 240);
  });
})();
