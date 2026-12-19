/* eslint-disable no-undef */
(function () {
  const params = new URLSearchParams(location.search);
  const roomCode = params.get('code') || '';
  const tokenKey = 'hostToken:' + roomCode;
  const status = document.getElementById('connection-status');
  const workspace = document.getElementById('host-workspace');
  let hostToken;
  try { hostToken = sessionStorage.getItem(tokenKey); } catch {}
  const hasSeat = /^\d{4}$/.test(roomCode) && !!hostToken;
  if (!hasSeat || typeof io !== 'function' || !window.QuizAnswerFormats || !window.QuizSetsStore ||
      !window.QuizHostTeams || !window.QuizTeams || !window.ITEM_CATALOG) {
    status.textContent = hasSeat
      ? '司会席を読み込めませんでした。接続を確認し、60秒以内に再読み込みしてください。'
      : '部屋を作ったタブで司会席を開いてください。新しい部屋は入口から作れます。';
    const link = document.getElementById('recovery-link');
    if (hasSeat) {
      link.href = location.pathname + location.search;
      link.textContent = '司会席を再読み込み';
    }
    link.hidden = false;
    workspace.hidden = true;
    return;
  }
  const options = { transports: ['polling', 'websocket'], reconnection: true };
  const sync = window.QuizRoomSync;
  const socket = io(sync ? sync.options(options) : options);
  const onState = sync ? handler => sync.listen(socket, handler) : handler => socket.on('state', handler);
  // The host can keep running a round while optional media are unavailable.
  const invite = window.QuizInvite?.forHost(roomCode, openModal);
  const motion = window.QuizItemMotion?.mount(document.querySelector('[data-item-motion]'));
  const sound = window.QuizSound;
  const show = window.QuizShow;
  const missing = [];
  if (!invite) missing.push('招待リンク');
  if (!sound || !window.QuizMusic || !window.SOUND_LABELS) missing.push('音楽・効果音');
  if (!motion || !show || !window.QuizArt || !window.QuizItemArt || !window.QuizReactions) missing.push('一部の演出');
  const formats = window.QuizAnswerFormats;
  const { inTeams, teamOf } = window.QuizHostTeams;
  const teamUI = window.QuizHostTeams.mount(hostEmit, openModal, closeModal);
  document.getElementById('room-code').textContent = roomCode || '----';

  // ----- 入口で作成した部屋に司会として再接続 -----
  let hostReady = false;
  let startRequest = null;
  let connectionVersion = 0;
  let compactQuestions = false;
  function hostPayload(extra) {
    return { ...(extra || {}), code: roomCode };
  }
  function hostEmit(event, data, ack) {
    if (!hostReady || !socket.connected) {
      if (ack) ack({ ok: false, error: 'disconnected' });
      return;
    }
    const payload = hostPayload(data);
    if (typeof ack !== 'function') return socket.emit(event, payload);
    const version = connectionVersion;
    socket.timeout(event === 'host:setQuestions' ? 20000 : 8000).emit(event, payload, (err, result) => {
      if (version === connectionVersion) ack(err ? { ok: false, error: 'timeout' } : result);
    });
  }
  const recoveryKey = 'questionDraft:' + roomCode;
  let questionRevision = 0;
  let unresolvedDraft = null;
  function currentDraft() {
    return { revision: questionRevision, questions, index: selectedIdx };
  }
  function takeDraft() {
    try {
      const draft = JSON.parse(sessionStorage.getItem(recoveryKey));
      sessionStorage.removeItem(recoveryKey);
      if (draft?.token === hostToken && draft.until > Date.now() && Array.isArray(draft.questions)) {
        if (draft.questions.length) draft.questions = QuizSetsStore.validateImport(draft.questions);
        return draft;
      }
    } catch {}
  }
  async function restoreQuestions(res, restored) {
    const recovery = takeDraft();
    const keep = restored && (draftChanged || saving || pendingSave);
    const draft = unresolvedDraft || (keep ? currentDraft() : recovery);
    savedQuestions = JSON.parse(JSON.stringify(res.questions));
    questionRevision = res.questionRevision;
    // A save may have reached the room even if its reply got lost. Compare
    // normalized fields, as the editor and server use different property orders.
    const same = draft && !draftError(draft.questions) &&
      JSON.stringify(QuizSetsStore.normalizeQuestions(draft.questions)) === JSON.stringify(savedQuestions);
    if (draft && draft.revision !== questionRevision && !same) {
      // Keep the original revision until an explicit decision. A second drop
      // while this dialog is open must not silently overwrite either version.
      unresolvedDraft = draft;
      const version = connectionVersion;
      const apply = await confirmAction('部屋の問題も更新されています',
        '部屋にある' + savedQuestions.length + '問を残すか、このタブの下書き' + draft.questions.length + '問で入れ替えるか選んでください。',
        '下書きに入れ替える', true, '部屋の問題を残す');
      if (!hostReady || connectionVersion !== version) return;
      if (!apply) {
        unresolvedDraft = null;
        selectedIdx = -1;
        questions = res.questions;
        draftChanged = false;
        loadEditor();
        renderQList();
        return;
      }
    }
    unresolvedDraft = null;
    if (draft) {
      if (draft.questions !== questions) {
        questions = draft.questions;
        selectedIdx = questions[draft.index] ? draft.index : -1;
        loadEditor();
        renderQList();
      }
      if (same) {
        draftChanged = false;
        return;
      }
      pushQuestions(ok => { if (ok) status.textContent = '入力中だった問題を復元しました。'; });
    } else {
      questions = res.questions;
      if (!questions[selectedIdx]) selectedIdx = -1;
      loadEditor();
      renderQList();
    }
  }
  function unavailable(message, terminal = false) {
    hostReady = false;
    connectionVersion++;
    startRequest = null;
    // Replies from a previous connection are no longer authoritative. The
    // next attach reconciles the current draft with the server's revision.
    if (saving || pendingSave) draftChanged = true;
    saving = false;
    pendingSave = null;
    editingSpeed = false;
    clearTimeout(saveTimer);
    clearTitleOverlay();
    hideAnswerBanner();
    hideAutoBanner();
    document.getElementById('music-shortcut').disabled = true;
    closeModal('confirm-action');
    closeModal('results-backdrop');
    closeModal('modal-sets');
    closeModal('name-dialog');
    closeModal('modal-sounds');
    if (invite) invite.disabled = true;
    closeModal('invite-dialog');
    teamUI.unavailable();
    hideRaceBanner();
    finishOrder(false);
    closeQuestionMenu();
    motion?.clear();
    stopResultsCue();
    sound?.stopAll();
    stopSoundPreview();
    workspace.inert = true;
    status.textContent = message;
    document.getElementById('recovery-link').hidden = !terminal;
    document.getElementById('audience-link').hidden = true;
    if (terminal) {
      try {
        if (sessionStorage.getItem('hostRoomCode') === roomCode) sessionStorage.removeItem('hostRoomCode');
        sessionStorage.removeItem(tokenKey);
        sessionStorage.removeItem(recoveryKey);
      } catch {}
      workspace.hidden = true;
      document.querySelectorAll('dialog[open]').forEach(dialog => closeModal(dialog.id));
      socket.disconnect();
    }
  }
  window.addEventListener('pagehide', () => {
    try {
      if (sessionStorage.getItem(tokenKey)) {
        const until = Date.now() + 60000;
        sessionStorage.setItem('hostReturnUntil:' + roomCode, String(until));
        if (unresolvedDraft || draftChanged || saving || pendingSave) {
          if (!unresolvedDraft) readEditorFieldsIntoModel();
          sessionStorage.setItem(recoveryKey, JSON.stringify({
            until, token: hostToken, ...(unresolvedDraft || currentDraft())
          }));
        }
      }
    } catch {}
    socket.disconnect();
  });
  window.addEventListener('pageshow', e => { if (e.persisted && !workspace.hidden) socket.connect(); });
  socket.on('connect', () => {
    const connection = socket.id;
    socket.timeout(12000).emit('reattachHost', { code: roomCode, hostToken }, (error, res) => {
      if (!socket.connected || socket.id !== connection) return;
      if (error) {
        if (socket.connected) socket.disconnect().connect();
        return;
      }
      if (!res || !res.ok) {
        unavailable(res && res.error === 'invalid_host_token' ? 'このタブには、この部屋の司会権限がありません。' : 'この部屋は終了しました。入口から新しい部屋を作れます。', true);
        return;
      }
      hostReady = true;
      compactQuestions = res.compactQuestions === true && Number.isInteger(res.questionRevision);
      const restored = !!lastState;
      workspace.inert = false;
      if (invite) invite.disabled = false;
      document.getElementById('music-shortcut').disabled = false;
      status.textContent = restored ? '同じ部屋に戻りました。' : '参加者に部屋番号を伝えてください。';
      if (missing.length) status.textContent += ' ' + missing.join('、') + 'を読み込めませんでした。進行は続けられます。';
      const audience = document.getElementById('audience-link');
      audience.href = '/audience?code=' + roomCode;
      audience.hidden = false;
      if (typeof res.currentIndex === 'number') hostCurrentIndex = res.currentIndex;
      currentAnswer = res.activeQuestion || null;
      if (Array.isArray(res.questions)) restoreQuestions(res, restored);
      updateControls();
    });
  });
  socket.on('disconnect', reason => {
    if (hostReady || reason !== 'io client disconnect') unavailable('接続が切れました。同じ部屋に再接続しています…');
  });
  socket.on('connect_error', () => unavailable('接続を確認しています。通信が戻ると自動で再接続します。'));
  socket.on('sessionReplaced', () => unavailable('別のタブで司会席が開かれました。そちらで進行してください。', true));

  // ----- DOM 取得 -----
  const stage = document.getElementById('stage');
  const typedEl = document.getElementById('typed');
  const caretEl = document.getElementById('caret');
  const phaseLabel = document.getElementById('phase-label');
  const qIndexEl = document.getElementById('q-index');
  const rankingList = document.getElementById('ranking-list');
  const scoreList = document.getElementById('score-list');
  const playersList = document.getElementById('players-list');
  const playerCount = document.getElementById('player-count');
  const speedSlider = document.getElementById('speed');
  const speedVal = document.getElementById('speed-val');
  const flash = document.getElementById('flash');

  const qListEl = document.getElementById('q-list');
  const qEditWrap = document.getElementById('q-edit');
  const qEditEmpty = document.getElementById('q-edit-empty');
  const editText = document.getElementById('edit-text');
  const editAnswer = document.getElementById('edit-answer');
  const editPoints = document.getElementById('edit-points');
  const editExplanation = document.getElementById('edit-explanation');
  const editType = document.getElementById('edit-type');
  const optionRows = document.getElementById('edit-options');
  const editVariants = document.getElementById('edit-variants');
  const pointFile = document.getElementById('point-file');
  const pointMessage = document.getElementById('point-message');
  const pointImage = document.getElementById('point-image');
  const pointSurface = document.getElementById('point-surface');
  const pointAlt = document.getElementById('point-alt');
  const pointX = document.getElementById('point-x');
  const pointY = document.getElementById('point-y');
  const pointRadius = document.getElementById('point-radius');
  const pointTarget = document.getElementById('point-target');
  const pointRule = document.getElementById('point-rule');
  const pointSeconds = document.getElementById('point-seconds');
  const pointReference = document.getElementById('point-reference');
  const pointSearch = document.getElementById('point-search');
  const pointRightOnly = document.getElementById('point-right-only');
  const pointAreaBox = document.getElementById('point-area-box');
  const pointAreaMessage = document.getElementById('point-area-message');

  const answerBanner = document.getElementById('answer-banner-host');
  const whoEl = document.getElementById('who-host');
  const countEl = document.getElementById('count-host');
  const autoBanner = document.getElementById('auto-banner-host');
  const autoCountEl = document.getElementById('auto-count-host');
  const raceBanner = document.getElementById('race-banner-host');
  const raceCount = document.getElementById('race-count-host');

  // ----- 状態 -----
  let lastState = null;
  let clockOrigin = null;
  function serverTime() {
    return clockOrigin ? clockOrigin.server + performance.now() - clockOrigin.local : Date.now();
  }
  let answerInterval = null;
  let autoInterval = null;
  let raceInterval = null;
  // タイトル演出中はサーバから届いた reveal をキューに積み、タイトル終了後に
  // リビール速度で 1 文字ずつ流す。ネットワーク遅延・タブ切替時の setTimeout
  // スロットリング等で「タイトル中に文字が出る」「複数文字が一気に出る」事故を防ぐ。
  let titleActive = false;
  const pendingReveals = [];
  let revealReplayTimer = null;
  function clearRevealQueue() {
    pendingReveals.length = 0;
    if (revealReplayTimer) {
      clearInterval(revealReplayTimer);
      revealReplayTimer = null;
    }
  }
  function startRevealReplayIfNeeded() {
    if (revealReplayTimer) return;
    if (pendingReveals.length === 0) return;
    const speed = (lastState && lastState.revealSpeed) || 150;
    // 即座に 1 文字反映してから interval を起動（先頭の体感遅延を消す）
    typedEl.textContent += pendingReveals.shift();
    if (pendingReveals.length === 0) return;
    revealReplayTimer = setInterval(() => {
      if (pendingReveals.length === 0) {
        clearInterval(revealReplayTimer);
        revealReplayTimer = null;
        return;
      }
      typedEl.textContent += pendingReveals.shift();
    }, Math.max(20, speed));
  }
  let questions = [];
  let selectedIdx = -1;
  let hostCurrentIndex = -1;
  let currentAnswer = null;
  const formatErrors = new WeakMap();
  function questionError(q) {
    if (!q?.text?.trim()) return '問題文を入力してください。';
    if (!formatErrors.has(q)) formatErrors.set(q, formats.validateFormat(q));
    return formatErrors.get(q);
  }
  function formatName(q) {
    return formats.labels[q?.format?.type || 'oral'];
  }
  function draftError(questions) {
    const invalid = questions.findIndex(q => formats.draftError(q.format));
    return invalid < 0 ? formats.setSizeError(questions) :
      '第' + (invalid + 1) + '問　' + formats.draftError(questions[invalid].format);
  }
  function listAnswer(q) {
    const solution = formats.solution(q);
    const name = lastState?.teamScoring === 'race' && (!q.format || q.format.type === 'oral')
      ? '口頭・通常早押し' : formatName(q);
    return [name, solution.answer].filter(Boolean).join('　');
  }

  function unlockSound() { sound?.unlock(); }
  document.body.addEventListener('click', unlockSound, { once: true });

  // ===== 問題リスト編集 =====
  function createQuestionRow(id) {
    const row = document.createElement('div');
    row.className = 'q-item';
    row.setAttribute('role', 'listitem');
    row.dataset.questionId = id;
    row.innerHTML = `
      <button class="drag-handle" data-act="move" title="ドラッグか上下キーで移動" aria-keyshortcuts="ArrowUp ArrowDown">
        <svg viewBox="0 0 16 24" aria-hidden="true"><path d="M5 6h.1M11 6h.1M5 12h.1M11 12h.1M5 18h.1M11 18h.1"/></svg>
      </button>
      <span class="q-position"></span>
      <button class="body" data-act="edit" title="問題を編集">
        <span class="text"></span>
        <span class="row-info"><span class="answer"></span><span class="asked-label" hidden>出題済み</span></span>
      </button>
      <label class="pts-inline"><input type="number" class="pts-input" min="-99" max="999">点</label>
      <div class="ctrls">
        <button class="play-question" data-act="play"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13 8z" fill="currentColor" stroke="none"/></svg>出題</button>
        <button class="menu-trigger" data-act="menu" aria-expanded="false"></button>
        <div class="question-menu" hidden>
          <button data-act="edit">問題を編集</button>
          <button data-act="up">一つ上へ</button>
          <button data-act="down">一つ下へ</button>
          <button data-act="del" class="delete-action">削除</button>
        </div>
      </div>`;
    return row;
  }
  function updateRow(row, q, i) {
    const problem = questionError(q);
    const title = q.text.trim() || '問題文を入力';
    row.querySelector('.text').textContent = title;
    row.querySelector('.answer').textContent = problem ? formatName(q) + '　作成中' : listAnswer(q);
    row.querySelector('.body').setAttribute('aria-label', (i + 1) + '問目を編集　' + title);
    const play = row.querySelector('[data-act=play]');
    play.disabled = !canStart() || !!problem;
    play.setAttribute('aria-label', (i + 1) + '問目を出題');
    row.classList.toggle('editing', selectedIdx === i);
    row.classList.toggle('draft', !!problem);
  }
  // Roster changes, live scores and race submissions do not touch the
  // question editor. Only revisit its rows when their state actually changed.
  let listView = '';
  function listViewKey() {
    return JSON.stringify([hostCurrentIndex, selectedIdx, !!canStart(), lastState?.teamScoring,
      lastState?.askedIds, lastState?.askedIndices]);
  }
  function refreshListFromState() {
    if (listView !== listViewKey()) renderQList();
    else updateControls();
  }
  function renderQList() {
    listView = listViewKey();
    updateControls();
    document.getElementById('question-count').textContent = questions.length + '問';
    const focused = qListEl.contains(document.activeElement) ? document.activeElement : null;
    const focusedRow = focused?.closest('.q-item');
    const oldIndex = Number(focusedRow?.dataset.qIdx);
    const rows = new Map([...qListEl.querySelectorAll('.q-item')].map(row => [row.dataset.questionId, row]));
    const askedIds = new Set(lastState?.askedIds);
    const askedIndices = new Set(lastState?.askedIndices);
    const hint = qListEl.querySelector('.muted-note');
    if (questions.length) hint?.remove();
    else if (!hint) {
      const p = document.createElement('p');
      p.className = 'muted-note';
      p.textContent = 'ここに出題順で問題が並びます。';
      qListEl.appendChild(p);
    }
    questions.forEach((q, i) => {
      const row = rows.get(q.id) || createQuestionRow(q.id);
      rows.delete(q.id);
      const position = qListEl.children[i];
      if (position !== row) qListEl.insertBefore(row, position || null);
      row.dataset.qIdx = i;
      const asked = q.id ? askedIds.has(q.id) : askedIndices.has(i);
      row.classList.toggle('asked', asked);
      row.classList.toggle('current', i === hostCurrentIndex);
      row.querySelector('.q-position').textContent = String(i + 1).padStart(2, '0');
      row.querySelector('.asked-label').hidden = !asked;
      updateRow(row, q, i);
      const input = row.querySelector('.pts-input');
      if (input !== focused) input.value = q.points;
      input.setAttribute('aria-label', (i + 1) + '問目の配点');
      row.querySelector('[data-act=menu]').setAttribute('aria-label', (i + 1) + '問目の操作');
      const handle = row.querySelector('.drag-handle');
      handle.setAttribute('aria-label', (i + 1) + '問目を移動。ドラッグまたは上下キー');
      handle.disabled = questions.length < 2;
      row.querySelector('[data-act=up]').disabled = i === 0;
      row.querySelector('[data-act=down]').disabled = i === questions.length - 1;
    });
    rows.forEach(row => row.remove());
    if (focusedRow) {
      const row = focusedRow.isConnected ? focusedRow : qListEl.children[Math.min(oldIndex, questions.length - 1)];
      const target = focused.isConnected && !focused.disabled ? focused : row?.querySelector('[data-act=edit]') || document.getElementById('btn-add-question');
      if (document.activeElement !== target) target.focus({ preventScroll: true });
    }
  }
  function updateListRowPreview(i) {
    const row = qListEl.querySelector(`.q-item[data-q-idx="${i}"]`);
    if (row && questions[i]) updateRow(row, questions[i], i);
  }

  let openMenu = null;
  function closeQuestionMenu(restoreFocus = false) {
    if (!openMenu) return;
    const { trigger, menu } = openMenu;
    openMenu = null;
    trigger.setAttribute('aria-expanded', 'false');
    menu.hidden = true;
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
  }
  function toggleQuestionMenu(trigger) {
    const closing = openMenu?.trigger === trigger;
    closeQuestionMenu();
    if (closing) return;
    const menu = trigger.nextElementSibling;
    const anchor = trigger.getBoundingClientRect();
    openMenu = { trigger, menu, anchor };
    trigger.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    menu.style.left = Math.max(8, anchor.right - menu.offsetWidth) + 'px';
    const bottom = trigger.closest('dialog')?.getBoundingClientRect().bottom || window.innerHeight;
    const top = anchor.bottom + menu.offsetHeight + 8 <= bottom ? anchor.bottom + 4 : anchor.top - menu.offsetHeight - 4;
    menu.style.top = Math.max(8, top) + 'px';
    menu.querySelector('button:enabled')?.focus({ preventScroll: true });
  }
  document.getElementById('list-menu-trigger').addEventListener('click', e => toggleQuestionMenu(e.currentTarget));
  document.addEventListener('click', e => {
    if (!e.target.closest('.menu-trigger, .drag-handle')) closeQuestionMenu();
  });
  document.addEventListener('focusin', e => {
    if (openMenu && !openMenu.menu.contains(e.target) && openMenu.trigger !== e.target) closeQuestionMenu();
  });
  window.addEventListener('resize', () => closeQuestionMenu());
  document.addEventListener('scroll', () => {
    if (openMenu && openMenu.trigger.getBoundingClientRect().top !== openMenu.anchor.top) closeQuestionMenu();
  }, true);

  function moveQuestion(row, index) {
    const from = questions.findIndex(q => q.id === row.dataset.questionId);
    if (from < 0 || from === index || index < 0 || index >= questions.length) return;
    const selected = questions[selectedIdx];
    const current = questions[hostCurrentIndex];
    const [item] = questions.splice(from, 1);
    questions.splice(index, 0, item);
    selectedIdx = questions.indexOf(selected);
    hostCurrentIndex = questions.indexOf(current);
    pushQuestions();
    renderQList();
    row.querySelector('.drag-handle').focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
    document.getElementById('order-feedback').textContent = (from + 1) + '問目を' + (index + 1) + '番目に移動しました。';
  }

  // Pointer capture lets the host move a question with a finger or a mouse.
  let drag = null;
  function drawOrder() {
    const { row, y, rows } = drag;
    const list = qListEl.getBoundingClientRect();
    const velocity = y < list.top + 30 ? -7 : y > list.bottom - 30 ? 7 : 0;
    const before = qListEl.scrollTop;
    qListEl.scrollTop += velocity;
    const last = rows.at(-1);
    const max = last.offsetTop + last.offsetHeight - row.offsetTop - row.offsetHeight;
    const dy = Math.max(-row.offsetTop, Math.min(max, y - drag.startY + qListEl.scrollTop - drag.startScroll));
    const center = row.offsetTop + row.offsetHeight / 2 + dy;
    const dest = rows.filter((el, i) => el !== row &&
      center > el.offsetTop + el.offsetHeight * (i < drag.from ? .75 : .25)).length;
    row.style.transform = 'translateY(' + dy + 'px)';
    if (dest !== drag.to) {
      drag.to = dest;
      rows.forEach((el, i) => {
        if (el === row) return;
        const up = i > drag.from && i <= dest;
        const down = i < drag.from && i >= dest;
        el.style.transform = up || down ? 'translateY(' + (up ? -1 : 1) * row.offsetHeight + 'px)' : '';
      });
    }
    drag.frame = before !== qListEl.scrollTop ? requestAnimationFrame(drawOrder) : 0;
  }
  function finishOrder(commit) {
    if (!drag) return;
    const { row, rows, to, frame, active, pointer, handle } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
    row.classList.remove('dragging');
    qListEl.classList.remove('reordering');
    rows.forEach(el => { el.style.transform = ''; });
    if (commit && active) moveQuestion(row, to);
  }
  qListEl.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || handle.disabled || !e.isPrimary || e.button !== 0 || drag) return;
    const row = handle.closest('.q-item');
    const from = Number(row.dataset.qIdx);
    closeQuestionMenu();
    handle.setPointerCapture(e.pointerId);
    drag = { row, rows: [...qListEl.children], handle, from, to: from, pointer: e.pointerId,
      startY: e.clientY, startScroll: qListEl.scrollTop, active: false };
  });
  qListEl.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.active && Math.abs(e.clientY - drag.startY) < 4) return;
    drag.active = true;
    drag.row.classList.add('dragging');
    qListEl.classList.add('reordering');
    drag.y = e.clientY;
    cancelAnimationFrame(drag.frame);
    drawOrder();
  });
  qListEl.addEventListener('pointerup', e => {
    if (drag?.pointer === e.pointerId) finishOrder(true);
  });
  qListEl.addEventListener('lostpointercapture', e => {
    if (drag?.pointer === e.pointerId) finishOrder(false);
  });
  qListEl.addEventListener('keydown', e => {
    if (drag || !e.target.matches('.drag-handle') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const row = e.target.closest('.q-item');
    moveQuestion(row, Number(row.dataset.qIdx) + (e.key === 'ArrowUp' ? -1 : 1));
  });
  qListEl.addEventListener('change', (e) => {
    const inp = e.target.closest('.pts-input');
    if (!inp) return;
    const i = Number(inp.closest('.q-item').dataset.qIdx);
    if (!Number.isFinite(i) || !questions[i]) return;
    const raw = Number(inp.value);
    const v = Number.isFinite(raw)
      ? Math.max(-99, Math.min(999, Math.round(raw)))
      : 1;
    questions[i].points = v;
    inp.value = v;
    if (selectedIdx === i && editPoints) editPoints.value = v;
    pushQuestions();
  });
  qListEl.addEventListener('click', async (e) => {
    if (e.target.closest('.pts-input')) return;
    const t = e.target.closest('button[data-act]');
    if (!t) return;
    const row = t.closest('.q-item');
    const i = Number(row.dataset.qIdx);
    const act = t.getAttribute('data-act');
    if (act === 'menu') toggleQuestionMenu(t);
    else if (act === 'move' && !e.detail) toggleQuestionMenu(row.querySelector('.menu-trigger'));
    else if (act === 'edit') {
      readEditorFieldsIntoModel();
      pushQuestions();
      selectedIdx = i;
      loadEditor();
      renderQList();
      editText.focus();
    } else if (act === 'del') {
      const selected = questions[i];
      if (!await confirmAction('第' + (i + 1) + '問を削除しますか？', selected.text || '作成中の問題をリストから外します。', '削除する') || questions[i] !== selected) return;
      questions.splice(i, 1);
      status.textContent = (i + 1) + '問目をリストから削除しました。';
      if (selectedIdx === i) { selectedIdx = -1; loadEditor(); }
      else if (selectedIdx > i) selectedIdx--;
      pushQuestions();
      renderQList();
    } else if (act === 'up' || act === 'down') {
      moveQuestion(row, i + (act === 'up' ? -1 : 1));
    } else if (act === 'play') {
      unlockSound();
      readEditorFieldsIntoModel();
      if (!canStart() || questionError(questions[i])) return;
      requestQuestion(i);
    }
  });

  function loadEditor() {
    if (selectedIdx < 0 || !questions[selectedIdx]) {
      qEditWrap.style.display = 'none';
      qEditEmpty.style.display = '';
      return;
    }
    const q = questions[selectedIdx];
    qEditWrap.style.display = '';
    qEditEmpty.style.display = 'none';
    editText.value = q.text || '';
    editAnswer.value = q.answer || '';
    editPoints.value = (Number.isFinite(Number(q.points)) ? Number(q.points) : 1);
    editExplanation.value = q.explanation || '';
    selectedTarget = 0;
    showFormatEditor(q);
  }

  function readEditorFieldsIntoModel() {
    if (selectedIdx < 0) return;
    const q = questions[selectedIdx];
    if (!q) return;
    q.text = editText.value;
    const type = editType.value;
    if (type === 'oral' || type === 'text' || type === 'point') q.answer = editAnswer.value;
    q.format = readFormat(q.format);
    formatErrors.delete(q);
    const ptsRaw = Number(editPoints.value);
    q.points = Number.isFinite(ptsRaw) ? Math.max(-99, Math.min(999, Math.round(ptsRaw))) : 1;
    q.explanation = editExplanation.value;
  }
  function showChoices(format) {
    optionRows.replaceChildren();
    format.options.forEach((value, index) => {
      const row = document.createElement('div');
      row.className = 'choice-row';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'correct-option';
      radio.setAttribute('aria-label', '選択肢' + (index + 1) + 'を正解にする');
      radio.checked = index === format.correctIndex;
      const label = document.createElement('label');
      label.textContent = index + 1;
      label.htmlFor = 'choice-value-' + index;
      const input = document.createElement('input');
      input.type = 'text';
      input.id = label.htmlFor;
      input.maxLength = 120;
      input.value = value;
      input.setAttribute('aria-label', '選択肢' + (index + 1) + 'の内容');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'choice-remove';
      remove.textContent = '削除';
      remove.setAttribute('aria-label', '選択肢' + (index + 1) + 'を削除');
      remove.disabled = format.options.length <= 2;
      row.append(radio, label, input, remove);
      optionRows.append(row);
    });
    document.getElementById('add-option').disabled = format.options.length >= 6;
  }
  function placeMarker(marker, { x, y, radius }) {
    marker.hidden = !Number.isFinite(x) || !Number.isFinite(y);
    if (marker.hidden) return;
    marker.style.left = (x * 100) + '%';
    marker.style.top = (y * 100) + '%';
    marker.style.width = (radius * 200) + '%';
    marker.style.height = (radius * 200) + '%';
  }
  const blankTarget = () => ({ x: null, y: null, radius: .08 });
  let selectedTarget = 0;
  function targetsOf(f) {
    return f?.targets?.length ? f.targets : [{ x: f?.x ?? null, y: f?.y ?? null, radius: f?.radius ?? .08 }];
  }
  function renderMarkers(holder, targets, active = -1) {
    while (holder.children.length > targets.length) holder.lastElementChild.remove();
    targets.forEach((target, i) => {
      let marker = holder.children[i];
      if (!marker) {
        marker = document.createElement('span');
        marker.className = 'point-marker';
        const number = document.createElement('span');
        number.className = 'point-marker-number';
        number.textContent = i + 1;
        marker.append(number);
        holder.append(marker);
      }
      marker.classList.toggle('inactive', active >= 0 && active !== i);
      marker.firstChild.hidden = targets.length === 1;
      placeMarker(marker, target);
    });
  }
  const rightHalf = { left: .5, top: 0, right: 1, bottom: 1 };
  function areaInset({ left, top, right, bottom }) {
    return [top, 1 - right, 1 - bottom, left].map(value => value * 100 + '%').join(' ');
  }
  function setCoordinateRange(input, low, high) {
    // The editor accepts tenths of a percent. Keep rounding inside the picture.
    let min = Math.ceil(low * 1000) / 10;
    let max = Math.floor(high * 1000) / 10;
    if (min > max) min = max = (low + high) * 50;
    input.min = min;
    input.max = max;
  }
  function displayCoordinate(input, value) {
    input.value = Number.isFinite(value)
      ? Math.max(Number(input.min), Math.min(Number(input.max), percent(value))) : '';
  }
  function showAnswerArea(f) {
    const area = formats.answerArea(f);
    const restricted = !!f.answerArea;
    const half = Object.keys(rightHalf).every(key => area[key] === rightHalf[key]);
    document.getElementById('point-right-option').hidden = restricted && !half;
    pointRightOnly.checked = half;
    pointAreaBox.hidden = !restricted;
    pointAreaBox.style.inset = areaInset(area);
    document.getElementById('point-markers').style.clipPath = restricted ? 'inset(' + areaInset(area) + ')' : '';
    document.getElementById('point-instruction').textContent = restricted
      ? '青枠の中だけが回答範囲です。違うところを押して正解の中心を置きます。下の数値は画像全体に対する位置です。'
      : '画像を押して選んだ箇所の中心を置きます。印の内側が正解です。下の数値でも位置を指定できます。';
    setCoordinateRange(pointX, area.left, area.right);
    setCoordinateRange(pointY, area.top, area.bottom);
    pointAreaMessage.textContent = '';
  }
  function selectTarget(f, index) {
    const targets = targetsOf(f);
    selectedTarget = Math.min(targets.length - 1, Math.max(0, index));
    const t = targets[selectedTarget];
    pointTarget.replaceChildren(...targets.map((p, i) => new Option('箇所 ' + (i + 1), String(i))));
    pointTarget.value = selectedTarget;
    document.getElementById('target-remove').disabled = targets.length <= 1;
    document.getElementById('target-add').disabled = targets.length >= 8;
    showAnswerArea(f);
    displayCoordinate(pointX, t.x);
    displayCoordinate(pointY, t.y);
    pointRadius.value = percent(t.radius);
    renderMarkers(document.getElementById('point-markers'), targets, selectedTarget);
  }
  function replaceTargets(f, targets, index) {
    questions[selectedIdx].format = { ...f, ...targets[0], targets };
    selectTarget(questions[selectedIdx].format, index);
    syncEditorToModel();
  }
  pointRightOnly.addEventListener('change', () => {
    const f = questions[selectedIdx].format;
    if (pointRightOnly.checked) {
      const outside = targetsOf(f).findIndex(target => Number.isFinite(target.x) && target.x < rightHalf.left);
      if (outside >= 0) {
        selectTarget(f, outside);
        pointAreaMessage.textContent = '箇所 ' + (outside + 1) + ' が左側にあります。右側へ移動してから、もう一度チェックしてください。';
        return;
      }
      f.answerArea = { ...rightHalf };
    } else {
      delete f.answerArea;
    }
    selectTarget(f, selectedTarget);
    syncEditorToModel();
  });
  pointTarget.addEventListener('change', () => selectTarget(questions[selectedIdx].format, Number(pointTarget.value)));
  document.getElementById('target-add').addEventListener('click', () => {
    const f = questions[selectedIdx].format;
    const targets = targetsOf(f);
    if (targets.length < 8) replaceTargets(f, [...targets, blankTarget()], targets.length);
  });
  document.getElementById('target-remove').addEventListener('click', () => {
    const f = questions[selectedIdx].format;
    const targets = targetsOf(f);
    if (targets.length > 1) replaceTargets(f, targets.filter((_, i) => i !== selectedTarget), selectedTarget);
  });
  function setImage(img, src, alt) {
    if (!src) {
      if (img.hasAttribute('src')) img.removeAttribute('src');
    } else if (img.getAttribute('src') !== src) {
      img.src = src;
    }
    img.alt = alt || '出題に使う画像';
  }
  function percent(value) { return Number.isFinite(value) ? Math.round(value * 1000) / 10 : ''; }
  function showFormatEditor(q) {
    const format = formats.normalizeFormat(q.format);
    const type = format.type;
    editType.value = type;
    document.getElementById('edit-answer-group').hidden = !['oral', 'text', 'point'].includes(type);
    document.querySelector('label[for="edit-answer"]').textContent = type === 'point' ? '公開する正解名（任意）' : '正解';
    document.getElementById('edit-choice').hidden = type !== 'choice';
    document.getElementById('edit-text-variants').hidden = type !== 'text';
    document.getElementById('edit-boolean').hidden = type !== 'boolean';
    document.getElementById('edit-point').hidden = type !== 'point';
    pointFile.value = '';
    pointReference.value = '';
    pointSearch.value = '';
    pointMessage.textContent = '';
    if (type === 'choice') {
      while (format.options.length < 2) format.options.push('');
      showChoices(format);
    }
    if (type === 'text') editVariants.value = format.aliases.join('\n');
    if (type === 'boolean') {
      document.querySelectorAll('[name="edit-bool"]').forEach(input => {
        input.checked = input.value === String(format.correct);
      });
    }
    if (type === 'point') {
      document.getElementById('point-controls').hidden = !format.image;
      pointAlt.value = format.alt || '';
      pointRule.value = format.rule === 'all' ? 'all' : 'any';
      pointSeconds.value = format.seconds ?? 10;
      selectTarget(format, selectedTarget);
    }
    setImage(pointImage, type === 'point' ? format.image : '', format.alt);
    updateControls();
  }
  function readFormat(previous) {
    const type = editType.value;
    if (type === 'choice') {
      const rows = [...optionRows.children];
      const correct = rows.findIndex(row => row.querySelector('[type=radio]').checked);
      return { type, options: rows.map(row => row.querySelector('[type=text]').value),
        correctIndex: correct < 0 ? null : correct };
    }
    if (type === 'boolean') {
      const checked = document.querySelector('[name="edit-bool"]:checked');
      return { type, correct: checked ? checked.value === 'true' : null };
    }
    if (type === 'text') return { type, aliases: editVariants.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) };
    if (type === 'point') {
      function coordinate(input, previousValue, low, high) {
        if (input.value === '') return null;
        if (input.validity.rangeUnderflow || input.validity.rangeOverflow) return previousValue;
        if (previousValue >= low && previousValue <= high && input.valueAsNumber === percent(previousValue)) return previousValue;
        return Math.min(high, Math.max(low, input.valueAsNumber / 100));
      }
      const area = formats.answerArea(previous);
      const targets = [...targetsOf(previous)];
      const target = targets[selectedTarget];
      targets[selectedTarget] = {
        x: coordinate(pointX, target.x, area.left, area.right),
        y: coordinate(pointY, target.y, area.top, area.bottom),
        radius: pointRadius.value === '' ? .08 : Math.min(.30, Math.max(.02, pointRadius.valueAsNumber / 100))
      };
      return { type, image: previous?.image || '', alt: pointAlt.value, targets, ...targets[0],
        ...(previous?.answerArea ? { answerArea: previous.answerArea } : {}),
        rule: pointRule.value, seconds: Math.min(120, Math.max(10, Math.round(Number(pointSeconds.value) || 10))) };
    }
    return { type: 'oral' };
  }
  // Keep the other formats on this draft while the editor is open. Only the
  // selected format goes into the room or the saved set.
  const formatDrafts = new WeakMap();
  editType.addEventListener('change', () => {
    const q = questions[selectedIdx];
    if (!q) return;
    const type = editType.value;
    imageSelection++;
    const drafts = formatDrafts.get(q) || new Map();
    if (q.format) drafts.set(q.format.type, q.format);
    formatDrafts.set(q, drafts);
    q.format = drafts.get(type) || { type };
    if (type === 'point' && !drafts.has(type)) {
      q.format = { type, image: '', alt: '', ...blankTarget(), targets: [blankTarget()], rule: 'any', seconds: 30 };
    }
    selectedTarget = 0;
    formatErrors.delete(q);
    showFormatEditor(q);
    syncEditorToModel();
  });
  document.getElementById('add-option').addEventListener('click', () => {
    const f = readFormat();
    if (f.options.length === 6) return;
    f.options.push('');
    showChoices(f);
    optionRows.lastElementChild.querySelector('[type=text]').focus();
    syncEditorToModel();
  });
  optionRows.addEventListener('click', e => {
    const button = e.target.closest('.choice-remove');
    if (!button) return;
    const index = [...optionRows.children].indexOf(button.parentElement);
    const f = readFormat();
    if (f.options.length <= 2) return;
    f.options.splice(index, 1);
    if (f.correctIndex === index) f.correctIndex = null;
    else if (Number.isInteger(f.correctIndex) && f.correctIndex > index) f.correctIndex--;
    showChoices(f);
    optionRows.children[Math.min(index, f.options.length - 1)].querySelector('[type=text]').focus();
    syncEditorToModel();
  });
  for (const field of [optionRows, editVariants, pointAlt, pointRule, document.getElementById('edit-boolean')]) {
    field.addEventListener('input', syncEditorToModelNoPush);
    field.addEventListener('change', syncEditorToModel);
  }
  function movePoint(x, y) {
    const f = questions[selectedIdx].format;
    if (!formats.inAnswerArea(f, { x, y })) {
      pointAreaMessage.textContent = f.answerArea
        ? 'ここには印を置けません。右の画像の青枠の中を選んでください。'
        : '画像の中を選んでください。';
      return;
    }
    pointAreaMessage.textContent = '';
    displayCoordinate(pointX, x);
    displayCoordinate(pointY, y);
    syncEditorToModel();
    renderMarkers(document.getElementById('point-markers'), targetsOf(questions[selectedIdx].format), selectedTarget);
  }
  function movePointBy(dx, dy) {
    const area = formats.answerArea(questions[selectedIdx].format);
    const x = pointX.value === '' ? (area.left + area.right) / 2 : pointX.valueAsNumber / 100;
    const y = pointY.value === '' ? (area.top + area.bottom) / 2 : pointY.valueAsNumber / 100;
    movePoint(Math.max(area.left, Math.min(area.right, x + dx)), Math.max(area.top, Math.min(area.bottom, y + dy)));
  }
  pointSurface.addEventListener('click', e => {
    if (!e.detail) {
      movePointBy(0, 0);
      return;
    }
    const box = pointImage.getBoundingClientRect();
    if (box.width && box.height) movePoint((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  });
  pointSurface.addEventListener('keydown', e => {
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const offset = offsets[e.key];
    if (!offset) return;
    e.preventDefault();
    const step = e.shiftKey ? .05 : .01;
    movePointBy(offset[0] * step, offset[1] * step);
  });
  for (const field of [pointX, pointY, pointRadius, pointSeconds]) {
    function positionError() {
      if (field !== pointX && field !== pointY) return '';
      if (!field.validity.rangeUnderflow && !field.validity.rangeOverflow) return '';
      return (field === pointX ? '左' : '上') + 'から ' + field.min + '〜' + field.max + '% の範囲で指定してください。';
    }
    field.addEventListener('input', () => {
      pointAreaMessage.textContent = positionError();
      syncEditorToModelNoPush();
      renderMarkers(document.getElementById('point-markers'), targetsOf(questions[selectedIdx].format), selectedTarget);
    });
    field.addEventListener('change', () => {
      const error = positionError();
      syncEditorToModel();
      const format = questions[selectedIdx].format;
      pointSeconds.value = format.seconds;
      selectTarget(format, selectedTarget);
      pointAreaMessage.textContent = error;
    });
  }
  async function decodePointFile(file) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('PNG・JPEG・WebPの画像を選んでください。');
    const source = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = source;
      await img.decode();
      return img;
    } finally { URL.revokeObjectURL(source); }
  }
  function comparePictures(images) {
    const panelWidth = 600, gap = 12, heading = 52;
    const heights = images.map(img => panelWidth * img.naturalHeight / img.naturalWidth);
    const panelHeight = Math.min(720, Math.max(...heights));
    const canvas = document.createElement('canvas');
    canvas.width = 2 * panelWidth + gap;
    canvas.height = Math.ceil(heading + panelHeight);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f6f2e7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let answerArea;
    images.forEach((img, i) => {
      const left = i * (panelWidth + gap);
      ctx.fillStyle = '#283746';
      ctx.fillRect(left, 0, panelWidth, heading);
      ctx.fillStyle = '#fff9e9';
      ctx.font = 'bold 27px sans-serif';
      ctx.fillText(i ? '右　探す画像' : '左　見本', left + 16, 35);
      const scale = Math.min(panelWidth / img.naturalWidth, panelHeight / img.naturalHeight);
      const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
      const x = left + (panelWidth - w) / 2;
      const y = heading + (panelHeight - h) / 2;
      ctx.drawImage(img, x, y, w, h);
      if (i === 1) {
        // Resizing the full canvas below preserves these image-relative coordinates.
        answerArea = {
          left: x / canvas.width, top: y / canvas.height,
          right: Math.min(1, (x + w) / canvas.width), bottom: Math.min(1, (y + h) / canvas.height)
        };
      }
    });
    return { src: canvas, answerArea };
  }
  async function preparePointImage(files) {
    const images = await Promise.all(files.map(decodePointFile));
    const { src, answerArea } = images.length === 1 ? { src: images[0] } : comparePictures(images);
    const width = src.naturalWidth || src.width, height = src.naturalHeight || src.height;
    for (const longest of [images.length === 2 ? 1200 : 900, 720, 540, 360]) {
      const scale = Math.min(1, longest / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
      for (const quality of [.85, .65]) {
        let data = canvas.toDataURL('image/webp', quality);
        if (!data.startsWith('data:image/webp;')) data = canvas.toDataURL('image/jpeg', quality);
        if (data.length <= formats.MAX_IMAGE_LENGTH) return { image: data, answerArea };
      }
    }
    throw new Error('画像を小さくして選び直してください。');
  }
  let imageSelection = 0;
  async function applyPointImage(files) {
    const q = questions[selectedIdx];
    if (!q) return;
    const version = ++imageSelection;
    pointMessage.textContent = '画像を読み込んでいます…';
    try {
      const { image, answerArea } = await preparePointImage(files);
      if (imageSelection !== version || questions[selectedIdx] !== q || q.format?.type !== 'point') return;
      const format = { ...q.format, image, ...blankTarget(), targets: [blankTarget()] };
      if (answerArea) format.answerArea = answerArea;
      else delete format.answerArea;
      const sizeError = formats.setSizeError(questions.map(it => it === q ? { ...q, format } : it));
      if (sizeError) throw new Error(sizeError);
      q.format = format;
      formatErrors.delete(q);
      selectedTarget = 0;
      showFormatEditor(q);
      syncEditorToModel();
      pointMessage.textContent = files.length === 2 ? '見本と探す画像を並べました。右側に正解の箇所を置いてください。' : '画像を用意しました。正解の位置を指定してください。';
    } catch (error) {
      if (imageSelection === version && questions[selectedIdx] === q) pointMessage.textContent =
        error.name === 'EncodingError' ? '画像を読み込めませんでした。別の画像を選んでください。' : error.message;
    } finally {
      if (imageSelection === version && questions[selectedIdx] === q) pointFile.value = '';
    }
  }
  pointFile.addEventListener('change', () => {
    if (pointFile.files[0]) applyPointImage([pointFile.files[0]]);
  });
  document.getElementById('point-compose').addEventListener('click', () => {
    if (!pointReference.files[0] || !pointSearch.files[0]) {
      pointMessage.textContent = '見本と探す画像を1枚ずつ選んでください。';
      return;
    }
    applyPointImage([pointReference.files[0], pointSearch.files[0]]);
  });
  function syncEditorToModel() {
    readEditorFieldsIntoModel();
    renderQList();
    pushQuestions();
  }
  function syncEditorToModelNoPush() {
    readEditorFieldsIntoModel();
    if (selectedIdx >= 0) updateListRowPreview(selectedIdx);
    updateControls();
  }
  let saveTimer;
  function scheduleSave() {
    draftChanged = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => pushQuestions(), 650);
  }
  qEditWrap.addEventListener('input', scheduleSave);
  editText.addEventListener('input', () => {
    if (selectedIdx < 0) return;
    questions[selectedIdx].text = editText.value;
    updateListRowPreview(selectedIdx);
    updateControls();
  });
  editText.addEventListener('change', () => {
    readEditorFieldsIntoModel();
    pushQuestions();
    renderQList();
  });
  editAnswer.addEventListener('input', syncEditorToModelNoPush);
  editAnswer.addEventListener('change', syncEditorToModel);
  editPoints.addEventListener('input', syncEditorToModelNoPush);
  editPoints.addEventListener('change', syncEditorToModel);
  editExplanation.addEventListener('input', syncEditorToModelNoPush);
  editExplanation.addEventListener('change', syncEditorToModel);

  document.getElementById('btn-add-question').addEventListener('click', () => {
    if (questions.length >= 200) { status.textContent = '1セットに用意できる問題は200問までです。'; return; }
    questions.push({
      id: 'q' + Math.random().toString(36).slice(2, 10),
      text: '',
      answer: '',
      explanation: '',
      ...(lastState?.teamScoring === 'race' ? { format: { type: 'choice' } } : {}),
      points: 1
    });
    selectedIdx = questions.length - 1;
    loadEditor();
    pushQuestions();
    renderQList();
    qListEl.scrollTop = qListEl.scrollHeight;
    editText.focus();
  });
  document.getElementById('prepare-first').addEventListener('click', () => {
    document.getElementById('btn-add-question').click();
  });
  document.getElementById('prepare-set').addEventListener('click', () => {
    document.getElementById('btn-open-sets').click();
  });
  document.getElementById('prepare-race').addEventListener('click', async event => {
    if (questions.length || !hostReady) return;
    const button = event.currentTarget;
    const racing = lastState?.teamScoring === 'race';
    button.disabled = true;
    try {
      const response = await fetch('/examples/answer-formats.json?v=spot2');
      if (!response.ok) throw new Error();
      const sample = await response.json();
      const list = QuizSetsStore.validateImport(racing
        ? sample.questions.filter(q => q.format && q.format.type !== 'oral') : sample.questions);
      await verifyQuestionImages(list);
      if (questions.length || !hostReady || (lastState?.teamScoring === 'race') !== racing || lastState.teamLocked || lastState.qNumber) return;
      prepareList(list, racing ? '一斉回答のお試し' : '5つの回答形式');
    } catch {
      status.textContent = '例題を読み込めませんでした。もう一度お試しください。';
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById('back-to-list').addEventListener('click', () => {
    const row = qListEl.children[selectedIdx];
    (row?.querySelector('.body') || document.getElementById('btn-add-question')).focus();
  });
  document.getElementById('btn-shuffle-questions').addEventListener('click', async () => {
    if (questions.length < 2) return;
    if (!await confirmAction('出題順を入れ替えますか？', 'リストの' + questions.length + '問をランダムに並べ替えます。', '並べ替える', false)) return;
    // Fisher-Yates シャッフル
    for (let i = questions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [questions[i], questions[j]] = [questions[j], questions[i]];
    }
    selectedIdx = -1;
    pushQuestions();
    renderQList();
    loadEditor();
  });
  document.getElementById('btn-clear-questions').addEventListener('click', async () => {
    if (!questions.length) return;
    if (!await confirmAction('問題リストを空にしますか？', '編集中の' + questions.length + '問が消えます。保存済みのセットは残ります。', '空にする')) return;
    questions = [];
    selectedIdx = -1;
    status.textContent = '問題リストを空にしました。';
    pushQuestions();
    renderQList();
    loadEditor();
    document.getElementById('btn-add-question').focus({ preventScroll: true });
  });
  let renamingSetId = null;
  function openSetName(id, name) {
    renamingSetId = id;
    document.getElementById('name-title').textContent = id ? 'セット名を変更' : '問題セットを保存';
    document.getElementById('save-feedback').textContent = '';
    const input = document.getElementById('set-name');
    input.value = name;
    openModal('name-dialog');
    input.focus();
    input.select();
  }
  document.getElementById('btn-save-set').addEventListener('click', () => {
    openSetName(null, 'クイズ ' + new Date().toLocaleDateString('ja-JP'));
  });
  document.getElementById('set-name-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('set-name').value.trim();
    const feedback = document.getElementById('save-feedback');
    if (!name) { feedback.textContent = 'セット名を入力してください。'; return; }
    try {
      if (renamingSetId) {
        QuizSetsStore.update(renamingSetId, { name });
        refreshSets();
      } else {
        readEditorFieldsIntoModel();
        const error = draftError(questions);
        if (error) { feedback.textContent = error; return; }
        QuizSetsStore.save(name, questions);
      }
      closeModal('name-dialog');
      status.textContent = '「' + name + '」をこのブラウザに保存しました。';
    } catch (error) { feedback.textContent = error.message; }
  });

  function downloadJsonFile(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Only one save travels at a time. Indices always refer to the last
  // acknowledged revision, never to a draft still in flight.
  let draftChanged = false, savedQuestions = [], saving = false, pendingSave = null;
  function pushQuestions(callback) {
    clearTimeout(saveTimer);
    if (unresolvedDraft) {
      callback?.(false);
      return;
    }
    draftChanged = true;
    if (!hostReady) {
      if (typeof callback === 'function') callback(false);
      return;
    }
    readEditorFieldsIntoModel();
    const reason = draftError(questions);
    if (reason) {
      status.textContent = reason;
      if (typeof callback === 'function') callback(false);
      return;
    }
    const snapshot = JSON.stringify(questions);
    if (saving) {
      if (pendingSave?.snapshot === snapshot) {
        if (callback) pendingSave.callbacks.push(callback);
      } else {
        pendingSave?.callbacks.forEach(cb => cb(false));
        pendingSave = { snapshot, callbacks: callback ? [callback] : [] };
      }
      return;
    }
    if (snapshot === JSON.stringify(savedQuestions)) {
      draftChanged = false;
      callback?.(true);
      return;
    }
    const list = JSON.parse(snapshot);
    const positions = new Map(savedQuestions.map((q, index) => [q.id, index]));
    const compactList = list.map(q => {
      const index = positions.get(q.id);
      if (index === undefined) return q;
      const previous = savedQuestions[index];
      if (compactQuestions && JSON.stringify(q) === JSON.stringify(previous)) return index;
      // A changed caption or target still reuses that question's picture.
      if (q.format?.type !== 'point' || !q.format.image || q.format.image !== previous.format?.image) return q;
      const {image, ...format} = q.format;
      return { ...q, format: { ...format, reuseImage: true } };
    });
    saving = true;
    function finish(res) {
      if (res?.error === 'missing_image' && hostReady && compactList.some(q => q.format?.reuseImage)) {
        hostEmit('host:setQuestions', { questions: list, compact: true, baseRevision: questionRevision }, done);
      } else done(res);
    }
    function done(res) {
      saving = false;
      const next = pendingSave;
      pendingSave = null;
      const current = snapshot === JSON.stringify(questions);
      if (res?.ok) {
        savedQuestions = list;
        questionRevision = res.questionRevision;
      }
      draftChanged = !res?.ok || !current;
      if (res?.error === 'stale_list' && hostReady && socket.connected) {
        // Re-read the room before retrying any edits based on a lost reply.
        // Never replay a start command after the connection changes.
        callback?.(false);
        next?.callbacks.forEach(cb => cb(false));
        socket.disconnect().connect();
        return;
      }
      if (!res?.ok && hostReady) status.textContent = res?.message || '問題を部屋に反映できませんでした。接続を確認してください。';
      callback?.(!!res?.ok && current && (!next || next.snapshot === snapshot));
      if (next) {
        if (next.snapshot === snapshot || !hostReady || next.snapshot !== JSON.stringify(questions)) {
          next.callbacks.forEach(cb => cb(hostReady && !!res?.ok && current && next.snapshot === snapshot));
        } else pushQuestions(ok => next.callbacks.forEach(cb => cb(ok)));
      }
    }
    hostEmit('host:setQuestions', { questions: compactList, compact: true, baseRevision: questionRevision }, finish);
  }

  // ===== セット管理モーダル =====
  // A native modal keeps the live clocks and incoming messages running while the host decides.
  function confirmAction(title, notice, action, destructive = true, cancel = 'キャンセル') {
    const dialog = document.getElementById('confirm-action');
    if (dialog.open || !hostReady) return Promise.resolve(false);
    dialog.returnValue = '';
    dialog.querySelector('[value="cancel"]').textContent = cancel;
    document.getElementById('action-title').textContent = title;
    document.getElementById('action-notice').textContent = notice;
    const button = document.getElementById('action-accept');
    button.textContent = action;
    button.classList.toggle('destructive', destructive);
    openModal(dialog.id);
    return new Promise(resolve => {
      // The browser can postpone a dialog's close event until this tab is visible again.
      // Dispatch an explicit decision before a host switches to the projector.
      const cancel = () => {
        if (dialog.open) return;
        dialog.removeEventListener('submit', decide);
        dialog.removeEventListener('close', cancel);
        resolve(false);
      };
      function decide(event) {
        event.preventDefault();
        dialog.removeEventListener('close', cancel);
        dialog.removeEventListener('submit', decide);
        closeModal(dialog.id);
        resolve(hostReady && event.submitter?.value === 'accept');
      }
      dialog.addEventListener('submit', decide);
      dialog.addEventListener('close', cancel);
    });
  }
  function openModal(id) {
    const dialog = document.getElementById(id);
    if (!dialog.open) {
      dialog.classList.add('open');
      dialog.showModal();
    }
  }
  function closeModal(id) {
    const dialog = document.getElementById(id);
    if (dialog.open) dialog.close();
    dialog.classList.remove('open');
  }
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      dialog.classList.remove('open');
      if (openMenu && dialog.contains(openMenu.trigger)) closeQuestionMenu();
    });
    dialog.addEventListener('cancel', e => {
      if (openMenu && dialog.contains(openMenu.trigger)) {
        e.preventDefault();
        closeQuestionMenu(true);
        return;
      }
      if (dialog.id === 'results-backdrop') {
        e.preventDefault();
        hostEmit('host:hideResults');
      }
    });
  });
  document.querySelectorAll('[data-close-modal]').forEach(b => {
    b.addEventListener('click', () => closeModal(b.getAttribute('data-close-modal')));
  });
  document.getElementById('btn-open-sets').addEventListener('click', async () => {
    openModal('modal-sets');
    await refreshSets();
  });
  // tabs
  document.querySelectorAll('#modal-sets .tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#modal-sets .tab').forEach(t => { t.classList.toggle('active', t === tab); t.setAttribute('aria-pressed', String(t === tab)); });
      const target = tab.getAttribute('data-tab');
      document.getElementById('btn-refresh-sets').hidden = target !== 'list';
      document.querySelectorAll('#modal-sets .tab-pane').forEach(p => {
        p.style.display = p.getAttribute('data-pane') === target ? '' : 'none';
      });
    });
  });
  document.getElementById('btn-refresh-sets').addEventListener('click', refreshSets);
  function refreshSets() {
    if (!window.QuizSetsStore) return;
    closeQuestionMenu();
    document.getElementById('set-load-feedback').textContent = '';
    const sets = QuizSetsStore.list();
    const list = document.getElementById('set-list');
    list.innerHTML = '';
    if (!sets.length) {
      list.innerHTML = '<p class="muted-note">このブラウザには、まだ問題セットがありません。</p>';
      return;
    }
    sets.forEach(s => {
      const it = document.createElement('div');
      it.className = 'item';
      it.innerHTML = `
        <div>
          <div class="name">${escapeHtml(s.name)}</div>
          <div class="meta">${s.count}問　${new Date(s.updatedAt).toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' })} 更新</div>
        </div>
        <button class="btn small" data-act="load">このセットを使う</button>
        <button class="menu-trigger" data-act="menu" aria-expanded="false"></button>
        <div class="question-menu" hidden>
          <button data-act="export">書き出す</button>
          <button data-act="rename">名前を変更</button>
          <button data-act="del" class="delete-action">削除</button>
        </div>`;
      for (const button of it.querySelectorAll('button')) button.dataset.id = s.id;
      it.querySelector('.menu-trigger').setAttribute('aria-label', s.name + 'の操作');
      list.appendChild(it);
    });
    list.onclick = async (e) => {
      const t = e.target.closest('button[data-act]');
      if (!t) return;
      const id = t.getAttribute('data-id');
      const act = t.getAttribute('data-act');
      if (act === 'menu') {
        toggleQuestionMenu(t);
        return;
      }
      closeQuestionMenu(true);
      if (act === 'load') {
        const set = QuizSetsStore.get(id);
        if (!set) return;
        try {
          await verifyQuestionImages(set.questions);
        } catch (error) {
          document.getElementById('set-load-feedback').textContent = error.message;
          return;
        }
        if (!document.getElementById('modal-sets').open || !(await approveReplacement(set.name, set.questions.length))) return;
        questions = set.questions.map(q => ({ ...q }));
        selectedIdx = questions.length ? 0 : -1;
        status.textContent = '「' + set.name + '」の' + questions.length + '問を用意しました。';
        loadEditor();
        pushQuestions();
        renderQList();
        qListEl.scrollTop = 0;
        closeModal('modal-sets');
      } else if (act === 'export') {
        const data = QuizSetsStore.exportJson(id);
        if (!data) return;
        downloadJsonFile(`quiz-set-${id}.json`, data);
      } else if (act === 'rename') {
        const set = QuizSetsStore.get(id);
        if (set) openSetName(id, set.name);
      } else if (act === 'del') {
        const set = QuizSetsStore.get(id);
        if (!set || !await confirmAction('保存したセットを削除しますか？', '「' + set.name + '」をこのブラウザから削除します。元には戻せません。', '削除する')) return;
        try {
          QuizSetsStore.remove(id);
          refreshSets();
        } catch (error) { document.getElementById('set-load-feedback').textContent = error.message; }
      }
    };
  }

  function approveReplacement(name, count) {
    return !questions.length || confirmAction('問題を入れ替えますか？', '編集中の' + questions.length + '問を「' + name + '」の' + count + '問に置き換えます。未保存の変更は消えます。', '入れ替える');
  }
  async function verifyQuestionImages(list) {
    // The file header alone cannot tell whether a picture was truncated.
    const checked = new Set();
    for (const [index, q] of list.entries()) {
      const src = q.format?.type === 'point' && q.format.image;
      if (!src || checked.has(src)) continue;
      const image = new Image();
      image.src = src;
      try {
        await image.decode();
      } catch {
        throw new Error('第' + (index + 1) + '問の画像を読み込めません。元の画像を確認してください。');
      }
      checked.add(src);
    }
  }
  async function readImport() {
    const file = document.getElementById('import-file').files[0];
    if (!file) throw new Error('問題セットのファイルを選んでください。');
    if (file.size > 8 * 1024 * 1024) throw new Error('8 MB以下のファイルを選んでください。');
    let obj;
    try { obj = JSON.parse(await file.text()); }
    catch { throw new Error('ファイルを読めませんでした。書き出したJSONファイルを選んでください。'); }
    const list = QuizSetsStore.validateImport(obj && obj.questions);
    await verifyQuestionImages(list);
    const name = document.getElementById('import-name').value.trim() || (typeof obj.name === 'string' && obj.name.trim()) || file.name.replace(/\.json$/i, '');
    return { name, list };
  }
  function prepareList(list, name) {
    questions = list;
    selectedIdx = 0;
    loadEditor();
    renderQList();
    qListEl.scrollTop = 0;
    pushQuestions(ok => {
      if (ok) status.textContent = '「' + name + '」の' + list.length + '問を用意しました。';
    });
  }
  async function importFile(useNow) {
    const notice = document.getElementById('import-notice');
    const inputs = document.querySelectorAll('[data-pane=import] button, [data-pane=import] input');
    inputs.forEach(input => { input.disabled = true; });
    notice.textContent = '問題を確認しています…';
    try {
      const { name, list } = await readImport();
      notice.textContent = '';
      if (!document.getElementById('modal-sets').open) return;
      if (useNow) {
        if (!(await approveReplacement(name, list.length))) return;
        prepareList(list, name);
        closeModal('modal-sets');
      } else {
        QuizSetsStore.save(name, list);
        notice.textContent = '「' + name + '」の' + list.length + '問を保存しました。';
        refreshSets();
      }
      document.getElementById('import-file').value = '';
      document.getElementById('import-name').value = '';
    } catch (error) {
      notice.textContent = error.message;
    } finally {
      inputs.forEach(input => { input.disabled = false; });
    }
  }
  document.getElementById('btn-do-import').addEventListener('click', () => importFile(false));
  document.getElementById('btn-import-to-list').addEventListener('click', () => importFile(true));

  let soundPreview = null;
  function stopSoundPreview() {
    if (!soundPreview) return;
    soundPreview.audio.pause();
    soundPreview.button.textContent = '試聴';
    soundPreview = null;
  }
  document.getElementById('modal-sounds').addEventListener('close', stopSoundPreview);
  document.getElementById('music-shortcut').addEventListener('click', () => document.getElementById('btn-open-sounds').click());
  document.getElementById('btn-open-sounds').addEventListener('click', () => {
    openModal('modal-sounds');
    renderSoundConfig();
  });
  function renderSoundConfig() {
    const wrap = document.getElementById('sounds-config');
    const feedback = document.getElementById('sound-feedback');
    if (!sound || !window.SOUND_LABELS) {
      feedback.textContent = '音の設定を読み込めませんでした。接続を確認して司会席を再読み込みしてください。';
      return;
    }
    if (!window.QuizMusic) document.getElementById('music-controls').textContent =
      'BGMを使うには、接続を確認して司会席を再読み込みしてください。';
    feedback.textContent = '';
    wrap.innerHTML = '';
    const KEYS = window.SOUND_KEYS_ORDERED || ['deden', 'correct', 'wrong', 'buzz', 'countdown', 'countdownEnd'];
    KEYS.forEach(key => {
      const mode = sound.getMode(key);
      const localName = sound.getLocalName(key);
      const card = document.createElement('div');
      card.className = 'panel';
      card.innerHTML = `
        <h3>${SOUND_LABELS[key]}</h3>
        <div class="sound-row">
          <label for="sound-mode-${key}">音源</label>
          <select id="sound-mode-${key}" aria-label="${SOUND_LABELS[key]}の音源" data-role="mode" data-key="${key}">
            <option value="off"   ${mode === 'off'   ? 'selected' : ''}>鳴らさない</option>
            <option value="synth" ${mode === 'synth' ? 'selected' : ''}>内蔵の音</option>
            <option value="local" ${mode === 'local' ? 'selected' : ''}>自分のファイル</option>
          </select>
          <button class="btn small ghost" type="button" data-role="preview" data-key="${key}">試聴</button>
        </div>
        <div class="sound-row" data-role="local-row" style="${mode === 'local' ? '' : 'display:none;'}">
          <span>音源ファイル</span>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span data-role="file-name" style="font-size:12px;color:var(--muted);">${escapeHtml(localName) || '未選択'}</span>
            <input type="file" accept="audio/*" data-role="file" data-key="${key}" style="display:none;">
            <button class="btn small secondary" type="button" data-role="select" data-key="${key}">ファイル選択</button>
            <button class="btn small ghost" type="button" data-role="clear" data-key="${key}">クリア</button>
          </div>
        </div>`;
      updatePreview(card, key);
      wrap.appendChild(card);
    });

    function updatePreview(card, key) {
      const mode = sound.getMode(key);
      const noFile = !sound.getLocalName(key);
      card.querySelector('[data-role=preview]').disabled = mode === 'off' || mode === 'local' && noFile;
      card.querySelector('[data-role=clear]').disabled = noFile;
    }

    wrap.onchange = async (e) => {
      stopSoundPreview();
      const sel = e.target.closest('select[data-role="mode"]');
      if (sel) {
        const key = sel.getAttribute('data-key');
        const mode = sel.value;
        try {
          await sound.setMode(key, mode);
          feedback.textContent = '';
        } catch {
          sel.value = sound.getMode(key);
          feedback.textContent = '音源の設定を保存できませんでした。ブラウザーの保存設定を確認してください。';
          return;
        }
        // local-row の表示切替
        const card = sel.closest('.panel');
        const localRow = card.querySelector('[data-role="local-row"]');
        localRow.style.display = mode === 'local' ? '' : 'none';
        // ファイル名再表示（cache から）
        const nameEl = card.querySelector('[data-role="file-name"]');
        if (nameEl) nameEl.textContent = sound.getLocalName(key) || '未選択';
        updatePreview(card, key);
        return;
      }
      const fi = e.target.closest('input[data-role="file"]');
      if (fi) {
        const key = fi.getAttribute('data-key');
        const file = fi.files && fi.files[0];
        if (!file) return;
        try {
          await sound.setLocalFile(key, file);
          feedback.textContent = file.name + 'を保存しました。';
        } catch (error) {
          feedback.textContent = error?.message === 'unplayable'
            ? 'このファイルは再生できません。別の音源ファイルを選んでください。'
            : '音源を保存できませんでした。ブラウザーの空き容量と保存設定を確認してください。';
          fi.value = '';
          return;
        }
        // 反映
        const card = fi.closest('.panel');
        const sel2 = card.querySelector('select[data-role="mode"]');
        sel2.value = 'local';
        card.querySelector('[data-role="local-row"]').style.display = '';
        card.querySelector('[data-role="file-name"]').textContent = sound.getLocalName(key) || file.name;
        updatePreview(card, key);
        fi.value = '';
      }
    };

    wrap.onclick = (e) => {
      const t = e.target.closest('button[data-role]');
      if (!t) return;
      const key = t.getAttribute('data-key');
      const role = t.getAttribute('data-role');
      if (role === 'preview') {
        const wasPlaying = soundPreview?.button === t;
        stopSoundPreview();
        if (wasPlaying) return;
        unlockSound();
        const audio = sound.createPreview(key);
        if (!audio) {
          feedback.textContent = '音源を確認できません。もう一度ファイルを選んでください。';
          return;
        }
        t.textContent = '停止';
        soundPreview = { button: t, audio };
        audio.onended = () => { if (soundPreview?.audio === audio) stopSoundPreview(); };
        audio.play().catch(() => {
          if (soundPreview?.audio !== audio) return;
          stopSoundPreview();
          feedback.textContent = '音源を再生できませんでした。別のファイルを選んでください。';
        });
      } else if (role === 'select') {
        const card = t.closest('.panel');
        card.querySelector('input[data-role="file"]').click();
      } else if (role === 'clear') {
        stopSoundPreview();
        sound.clearLocalFile(key).then(() => {
          const card = t.closest('.panel');
          const sel = card.querySelector('select[data-role="mode"]');
          if (sel.value === 'local') sel.value = 'off';
          card.querySelector('[data-role="local-row"]').style.display = 'none';
          card.querySelector('[data-role="file-name"]').textContent = '未選択';
          updatePreview(card, key);
          sel.focus();
          feedback.textContent = '音源ファイルを削除しました。';
        }).catch(() => { feedback.textContent = '音源を削除できませんでした。ブラウザーの保存設定を確認してください。'; });
      }
    };
  }

  // ===== 出題コントロール =====
  // スライダーは「左=遅い／右=速い」だが、内部値 ms は逆方向 (小さいほど速い)。
  // そのため slider.value と ms を反転して扱う。
  const SPEED_MIN = 40, SPEED_MAX = 600;
  let editingSpeed = false;
  const sliderToMs = (v) => SPEED_MIN + SPEED_MAX - Number(v);
  const speedLabel = ms => '約' + Math.round(1000 / ms) + '字／秒';
  const msToSlider = (ms) => SPEED_MIN + SPEED_MAX - Number(ms);

  speedSlider.addEventListener('input', () => {
    editingSpeed = true;
    speedVal.textContent = speedLabel(sliderToMs(speedSlider.value));
  });
  speedSlider.addEventListener('change', () => {
    editingSpeed = false;
    hostEmit('host:setSpeed', { ms: sliderToMs(speedSlider.value) });
  });
  speedSlider.addEventListener('blur', () => { editingSpeed = false; });

  function startIndex() {
    if (lastState?.questionActive && hostCurrentIndex >= 0) {
      return questions.findIndex((q, i) => i > hostCurrentIndex && !questionError(q));
    }
    if (selectedIdx >= 0 && questions[selectedIdx]) return selectedIdx;
    if (hostCurrentIndex >= 0 && questions[hostCurrentIndex]) return hostCurrentIndex;
    return questions.findIndex(q => !questionError(q));
  }
  function canStart() {
    return hostReady && lastState && !titleActive && !(lastState.questionActive && !lastState.questionStartedAt && !lastState.questionSettled) &&
      !racePending(lastState) && !lastState.revealing && !lastState.answeringId && !lastState.results;
  }
  function racePending(state) {
    return !state.questionSettled && (!!state.race || (
      state.teamScoring === 'race' && state.questionActive && !!state.answerFormat && state.answerFormat.type !== 'oral'
    ));
  }
  function showLiveFormat(state) {
    const f = state.questionActive && state.answerFormat;
    const panel = document.getElementById('live-format');
    panel.hidden = !f || f.type === 'oral';
    if (panel.hidden) {
      setImage(document.getElementById('live-image'), '', '');
      return;
    }
    document.getElementById('live-format-label').textContent = formats.labels[f.type] + '　参加者の端末で回答・自動判定';
    const choices = document.getElementById('live-options');
    choices.hidden = f.type !== 'choice';
    if (!choices.hidden && (choices.children.length !== f.options.length ||
        f.options.some((value, i) => choices.children[i].textContent !== value))) {
      choices.replaceChildren(...f.options.map(value => {
        const li = document.createElement('li');
        li.textContent = value;
        return li;
      }));
    }
    document.getElementById('live-point').hidden = f.type !== 'point';
    setImage(document.getElementById('live-image'), f.type === 'point' ? f.image : '', f.alt);
  }
  function updateControls() {
    const state = lastState || {};
    const ready = hostReady && !!lastState && !state.results;
    const idx = startIndex();
    const start = document.getElementById('btn-start');
    start.disabled = !canStart() || idx < 0 || !!questionError(questions[idx]);
    start.textContent = idx < 0 ? (state.questionActive ? '次の問題なし' : '出題する') : '第' + ((state.qNumber || 0) + 1) + '問を出す';
    const automatic = state.answerFormat && state.answerFormat.type !== 'oral';
    const race = racePending(state);
    speedSlider.disabled = race;
    document.getElementById('speed-race-note').hidden = !race;
    document.getElementById('btn-correct').disabled = !ready || !state.answeringId || automatic;
    document.getElementById('btn-wrong').disabled = !ready || !state.answeringId || automatic;
    const paused = state.questionStartedAt && !state.revealing && !state.questionSettled && state.revealIndex < state.questionLength;
    document.getElementById('btn-resume').disabled = !ready || !paused || race;
    document.getElementById('btn-next').disabled = !ready || race || !!state.answeringId || !(state.nextQuestionIndex >= 0);
    const reveal = document.getElementById('btn-reveal-answer');
    reveal.textContent = race ? '締め切って正解を公開' : '正解を公開';
    reveal.disabled = !ready || !!state.answeringId || (race ? !state.questionStartedAt : !state.buzzOpen);
    const hasCompetitors = inTeams(state) ? QuizTeams.standings(state).length : state.players?.length;
    document.getElementById('btn-show-results').disabled = !ready || race || !!state.answeringId || !hasCompetitors;
    document.getElementById('btn-add-question').disabled = questions.length >= 200;
    document.getElementById('btn-save-set').disabled = !questions.length;
    document.getElementById('btn-clear-questions').disabled = !questions.length;
    document.getElementById('btn-shuffle-questions').disabled = questions.length < 2;
    document.getElementById('list-menu-trigger').disabled = !questions.length;
    document.querySelector('.judgement').hidden = !state.answeringId || automatic;
    start.hidden = !!state.questionActive && start.disabled;
    for (const id of ['btn-resume', 'btn-next', 'btn-reveal-answer']) {
      const control = document.getElementById(id);
      control.hidden = control.disabled;
    }
    const controls = document.querySelector('.question-controls');
    controls.hidden = (!questions.length && !state.questionActive) || !controls.querySelector('button:not([hidden])');
    stage.dataset.scene = state.questionActive
      ? (state.questionSettled ? 'settled' : state.answeringId ? 'answering' : 'live')
      : (questions.length ? 'ready' : 'empty');
    document.getElementById('btn-show-results').classList.toggle('finale', !!state.questionSettled && idx < 0);
    document.querySelector('.editor-heading').hidden = !questions[selectedIdx];
    document.getElementById('edit-title').textContent = (selectedIdx + 1) + '問目を編集';
    qEditEmpty.hidden = !questions.length || !!questions[selectedIdx];
    const prompt = document.getElementById('stage-prompt');
    prompt.hidden = !!(state.questionActive || titleActive);
    prompt.textContent = idx >= 0 && questions[idx].text.trim() ? questions[idx].text : questions.length ? '問題文を入力してください' : '問題を用意する';
    if (!prompt.hidden) qIndexEl.textContent = idx >= 0 ? 'リスト ' + (idx + 1) + ' / ' + questions.length : '';
    const key = state.questionActive ? currentAnswer : questions[idx];
    const raceHelp = document.getElementById('race-mode-help');
    const practice = document.getElementById('race-practice');
    practice.hidden = !ready || state.teamLocked || !!state.qNumber || !!questions.length;
    if (!practice.hidden) {
      const racing = state.teamScoring === 'race';
      practice.querySelector('strong').textContent = racing ? '一斉回答のお試し' : '例題で遊ぶ';
      practice.querySelector('span').textContent = (racing ? '' : '口頭・') + '選択式・文字入力・○×・間違い探し';
      document.getElementById('prepare-race').textContent = racing ? '例題4問を読み込む' : '例題5問を読み込む';
    }
    raceHelp.hidden = state.teamScoring !== 'race' || !!state.race || (!state.questionActive && !key);
    if (!raceHelp.hidden) {
      const type = state.questionActive ? state.answerFormat?.type : key.format?.type;
      raceHelp.textContent = type && type !== 'oral'
        ? '一斉回答・自動判定　各組の最初の正解に配点。早い順に＋3点、＋2点、＋1点。'
        : '口頭の問題は通常早押しです。回答を聞いて司会が正誤を判定します。';
    }
    const solution = formats.solution(key);
    const keyPanel = document.getElementById('answer-key');
    keyPanel.hidden = !solution.point && (!solution.answer || !!state.explanation);
    document.getElementById('answer-key-value').textContent = solution.answer;
    document.getElementById('key-point').hidden = !solution.point;
    setImage(document.getElementById('key-image'), solution.point ? key.format.image : '', key?.format?.alt);
    if (solution.point) {
      const holder = document.getElementById('key-markers');
      holder.style.clipPath = key.format.answerArea ? 'inset(' + areaInset(formats.answerArea(key.format)) + ')' : '';
      renderMarkers(holder, targetsOf(key.format));
    }
    const readiness = document.getElementById('edit-readiness');
    const error = questions[selectedIdx] ? questionError(questions[selectedIdx]) : '';
    readiness.hidden = !error;
    if (readiness.textContent !== error) readiness.textContent = error;
    showLiveFormat(state);
    const opening = !state.qNumber && !!questions.length && !state.results;
    document.getElementById('stage-actions').hidden = prompt.hidden || (!!questions.length && !opening);
    document.getElementById('btn-opening').hidden = !opening;
    document.getElementById('prepare-first').hidden = !!questions.length;
    document.getElementById('prepare-set').hidden = !!questions.length;
  }
  document.getElementById('btn-start').addEventListener('click', () => {
    const index = startIndex();
    if (!canStart() || index < 0 || questionError(questions[index])) return;
    unlockSound();
    readEditorFieldsIntoModel();
    requestQuestion(index);
  });
  function progressAction(event) {
    if (!lastState || startRequest) return;
    const { qNumber, currentIndex, answeringId, answerDeadline } = lastState;
    hostEmit(event, { qNumber, currentIndex,
      ...(event === 'host:resumeQuestion' ? { answeringId, answerDeadline } : {}) });
  }
  document.getElementById('btn-reveal-answer').addEventListener('click', () => progressAction('host:showExplanation'));
  document.getElementById('btn-resume').addEventListener('click', () => {
    unlockSound();
    progressAction('host:resumeQuestion');
  });
  document.getElementById('btn-next').addEventListener('click', event => {
    if (event.detail > 1) return;
    unlockSound();
    progressAction('host:nextQuestion');
  });
  for (const verdict of ['correct', 'wrong']) {
    document.getElementById('btn-' + verdict).addEventListener('click', event => {
      if (event.detail > 1 || !lastState?.answeringId || lastState.answerFormat?.type && lastState.answerFormat.type !== 'oral') return;
      unlockSound();
      const { answeringId, answerDeadline } = lastState;
      hostEmit('host:' + verdict, { answeringId, answerDeadline });
    });
  }
  document.getElementById('btn-reset-scores').addEventListener('click', async () => {
    if (!await confirmAction('得点をリセットしますか？', inTeams(lastState) ? '全チームと参加者の得点を0に戻します。' : '全員の得点を0に戻します。', '0点に戻す')) return;
    hostEmit('host:resetScores');
  });

  document.getElementById('btn-home').addEventListener('click', async () => {
    if (!await confirmAction('部屋 ' + roomCode + ' を閉じますか？', '全員が退室します。今回の得点と、セットに保存していない問題は消えます。', '部屋を閉じる')) return;
    hostEmit('host:closeRoom', {}, (res) => {
      if (!res || !res.ok) { status.textContent = '終了を確認できませんでした。接続を確認してください。'; return; }
      try {
        sessionStorage.removeItem(tokenKey);
        if (sessionStorage.getItem('hostRoomCode') === roomCode) sessionStorage.removeItem('hostRoomCode');
      } catch {}
      location.replace('/');
    });
  });

  // ===== お助けアイテム（主催者設定） =====
  const itemsEnabledEl = document.getElementById('items-enabled');
  const itemsLockNote = document.getElementById('items-lock-note');
  const hostItemsConfig = document.getElementById('host-items-config');
  const hostItemFeed = document.getElementById('host-item-feed');
  let hostItemsState = { enabled: false, configLocked: false, enabledIds: [] };

  function appendHostItemFeed(msg) {
    if (window.QuizItemLog && window.QuizItemArt) return QuizItemLog.append(hostItemFeed, msg);
    const line = document.createElement('div');
    line.className = 'item-feed-msg';
    line.textContent = msg.text;
    hostItemFeed.append(line);
    while (hostItemFeed.childElementCount > 25) hostItemFeed.firstElementChild.remove();
    hostItemFeed.scrollTop = hostItemFeed.scrollHeight;
  }
  function usableItem(def) {
    return !(inTeams(lastState) && def.individualOnly);
  }
  function selectedItems() {
    return window.ITEM_CATALOG.filter(item => usableItem(item) && hostItemsState.enabledIds.includes(item.id));
  }
  function renderHostItemsConfig() {
    if (!hostItemsConfig || !window.ITEM_CATALOG || !itemsEnabledEl) return;
    const locked = hostItemsState.configLocked;
    const enabled = hostItemsState.enabled;
    const enabledIds = hostItemsState.enabledIds;

    itemsEnabledEl.checked = enabled;
    itemsEnabledEl.disabled = locked;
    itemsEnabledEl.parentElement.classList.toggle('locked', locked);

    const checkAllBtn = document.getElementById('items-check-all');
    const checkNoneBtn = document.getElementById('items-check-none');
    const bulkDisabled = locked || !enabled;
    if (checkAllBtn) checkAllBtn.disabled = bulkDisabled;
    if (checkNoneBtn) checkNoneBtn.disabled = bulkDisabled;

    document.getElementById('item-options').hidden = !enabled;
    const teamNote = document.getElementById('team-item-note');
    teamNote.hidden = !inTeams(lastState);
    if (!teamNote.hidden) {
      const individual = window.ITEM_CATALOG.filter(def => def.individualOnly).map(def => def.name);
      teamNote.textContent = '得点ボーナスは各チーム1つまで。仲間の誰が正解しても有効です。シールドは本人だけを守ります。' +
        individual.join('、') + 'は個人戦専用です。';
    }
    itemsLockNote.textContent = locked
      ? 'この試合で使える種類は確定しています。'
      : '使う種類を選んでください。第1問を出すと確定します。';
    if (!hostItemsConfig.childElementCount) window.ITEM_CATALOG.forEach(def => {
      const lab = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = def.id;
      lab.appendChild(cb);
      const nameSpan = document.createElement('span');
      nameSpan.className = 'item-config-name';
      if (window.QuizItemArt) nameSpan.append(QuizItemArt.icon(def.id));
      nameSpan.append(def.name);
      lab.appendChild(nameSpan);
      if (def.desc) {
        const descSpan = document.createElement('span');
        descSpan.className = 'item-config-desc';
        descSpan.textContent = def.desc;
        lab.appendChild(descSpan);
      }
      hostItemsConfig.appendChild(lab);
    });
    for (const cb of hostItemsConfig.querySelectorAll('input')) {
      const hidden = !usableItem(window.ITEM_CATALOG.find(def => def.id === cb.value));
      cb.parentElement.hidden = hidden;
      cb.checked = enabled && enabledIds.includes(cb.value);
      cb.disabled = bulkDisabled || hidden;
      cb.parentElement.classList.toggle('locked', bulkDisabled);
    }
    renderHostGrantPanel();
  }
  function getHostItemsConfigPayload() {
    return { itemsEnabled: hostItemsState.enabled, enabledIds: [...hostItemsState.enabledIds] };
  }
  function syncHostItemsFromState(state) {
    if (!state) return;
    hostItemsState.enabled = state.itemsEnabled === true;
    if (state.itemsConfigLocked === false) {
      hostItemsState.configLocked = false;
      renderHostItemsConfig();
    } else if (state.itemsConfigLocked === true && !hostItemsState.configLocked) {
      hostItemsState.configLocked = true;
      if (state.itemsEnabled === false) hostItemsState.enabled = false;
      renderHostItemsConfig();
    }
  }
  function pushHostItemsConfig(cb) {
    if (!roomCode) {
      if (typeof cb === 'function') cb({ ok: false, error: 'no_room' });
      return;
    }
    if (hostItemsState.configLocked) {
      renderHostItemsConfig();
      if (typeof cb === 'function') cb({ ok: false, error: 'locked' });
      return;
    }
    const payload = getHostItemsConfigPayload();
    hostEmit('host:setItemsConfig', {
      enabled: payload.itemsEnabled,
      enabledIds: payload.enabledIds
    }, (res) => {
      if (res && !res.ok && res.error === 'locked') {
        hostItemsState.configLocked = true;
        renderHostItemsConfig();
      }
      if (typeof cb === 'function') cb(res);
    });
  }
  function requestQuestion(index) {
    if (startRequest || !canStart() || !questions[index]) return;
    const { qNumber } = lastState;
    const question = questions[index];
    const request = startRequest = {};
    pushQuestions(ok => {
      if (startRequest !== request) return;
      if (ok && questions[index] === question && lastState.qNumber === qNumber && canStart()) {
        hostStartQuestionAt(index, qNumber, question.id, request);
      } else startRequest = null;
    });
  }
  function hostStartQuestionAt(index, qNumber, questionId, request) {
    const error = questionError(questions[index]);
    if (error) { startRequest = null; status.textContent = error; return; }
    hostItemsState.enabled = !!(itemsEnabledEl && itemsEnabledEl.checked);
    const cfg = getHostItemsConfigPayload();
    hostEmit('host:startQuestionAt', {
      index,
      qNumber,
      questionId,
      itemsEnabled: cfg.itemsEnabled,
      enabledIds: cfg.enabledIds
    }, (res) => {
      if (startRequest !== request) return;
      startRequest = null;
      if (res && !res.ok) {
        if (res.error === 'stale_question' || res.error === 'busy') return;
        status.textContent = res.message || '出題できませんでした。接続と問題リストを確認してください。';
      } else if (res && res.ok) {
        stage.setAttribute('tabindex', '-1');
        stage.focus({ preventScroll: true });
        stage.scrollIntoView({ block: 'start' });
      }
    });
  }
  if (itemsEnabledEl) {
    itemsEnabledEl.addEventListener('change', () => {
      hostItemsState.enabled = itemsEnabledEl.checked;
      renderHostItemsConfig();
      pushHostItemsConfig();
    });
  }
  if (hostItemsConfig) {
    hostItemsConfig.addEventListener('change', () => {
      hostItemsState.enabledIds = Array.from(hostItemsConfig.querySelectorAll('input:checked'), input => input.value);
      pushHostItemsConfig();
    });
  }
  const itemsCheckAllBtn = document.getElementById('items-check-all');
  const itemsCheckNoneBtn = document.getElementById('items-check-none');
  function setAllItemTypes(checked) {
    if (hostItemsState.configLocked || !itemsEnabledEl || !itemsEnabledEl.checked) return;
    if (!hostItemsConfig) return;
    hostItemsConfig.querySelectorAll('input[type=checkbox]').forEach(cb => {
      if (!cb.disabled) cb.checked = checked;
    });
    hostItemsState.enabledIds = Array.from(hostItemsConfig.querySelectorAll('input:checked'), input => input.value);
    renderHostItemsConfig();
    pushHostItemsConfig();
  }
  if (itemsCheckAllBtn) {
    itemsCheckAllBtn.addEventListener('click', () => setAllItemTypes(true));
  }
  if (itemsCheckNoneBtn) {
    itemsCheckNoneBtn.addEventListener('click', () => setAllItemTypes(false));
  }
  socket.on('itemHostState', (st) => {
    if (!st) return;
    const locked = st.configLocked === true;
    hostItemsState.configLocked = locked;
    hostItemsState.enabled = !!st.enabled;
    hostItemsState.enabledIds = Array.isArray(st.enabledIds) ? st.enabledIds : [];
    renderHostItemsConfig();
    if (hostItemFeed && Array.isArray(st.feed)) {
      hostItemFeed.innerHTML = '';
      st.feed.forEach(appendHostItemFeed);
    }
  });
  socket.on('itemFeed', (msg) => {
    if (msg && msg.text) appendHostItemFeed(msg);
  });

  const hostItemGrantPanel = document.getElementById('host-item-grant-panel');
  const grantItemSelect = document.getElementById('grant-item-select');
  const grantPlayerSelect = document.getElementById('grant-player-select');
  const grantItemDesc = document.getElementById('grant-item-desc');

  function updateGrantItemDesc() {
    if (!grantItemDesc || !grantItemSelect) return;
    if (!selectedItems().length) { grantItemDesc.textContent = ''; return; }
    if (grantItemSelect.value === 'random') {
      grantItemDesc.textContent = '有効なアイテム種類の中からランダムに1つ選んで配布します。';
      return;
    }
    if (!window.ITEM_CATALOG) return;
    const def = window.ITEM_CATALOG.find(d => d.id === grantItemSelect.value);
    grantItemDesc.textContent = def && def.desc ? def.desc : '';
  }

  function renderHostGrantPanel() {
    if (!grantItemSelect || !grantPlayerSelect) return;
    hostItemGrantPanel.style.display = hostItemsState.enabled ? '' : 'none';
    if (!hostItemsState.enabled) return;
    const previousItem = grantItemSelect.value;
    const previousPlayer = grantPlayerSelect.value;
    const pool = selectedItems();
    if (needsDraw(grantItemSelect, pool.map(item => item.id))) {
      grantItemSelect.replaceChildren(new Option(pool.length ? '種類をおまかせ' : '選択されている種類はありません', 'random'));
      for (const item of pool) grantItemSelect.add(new Option(item.name, item.id));
      if (pool.some(item => item.id === previousItem)) grantItemSelect.value = previousItem;
    }
    const players = (lastState?.players || []).filter(p => p.connected);
    const choices = players.map(p => {
      const team = teamOf(lastState, p.teamId);
      const prefix = team ? team.name + '　' : '';
      return [prefix + p.nickname + '（' + (team || p).score + '点）', p.id];
    });
    if (needsDraw(grantPlayerSelect, choices)) {
      grantPlayerSelect.replaceChildren(new Option('配布先を選択', ''), ...choices.map(([name, id]) => new Option(name, id)));
      if (players.some(p => p.id === previousPlayer)) grantPlayerSelect.value = previousPlayer;
    }
    updateGrantControls();
  }
  function updateGrantControls() {
    const allPlayers = lastState?.players || [];
    const connected = allPlayers.filter(p => p.connected);
    const teams = inTeams(lastState);
    const standings = teams ? QuizTeams.standings(lastState) : allPlayers;
    const hasEligibleLowerRank = connected.some(p => {
      const entry = teams ? teamOf(lastState, p.teamId) : p;
      return entry && standings.filter(other => other.score > entry.score).length >= 3;
    });
    const hasTypes = selectedItems().length > 0;
    const windowOpen = hostReady && !!lastState?.itemWindowOpen;
    const available = hostItemsState.enabled && windowOpen && hasTypes && connected.length > 0;
    grantItemSelect.disabled = !available;
    grantPlayerSelect.disabled = !available;
    document.getElementById('btn-grant-target').disabled = !available || grantItemSelect.value === 'random' || !grantPlayerSelect.value;
    document.getElementById('btn-grant-random').disabled = !available;
    document.getElementById('btn-grant-exclude').disabled = !available || !hasEligibleLowerRank;
    document.getElementById('btn-grant-exclude').textContent = teams ? '4位以下の組から1人に配る' : '4位以下の人に配る';
    document.getElementById('btn-grant-exclude').title = teams ? '4位以下のチームから1人を無作為に選びます' : '上位3名以外へ。アイテムは欄の指定またはランダム';
    document.getElementById('grant-lower-hint').textContent = teams
      ? '4位以下のチームに接続中の参加者がいません。' : '現在、接続中の参加者に4位以下の人はいません。';
    const hint = document.getElementById('grant-status');
    if (!hasTypes) hint.textContent = '配布できる種類がありません。';
    else if (!windowOpen) hint.textContent = '配布は第1問の前、または問題が終了した後にできます。';
    else if (!connected.length) hint.textContent = '参加者が入室すると配布できます。';
    else if (grantItemSelect.value === 'random' || !grantPlayerSelect.value) hint.textContent = '特定の人に配るには、種類と配布先の両方を選んでください。';
    else hint.textContent = '';
    document.getElementById('grant-lower-hint').hidden = !available || hasEligibleLowerRank;
    updateGrantItemDesc();
  }

  function doGrantItem(mode) {
    if (!roomCode || !grantItemSelect) return;
    const itemVal = grantItemSelect.value;
    if (!lastState?.itemWindowOpen || (mode === 'target' && (itemVal === 'random' || !grantPlayerSelect.value))) return;
    document.getElementById('grant-message').textContent = '';
    const payload = {
      mode,
      itemId: (itemVal === 'random' || !itemVal) ? 'random' : itemVal
    };
    if (mode === 'target') {
      payload.targetSocketId = grantPlayerSelect.value;
    }
    hostEmit('host:grantItem', payload, (res) => {
      if (!res || !res.ok) {
        const err = {
          busy: '問題が終わってから配ってください。',
          no_eligible_players: '条件に合う参加者がいません。',
          no_eligible_grant: 'この配り方では上限に達しています。別の種類か配布先を選んでください。',
          use_limit: 'この人にこの種類を配れる上限に達しています。',
          player_offline: '配布先の参加者が再接続するまでお待ちください。',
          items_off: 'お助けアイテムはオフです。',
          no_players: '参加者がいません',
          no_player: '参加者が見つかりません',
          no_item_pool: '配布できるアイテムがありません（種類をONにしてください）',
          item_not_allowed: 'このアイテムは使えません',
          bad_item: 'アイテムを選んでください'
        };
        document.getElementById('grant-message').textContent = err[res?.error] || '配布できませんでした。';
      }
    });
  }
  const btnGrantRandom = document.getElementById('btn-grant-random');
  const btnGrantExclude = document.getElementById('btn-grant-exclude');
  const btnGrantTarget = document.getElementById('btn-grant-target');
  grantItemSelect.addEventListener('change', updateGrantControls);
  grantPlayerSelect.addEventListener('change', updateGrantControls);
  if (btnGrantRandom) btnGrantRandom.addEventListener('click', () => doGrantItem('random'));
  if (btnGrantExclude) btnGrantExclude.addEventListener('click', () => doGrantItem('exclude_top3'));
  if (btnGrantTarget) btnGrantTarget.addEventListener('click', () => doGrantItem('target'));

  // ===== 結果発表 =====
  const resultsBackdrop = document.getElementById('results-backdrop');
  const podiumEl = document.getElementById('podium');
  const resultsActions = document.getElementById('results-actions');
  let resultsCueTimer = null;
  function stopResultsCue() {
    clearTimeout(resultsCueTimer);
    resultsCueTimer = null;
    sound?.stopResultsBuildup();
  }
  resultsBackdrop.addEventListener('close', stopResultsCue);
  document.getElementById('btn-show-results').addEventListener('click', () => {
    unlockSound();
    document.getElementById('results-error').textContent = '';
    progressAction('host:showResults');
  });
  document.getElementById('btn-results-close').addEventListener('click', () => {
    hostEmit('host:hideResults');
  });
  document.getElementById('btn-replay-quiz').addEventListener('click', async () => {
    if (!await confirmAction('同じ問題でもう一度遊びますか？', '全員の得点とアイテムをリセットします。' + (inTeams(lastState) ? 'チーム分けはそのままです。第1問の前に組み替えもできます。' : ''), 'やり直す')) return;
    hostEmit('host:replayQuiz', {}, (res) => {
      if (!res || !res.ok) {
        document.getElementById('results-error').textContent = '試合をやり直せませんでした。接続を確認してください。';
      }
    });
  });

  // ===== 参加者へのスコア表示 ON/OFF =====
  const btnToggleShowScore = document.getElementById('btn-toggle-show-score');
  btnToggleShowScore.addEventListener('click', () => {
    const cur = lastState ? lastState.showScoreToPlayers === true : true;
    const next = !cur;
    if (lastState) lastState = { ...lastState, showScoreToPlayers: next };
    updateShowScoreButton({ showScoreToPlayers: next });
    hostEmit('host:setShowScore', { enabled: next });
  });
  function updateShowScoreButton(state) {
    const enabled = state.showScoreToPlayers === true;
    btnToggleShowScore.textContent = enabled ? '参加者の得点表示：あり' : '参加者の得点表示：なし';
    btnToggleShowScore.setAttribute('aria-pressed', String(enabled));
    btnToggleShowScore.classList.toggle('active-toggle', enabled);
  }

  // ===== 解説バナー =====
  document.getElementById('exp-close').addEventListener('click', () => {
    hostEmit('host:hideExplanation');
  });

  // ===== ショートカット =====
  document.getElementById('btn-shortcuts').addEventListener('click', () => openModal('modal-shortcuts'));
  function isInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }
  document.addEventListener('keydown', (e) => {
    if (drag || openMenu) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeQuestionMenu(true);
        finishOrder(false);
      }
      return;
    }
    if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.closest('#btn-correct, #btn-wrong')) {
      e.preventDefault();
      return;
    }
    if (isInputFocused() || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || !hostReady || document.querySelector('dialog[open]')) return;
    if (e.key === ' ' && e.target.closest('button, a, summary')) return;
    const key = e.key.toLowerCase();
    let target = ({ '?': 'btn-shortcuts', '/': 'btn-shortcuts', o: 'btn-correct', '1': 'btn-correct', x: 'btn-wrong', '2': 'btn-wrong', n: 'btn-next', s: 'btn-shuffle-questions' })[key];
    if (key === 'r' && canStart() && lastState.currentIndex >= 0) {
      e.preventDefault();
      requestQuestion(lastState.currentIndex);
      return;
    }
    if (key === ' ' && lastState && !lastState.answeringId && !lastState.revealing) {
      target = !document.getElementById('btn-resume').disabled ? 'btn-resume' :
        (lastState.questionSettled || lastState.autoAdvanceDeadline) && !document.getElementById('btn-next').disabled ? 'btn-next' : 'btn-start';
    }
    if (target && !document.getElementById(target).disabled) {
      e.preventDefault();
      document.getElementById(target).click();
    }
  });

  // ===== ソケットイベント =====
  show?.mount(socket, { dialog: resultsBackdrop });
  document.getElementById('btn-opening').addEventListener('click', () => {
    unlockSound();
    hostEmit('host:opening');
  });
  socket.on('opening', () => sound?.play('opening'));
  let lastItemSound = -Infinity;
  socket.on('itemAnimation', event => {
    motion?.play(event);
    // 同時発動の通知（攻撃とシールドなど）で同じ音の出だしを重ねない。
    const now = performance.now();
    if (event.phase !== 'use' && now - lastItemSound > 350) {
      lastItemSound = now;
      sound?.play('item');
    }
  });
  onState((state) => {
    sound?.update(state);
    motion?.setEnabled(state.itemsEnabled && state.hostConnected !== false && !state.results);
    if (Number.isFinite(state.serverNow)) clockOrigin = { server: state.serverNow, local: performance.now() };
    lastState = state;
    teamUI.update(state);
    syncHostItemsFromState(state);
    renderHostGrantPanel();
    document.getElementById('room-code').textContent = state.code;
    hostCurrentIndex = state.currentIndex;

    renderPlayers(state);

    // 判定後は早押し前に表示待ちだった文字も含め、配信された全文を表示する。
    if (state.questionSettled && (titleActive || revealReplayTimer)) clearTitleOverlay();
    if (!titleActive && !revealReplayTimer) {
      typedEl.textContent = state.questionVisible || '';
    }
    if (state.revealing) {
      caretEl.style.display = 'inline-block'; stage.classList.remove('paused');
      phaseLabel.textContent = '出題中';
    } else if (!state.questionSettled && state.questionVisible && state.questionLength > state.revealIndex) {
      caretEl.style.display = 'inline-block'; stage.classList.add('paused');
      phaseLabel.textContent = '一時停止';
    } else if (state.questionLength > 0 && state.revealIndex >= state.questionLength) {
      caretEl.style.display = 'none'; stage.classList.remove('paused');
      phaseLabel.textContent = '出題完了';
    } else {
      caretEl.style.display = 'none'; stage.classList.remove('paused');
      phaseLabel.textContent = '待機中';
    }
    qIndexEl.textContent = state.questionActive && state.qNumber > 0 ? `第${toFullWidth(state.qNumber)}問` : '';

    // スコア表示トグルの見た目を同期
    updateShowScoreButton(state);

    if (state.revealing) hideExplanationBanner();

    renderRanking(state);
    renderScoreboard(state);
    refreshListFromState();
    if (!editingSpeed && sliderToMs(speedSlider.value) !== state.revealSpeed) {
      speedSlider.value = msToSlider(state.revealSpeed);
      speedVal.textContent = speedLabel(state.revealSpeed);
    }
    if (state.answeringId) phaseLabel.textContent = '回答中';
    else if (state.questionSettled) phaseLabel.textContent = '判定終了';
    else if (racePending(state) && state.questionStartedAt) phaseLabel.textContent = '一斉回答 受付中';
    else if (!state.questionActive && state.currentIndex >= 0) phaseLabel.textContent = '次の問題';
    else if (state.buzzOpen && !state.revealing) phaseLabel.textContent = '早押し受付中';
    const verdict = document.getElementById('host-verdict');
    const last = state.lastJudgement;
    const lastTeam = teamOf(state, last?.teamId);
    const text = !last ? '' : (lastTeam ? lastTeam.name + '　' : '') + last.nickname + 'さん ' + (last.type === 'correct'
      ? '正解（' + last.points + '点）' : last.auto ? '時間切れ' : '不正解');
    verdict.hidden = !text;
    if (verdict.textContent !== text) verdict.textContent = text;
    updateAnswerBanner(state);
    updateRaceBanner(state);
    updateAutoBanner(state);
    if (state.results && !resultsBackdrop.open) showResults(state.results, false);
    else if (state.results) renderPodium(state.results);
    if (!state.results && resultsBackdrop.open) closeModal('results-backdrop');
    if (state.explanation) showExplanation(state.explanation);
    else hideExplanationBanner();
  });

  socket.on('host:state', (h) => {
    if (typeof h.currentIndex === 'number' && hostCurrentIndex !== h.currentIndex) {
      hostCurrentIndex = h.currentIndex;
      refreshListFromState();
    }
  });

  socket.on('reveal', ({ char }) => {
    hideExplanationBanner();
    if (titleActive || revealReplayTimer) {
      pendingReveals.push(char);
    } else {
      typedEl.textContent += char;
    }
  });
  socket.on('revealEnd', () => {
    caretEl.style.display = 'none';
    stage.classList.remove('paused');
    phaseLabel.textContent = lastState?.race && !lastState.questionSettled ? '一斉回答 受付中' : '出題完了';
  });
  socket.on('revealPause', () => {
    stage.classList.add('paused');
    phaseLabel.textContent = '早押し受付';
  });
  socket.on('questionStart', ({ qIndex, qNumber }) => {
    // An automatic transition may precede an in-flight edit to the next answer.
    currentAnswer = savedQuestions[qIndex] || null;
    document.getElementById('answer-key').open = false;
    if (typeof qNumber === 'number' && qNumber >= 1) {
      hostItemsState.configLocked = true;
      renderHostItemsConfig();
    }
    hideExplanationBanner();
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    stage.classList.remove('paused');
    phaseLabel.textContent = '出題中';
    // The following state carries the current index and the authoritative
    // asked list. Do not mutate the previous snapshot while it is in flight.
    // 「第N問」の大きなタイトル演出。タイトル終了までは reveal をバッファに溜める。
    showTitleOverlay(qNumber);
    updateControls();
    if (typeof qNumber === 'number' && qNumber > 0) {
      qIndexEl.textContent = `第${toFullWidth(qNumber)}問`;
    } else {
      qIndexEl.textContent = '';
    }
  });
  socket.on('questionResume', () => {
    caretEl.style.display = 'inline-block'; stage.classList.remove('paused');
    phaseLabel.textContent = '出題中';
  });
  socket.on('questionPrepared', ({ index } = {}) => {
    clearTitleOverlay();
    motion?.clear();
    currentAnswer = null;
    if (Number.isInteger(index) && questions[index]) { selectedIdx = hostCurrentIndex = index; loadEditor(); }
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    clearRevealQueue();
    phaseLabel.textContent = '次の問題';
  });
  socket.on('nextQuestion', () => {
    clearTitleOverlay();
    motion?.clear();
    currentAnswer = null;
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    clearRevealQueue();
    phaseLabel.textContent = '待機中';
  });

  socket.on('dedenSound', () => {
    sound?.stop('opening');
    sound?.play('deden');
  });
  socket.on('buzzSound', () => sound?.play('buzz'));
  socket.on('answerStart', ({ socketId, deadline }) => showAnswerBanner(socketId, deadline));
  socket.on('answerStop', () => {
    hideAnswerBanner();
    sound?.stopCountdown();
  });
  socket.on('timersStop', () => {
    hideAnswerBanner();
    hideAutoBanner();
    sound?.stopCountdown();
  });
  socket.on('countdownStop', () => sound?.stopCountdown());
  socket.on('judgement', ({ type }) => {
    hideAnswerBanner();
    hideAutoBanner();
    sound?.stopCountdown();
    if (type === 'correct') { sound?.play('correct'); flashColor('correct'); }
    else { sound?.play('wrong'); flashColor('wrong'); }
  });
  socket.on('raceFinished', ({ correctCount }) => {
    if (correctCount > 0) {
      sound?.stopCountdown();
      sound?.play('correct');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) flashColor('correct');
    } else {
      sound?.playCountdownEnd();
    }
  });
  socket.on('roomClosed', () => {
    unavailable('この部屋は終了しました。', true);
  });

  // 自動進行
  socket.on('autoAdvanceStart', ({ deadline }) => showAutoBanner(deadline));
  socket.on('autoAdvanceStop', () => {
    hideAutoBanner();
    sound?.stopCountdown();
  });
  socket.on('countdownEnd', () => sound?.playCountdownEnd());

  function hideExplanationBanner() {
    document.getElementById('explanation-banner').classList.remove('show');
  }
  // 解説（正解/不正解の判定後のみサーバーから送られる）
  function showExplanation({ answer, explanation }) {
    const ans = (answer || '').trim();
    const exp = (explanation || '').trim();
    if (!ans && !exp) return;
    document.getElementById('exp-answer').textContent = ans;
    document.getElementById('exp-text').textContent = exp;
    document.getElementById('explanation-banner').classList.add('show');
  }
  socket.on('showExplanation', showExplanation);
  socket.on('hideExplanation', hideExplanationBanner);

  // 結果発表
  socket.on('showResults', ({ players }) => showResults(players, true));
  socket.on('hideResults', () => closeModal('results-backdrop'));
  socket.on('quizReplayed', () => {
    clearTitleOverlay();
    motion?.clear();
    currentAnswer = null;
    closeModal('results-backdrop');
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    phaseLabel.textContent = '待機中';
    qIndexEl.textContent = '';
    document.getElementById('explanation-banner').classList.remove('show');
    hideAutoBanner();
    hostCurrentIndex = -1;
    selectedIdx = questions.findIndex(q => !questionError(q));
    loadEditor();
  });

  // リアクション（参加者のボタン押下を全員に飛ばす）
  let nextApplauseAt = 0;
  socket.on('reaction', ({ emoji, nickname, count }) => {
    const now = performance.now();
    if (emoji === '👏' && now >= nextApplauseAt) {
      sound?.playResultsApplause();
      nextApplauseAt = now + 1800;
    }
    window.QuizReactions?.play(emoji, nickname, count);
  });

  // ===== 描画ヘルパ =====
  const titleOverlay = document.getElementById('title-overlay');
  let titleTimer1 = null, titleTimer2 = null;
  function clearTitleOverlay() {
    clearTimeout(titleTimer1);
    clearTimeout(titleTimer2);
    titleOverlay.classList.remove('show', 'fading');
    titleActive = false;
    clearRevealQueue();
  }
  function showTitleOverlay(qNumber) {
    if (!titleOverlay || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (titleTimer1) clearTimeout(titleTimer1);
    if (titleTimer2) clearTimeout(titleTimer2);
    const n = (typeof qNumber === 'number' && qNumber > 0) ? qNumber : 1;
    titleOverlay.textContent = `第${toFullWidth(n)}問`;
    titleOverlay.classList.remove('fading', 'show');
    // reflow させて再アニメーション
    void titleOverlay.offsetWidth;
    titleOverlay.classList.add('show');
    // タイトル中は reveal を一切表示しない（キューに溜める）
    titleActive = true;
    clearRevealQueue();
    titleTimer1 = setTimeout(() => titleOverlay.classList.add('fading'), 1450);
    titleTimer2 = setTimeout(() => {
      titleOverlay.classList.remove('show', 'fading');
      titleActive = false;
      refreshListFromState();
      if (lastState?.race && lastState.questionStartedAt && !lastState.revealing) {
        clearRevealQueue();
        typedEl.textContent = lastState.questionVisible;
        caretEl.style.display = 'none';
      } else {
        // 溜まっていた文字をリビール速度で順に流す
        startRevealReplayIfNeeded();
        caretEl.style.display = 'inline-block';
      }
    }, 1800);
  }

  // Keep badges in place during timer ticks, score changes and reconnects.
  const drawn = new WeakMap();
  function needsDraw(node, fields) {
    const key = JSON.stringify(fields);
    if (drawn.get(node) === key) return false;
    drawn.set(node, key);
    return true;
  }
  function portrait(node, player, size) {
    if (window.QuizAvatar && player) node.prepend(QuizAvatar.badge(player, size));
  }
  function renderPlayers(state) {
    playerCount.textContent = state.players.filter(p => p.connected !== false).length;
    state.players.forEach((player, i) => {
      const chip = playersList.children[i] || document.createElement('span');
      const team = teamOf(state, player.teamId);
      if (!needsDraw(chip, [player.nickname, player.avatar, player.connected, team?.id, team?.name])) return;
      chip.className = 'chip';
      chip.textContent = player.nickname;
      if (player.connected === false) {
        chip.classList.add('away');
        chip.append('（再接続待ち）');
      }
      portrait(chip, player, 26);
      if (team) chip.prepend(QuizTeams.mark(team));
      chip.title = (team ? team.name + '　' : '') + player.nickname;
      if (!chip.parentNode) playersList.append(chip);
    });
    while (playersList.children.length > state.players.length) playersList.lastElementChild.remove();
  }
  function renderRanking(state) {
    const race = !!state.race || (state.teamScoring === 'race' && (!state.questionActive || state.answerFormat?.type !== 'oral'));
    document.getElementById('ranking-title').textContent = race ? '正解順' : '早押し順';
    const people = state.buzzes.map(b => state.players.find(p => p.id === b.socketId));
    if (!needsDraw(rankingList, [race, !!state.race, state.questionSettled, state.answeringId,
      state.missed, state.buzzes, people.map(p => p?.avatar), state.teams?.map(t => t.name)])) return;
    rankingList.replaceChildren();
    state.buzzes.forEach((b, i) => {
      const li = document.createElement('li');
      if (state.answeringId === b.socketId) li.classList.add('answering');
      if (state.missed && state.missed.includes(b.socketId)) li.classList.add('missed');
      li.innerHTML = `
        <span class="pos">${i + 1}</span>
        <span class="nick">${escapeHtml(b.nickname)}</span>
        <span class="time">${b.time.toFixed(state.race ? 3 : 2)} 秒</span>`;
      const team = teamOf(state, b.teamId);
      portrait(li.querySelector('.nick'), people[i], 26);
      if (team) li.querySelector('.nick').prepend(QuizTeams.badge(team));
      if (state.race) {
        const points = document.createElement('b');
        points.className = 'race-points';
        points.textContent = (b.points > 0 ? '＋' : '') + b.points + '点';
        li.querySelector('.time').prepend(points);
      }
      rankingList.appendChild(li);
    });
    if (!state.buzzes.length) {
      const empty = document.createElement('li');
      empty.style.cssText = 'grid-template-columns:1fr;color:var(--muted)';
      empty.textContent = race ? (state.questionSettled ? '正解した組はありません。' : '各組の最初の正解を表示します。')
        : '押した人から順に表示されます。';
      rankingList.append(empty);
    }
  }
  function renderScoreboard(state) {
    if (!needsDraw(scoreList, [state.players, state.teams, state.teamRule])) return;
    const focused = scoreList.contains(document.activeElement) ? document.activeElement : null;
    const rows = new Map([...scoreList.querySelectorAll('li[data-player-id]')].map(row => [row.dataset.playerId, row]));
    const teams = inTeams(state);
    const sorted = teams ? QuizTeams.standings(state) : [...state.players].sort((a, b) => (b.score || 0) - (a.score || 0));
    if (!sorted.length) {
      scoreList.innerHTML = '<li class="muted-note" style="grid-template-columns:1fr;">参加者が入室すると表示されます。</li>';
      return;
    }
    scoreList.querySelector('.muted-note')?.remove();
    let rank = 0;
    sorted.forEach((player, i) => {
      if (!i || sorted[i - 1].score !== player.score) rank = i + 1;
      let row = rows.get(player.id);
      if (!row) {
        row = document.createElement('li');
        row.dataset.playerId = player.id;
        row.innerHTML = '<span class="pos"></span><span class="nick"></span><span class="score"><span class="score-value"></span> <span class="ctrls"><button class="btn small ghost" data-act="dec">-1</button><button class="btn small ghost" data-act="inc">+1</button></span></span>';
      }
      rows.delete(player.id);
      if (row !== scoreList.children[i]) scoreList.insertBefore(row, scoreList.children[i] || null);
      row.querySelector('.pos').textContent = rank;
      const name = row.querySelector('.nick');
      const title = teams ? player.name : player.nickname;
      if (teams) {
        const member = state.players.find(p => p.id === player.representativeId);
        const detail = member ? member.nickname : state.players.filter(p => p.teamId === player.id).length + '人';
        if (needsDraw(name, ['team', title, detail, member?.id, member?.avatar])) {
          name.replaceChildren(QuizTeams.badge(player));
          const info = document.createElement('small');
          info.textContent = detail;
          portrait(info, member, 20);
          name.append(info);
        }
      } else if (needsDraw(name, ['solo', title, player.avatar, player.connected])) {
        name.textContent = title;
        portrait(name, player, 28);
        if (player.connected === false) {
          const away = document.createElement('small');
          away.textContent = '再接続待ち';
          name.append(away);
        }
      }
      row.querySelector('.score-value').textContent = player.score || 0;
      row.querySelector('[data-act=dec]').setAttribute('aria-label', title + 'を1点減点');
      row.querySelector('[data-act=inc]').setAttribute('aria-label', title + 'に1点加点');
    });
    rows.forEach(row => row.remove());
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
  }
  scoreList.addEventListener('click', (e) => {
    const t = e.target.closest('button[data-act]');
    if (!t) return;
    const id = t.closest('li').dataset.playerId;
    const delta = t.getAttribute('data-act') === 'inc' ? 1 : -1;
    if (inTeams(lastState)) {
      hostEmit('host:adjustTeamScore', { teamId: id, delta }, res => {
        if (!res?.ok) status.textContent = res?.message || 'チームの得点を変更できませんでした。';
      });
    } else hostEmit('host:adjustScore', { socketId: id, delta });
  });

  function showAnswerBanner(socketId, deadline) {
    answerBanner.style.display = 'flex';
    sound?.startCountdown(deadline - serverTime(), deadline);
    if (lastState) {
      const p = lastState.players.find(p => p.id === socketId);
      const b = lastState.buzzes.find(b => b.socketId === socketId);
      const name = p?.nickname || b?.nickname || '?';
      const team = teamOf(lastState, p?.teamId || b?.teamId);
      if (needsDraw(whoEl, [name, p?.avatar, team?.id, team?.name])) {
        whoEl.textContent = name;
        portrait(whoEl, p, 36);
        if (team) whoEl.prepend(QuizTeams.badge(team));
      }
    }
    if (answerInterval) clearInterval(answerInterval);
    const update = () => {
      const remain = Math.max(0, (deadline - serverTime()) / 1000);
      countEl.textContent = remain.toFixed(1);
      if (remain <= 0) clearInterval(answerInterval);
    };
    update();
    answerInterval = setInterval(update, 100);
  }
  function hideAnswerBanner() {
    answerBanner.style.display = 'none';
    if (answerInterval) clearInterval(answerInterval);
    answerInterval = null;
  }
  function updateAnswerBanner(state) {
    if (state.answeringId && state.answerDeadline) showAnswerBanner(state.answeringId, state.answerDeadline);
    else hideAnswerBanner();
  }

  function hideRaceBanner() {
    clearInterval(raceInterval);
    raceInterval = null;
    raceBanner.hidden = true;
  }
  function updateRaceBanner(state) {
    const { race, questionStartedAt, questionSettled } = state;
    if (!race || (!questionStartedAt && !questionSettled)) {
      hideRaceBanner();
      return;
    }
    clearInterval(raceInterval);
    raceBanner.hidden = false;
    raceBanner.classList.toggle('is-running', !questionSettled);
    raceBanner.classList.remove('is-urgent');
    document.getElementById('race-status').textContent = questionSettled ? '一斉回答 結果' : '一斉回答・自動判定';
    document.getElementById('race-submitted').textContent = '提出 ' + race.submittedIds.length + '人';
    const eligible = document.getElementById('race-remaining');
    eligible.hidden = questionSettled;
    document.getElementById('race-correct').textContent = '正解 ' + state.buzzes.length + '組';
    raceCount.hidden = questionSettled || !race.deadline;
    if (raceCount.hidden) return;
    sound?.startCountdown(race.deadline - serverTime(), race.deadline);
    const duration = Math.max(1, race.deadline - questionStartedAt);
    function updateClock() {
      const now = serverTime();
      const remaining = Math.max(0, race.deadline - now);
      const open = race.eligibleIds.filter(id => race.deadlines[id] > now).length;
      const status = '受付中 ' + open + '人';
      if (eligible.textContent !== status) eligible.textContent = status;
      raceCount.textContent = (remaining / 1000).toFixed(1);
      raceBanner.classList.toggle('is-urgent', remaining <= 5000);
      raceBanner.style.setProperty('--time-left', Math.min(1, remaining / duration));
      if (!remaining) clearInterval(raceInterval);
    }
    raceInterval = setInterval(updateClock, 100);
    updateClock();
  }

  function showAutoBanner(deadline) {
    autoBanner.style.display = 'flex';
    sound?.startCountdown(deadline - serverTime(), deadline);
    if (autoInterval) clearInterval(autoInterval);
    const update = () => {
      const remain = Math.max(0, (deadline - serverTime()) / 1000);
      autoCountEl.textContent = remain.toFixed(1);
      if (remain <= 0) clearInterval(autoInterval);
    };
    update();
    autoInterval = setInterval(update, 100);
  }
  function hideAutoBanner() {
    autoBanner.style.display = 'none';
    if (autoInterval) clearInterval(autoInterval);
    autoInterval = null;
  }
  function updateAutoBanner(state) {
    if (state.autoAdvanceDeadline && state.autoAdvanceDeadline > serverTime() && !state.answeringId) {
      showAutoBanner(state.autoAdvanceDeadline);
    } else {
      hideAutoBanner();
    }
  }

  function flashColor(kind) {
    flash.classList.remove('correct', 'wrong');
    flash.classList.add(kind);
    setTimeout(() => flash.classList.remove(kind), 700);
  }

  function renderPodium(players) {
    if (!needsDraw(podiumEl, [inTeams(lastState), players])) return;
    document.getElementById('results-title').textContent = inTeams(lastState) ? 'チーム戦の結果' : '結果発表';
    const sorted = [...players].sort((a, b) => b.score - a.score);
    let rank = 0;
    podiumEl.replaceChildren();
    sorted.forEach((player, i) => {
      if (i === 0 || sorted[i - 1].score !== player.score) rank = i + 1;
      const row = document.createElement('div');
      row.className = 'podium-row show';
      row.classList.toggle('winner', rank === 1);
      row.innerHTML = '<span class="medal">' + rank + '位</span><span class="nick">' + escapeHtml(player.nickname) + '</span><span class="pts">' + player.score + '点</span>';
      const team = teamOf(lastState, player.id);
      if (team) row.querySelector('.nick').prepend(QuizTeams.mark(team));
      else if (!inTeams(lastState)) portrait(row.querySelector('.nick'), player, rank === 1 ? 46 : 34);
      podiumEl.appendChild(row);
    });
    if (!sorted.length) podiumEl.textContent = '参加者はまだいません。';
  }

  function showResults(players, playSound) {
    clearTitleOverlay();
    motion?.clear();
    renderPodium(players);
    resultsActions.style.display = '';
    openModal('results-backdrop');
    if (playSound && sound) {
      stopResultsCue();
      sound?.stopAll();
      if (!players.length) return;
      sound?.startResultsBuildup();
      resultsCueTimer = setTimeout(() => {
        stopResultsCue();
        if (resultsBackdrop.open) sound?.playResultsReveal();
      }, show?.rollMs ?? 2300);
    }
  }


  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }
  function toFullWidth(n) {
    return String(n).replace(/[0-9]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x30 + 0xFF10));
  }
})();
