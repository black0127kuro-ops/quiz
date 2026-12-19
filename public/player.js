/* eslint-disable no-undef */
(function () {
  const params = new URLSearchParams(location.search);
  let code = (params.get('code') || '').normalize('NFKC').replace(/\s/g, '');
  let nick;
  try {
    code ||= sessionStorage.getItem('playerRoom') || '';
    nick = (params.get('nick') || sessionStorage.getItem('playerNick') || '').trim();
  } catch {}
  if (!/^\d{4}$/.test(code) || !nick) {
    location.replace(/^\d{4}$/.test(code) ? '/?code=' + encodeURIComponent(code) : '/');
    return;
  }

  if (typeof io !== 'function' || !window.QuizAnswerFormats || !window.QuizAnswerBoard ||
      !window.QuizTeams || !window.QuizTeamSeat) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn ghost';
    retry.textContent = '再読み込み';
    retry.onclick = () => location.reload();
    document.getElementById('connection').replaceChildren('回答席を読み込めませんでした。通信状況を確認してください。', retry);
    document.getElementById('btn-home').textContent = '入口に戻る';
    document.getElementById('btn-home').onclick = () => location.replace('/?code=' + code);
    return;
  }
  const options = { transports: ['polling', 'websocket'], reconnection: true };
  const sync = window.QuizRoomSync;
  const socket = io(sync ? sync.options(options) : options);
  const onState = sync ? handler => sync.listen(socket, handler) : handler => socket.on('state', handler);
  window.addEventListener('pagehide', () => {
    try {
      if (sessionStorage.getItem(tokenKey)) sessionStorage.setItem('playerReturnUntil:' + code, String(Date.now() + 60000));
    } catch {}
    socket.disconnect();
  });
  window.addEventListener('pageshow', e => { if (e.persisted) socket.connect(); });
  document.getElementById('room-code').textContent = code;
  document.getElementById('me-nick').textContent = nick;

  const tokenKey = 'playerToken:' + code;
  const draftKey = 'answerDraft:' + code;
  // Keep a working copy through a drop even if the tab is out of storage.
  let seatToken, savedDraft;
  try {
    seatToken = sessionStorage.getItem(tokenKey);
    savedDraft = JSON.parse(sessionStorage.getItem(draftKey));
  } catch { /* The current connection still works without saved data. */ }
  // Reuse this nonce only while waiting for the first seat acknowledgement.
  const joinNonce = !seatToken && Array.from(crypto.getRandomValues(new Uint8Array(32)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  function saveDraft(turn, value) {
    if (!turn && !savedDraft) return;
    savedDraft = turn ? { turn, value } : null;
    try {
      if (turn) sessionStorage.setItem(draftKey, JSON.stringify(savedDraft));
      else sessionStorage.removeItem(draftKey);
    } catch { /* A full store must not interrupt an answer. */ }
  }
  function restoreDraft(turn) {
    if (savedDraft?.turn === turn) return savedDraft.value;
  }
  function forgetSeat() {
    seatToken = null;
    try {
      sessionStorage.removeItem(tokenKey);
      sessionStorage.removeItem('playerReturnUntil:' + code);
    } catch { /* Storage can be unavailable on the way out as well. */ }
  }
  // If an optional illustration or effect fails to load, keep the controls usable.
  const itemMotion = window.QuizItemArt && window.QuizItemMotion;
  const noMotion = { clear() {}, setEnabled() {}, play() {} };
  const motion = itemMotion?.mount(document.querySelector('.button-column [data-item-motion]')) || noMotion;
  const handMount = document.querySelector('[data-item-motion="hand"]');
  const handMotion = itemMotion?.mount(handMount) || noMotion;
  let handItemId = null;
  function clearMotion() {
    motion.clear();
    handMotion.clear();
  }
  const connection = document.getElementById('connection');
  let joined = false;
  let restoringText = false;
  let recoveringSeat = false;
  const portrait = document.getElementById('seat-avatar');
  let entryAvatar;
  try {
    const choice = JSON.parse(sessionStorage.getItem('entryAvatar'));
    if (choice?.room === code && (choice.avatar === '' || window.QuizAvatarArt?.valid(choice.avatar))) entryAvatar = choice;
    sessionStorage.removeItem('entryAvatar');
  } catch { /* An unreadable preference should never block a seat. */ }
  const maker = window.QuizAvatar && window.QuizAvatarArt && window.QuizAvatarMaker?.mount({
    trigger: portrait, nickname: () => document.getElementById('me-nick').textContent,
    value: entryAvatar?.avatar, save: updateAvatar
  });
  portrait.hidden = !maker;
  function updateAvatar(avatar) {
    return new Promise((resolve, reject) => {
      if (!joined || !socket.connected) return reject(new Error('接続が戻ったらもう一度お試しください。'));
      socket.timeout(5000).emit('setAvatar', { avatar }, (error, res) => {
        if (!error && res?.ok && res.avatar === avatar) return resolve();
        reject(new Error(res?.error === 'rate_limited'
          ? '変更が続いています。少し待ってからもう一度お試しください。'
          : 'アバターの変更を確認できませんでした。もう一度お試しください。'));
      });
    });
  }
  function allowAvatar(state) {
    portrait.disabled = !joined || Boolean(state?.questionActive && !state.questionSettled && !state.results);
    if (portrait.disabled) maker?.pause();
  }
  function backToEntry(message) {
    saveDraft(null);
    clearMotion();
    joined = false;
    try {
      sessionStorage.setItem('joinError', message);
      sessionStorage.setItem('playerRoom', code);
      sessionStorage.setItem('playerNick', nick);
    } catch { /* Navigation must still work. */ }
    socket.disconnect();
    location.replace('/');
  }
  const joinErrors = {
    room_full: '部屋が満員です。司会にお知らせください。',
    room_not_found: 'その部屋は見つかりません。番号を確認してください。',
    invalid_player_token: '前回の参加情報の期限が切れました。もう一度参加してください。',
    rate_limited: '少し時間を置いて、もう一度参加してください。'
  };
  function joinSeat() {
    const request = { code, nickname: nick, avatar: maker?.value || '' };
    if (seatToken) request.playerToken = seatToken;
    else request.joinNonce = joinNonce;
    const connectionId = socket.id;
    socket.timeout(10000).emit('joinRoom', request, (error, res) => {
      if (!socket.connected || socket.id !== connectionId || joined) return;
      if (error) {
        connection.textContent = '入室の確認に時間がかかっています。もう一度確認しています。';
        joinSeat();
        return;
      }
      if (!res || !res.ok) {
        if (['invalid_player_token', 'room_not_found'].includes(res?.error)) forgetSeat();
        backToEntry(joinErrors[res?.error] || '部屋に入れませんでした。もう一度参加してください。');
        return;
      }
      seatToken = res.playerToken;
      try {
        sessionStorage.setItem(tokenKey, seatToken);
        sessionStorage.setItem('playerRoom', code);
        sessionStorage.setItem('playerNick', res.nickname || nick);
      } catch { /* Keep using the in-memory token on automatic reconnect. */ }
      document.getElementById('me-nick').textContent = res.nickname || nick;
      recoveringSeat = Boolean(myPlayerId);
      myPlayerId = res.playerId;
      resetText();
      myItemEffects = res.itemEffects || {};
      restoringText = Boolean(res.itemEffects);
      applyItemVisuals();
      joined = true;
      maker?.sync(res.avatar);
      allowAvatar(lastState);
      // A return link restores the seat. Only an explicit edit at the entrance overrides it.
      if (request.playerToken && entryAvatar?.edited && entryAvatar.avatar !== res.avatar) {
        const selected = entryAvatar.avatar;
        updateAvatar(selected).then(() => maker?.sync(selected)).catch(err => {
          if (joined) {
            connection.hidden = false;
            connection.textContent = err.message;
          }
        });
      }
      entryAvatar = null;
      connection.hidden = true;
      submittedTurn = null;
    });
  }
  socket.on('connect', joinSeat);
  function showConnection(text) {
    clearMotion();
    joined = false;
    allowAvatar(lastState);
    connection.textContent = text;
    connection.hidden = false;
    hideAnswerBanner();
    hideAutoBanner();
    resetBuzzRequest();
    itemRequestPending = false;
    renderItemsGrid();
    updateBuzzButton(lastState);
  }
  socket.on('disconnect', () => showConnection('通信が途切れました。元の席に再接続しています。'));
  socket.on('connect_error', () => showConnection('サーバーに接続できません。自動で再接続します。'));
  socket.on('sessionReplaced', () => {
    forgetSeat();
    backToEntry('別のタブで回答席が開かれました。そちらに戻ってください。');
  });
  const leaveDialog = document.getElementById('leave-dialog');
  document.getElementById('btn-home').addEventListener('click', () => {
    leaveDialog.querySelector('p').textContent = joined ? '退室すると、この部屋での参加が終了します。' : '通信が切れています。入口に戻っても、再接続できる間は席が残ります。';
    document.getElementById('leave').textContent = joined ? '退室する' : '入口に戻る';
    leaveDialog.dataset.action = joined ? 'leave' : 'back';
    leaveDialog.showModal();
  });
  document.getElementById('stay').addEventListener('click', () => leaveDialog.close());
  document.getElementById('leave').addEventListener('click', () => {
    document.getElementById('leave').disabled = true;
    if (!joined || leaveDialog.dataset.action === 'back') {
      document.getElementById('leave').disabled = false;
      leaveDialog.close();
      socket.disconnect();
      location.replace('/?code=' + code);
      return;
    }
    socket.timeout(4000).emit('leaveRoom', { code }, (err, res) => {
      if (err || !res?.ok) {
        document.getElementById('leave').disabled = false;
        leaveDialog.close();
        connection.hidden = false;
        connection.textContent = '退室を確認できません。通信が戻ったら、もう一度お試しください。';
        return;
      }
      forgetSeat();
      try {
        sessionStorage.removeItem('playerRoom');
        sessionStorage.removeItem('playerNick');
      } catch { /* Still leave when storage is unavailable. */ }
      saveDraft(null);
      location.replace('/');
    });
  });

  // 押ボタンの左右配置トグル（localStorage に永続化）
  const buzzRow = document.getElementById('buzz-row');
  const SIDE_KEY = 'quiz-buzzer-buzz-side';
  function readPreference(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function savePreference(key, value) {
    try { localStorage.setItem(key, value); } catch { /* Use the current tab's selection. */ }
  }
  const sideButton = document.getElementById('btn-toggle-side');
  function setButtonSide(side) {
    buzzRow.classList.toggle('left', side === 'left');
    sideButton.setAttribute('aria-pressed', String(side === 'left'));
  }
  setButtonSide(readPreference(SIDE_KEY));
  sideButton.addEventListener('click', () => {
    const side = buzzRow.classList.contains('left') ? 'right' : 'left';
    savePreference(SIDE_KEY, side);
    setButtonSide(side);
  });

  // 押ボタンデザイン切替（localStorage に永続化）
  const BUZZ_SKINS = window.QuizBuzzerArt?.skins || [];
  const bindPress = window.bindBuzzerPress || (() => () => {});
  const SKIN_KEY = 'quiz-buzzer-skin';
  const skinBar = document.getElementById('buzz-skin-bar');
  const buzzBtnEarly = document.getElementById('buzz');

  function applyBuzzSkin(skinId) {
    const skin = BUZZ_SKINS.find(s => s.id === skinId) || BUZZ_SKINS[0];
    buzzBtnEarly.className = 'buzz buzz--' + skin.id;
    buzzBtnEarly.replaceChildren(QuizBuzzerArt.create(skin.id));
    buzzBtnEarly.setAttribute('aria-label', skin.id === 'default' ? '早押し' : '早押し（' + skin.label + '）');
    document.getElementById('current-skin').replaceChildren(QuizBuzzerArt.create(skin.id), skin.label);
    savePreference(SKIN_KEY, skin.id);
    skinBar.querySelectorAll('.skin-pick').forEach(btn => {
      const selected = btn.dataset.skin === skin.id;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
  }

  BUZZ_SKINS.forEach(skin => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'skin-pick skin-pick--' + skin.id;
    btn.setAttribute('data-skin', skin.id);
    btn.title = skin.label;
    btn.setAttribute('aria-label', skin.label);
    btn.append(QuizBuzzerArt.create(skin.id), skin.label);
    const tap = bindPress(btn);
    btn.addEventListener('click', event => { tap(event); applyBuzzSkin(skin.id); });
    skinBar.appendChild(btn);
  });
  const savedSkin = readPreference(SKIN_KEY);
  if (BUZZ_SKINS.length) applyBuzzSkin(savedSkin);
  else {
    buzzBtnEarly.className = 'btn full';
    buzzBtnEarly.textContent = '早押し';
    document.getElementById('button-settings').hidden = true;
  }

  // -------------------- お助けアイテム --------------------
  const itemsPanel = document.getElementById('items-panel');
  const itemFeedPanel = document.getElementById('item-feed-panel');
  const itemsGrid = document.getElementById('items-grid');
  const itemQueueHint = document.getElementById('item-queue-hint');
  const itemFeedList = document.getElementById('item-feed-list');
  const textWrap = document.querySelector('.text-wrap');
  let itemInventory = { enabled: false, enabledIds: [], held: {}, uses: {}, queued: null, shieldStacks: 0 };
  let itemRequestPending = false;
  let myItemEffects = { delayMs: 0, flip: false, mirror: false, flash: false, slow2x: false, fullText: '', answerMs: 10000 };
  let revealGateOpenAt = 0;
  let flashTimer = null;

  function appendItemFeed(msg) {
    if (window.QuizItemLog && window.QuizItemArt) QuizItemLog.append(itemFeedList, msg);
    else {
      const line = document.createElement('p');
      line.textContent = msg.text;
      itemFeedList.replaceChildren(line);
    }
    itemFeedPanel.hidden = false;
  }
  function applyItemVisuals() {
    if (textWrap) {
      textWrap.classList.toggle('item-flip', !!myItemEffects.flip);
      textWrap.classList.toggle('item-mirror', !!myItemEffects.mirror);
    }
    const st = document.getElementById('stage');
    if (st) st.classList.toggle('item-slow', !!myItemEffects.slow2x);
  }
  function getRevealIntervalMs() {
    const base = (lastState && lastState.revealSpeed) || 150;
    return myItemEffects.slow2x ? Math.max(20, base * 2) : Math.max(20, base);
  }
  function onTitleRevealReady() {
    if (lastState) updateBuzzButton(lastState);
    const startText = () => {
      revealGateOpenAt = performance.now() + (myItemEffects.delayMs || 0);
      showAvailableText();
    };
    if (myItemEffects.flash && myItemEffects.fullText) {
      typedEl.textContent = myItemEffects.fullText;
      flashTimer = setTimeout(() => {
        typedEl.textContent = '';
        startText();
      }, 1000);
    } else startText();
  }
  function itemsFeatureOn() {
    const held = itemInventory.held || {};
    const hasHeld = Object.values(held).some(n => (n || 0) > 0);
    return !!(itemInventory.enabled || (lastState && lastState.itemsEnabled) || hasHeld);
  }
  function updateItemsPanelsVisibility() {
    const on = itemsFeatureOn();
    if (itemsPanel) itemsPanel.style.display = on ? '' : 'none';
    if (itemFeedPanel) itemFeedPanel.hidden = !itemFeedList.childElementCount;
  }
  let itemGridKey;
  function renderItemsGrid() {
    const items = window.ITEM_CATALOG;
    if (!itemsGrid || !items) return;
    updateItemsPanelsVisibility();
    if (!itemsFeatureOn()) return;
    const windowOpen = joined && socket.connected && lastState?.itemWindowOpen === true;
    // Another seat's update should not replace a button during a tap or
    // restart the animation in the player's hand.
    const key = JSON.stringify([itemInventory, windowOpen, lastState?.itemsEnabled, itemRequestPending,
      Boolean(QuizTeamSeat.current), handItemId]);
    if (key === itemGridKey) return;
    itemGridKey = key;
    const rows = [];
    let handIndex = 0;
    for (const item of items) {
      if (QuizTeamSeat.current && item.individualOnly) continue;
      if (item.id === handItemId) handIndex = rows.length;
      const count = itemInventory.held[item.id] || 0;
      if (!count) continue;
      const used = itemInventory.uses[item.id] || 0;
      const limit = item.once ? 1 : item.maxUses;
      const enabled = itemInventory.enabledIds.includes(item.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item-btn';
      btn.disabled = !windowOpen || !lastState?.itemsEnabled || !itemInventory.enabled || !enabled ||
        itemRequestPending || used >= limit || Boolean(itemInventory.queued && !item.instant);
      const desc = QuizTeamSeat.current ? item.desc.replace('ほかの人', '相手チーム') : item.desc;
      btn.innerHTML = `<span class="item-btn-head">
        <span class="name">${escapeHtml(item.name)}</span><span class="uses">手持ち ${count}</span></span>
        <span class="item-desc">${escapeHtml(desc)}</span>
        <span class="item-desc">この試合の使用回数　${used}／${limit}${enabled ? '' : ' · この種類はオフです'}</span>`;
      if (window.QuizItemArt) btn.querySelector('.item-btn-head').prepend(QuizItemArt.icon(item.id));
      btn.addEventListener('click', () => {
        if (btn.disabled || itemRequestPending || !socket.connected) return;
        itemRequestPending = true;
        renderItemsGrid();
        socket.emit('useItem', { itemId: item.id });
      });
      rows.push(btn);
    }
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'items-empty-hint';
      empty.textContent = '手持ちのアイテムはありません。';
      rows.push(empty);
    }
    rows.splice(handIndex, 0, handMount);
    itemsGrid.replaceChildren(...rows);
    const hints = [];
    const queued = items.find(item => item.id === itemInventory.queued);
    if (queued) hints.push(`次の問題に「${queued.name}」を予約中。`);
    if (itemInventory.shieldStacks) hints.push(`シールド残り${itemInventory.shieldStacks}枚。`);
    if (Object.keys(itemInventory.held).length) {
      if (!lastState?.itemsEnabled) hints.push('アイテムの使用はオフです。');
      else if (!windowOpen) hints.push('問題が終わると使えます。');
    }
    itemQueueHint.textContent = hints.join(' ');
  }

  // -------------------- DOM --------------------
  const stage = document.getElementById('stage');
  const typedEl = document.getElementById('typed');
  const questionScroll = document.getElementById('question-scroll') || typedEl.parentElement;
  const caretEl = document.getElementById('caret');
  const phaseLabel = document.getElementById('phase-label');
  const qIndexEl = document.getElementById('q-index');
  const buzzBtn = document.getElementById('buzz');
  const rankingList = document.getElementById('ranking-list');
  const scoreList = document.getElementById('score-list');
  const scoreboardEl = document.getElementById('scoreboard');
  const meScoreWrap = document.querySelector('.me-score-wrap');
  const answerBanner = document.getElementById('answer-banner');
  const whoEl = document.getElementById('who');
  const countEl = document.getElementById('count');
  const autoBanner = document.getElementById('auto-banner');
  const autoCountEl = document.getElementById('auto-count');
  const judgement = document.getElementById('judge-note');
  const boardWait = document.getElementById('board-wait');
  const lobby = document.getElementById('lobby-members');
  const lobbyList = document.getElementById('lobby-list');
  const lobbyNotice = document.getElementById('lobby-note');
  const lobbyProgress = document.getElementById('lobby-progress');
  const buzzStatus = document.getElementById('buzz-status');
  const buzzInstruction = document.getElementById('buzz-instruction');
  const answerBoard = window.QuizAnswerBoard.mount(document.getElementById('answer-board'), submitAnswer, saveDraft);
  const resultsDialog = document.getElementById('results-backdrop');
  let sentBuzz = false;
  let resultsShown = false;
  const meScore = document.getElementById('me-score');

  let myPlayerId = null;
  let lastState = null;
  let boardTurn = null;
  let submittedTurn = null;
  let serverClockOffset = 0;
  function roomTime() {
    return performance.now() + serverClockOffset;
  }
  let answerInterval = null;
  let autoInterval = null;
  let titleActive = false;
  let availableText = '';
  let lastDrawAt = 0;
  let drawTimer;
  function visiblePrefix(length) {
    // The paced item effects must not expose half a surrogate pair.
    if (length < availableText.length && /[\uD800-\uDBFF]/.test(availableText[length - 1])) length++;
    return availableText.slice(0, length);
  }
  function resetText() {
    clearTimeout(drawTimer);
    clearTimeout(flashTimer);
    clearTimeout(titleTimer1);
    clearTimeout(titleTimer2);
    titleOverlay.classList.remove('show','fading');
    titleActive = false;
    availableText = '';
    lastDrawAt = 0;
    revealGateOpenAt = 0;
    typedEl.textContent = '';
  }
  function showAvailableText() {
    clearTimeout(drawTimer);
    if (titleActive || revealGateOpenAt === Infinity) return;
    const paced = myItemEffects.slow2x || myItemEffects.delayMs || myItemEffects.flash;
    const due = Math.max(revealGateOpenAt, paced ? lastDrawAt + getRevealIntervalMs() : 0);
    const delay = due - performance.now();
    if (delay > 0) {
      drawTimer = setTimeout(showAvailableText, delay);
      return;
    }
    if (typedEl.textContent === availableText) return;
    const length = paced ? Math.min(availableText.length, typedEl.textContent.length + 1) : availableText.length;
    const following = questionScroll.scrollTop + questionScroll.clientHeight >= questionScroll.scrollHeight - 2;
    typedEl.textContent = visiblePrefix(length);
    if (length) boardWait.hidden = true;
    if (following && questionScroll.scrollHeight > questionScroll.clientHeight) {
      questionScroll.scrollTop = questionScroll.scrollHeight;
    }
    lastDrawAt = performance.now();
    if (typedEl.textContent.length < availableText.length) drawTimer = setTimeout(showAvailableText, getRevealIntervalMs());
  }
  let buzzRetryTimer;
  function resetBuzzRequest() {
    clearTimeout(buzzRetryTimer);
    sentBuzz = false;
  }
  let keyboardBuzz = false;
  let keyboardMode = false;
  document.addEventListener('pointerdown', () => { keyboardMode = false; }, { passive: true });
  const pressBuzz = bindPress(buzzBtn);
  function submitBuzz(event) {
    if (!joined || !socket.connected || buzzBtn.disabled || sentBuzz) return;
    sentBuzz = true;
    keyboardBuzz = event.type !== 'pointerdown';
    // The server ranks by arrival. Send before laying out the controls.
    socket.emit('buzz', { qNumber: lastState.qNumber, questionStartedAt: lastState.questionStartedAt });
    pressBuzz(event);
    updateBuzzButton(lastState);
    clearTimeout(buzzRetryTimer);
    buzzRetryTimer = setTimeout(() => {
      sentBuzz = false;
      updateBuzzButton(lastState);
    }, 3500);
  }
  buzzBtn.addEventListener('pointerdown', (event) => {
    if (event.isPrimary && event.button === 0) submitBuzz(event);
  });
  // タッチ中に回答欄へ切り替わっても、指を離した位置の選択肢へクリックを送らない。
  buzzBtn.addEventListener('touchend', (event) => {
    if (event.cancelable) event.preventDefault();
  }, { passive: false });
  buzzBtn.addEventListener('click', event => {
    if (event.detail === 0) submitBuzz(event);
  });
  document.addEventListener('keydown', (event) => {
    keyboardMode = true;
    if (event.defaultPrevented || event.isComposing || event.code !== 'Space' || event.repeat ||
        event.ctrlKey || event.metaKey || event.altKey || resultsDialog.open || leaveDialog.open || maker?.active) return;
    if (event.target !== buzzBtn && event.target.closest?.('button, a, input, textarea, select, summary, [contenteditable]')) return;
    if (buzzBtn.disabled) return;
    event.preventDefault();
    submitBuzz(event);
  });

  // リアクション送信
  let nextReactionAt = 0;
  document.getElementById('reaction-bar').addEventListener('click', (e) => {
    const t = e.target.closest('.reaction-btn');
    if (!t) return;
    const emoji = t.getAttribute('data-emoji');
    const now = performance.now();
    if (!emoji || !joined || !socket.connected || now < nextReactionAt) return;
    nextReactionAt = now + 350;
    socket.volatile.emit('reaction', { emoji });
  });

  // -------------------- Socket events --------------------
  function renderLobby(state, previous) {
    const waiting = !state.questionActive && !state.results;
    lobby.hidden = lobbyNotice.hidden = lobbyProgress.hidden = !waiting;
    if (!waiting) return;
    const connected = state.players.filter(player => player.connected);
    const squad = QuizTeamSeat.current;
    const players = squad ? squad.members : state.players;
    boardWait.textContent = !squad ? connected.length + '人が参加中' :
      squad.racing ? '一斉回答' : squad.random ? '代表を抽選' : squad.relay ? '順番に早押し' : '全員で早押し';
    lobbyProgress.textContent = state.qNumber ? '第' + state.qNumber + '問まで終了' :
      state.questionsCount ? '出題リスト　' + state.questionsCount + '問' : 'クイズの準備中';
    const alreadyWaiting = previous && !previous.questionActive && !previous.results && previous.teamRule === state.teamRule;
    const prior = new Map(alreadyWaiting ? previous.players.map(player => [player.id, player.connected]) : []);
    const arrival = alreadyWaiting && connected.find(player => !prior.get(player.id) && player.id !== myPlayerId);
    if (squad) {
      const teams = state.teams.length;
      lobbyNotice.textContent = teams + 'チーム・' + connected.length + '人が参加中';
    } else if (arrival) {
      const arrivals = connected.filter(p => !prior.get(p.id) && p.id !== myPlayerId);
      lobbyNotice.textContent = arrivals.length > 1 ? arrivals.length + '人が入室しました。'
        : arrival.nickname + (prior.has(arrival.id) ? 'さんが戻りました。' : 'さんが参加しました。');
    } else if (!alreadyWaiting || prior.size !== state.players.length || state.players.some(p => p.connected !== prior.get(p.id))) {
      lobbyNotice.textContent = state.qNumber ? '次の出題をお待ちください。' : '答えがわかったら早押し！';
    }
    const oldRows = new Map(Array.from(lobbyList.children, node => [node.dataset.id, node]));
    for (const [index, player] of players.entries()) {
      let row = oldRows.get(player.id);
      if (!row) {
        row = document.createElement('li');
        row.dataset.id = player.id;
        const label = document.createElement('span');
        label.textContent = player.nickname;
        const tag = document.createElement('small');
        row.append(document.createElement('span'), label, tag);
      }
      if (row.dataset.avatar !== (player.avatar || '')) {
        row.dataset.avatar = player.avatar || '';
        if (window.QuizAvatar) {
          const avatar = QuizAvatar.badge(player);
          if (!player.avatar) avatar.classList.add('member-initial');
          row.firstElementChild.replaceWith(avatar);
        }
      }
      if (lobbyList.children[index] !== row) lobbyList.insertBefore(row, lobbyList.children[index] || null);
      oldRows.delete(player.id);
      row.classList.toggle('offline', !player.connected);
      row.classList.toggle('self', player.id === myPlayerId);
      const tag = row.lastElementChild;
      const representative = squad?.relay && player.id === squad.rep?.id;
      const tags = [player.id === myPlayerId && 'あなた', representative && '代表'].filter(Boolean);
      tag.textContent = player.connected ? tags.join('・') : '再接続待ち';
      row.classList.toggle('representative', Boolean(representative));
      tag.hidden = !tag.textContent;
    }
    for (const row of oldRows.values()) row.remove();
  }
  onState((state) => {
    const previous = lastState;
    if ((lastState?.answeringId === myPlayerId && state.answeringId !== myPlayerId) ||
        (previous?.race && (state.questionSettled || state.qNumber !== previous.qNumber ||
         !state.race || state.race.submittedIds.includes(myPlayerId)))) saveDraft(null);
    lastState = state;
    allowAvatar(state);
    if (state.results && !resultsShown) maker?.pause();
    const motionEnabled = state.itemsEnabled && state.hostConnected !== false && !state.results;
    motion.setEnabled(motionEnabled);
    handMotion.setEnabled(motionEnabled);
    const measuredOffset = (state.serverNow ?? Date.now()) - performance.now();
    // A delayed update must not add seconds back to a running countdown.
    serverClockOffset = previous && !recoveringSeat ? Math.max(serverClockOffset, measuredOffset) : measuredOffset;
    itemInventory.enabled = state.itemsEnabled === true;
    connection.hidden = joined && state.hostConnected !== false;
    if (joined && !state.hostConnected) connection.textContent = state.race && answeringContinues(state)
      ? '司会が再接続中です。一斉回答は続いています。'
      : answeringContinues(state) ? '司会が再接続中です。回答時間は続いています。'
      : '司会の再接続を待っています。';

    if (state.questionSettled && state.questionActive) {
      clearTimeout(flashTimer);
      myItemEffects = {};
      applyItemVisuals();
      restoringText = false;
      revealGateOpenAt = 0;
    }
    availableText = state.questionVisible || '';
    if (restoringText && state.questionStartedAt) {
      const interval = getRevealIntervalMs();
      const gateOnServer = state.questionStartedAt + (myItemEffects.delayMs || 0);
      revealGateOpenAt = gateOnServer - serverClockOffset;
      const elapsed = Math.max(0, roomTime() - gateOnServer);
      typedEl.textContent = visiblePrefix(Math.floor(elapsed / interval));
      lastDrawAt = performance.now() - (elapsed % interval);
      restoringText = false;
    } else if (restoringText) revealGateOpenAt = Infinity;
    showAvailableText();

    const pausedText = !state.revealing && state.questionActive && !state.questionSettled &&
      state.revealIndex > 0 && state.revealIndex < state.questionLength;
    caretEl.style.display = state.revealing || pausedText ? 'inline-block' : 'none';
    stage.classList.toggle('paused', pausedText);

    QuizTeamSeat.update(state, previous, myPlayerId);
    renderRanking(state);
    if (state.showScoreToPlayers) renderScoreboard(state);
    else { scoreList.replaceChildren(); scoreList.scoreSignature = null; }
    if (state.hostConnected || answeringContinues(state)) {
      updateAnswerBanner(state);
      updateAutoBanner(state);
    } else {
      hideAnswerBanner();
      hideAutoBanner();
    }
    updateBuzzButton(state);
    if (recoveringSeat) {
      recoveringSeat = false;
      answerBoard.retryImage?.();
    }

    stage.classList.toggle('live-question', !!state.questionActive);
    qIndexEl.textContent = state.questionActive ? `第${state.qNumber}問` : '問題';
    const earlyBuzz = !state.race && state.buzzes.length && !state.revealIndex && !state.revealing;
    boardWait.hidden = Boolean(typedEl.textContent) || (state.questionActive && !earlyBuzz);
    renderLobby(state, previous);
    if (state.results && !state.questionActive) boardWait.textContent = '結果発表';
    else if (earlyBuzz) boardWait.textContent = '問題文が出る前に早押しがありました。';
    document.body.dataset.phase = state.results ? 'results' : !state.questionActive ? 'lobby' :
      state.questionSettled ? 'settled' : state.answeringId === myPlayerId || (state.race && boardTurn) ? 'mine' :
      state.answeringId ? 'answering' : 'reading';
    document.body.classList.toggle('first-lobby', !state.questionActive && !state.results && !state.qNumber);
    if (state.results) phaseLabel.textContent = '結果発表';
    else if (state.questionSettled) phaseLabel.textContent = '受付終了';
    else if (state.race) phaseLabel.textContent = '一斉回答';
    else if (state.answeringId) phaseLabel.textContent = '回答中';
    else if (state.buzzOpen) phaseLabel.textContent = buzzPhase();
    else if (state.questionActive) phaseLabel.textContent = (state.usedTeamIds?.length || state.buzzes.length) >= 5 ? '受付終了' : '出題中';
    else phaseLabel.textContent = '待機中';
    renderJudgement(state.race ? null : state.lastJudgement);
    if (state.explanation) showExplanation(state.explanation);
    else hideExplanationBanner();
    if (Array.isArray(state.results)) showResults(state.results);
    else closeResults();

    // 主催者がスコア表示を OFF にしている場合は隠す
    const showScore = state.showScoreToPlayers === true;
    if (scoreboardEl) scoreboardEl.hidden = !showScore;
    if (meScoreWrap)  meScoreWrap.hidden = !showScore;

    const me = state.players.find(p => p.id === myPlayerId);
    if (me) meScore.textContent = me.score || 0;
    if (me && maker && maker.value !== (me.avatar || '')) maker.sync(me.avatar);

    renderItemsGrid();
  });

  socket.on('itemInventory', (inv) => {
    if (!inv) return;
    itemRequestPending = false;
    itemInventory = {
      enabled: inv.enabled === true,
      enabledIds: inv.enabledIds || [],
      held: inv.held || {},
      uses: inv.uses || {},
      queued: inv.queued || null,
      shieldStacks: inv.shieldStacks || 0
    };
    renderItemsGrid();
  });
  const itemMessage = document.getElementById('item-message');
  socket.on('itemAnimation', event => {
    handMotion.clear();
    motion.play({ ...event, viewerId: myPlayerId,
      amount: event.itemId === 'bonusQ' && lastState?.showScoreToPlayers ? lastState.qNumber : event.amount });
  });
  socket.on('itemGranted', (data) => {
    itemMessage.classList.remove('seat-sr');
    if (data?.itemName) itemMessage.textContent = `「${data.itemName}」を受け取りました。`;
  });
  socket.on('itemUseResult', (res) => {
    if (!res) return;
    if (res.ok) {
      motion.clear();
      handItemId = res.itemId;
      renderItemsGrid();
      handMotion.play({ itemId: res.itemId, phase: 'use' });
      itemMessage.classList.toggle('seat-sr', Boolean(itemMotion));
      itemMessage.textContent = res.message || 'アイテムを使いました。';
      return;
    }
    itemRequestPending = false;
    itemMessage.classList.remove('seat-sr');
    renderItemsGrid();
    const errors = {
      blocked_exclusive: '同時に使用できる枠が埋まっています。今回のアイテムは手持ちに残ります。',
      team_bonus_queued: '仲間が得点ボーナスを予約しています。ほかの種類を選べます。',
      queued_item_exists: '次の問題にはすでにアイテムを予約しています。',
      use_limit: 'この試合での使用上限に達しました。',
      items_off: 'この部屋ではアイテムを使えません。',
      busy: 'アイテムは第1問の前か、問題が終了した後に使えます。',
      no_item: 'このアイテムは手持ちにありません。',
      item_disabled: 'この試合ではこの種類を使えません。',
      ambiguous_rank: '同点のため、効果を受ける相手を決められません。',
      already_first: '1位のときは使えません。',
      gap_too_large: '1位との差が5点を超えています。',
      target_too_poor: '対象の参加者は2点未満です。',
      need_more_players: '参加者が2人以上必要です。',
      leader_no_points: '1位の人が1点以上のときに使えます。',
      rank_too_high: '4位以下のときに使えます。'
    };
    itemMessage.textContent = errors[res.error] || 'アイテムを使えませんでした。';
  });
  socket.on('itemFeed', (msg) => {
    if (!msg || !msg.text) return;
    appendItemFeed(msg);
  });
  socket.on('itemFeedHistory', (list) => {
    if (!itemFeedList || !Array.isArray(list)) return;
    itemFeedList.innerHTML = '';
    itemFeedPanel.hidden = !list.length;
    list.forEach(appendItemFeed);
  });

  socket.on('reveal', ({ char, index }) => {
    hideExplanationBanner();
    if (index <= availableText.length) return;
    availableText += char;
    showAvailableText();
  });
  function buzzPhase() {
    const squad = QuizTeamSeat.current;
    if (squad?.racing) return '一斉回答';
    if (squad?.used) return 'チーム受付済み';
    return squad && !squad.canBuzz ? '出題中' : '早押し受付中';
  }
  socket.on('revealEnd', () => {
    caretEl.style.display = 'none'; stage.classList.remove('paused');
    phaseLabel.textContent = buzzPhase();
  });
  socket.on('revealPause', () => {
    stage.classList.add('paused');
    phaseLabel.textContent = buzzPhase();
  });
  socket.on('questionStart', ({ qNumber, itemEffects }) => {
    handMotion.clear();
    itemMessage.textContent = '';
    restoringText = false;
    judgement.hidden = true;
    boardWait.hidden = true;
    hideExplanationBanner();
    resetText();
    myItemEffects = itemEffects || { delayMs: 0, flip: false, mirror: false, flash: false, slow2x: false, fullText: '', answerMs: 10000 };
    revealGateOpenAt = Infinity;
    applyItemVisuals();
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    stage.classList.remove('paused');
    phaseLabel.textContent = '出題中';
    showTitleOverlay(qNumber, onTitleRevealReady);
    if (typeof qNumber === 'number' && qNumber > 0) {
      qIndexEl.textContent = `第${qNumber}問`;
    } else {
      qIndexEl.textContent = '';
    }
  });
  socket.on('questionResume', () => {
    judgement.hidden = true;
    caretEl.style.display = 'inline-block'; stage.classList.remove('paused');
    phaseLabel.textContent = '出題中';
  });
  socket.on('questionPrepared', () => {
    clearMotion();
    myItemEffects = {};
    applyItemVisuals();
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    resetText();
    judgement.hidden = true;
    phaseLabel.textContent = '次の問題';
  });
  socket.on('nextQuestion', () => {
    clearMotion();
    judgement.hidden = true;
    myItemEffects = {};
    applyItemVisuals();
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    resetText();
    phaseLabel.textContent = '待機中';
    renderItemsGrid();
  });

  socket.on('dedenSound', () => { /* 参加者は無音 */ });
  socket.on('buzzSound', () => { /* 参加者は無音 */ });
  socket.on('answerStart', ({ socketId, deadline }) => showAnswerBanner(socketId, deadline));
  socket.on('answerStop', () => hideAnswerBanner());
  socket.on('timersStop', () => {
    hideAnswerBanner();
    hideAutoBanner();
  });
  function renderJudgement(result) {
    if (!result) {
      judgement.hidden = true;
      judgement.textContent = '';
      return;
    }
    const { type, socketId, points, auto } = result;
    const player = lastState?.players.find(p => p.id === socketId);
    const who = socketId === myPlayerId ? 'あなた' : result.nickname || player?.nickname || '回答者';
    const correct = type === 'correct';
    const decision = correct ? '正解' : auto ? '時間切れ' : '不正解';
    const team = lastState?.teams?.find(t => t.id === result.teamId);
    let label = (team ? team.name + '・' : '') + who + '　' + decision;
    if (correct && lastState?.showScoreToPlayers && Number.isFinite(points)) {
      label += `　${points >= 0 ? '+' : ''}${points} 点`;
    }
    if (judgement.textContent !== label) judgement.textContent = label;
    judgement.dataset.kind = correct ? 'correct' : 'wrong';
    judgement.hidden = false;
  }
  socket.on('judgement', result => {
    if (lastState?.race) return;
    hideAnswerBanner();
    hideAutoBanner();
    renderJudgement(result);
  });
  socket.on('roomClosed', () => {
    forgetSeat();
    backToEntry('部屋が終了しました。新しい部屋番号で参加できます。');
  });

  socket.on('autoAdvanceStart', ({ deadline }) => showAutoBanner(deadline));
  socket.on('autoAdvanceStop', () => hideAutoBanner());

  function hideExplanationBanner() {
    document.getElementById('explanation-banner').classList.remove('show');
  }
  // 司会が公開した正解と解説を表示する。
  function showExplanation({ answer, explanation }) {
    const ans = String(answer || '').trim();
    const exp = String(explanation || '').trim();
    if (!ans && !exp) { hideExplanationBanner(); return; }
    document.getElementById('exp-answer').textContent = ans;
    document.getElementById('exp-text').textContent = exp;
    document.getElementById('explanation-banner').classList.add('show');
  }
  socket.on('showExplanation', showExplanation);
  socket.on('hideExplanation', hideExplanationBanner);

  if (window.QuizArt) window.QuizShow?.mount(socket, { dialog: resultsDialog });
  const viewResults = document.getElementById('view-results');
  viewResults.addEventListener('click', () => resultsDialog.showModal());
  function showResults(players) {
    clearMotion();
    if (!resultsShown) maker?.pause();
    viewResults.hidden = false;
    const sorted = rankPlayers(players);
    const squad = QuizTeamSeat.current;
    const me = sorted.find(p => p.id === (squad?.team.id || myPlayerId));
    const myResult = document.getElementById('my-result');
    if (squad && me) {
      const tied = sorted.filter(t => t.score === me.score).length > 1;
      const rank = me.rank === 1 ? '優勝' : me.rank + '位';
      myResult.textContent = me.nickname + '　' + (tied ? '同点' : '') + rank + '　' + me.score + '点';
    } else myResult.textContent = me ? `あなたは${me.rank}位 · ${me.score}点` : '';
    myResult.classList.toggle('squad-win', Boolean(squad && me?.rank === 1));
    renderScores(document.getElementById('podium'), sorted);
    if (!resultsShown) {
      resultsDialog.showModal();
      document.getElementById('podium').scrollTop = 0;
      resultsShown = true;
    }
  }
  function closeResults() {
    if (resultsDialog.open) resultsDialog.close();
    resultsShown = false;
    viewResults.hidden = true;
  }
  document.getElementById('close-results').addEventListener('click', () => resultsDialog.close());
  socket.on('showResults', ({ players }) => showResults(players));
  socket.on('hideResults', closeResults);
  socket.on('quizReplayed', () => {
    clearMotion();
    itemFeedList.replaceChildren();
    itemFeedPanel.hidden = true;
    itemMessage.textContent = '';
    handItemId = null;
    closeResults();
    judgement.hidden = true;
    resetText();
    myItemEffects = {};
    applyItemVisuals();
    hideExplanationBanner();
    hideAutoBanner();
  });

  // リアクション受信
  socket.on('reaction', ({ emoji, nickname, count }) => {
    window.QuizReactions?.play(emoji, nickname, count);
  });

  // -------------------- helpers --------------------
  const titleOverlay = document.getElementById('title-overlay');
  let titleTimer1 = null, titleTimer2 = null;
  function showTitleOverlay(qNumber, onDone) {
    if (!titleOverlay) return;
    if (titleTimer1) clearTimeout(titleTimer1);
    if (titleTimer2) clearTimeout(titleTimer2);
    const n = (typeof qNumber === 'number' && qNumber > 0) ? qNumber : 1;
    titleOverlay.textContent = `第${n}問`;
    titleOverlay.classList.remove('fading', 'show');
    void titleOverlay.offsetWidth;
    titleOverlay.classList.add('show');
    titleActive = true;
    updateBuzzButton(lastState);

    titleTimer1 = setTimeout(() => titleOverlay.classList.add('fading'), 1450);
    titleTimer2 = setTimeout(() => {
      titleOverlay.classList.remove('show', 'fading');
      titleActive = false;
      if (typeof onDone === 'function') onDone();
      else {
        showAvailableText();
        caretEl.style.display = 'inline-block';
        if (lastState) updateBuzzButton(lastState);
      }
    }, 1800);
  }

  let rankingKey;
  function renderRanking(state) {
    const racing = QuizTeamSeat.current?.racing;
    const key = JSON.stringify([myPlayerId, QuizTeamSeat.current?.team.id, racing, state.answeringId,
      state.missed, state.buzzes, state.buzzes.map(b => state.players.find(p => p.id === b.socketId)?.avatar)]);
    if (rankingKey === key) return;
    rankingKey = key;
    rankingList.innerHTML = '';
    state.buzzes.forEach((b, i) => {
      const li = document.createElement('li');
      const team = state.teams?.find(t => t.id === b.teamId);
      li.classList.toggle('self', team ? team.id === QuizTeamSeat.current?.team.id : b.socketId === myPlayerId);
      if (state.answeringId === b.socketId) li.classList.add('answering');
      if (state.missed && state.missed.includes(b.socketId)) li.classList.add('missed');
      li.innerHTML = `
        <span class="pos">${i + 1}</span>
        <span class="nick">${escapeHtml(b.nickname)}${b.socketId === myPlayerId ? '（あなた）' : ''}</span>
        <span class="time">${b.time.toFixed(state.race ? 3 : 2)} 秒</span>`;
      const player = state.players.find(p => p.id === b.socketId);
      if (window.QuizAvatar?.has(player)) li.querySelector('.nick').prepend(QuizAvatar.badge(player, 26));
      if (team) li.querySelector('.nick').prepend(QuizTeams.badge(team), ' ');
      if (racing) {
        li.dataset.place = i + 1;
        if (state.showScoreToPlayers && Number.isFinite(b.points)) {
          const points = document.createElement('strong');
          points.textContent = (b.points > 0 ? '＋' : '') + b.points + '点';
          li.querySelector('.time').append(points);
        }
      }
      rankingList.appendChild(li);
    });
    if (!state.buzzes.length) {
      rankingList.innerHTML = racing ? '<li class="empty-row">まだ正解はありません。</li>' :
        '<li class="empty-row">まだ押した人はいません。</li>';
    }
  }
  function rankPlayers(players) {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    let rank = 0;
    return sorted.map((p, i) => {
      if (i === 0 || p.score !== sorted[i - 1].score) rank = i + 1;
      return { ...p, rank };
    });
  }
  function renderScores(list, players) {
    const squad = QuizTeamSeat.current;
    const signature = JSON.stringify([myPlayerId, squad?.team.id, players.map(p => [p.id, p.nickname, p.score, p.avatar])]);
    if (list.scoreSignature === signature) return;
    list.scoreSignature = signature;
    const rows = players.map(p => {
      const li = document.createElement('li');
      const mine = p.id === (squad?.team.id || myPlayerId);
      li.classList.toggle('self', mine);
      if (p.rank <= 3) li.dataset.rank = p.rank;
      li.innerHTML = `<span class="pos">${p.rank}位</span><span class="nick"></span><span class="score">${p.score} 点</span>`;
      const nick = li.querySelector('.nick');
      if (squad) {
        nick.append(QuizTeams.badge({ id: p.id, name: p.nickname }));
        if (mine) nick.append('（自分の組）');
      } else {
        if (window.QuizAvatar?.has(p)) nick.append(QuizAvatar.badge(p, 28));
        nick.append(p.nickname + (mine ? '（あなた）' : ''));
      }
      return li;
    });
    list.replaceChildren(...rows);
    if (!rows.length) list.innerHTML = '<li class="empty-row">参加者を待っています。</li>';
  }
  function renderScoreboard(state) {
    const players = QuizTeamSeat.current
      ? QuizTeams.standings(state).map(t => ({ id: t.id, nickname: t.name, score: t.score }))
      : state.players;
    renderScores(scoreList, rankPlayers(players));
  }
  function answeringContinues(state) {
    // Automatic grading and its server deadline continue during host reconnects.
    return Boolean((state?.race || (state?.answeringId && state.answerFormat?.type !== 'oral')) &&
      !state.questionSettled && !state.results);
  }
  function personalDeadline(state) {
    if (state.race) return state.questionStartedAt && state.race.eligibleIds.includes(myPlayerId)
      ? state.race.deadlines[myPlayerId] : null;
    return state.answeringId === myPlayerId ? state.answerDeadline : null;
  }
  function currentAnswerTurn(state) {
    if (!joined || !socket.connected || (!state?.hostConnected && !answeringContinues(state)) || state.results || state.questionSettled ||
        !state.answerFormat || state.answerFormat.type === 'oral') return null;
    const deadline = personalDeadline(state);
    if (!deadline || (state.race && deadline <= roomTime())) return null;
    return state.qNumber + ':' + deadline;
  }
  function submitAnswer(value) {
    const turn = currentAnswerTurn(lastState);
    if (!turn || submittedTurn === turn) return;
    const answerDeadline = personalDeadline(lastState);
    if (answerDeadline <= roomTime()) {
      answerBoard.setStatus('回答時間が終了しました。', true);
      return;
    }
    submittedTurn = turn;
    answerBoard.setStatus('回答を送信しています。', true);
    const { qNumber } = lastState;
    socket.timeout(3500).emit('submitAnswer', { qNumber, answerDeadline, value }, (error, res) => {
      if (turn !== currentAnswerTurn(lastState)) return;
      if (error) {
        submittedTurn = null;
        answerBoard.setStatus('回答の受付を確認できません。時間内にもう一度送信してください。', false);
        return;
      }
      if (res?.ok) { answerBoard.setStatus('回答を送信しました。', true); return; }
      if (res?.error === 'invalid_answer') {
        submittedTurn = null;
        answerBoard.setStatus('回答を確認して、もう一度送信してください。', false);
      } else answerBoard.setStatus('この回答の受付は終了しました。', true);
    });
  }
  function updateBuzzButton(state) {
    const buzzes = state?.buzzes || [];
    const index = buzzes.findIndex(b => b.socketId === myPlayerId);
    const answered = state?.missed?.includes(myPlayerId);
    const format = state?.questionActive && !state.results ? state.answerFormat : null;
    const turn = currentAnswerTurn(state);
    const focusBoard = turn && turn !== boardTurn && (keyboardBuzz || document.activeElement === buzzBtn ||
      document.activeElement === buzzStatus || (state?.race && keyboardMode && document.activeElement === document.body));
    const draft = turn && turn !== boardTurn ? restoreDraft(turn) : null;
    boardTurn = turn;
    answerBoard.update(format, state?.qNumber, turn, state?.questionSettled ? state.explanation : null, draft);
    buzzRow.classList.toggle('digital-question', Boolean(format && format.type !== 'oral'));
    buzzRow.classList.toggle('digital-turn', Boolean(turn));
    const squad = QuizTeamSeat.current;
    const full = (state?.usedTeamIds?.length || buzzes.length) >= 5;
    const active = joined && socket.connected && state?.hostConnected && state.buzzOpen && (!squad || squad.canBuzz) &&
      !state.results && !state.questionSettled && !titleActive && index < 0 && !answered && !full;
    // Unrelated roster/score updates may arrive before the server sees our buzz.
    if (sentBuzz && !active) resetBuzzRequest();
    buzzBtn.disabled = !active || sentBuzz;
    let status = '出題待ち';
    let hint = '';
    if (!joined || !state) { status = '接続中'; hint = '部屋に接続しています。'; }
    else if (!state.hostConnected && !answeringContinues(state)) { status = '司会の接続待ち'; hint = '接続が戻るまでお待ちください。'; }
    else if (state.results) { status = '結果発表'; hint = '今回のクイズは終了しました。'; }
    else if (squad?.racing) [status, hint] = QuizTeamSeat.raceStatus(state, turn);
    else if (state.answeringId === myPlayerId) {
      status = 'あなたの番です';
      hint = turn ? ({ choice: '選択肢を押すと回答を送信します。', boolean: '○か×を押すと回答を送信します。',
        text: '答えを入力して送信してください。', point: '画像で位置を選んで送信してください。' }[format.type]) : '声に出して答えてください。';
    }
    else if (answered || state.questionSettled) {
      status = '受付終了';
      hint = squad?.relay && state.questionSettled && !state.results && squad.repName
        ? '次の代表は' + squad.repName + 'です。' : '次の出題をお待ちください。';
    }
    else if (index >= 0) { status = `${index + 1}番目に受付`; hint = '順番が来るまでお待ちください。'; }
    else if (squad?.live && squad.used) {
      const b = squad.buzz;
      if (!b || state.missed?.includes(b.socketId)) {
        status = 'この問題は回答済み';
        hint = '次の出題をお待ちください。';
      } else {
        status = state.answeringId === b.socketId ? '仲間が回答中' : 'チームの順番待ち';
        hint = squad.relay ? '代表の' + b.nickname + 'さんを応援しよう。' : b.nickname + 'さんがチームで最初に押しました。';
      }
    }
    else if (squad?.relay && !squad.eligible) {
      status = '仲間を応援しよう';
      hint = squad.random ? '全員に回るまで同じ人は選ばれません。' : '早押しできる人は問題ごとに交代します。';
    }
    else if (sentBuzz) { status = '送信中'; hint = '早押しの受付を確認しています。'; }
    else if (active) {
      status = squad?.relay ? 'あなたが代表です！' : '早押し受付中';
      hint = state.answeringId ? '今押すと、次の回答順に並べます。' : '答えがわかったら押してください。';
    } else if (full) { status = '受付終了'; hint = squad ? '先着5チームがそろいました。' : '先着5人がそろいました。'; }
    else if (squad) {
      status = squad.relay ? 'あなたが代表です' : '出題待ち';
      hint = squad.relay ? '問題文が流れたら早押しできます。' : 'チームで最初に押した人が答えます。';
    }
    if (buzzStatus.textContent !== status) buzzStatus.textContent = status;
    buzzInstruction.hidden = !hint;
    buzzInstruction.textContent = hint;
    if (focusBoard) {
      answerBoard.focus();
      keyboardBuzz = false;
    } else if (keyboardBuzz && state?.answeringId === myPlayerId && document.activeElement === document.body) {
      buzzStatus.focus({ preventScroll: true });
      keyboardBuzz = false;
    }
  }
  function showAnswerBanner(socketId, deadline, raceLabel) {
    answerBanner.hidden = false;
    answerBanner.classList.toggle('you', socketId === myPlayerId);
    if (raceLabel) whoEl.textContent = raceLabel;
    else if (lastState) {
      const p = lastState.players.find(p => p.id === socketId);
      const b = lastState.buzzes.find(b => b.socketId === socketId);
      const name = (p && p.nickname) || (b && b.nickname) || '?';
      whoEl.textContent = socketId === myPlayerId ? 'あなたの回答時間' : name + 'さんが回答中';
    }
    if (answerInterval) clearInterval(answerInterval);
    const update = () => {
      const remain = Math.max(0, (deadline - roomTime()) / 1000);
      countEl.textContent = remain.toFixed(1);
      if (remain <= 0) {
        clearInterval(answerInterval);
        if (raceLabel && boardTurn) {
          updateBuzzButton(lastState);
          document.body.dataset.phase = 'reading';
          document.getElementById('squad-support').hidden = false;
          const closing = lastState?.race?.deadline;
          if (closing > roomTime()) showAnswerBanner(null, closing, '締切まで');
        }
      }
    };
    answerInterval = setInterval(update, 100);
    update();
  }
  function hideAnswerBanner() {
    answerBanner.hidden = true;
    if (answerInterval) clearInterval(answerInterval);
    answerInterval = null;
  }
  function updateAnswerBanner(state) {
    if (state.race && !state.questionSettled && !state.results && state.questionStartedAt && state.race.deadline) {
      const deadline = currentAnswerTurn(state) && personalDeadline(state);
      if (deadline) showAnswerBanner(myPlayerId, deadline, '一斉回答');
      else showAnswerBanner(null, state.race.deadline, '締切まで');
    }
    else if (state.answeringId && state.answerDeadline) showAnswerBanner(state.answeringId, state.answerDeadline);
    else hideAnswerBanner();
  }

  function showAutoBanner(deadline) {
    autoBanner.hidden = false;
    if (autoInterval) clearInterval(autoInterval);
    const update = () => {
      const remain = Math.max(0, (deadline - roomTime()) / 1000);
      autoCountEl.textContent = remain.toFixed(1);
      if (remain <= 0) clearInterval(autoInterval);
    };
    update();
    autoInterval = setInterval(update, 100);
  }
  function hideAutoBanner() {
    autoBanner.hidden = true;
    if (autoInterval) clearInterval(autoInterval);
    autoInterval = null;
  }
  function updateAutoBanner(state) {
    if (state.autoAdvanceDeadline && state.autoAdvanceDeadline > roomTime() && !state.answeringId) {
      showAutoBanner(state.autoAdvanceDeadline);
    } else {
      hideAutoBanner();
    }
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }
})();
