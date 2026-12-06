/* eslint-disable no-undef */
(function () {
  const socket = io({ transports: ['polling', 'websocket'], reconnection: true });
  const params = new URLSearchParams(location.search);
  const roomCode = params.get('code') || '';
  const tokenKey = 'hostToken:' + roomCode;
  const hostToken = sessionStorage.getItem(tokenKey);
  const status = document.getElementById('connection-status');
  const workspace = document.getElementById('host-workspace');
  document.getElementById('room-code').textContent = roomCode || '----';

  // ----- 入室処理（リロード時は再アタッチ・無ければ新規作成） -----
  let hostReady = false;
  function hostPayload(extra) {
    return { ...(extra || {}), code: roomCode };
  }
  function hostEmit(event, data, ack) {
    if (!hostReady || !socket.connected) {
      if (ack) ack({ ok: false, error: 'disconnected' });
      return;
    }
    const payload = hostPayload(data);
    if (typeof ack === 'function') socket.emit(event, payload, ack);
    else socket.emit(event, payload);
  }
  function isQuestionEditorFocused() {
    const el = document.activeElement;
    if (!el) return false;
    return el === editText || el === editAnswer || el === editExplanation
      || el === editPoints;
  }

  /** サーバーからの一覧同期（入力中の上書きはしない） */
  function applyQuestionsFromServer(list, opts = {}) {
    const incoming = (list || []).map(q => ({ ...q }));
    if (!opts.force && incoming.length === 0 && questions.length > 0) return;
    questions = incoming;
    renderQList();
    if (!isQuestionEditorFocused() && selectedIdx >= 0 && selectedIdx < questions.length) {
      loadEditor();
    }
  }
  function unavailable(message, terminal = false) {
    hostReady = false;
    workspace.inert = true;
    status.textContent = message;
    document.getElementById('recovery-link').hidden = !terminal;
    document.getElementById('audience-link').hidden = true;
    if (terminal) {
      workspace.hidden = true;
      document.querySelectorAll('dialog[open]').forEach(dialog => closeModal(dialog.id));
      socket.disconnect();
    }
  }
  socket.on('connect', () => {
    if (!/^\d{4}$/.test(roomCode) || !hostToken) {
      unavailable('入口で部屋を作成してから、司会席を開いてください。', true);
      return;
    }
    socket.emit('reattachHost', { code: roomCode, hostToken }, (res) => {
      if (!res || !res.ok) {
        unavailable(res && res.error === 'invalid_host_token' ? 'このタブには、この部屋の司会権限がありません。' : 'この部屋は終了しました。入口から新しい部屋を作れます。', true);
        return;
      }
      hostReady = true;
      if (res.hostToken) sessionStorage.setItem(tokenKey, res.hostToken);
      workspace.inert = false;
      status.textContent = '参加者に部屋番号を伝えてください。';
      const audience = document.getElementById('audience-link');
      audience.href = '/audience.html?code=' + roomCode;
      audience.hidden = false;
      if (typeof res.currentIndex === 'number') hostCurrentIndex = res.currentIndex;
      if (Array.isArray(res.questions)) applyQuestionsFromServer(res.questions, { force: true });
      currentAnswer = res.activeQuestion || (hostCurrentIndex >= 0 ? { ...questions[hostCurrentIndex] } : null);
      updateControls();
    });
  });
  socket.on('disconnect', reason => {
    if (reason !== 'io client disconnect') unavailable('接続が切れました。同じ部屋に再接続しています…');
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

  const answerBanner = document.getElementById('answer-banner-host');
  const whoEl = document.getElementById('who-host');
  const countEl = document.getElementById('count-host');
  const autoBanner = document.getElementById('auto-banner-host');
  const autoCountEl = document.getElementById('auto-count-host');

  // ----- 状態 -----
  let lastState = null;
  let answerInterval = null;
  let autoInterval = null;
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

  function unlockSound() { window.QuizSound && QuizSound.unlock(); }
  document.body.addEventListener('click', unlockSound, { once: true });

  // ===== 問題リスト編集 =====
  function renderQList() {
    updateControls();
    qListEl.innerHTML = '';
    if (!questions.length) {
      const p = document.createElement('p');
      p.className = 'muted-note';
      p.textContent = '最初の問題を追加するか、保存したセットを開いてください。';
      qListEl.appendChild(p);
    }
    const askedIdSet = (lastState && Array.isArray(lastState.askedIds)) ? new Set(lastState.askedIds) : new Set();
    const askedIdxSet = (lastState && Array.isArray(lastState.askedIndices)) ? new Set(lastState.askedIndices) : new Set();
    questions.forEach((q, i) => {
      const row = document.createElement('div');
      const asked = askedIdxSet.has(i) || !!(q.id && askedIdSet.has(q.id));
      row.className = 'q-item' + (i === hostCurrentIndex ? ' current' : '') + (asked ? ' asked' : '');
      row.dataset.qIdx = String(i);
      const ptsVal = (Number.isFinite(Number(q.points)) ? Number(q.points) : 1);
      row.innerHTML = `
        <div class="num">${i + 1}${asked ? ' <span class="asked-badge" title="出題済み">✓</span>' : ''}</div>
        <div class="body">
          <div class="text">${escapeHtml(q.text || '(未入力)')}</div>
          <div class="answer">正解: ${escapeHtml(q.answer || '(未設定)')}</div>
          <div class="meta-row">
            <label class="pts-inline" title="配点（リストから変更可）">
              配点 <input type="number" class="pts-input" data-i="${i}" min="-99" max="999" value="${ptsVal}">
            </label>
            ${asked ? '<span class="asked-label">出題済み</span>' : ''}
          </div>
        </div>
        <div class="ctrls">
          <button class="btn small ghost" data-act="up" data-i="${i}" title="上へ">↑</button>
          <button class="btn small ghost" data-act="down" data-i="${i}" title="下へ">↓</button>
          <button class="btn small secondary" data-act="edit" data-i="${i}">編集</button>
          <button class="btn small good" data-act="play" data-i="${i}" ${!canStart() || !q.text.trim() ? 'disabled' : ''}>出題</button>
          <button class="btn small danger" data-act="del" data-i="${i}">削除</button>
        </div>`;
      qListEl.appendChild(row);
    });
  }
  function updateListRowPreview(i) {
    const row = qListEl.querySelector(`.q-item[data-q-idx="${i}"]`);
    if (!row || !questions[i]) return;
    const textEl = row.querySelector('.body .text');
    if (textEl) textEl.textContent = questions[i].text || '(未入力)';
  }
  function renderQListHighlight() {
    qListEl.querySelectorAll('.q-item[data-q-idx]').forEach(row => {
      const i = Number(row.dataset.qIdx);
      row.classList.toggle('current', i === hostCurrentIndex);
    });
  }
  qListEl.addEventListener('change', (e) => {
    const inp = e.target.closest('.pts-input');
    if (!inp) return;
    const i = Number(inp.getAttribute('data-i'));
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
  qListEl.addEventListener('click', (e) => {
    if (e.target.closest('.pts-input')) return;
    const t = e.target.closest('button[data-act]');
    if (!t) return;
    const i = Number(t.getAttribute('data-i'));
    const act = t.getAttribute('data-act');
    if (act === 'edit') {
      readEditorFieldsIntoModel();
      pushQuestions();
      selectedIdx = i;
      loadEditor();
      editText.focus();
      updateControls();
    } else if (act === 'del') {
      if (!confirm('第' + (i + 1) + '問を出題リストから削除しますか？')) return;
      questions.splice(i, 1);
      if (selectedIdx === i) { selectedIdx = -1; loadEditor(); }
      else if (selectedIdx > i) selectedIdx--;
      pushQuestions();
      renderQList();
    } else if (act === 'up' && i > 0) {
      [questions[i - 1], questions[i]] = [questions[i], questions[i - 1]];
      if (selectedIdx === i) selectedIdx = i - 1;
      else if (selectedIdx === i - 1) selectedIdx = i;
      pushQuestions(); renderQList();
    } else if (act === 'down' && i < questions.length - 1) {
      [questions[i + 1], questions[i]] = [questions[i], questions[i + 1]];
      if (selectedIdx === i) selectedIdx = i + 1;
      else if (selectedIdx === i + 1) selectedIdx = i;
      pushQuestions(); renderQList();
    } else if (act === 'play') {
      unlockSound();
      readEditorFieldsIntoModel();
      if (!canStart() || !questions[i].text.trim()) return;
      pushQuestions(ok => { if (ok) hostStartQuestionAt(i); });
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
  }

  function readEditorFieldsIntoModel() {
    if (selectedIdx < 0) return;
    const q = questions[selectedIdx];
    if (!q) return;
    q.text = editText.value;
    q.answer = editAnswer.value;
    const ptsRaw = Number(editPoints.value);
    q.points = Number.isFinite(ptsRaw) ? Math.max(-99, Math.min(999, Math.round(ptsRaw))) : 1;
    q.explanation = editExplanation.value;
  }
  function syncEditorToModel() {
    readEditorFieldsIntoModel();
    renderQList();
    pushQuestions();
  }
  function syncEditorToModelNoPush() {
    readEditorFieldsIntoModel();
    if (selectedIdx >= 0) updateListRowPreview(selectedIdx);
  }
  editText.addEventListener('input', () => {
    if (selectedIdx < 0) return;
    questions[selectedIdx].text = editText.value;
    updateListRowPreview(selectedIdx);
    updateControls();
  });
  editText.addEventListener('blur', () => {
    readEditorFieldsIntoModel();
    pushQuestions();
  });
  editText.addEventListener('change', () => {
    readEditorFieldsIntoModel();
    pushQuestions();
    renderQList();
  });
  editAnswer.addEventListener('input', syncEditorToModelNoPush);
  editAnswer.addEventListener('change', syncEditorToModel);
  editPoints.addEventListener('input', syncEditorToModel);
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
      points: 1
    });
    selectedIdx = questions.length - 1;
    loadEditor();
    pushQuestions();
    renderQList();
    editText.focus();
  });
  document.getElementById('prepare-first').addEventListener('click', () => {
    document.getElementById('btn-add-question').click();
  });
  document.getElementById('btn-shuffle-questions').addEventListener('click', () => {
    if (questions.length < 2) return;
    if (!confirm('問題リストの順序をランダムに並び替えます。よろしいですか？')) return;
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
  document.getElementById('btn-clear-questions').addEventListener('click', () => {
    if (!questions.length) return;
    if (!confirm('すべての問題を消去します。よろしいですか？')) return;
    questions = [];
    selectedIdx = -1;
    pushQuestions();
    renderQList();
    loadEditor();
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

  function pushQuestions(callback) {
    if (!hostReady) {
      if (typeof callback === 'function') callback(false);
      return;
    }
    readEditorFieldsIntoModel();
    hostEmit('host:setQuestions', { questions }, (res) => {
      if (!res || !res.ok) {
        status.textContent = '問題を部屋に反映できませんでした。接続を確認してください。';
        if (typeof callback === 'function') callback(false);
        return;
      }
      if (typeof callback === 'function') callback(true);
    });
  }

  // ===== セット管理モーダル =====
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
    dialog.addEventListener('close', () => dialog.classList.remove('open'));
    dialog.addEventListener('cancel', e => {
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
      document.querySelectorAll('#modal-sets .tab-pane').forEach(p => {
        p.style.display = p.getAttribute('data-pane') === target ? '' : 'none';
      });
    });
  });
  document.getElementById('btn-refresh-sets').addEventListener('click', refreshSets);
  function refreshSets() {
    if (!window.QuizSetsStore) return;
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
          <div class="meta">${s.count} 問 ・ 更新 ${new Date(s.updatedAt).toLocaleString('ja-JP')}</div>
        </div>
        <button class="btn small" data-act="load" data-id="${s.id}">このセットを使う</button>
        <button class="btn small secondary" data-act="export" data-id="${s.id}">書き出す</button>
        <button class="btn small ghost" data-act="rename" data-id="${s.id}">名前変更</button>
        <button class="btn small danger" data-act="del" data-id="${s.id}">削除</button>`;
      list.appendChild(it);
    });
    list.onclick = (e) => {
      const t = e.target.closest('button[data-act]');
      if (!t) return;
      const id = t.getAttribute('data-id');
      const act = t.getAttribute('data-act');
      if (act === 'load') {
        const set = QuizSetsStore.get(id);
        if (!set || !approveReplacement(set.name, set.questions.length)) return;
        questions = set.questions.map(q => ({ ...q }));
        selectedIdx = questions.length ? 0 : -1;
        loadEditor();
        pushQuestions();
        renderQList();
        loadEditor();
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
        if (!set || !confirm('保存した「' + set.name + '」を削除しますか？')) return;
        try {
          QuizSetsStore.remove(id);
          refreshSets();
        } catch (error) { alert(error.message); }
      }
    };
  }

  function approveReplacement(name, count) {
    return !questions.length || confirm('現在の' + questions.length + '問を「' + name + '」の' + count + '問に置き換えますか？');
  }
  async function readImport() {
    const file = document.getElementById('import-file').files[0];
    if (!file) throw new Error('問題セットのファイルを選んでください。');
    if (file.size > 8 * 1024 * 1024) throw new Error('8 MB以下のファイルを選んでください。');
    let obj;
    try { obj = JSON.parse(await file.text()); }
    catch { throw new Error('ファイルを読めませんでした。書き出したJSONファイルを選んでください。'); }
    const list = QuizSetsStore.validateImport(obj && obj.questions);
    const name = document.getElementById('import-name').value.trim() || (typeof obj.name === 'string' && obj.name.trim()) || file.name.replace(/\.json$/i, '');
    return { name, list };
  }
  async function importFile(useNow) {
    const notice = document.getElementById('import-notice');
    try {
      const { name, list } = await readImport();
      if (useNow) {
        if (!approveReplacement(name, list.length)) return;
        questions = list;
        selectedIdx = 0;
        loadEditor();
        renderQList();
        pushQuestions();
        closeModal('modal-sets');
        status.textContent = '「' + name + '」の' + list.length + '問を用意しました。';
      } else {
        QuizSetsStore.save(name, list);
        notice.textContent = '「' + name + '」の' + list.length + '問を保存しました。';
        refreshSets();
      }
      document.getElementById('import-file').value = '';
      document.getElementById('import-name').value = '';
    } catch (error) { notice.textContent = error.message; }
  }
  document.getElementById('btn-do-import').addEventListener('click', () => importFile(false));
  document.getElementById('btn-import-to-list').addEventListener('click', () => importFile(true));

  document.getElementById('btn-open-sounds').addEventListener('click', () => {
    openModal('modal-sounds');
    renderSoundConfig();
  });
  function renderSoundConfig() {
    const wrap = document.getElementById('sounds-config');
    wrap.innerHTML = '';
    const KEYS = window.SOUND_KEYS_ORDERED || ['deden', 'correct', 'wrong', 'buzz', 'countdown', 'countdownEnd'];
    KEYS.forEach(key => {
      const mode = QuizSound.getMode(key);
      const localName = QuizSound.getLocalName(key);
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
          <button class="btn small ghost" type="button" data-role="preview" data-key="${key}">▶ 試聴</button>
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
      wrap.appendChild(card);
    });

    wrap.onchange = async (e) => {
      const sel = e.target.closest('select[data-role="mode"]');
      if (sel) {
        const key = sel.getAttribute('data-key');
        const mode = sel.value;
        await QuizSound.setMode(key, mode);
        // local-row の表示切替
        const card = sel.closest('.panel');
        const localRow = card.querySelector('[data-role="local-row"]');
        localRow.style.display = mode === 'local' ? '' : 'none';
        // ファイル名再表示（cache から）
        const nameEl = card.querySelector('[data-role="file-name"]');
        if (nameEl) nameEl.textContent = QuizSound.getLocalName(key) || '未選択';
        return;
      }
      const fi = e.target.closest('input[data-role="file"]');
      if (fi) {
        const key = fi.getAttribute('data-key');
        const file = fi.files && fi.files[0];
        if (!file) return;
        await QuizSound.setLocalFile(key, file);
        // 反映
        const card = fi.closest('.panel');
        const sel2 = card.querySelector('select[data-role="mode"]');
        sel2.value = 'local';
        card.querySelector('[data-role="local-row"]').style.display = '';
        card.querySelector('[data-role="file-name"]').textContent = QuizSound.getLocalName(key) || file.name;
        fi.value = '';
      }
    };

    wrap.onclick = (e) => {
      const t = e.target.closest('button[data-role]');
      if (!t) return;
      const key = t.getAttribute('data-key');
      const role = t.getAttribute('data-role');
      if (role === 'preview') {
        unlockSound();
        QuizSound.play(key);
      } else if (role === 'select') {
        const card = t.closest('.panel');
        card.querySelector('input[data-role="file"]').click();
      } else if (role === 'clear') {
        QuizSound.clearLocalFile(key).then(() => {
          const card = t.closest('.panel');
          const sel = card.querySelector('select[data-role="mode"]');
          if (sel.value === 'local') sel.value = 'off';
          card.querySelector('[data-role="local-row"]').style.display = 'none';
          card.querySelector('[data-role="file-name"]').textContent = '未選択';
        });
      }
    };
  }

  // ===== 出題コントロール =====
  // スライダーは「左=遅い／右=速い」だが、内部値 ms は逆方向 (小さいほど速い)。
  // そのため slider.value と ms を反転して扱う。
  const SPEED_MIN = 40, SPEED_MAX = 600;
  const sliderToMs = (v) => SPEED_MIN + SPEED_MAX - Number(v);
  const speedLabel = ms => '約' + Math.round(1000 / ms) + '字／秒';
  const msToSlider = (ms) => SPEED_MIN + SPEED_MAX - Number(ms);

  speedSlider.addEventListener('input', () => {
    speedVal.textContent = speedLabel(sliderToMs(speedSlider.value));
  });
  speedSlider.addEventListener('change', () => {
    hostEmit('host:setSpeed', { ms: sliderToMs(speedSlider.value) });
  });

  function startIndex() {
    if (selectedIdx >= 0 && questions[selectedIdx]) return selectedIdx;
    if (hostCurrentIndex >= 0 && questions[hostCurrentIndex]) return hostCurrentIndex;
    return questions.findIndex(q => q.text.trim());
  }
  function canStart() {
    return hostReady && lastState && !titleActive && !lastState.revealing && !lastState.answeringId && !lastState.results;
  }
  function updateControls() {
    const state = lastState || {};
    const ready = hostReady && !!lastState && !state.results;
    const idx = startIndex();
    const start = document.getElementById('btn-start');
    start.disabled = !canStart() || idx < 0 || !questions[idx].text.trim();
    start.textContent = idx < 0 ? '出題する' : '第' + ((state.qNumber || 0) + 1) + '問を出す';
    document.getElementById('btn-correct').disabled = !ready || !state.answeringId;
    document.getElementById('btn-wrong').disabled = !ready || !state.answeringId;
    document.getElementById('btn-resume').disabled = !ready || state.revealing || !!state.answeringId || state.questionSettled || !(state.revealIndex > 0 && state.revealIndex < state.questionLength);
    document.getElementById('btn-next').disabled = !ready || !!state.answeringId || !(state.qNumber > 0 && state.currentIndex >= 0 && state.currentIndex + 1 < questions.length);
    document.getElementById('btn-reveal-answer').disabled = !ready || !!state.answeringId || !state.buzzOpen;
    document.getElementById('btn-show-results').disabled = !ready || !!state.answeringId || !(state.players && state.players.length);
    document.getElementById('btn-add-question').disabled = questions.length >= 200;
    document.getElementById('btn-save-set').disabled = !questions.length;
    document.getElementById('btn-clear-questions').disabled = !questions.length;
    document.getElementById('btn-shuffle-questions').disabled = questions.length < 2;
    const prompt = document.getElementById('stage-prompt');
    prompt.hidden = !!(state.buzzOpen || state.revealing || state.answeringId || state.revealIndex > 0 || titleActive);
    prompt.textContent = idx >= 0 && questions[idx].text.trim() ? '出題予定　' + questions[idx].text : questions.length ? '問題文を入力してください。' : 'まだ問題がありません。';
    const key = currentAnswer || questions[idx];
    document.getElementById('answer-key').hidden = !key || !key.answer;
    document.getElementById('answer-key-value').textContent = key ? key.answer : '';
    document.getElementById('prepare-first').hidden = prompt.hidden || !!questions.length;
  }
  document.getElementById('btn-start').addEventListener('click', () => {
    const index = startIndex();
    if (!canStart() || index < 0) return;
    unlockSound();
    readEditorFieldsIntoModel();
    pushQuestions(ok => { if (ok) hostStartQuestionAt(index); });
  });
  document.getElementById('btn-reveal-answer').addEventListener('click', () => hostEmit('host:showExplanation'));
  document.getElementById('btn-resume').addEventListener('click', () => {
    unlockSound();
    hostEmit('host:resumeQuestion');
  });
  document.getElementById('btn-next').addEventListener('click', () => {
    unlockSound();
    hostEmit('host:nextQuestion');
  });
  document.getElementById('btn-correct').addEventListener('click', () => {
    unlockSound();
    hostEmit('host:correct');
  });
  document.getElementById('btn-wrong').addEventListener('click', () => {
    unlockSound();
    hostEmit('host:wrong');
  });
  document.getElementById('btn-reset-scores').addEventListener('click', () => {
    if (!confirm('全員の得点を0に戻しますか？')) return;
    hostEmit('host:resetScores');
  });

  document.getElementById('btn-home').addEventListener('click', () => {
    if (!confirm('部屋を閉じると、全員が退出して今回の得点は消えます。終了しますか？')) return;
    hostEmit('host:closeRoom', {}, (res) => {
      if (!res || !res.ok) { status.textContent = '終了を確認できませんでした。接続を確認してください。'; return; }
      sessionStorage.removeItem(tokenKey);
      sessionStorage.removeItem('hostRoomCode');
      location.replace('/');
    });
  });

  // ===== お助けアイテム（主催者設定） =====
  const itemsEnabledEl = document.getElementById('items-enabled');
  const itemsLockNote = document.getElementById('items-lock-note');
  const hostItemsConfig = document.getElementById('host-items-config');
  const hostItemFeed = document.getElementById('host-item-feed');
  let hostItemsState = { enabled: false, configLocked: false, enabledIds: [] };

  function appendHostItemFeed(text, scope) {
    if (!hostItemFeed) return;
    const el = document.createElement('div');
    el.className = 'item-feed-msg ' + (scope === 'private' ? 'item-feed-private' : 'item-feed-public');
    el.textContent = text;
    hostItemFeed.appendChild(el);
    while (hostItemFeed.children.length > 25) hostItemFeed.removeChild(hostItemFeed.firstChild);
    hostItemFeed.scrollTop = hostItemFeed.scrollHeight;
  }
  function readLocalItemsConfigFromDom() {
    const master = !!(itemsEnabledEl && itemsEnabledEl.checked);
    const ids = [];
    if (hostItemsConfig) {
      hostItemsConfig.querySelectorAll('input[type=checkbox]').forEach(cb => {
        if (cb.checked) ids.push(cb.value);
      });
    }
    return { master, ids };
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
    itemsLockNote.textContent = locked
      ? '種類は第1問の開始時に確定します。問題の合間に配布できます。'
      : '使う種類を選び、問題の合間に下の「アイテム配布」で配ってください。';
    hostItemsConfig.innerHTML = '';
    window.ITEM_CATALOG.forEach(def => {
      const lab = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = def.id;
      cb.checked = enabled && enabledIds.includes(def.id);
      cb.disabled = locked || !enabled;
      lab.className = locked || !enabled ? 'locked' : '';
      lab.appendChild(cb);
      const nameSpan = document.createElement('span');
      nameSpan.className = 'item-config-name';
      nameSpan.textContent = `${def.emoji} ${def.name}`;
      lab.appendChild(nameSpan);
      if (def.desc) {
        const descSpan = document.createElement('span');
        descSpan.className = 'item-config-desc';
        descSpan.textContent = def.desc;
        lab.appendChild(descSpan);
      }
      hostItemsConfig.appendChild(lab);
    });
    renderHostGrantPanel();
  }
  function getHostItemsConfigPayload() {
    const enabledIds = [];
    if (hostItemsConfig) {
      hostItemsConfig.querySelectorAll('input[type=checkbox]').forEach(cb => {
        if (cb.checked) enabledIds.push(cb.value);
      });
    }
    return {
      itemsEnabled: !!(itemsEnabledEl && itemsEnabledEl.checked),
      enabledIds
    };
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
  function hostStartQuestionAt(index) {
    if (!roomCode) {
      alert('部屋がまだありません。ページを再読み込みするか、しばらく待ってから出題してください。');
      return;
    }
    hostItemsState.enabled = !!(itemsEnabledEl && itemsEnabledEl.checked);
    const cfg = getHostItemsConfigPayload();
    hostEmit('host:setSpeed', { ms: sliderToMs(speedSlider.value) });
    hostEmit('host:startQuestionAt', {
      index,
      itemsEnabled: cfg.itemsEnabled,
      enabledIds: cfg.enabledIds
    }, (res) => {
      if (res && !res.ok) {
        alert('出題できませんでした。問題リストを確認してください。');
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
      if (hostItemsState.enabled && window.ITEM_CATALOG) {
        hostItemsState.enabledIds = window.ITEM_CATALOG.map(d => d.id);
      }
      renderHostItemsConfig();
      pushHostItemsConfig();
    });
  }
  if (hostItemsConfig) {
    hostItemsConfig.addEventListener('change', () => {
      hostItemsState.enabledIds = readLocalItemsConfigFromDom().ids;
      pushHostItemsConfig();
    });
  }
  const itemsCheckAllBtn = document.getElementById('items-check-all');
  const itemsCheckNoneBtn = document.getElementById('items-check-none');
  function setAllItemTypes(checked) {
    if (hostItemsState.configLocked || !itemsEnabledEl || !itemsEnabledEl.checked) return;
    if (!hostItemsConfig) return;
    hostItemsConfig.querySelectorAll('input[type=checkbox]').forEach(cb => {
      cb.checked = checked;
    });
    hostItemsState.enabledIds = checked
      ? window.ITEM_CATALOG.map(d => d.id)
      : [];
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
      st.feed.forEach(m => appendHostItemFeed(m.text, m.scope || 'public'));
    }
  });
  socket.on('itemFeed', (msg) => {
    if (msg && msg.text) appendHostItemFeed(msg.text, msg.scope || 'public');
  });

  const hostItemGrantPanel = document.getElementById('host-item-grant-panel');
  const grantItemSelect = document.getElementById('grant-item-select');
  const grantPlayerSelect = document.getElementById('grant-player-select');
  const grantItemDesc = document.getElementById('grant-item-desc');

  function updateGrantItemDesc() {
    if (!grantItemDesc || !grantItemSelect) return;
    if (grantItemSelect.value === 'random') {
      grantItemDesc.textContent = '有効なアイテム種類の中からランダムに1つ選んで配布します。';
      return;
    }
    if (!window.ITEM_CATALOG) return;
    const def = window.ITEM_CATALOG.find(d => d.id === grantItemSelect.value);
    grantItemDesc.textContent = def && def.desc ? def.desc : '';
  }

  function renderHostGrantPanel() {
    if (!hostItemGrantPanel || !grantItemSelect) return;
    const on = hostItemsState.enabled;
    hostItemGrantPanel.style.display = on ? '' : 'none';
    const poolIds = hostItemsState.enabledIds.length
      ? hostItemsState.enabledIds
      : (window.ITEM_CATALOG ? window.ITEM_CATALOG.map(d => d.id) : []);
    grantItemSelect.innerHTML = '';
    const randomOpt = document.createElement('option');
    randomOpt.value = 'random';
    randomOpt.textContent = '🎲 ランダム（有効な種類から）';
    grantItemSelect.appendChild(randomOpt);
    poolIds.forEach(id => {
      const def = window.ITEM_CATALOG && window.ITEM_CATALOG.find(d => d.id === id);
      if (!def) return;
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = `${def.emoji} ${def.name}`;
      grantItemSelect.appendChild(opt);
    });
    const prevItem = grantItemSelect.value;
    if (prevItem && [...grantItemSelect.options].some(o => o.value === prevItem)) {
      grantItemSelect.value = prevItem;
    } else {
      grantItemSelect.value = 'random';
    }
    updateGrantItemDesc();
    if (grantPlayerSelect) {
      const cur = grantPlayerSelect.value;
      grantPlayerSelect.innerHTML = '<option value="">— 参加者を選択 —</option>';
      const players = (lastState && lastState.players) ? lastState.players : [];
      players.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.nickname}（${p.score || 0}点）`;
        grantPlayerSelect.appendChild(opt);
      });
      if (cur && [...grantPlayerSelect.options].some(o => o.value === cur)) {
        grantPlayerSelect.value = cur;
      }
    }
    const busy = !!(lastState && (lastState.revealing || lastState.answeringId));
    ['btn-grant-random', 'btn-grant-exclude', 'btn-grant-target'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = !on || busy || !poolIds.length || !(lastState && lastState.players.length);
    });
    if (grantItemSelect) grantItemSelect.disabled = !on || busy;
    if (grantPlayerSelect) grantPlayerSelect.disabled = !on || busy;
  }

  function doGrantItem(mode) {
    if (!roomCode || !grantItemSelect) return;
    const itemVal = grantItemSelect.value;
    if (mode === 'target') {
      if (!itemVal || itemVal === 'random') {
        alert('指定配布ではアイテムを1つ選んでください（「ランダム」以外）。');
        return;
      }
      if (!grantPlayerSelect || !grantPlayerSelect.value) {
        alert('配布先の参加者を選んでください。');
        return;
      }
    }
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
          items_off: 'お助けアイテムがOFFです',
          no_players: '参加者がいません',
          no_player: '参加者が見つかりません',
          no_item_pool: '配布できるアイテムがありません（種類をONにしてください）',
          item_not_allowed: 'このアイテムは使えません',
          bad_item: 'アイテムを選んでください'
        };
        alert(err[res.error] || '配布できませんでした');
      }
    });
  }
  const btnGrantRandom = document.getElementById('btn-grant-random');
  const btnGrantExclude = document.getElementById('btn-grant-exclude');
  const btnGrantTarget = document.getElementById('btn-grant-target');
  if (grantItemSelect) grantItemSelect.addEventListener('change', updateGrantItemDesc);
  if (btnGrantRandom) btnGrantRandom.addEventListener('click', () => doGrantItem('random'));
  if (btnGrantExclude) btnGrantExclude.addEventListener('click', () => doGrantItem('exclude_top3'));
  if (btnGrantTarget) btnGrantTarget.addEventListener('click', () => doGrantItem('target'));

  // ===== 結果発表 =====
  const resultsBackdrop = document.getElementById('results-backdrop');
  const podiumEl = document.getElementById('podium');
  const resultsActions = document.getElementById('results-actions');
  document.getElementById('btn-show-results').addEventListener('click', () => {
    unlockSound();
    hostEmit('host:showResults');
  });
  document.getElementById('btn-results-close').addEventListener('click', () => {
    hostEmit('host:hideResults');
  });
  document.getElementById('btn-replay-quiz').addEventListener('click', () => {
    if (!confirm('スコアと出題済みフラグをリセットして、もう一度クイズを始めますか？\n（参加者と問題リストはそのまま保持されます）')) return;
    if (!roomCode) {
      alert('部屋に接続されていません。ページを再読み込みしてください。');
      return;
    }
    hostEmit('host:replayQuiz', {}, (res) => {
      if (!res || !res.ok) {
        alert('リセットに失敗しました。主催者として部屋に接続できていない可能性があります。ページを再読み込みしてください。');
      }
    });
  });

  // ===== 参加者へのスコア表示 ON/OFF =====
  const btnToggleShowScore = document.getElementById('btn-toggle-show-score');
  btnToggleShowScore.addEventListener('click', () => {
    const cur = lastState ? lastState.showScoreToPlayers === true : true;
    const next = !cur;
    if (lastState) lastState.showScoreToPlayers = next;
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
    if (isInputFocused() || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || !hostReady || document.querySelector('dialog[open]')) return;
    if (e.key === ' ' && e.target.closest('button, a, summary')) return;
    const key = e.key.toLowerCase();
    let target = ({ '?': 'btn-shortcuts', '/': 'btn-shortcuts', o: 'btn-correct', '1': 'btn-correct', x: 'btn-wrong', '2': 'btn-wrong', n: 'btn-next', s: 'btn-shuffle-questions' })[key];
    if (key === 'r' && canStart() && lastState.currentIndex >= 0) {
      e.preventDefault();
      hostStartQuestionAt(lastState.currentIndex);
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
  socket.on('state', (state) => {
    lastState = state;
    syncHostItemsFromState(state);
    renderHostGrantPanel();
    document.getElementById('room-code').textContent = state.code;
    hostCurrentIndex = state.currentIndex;
    updateControls();

    playerCount.textContent = state.players.length;
    playersList.innerHTML = '';
    state.players.forEach(p => {
      const el = document.createElement('span');
      el.className = 'chip';
      el.textContent = p.nickname;
      playersList.appendChild(el);
    });

    // 出題テキスト（タイトル演出中・キュー再生中は state で上書きしない）
    if (!titleActive && !revealReplayTimer) {
      typedEl.textContent = state.questionVisible || '';
    }
    if (state.revealing) {
      caretEl.style.display = 'inline-block'; stage.classList.remove('paused');
      phaseLabel.textContent = '出題中';
    } else if (state.questionVisible && state.questionLength > state.revealIndex) {
      caretEl.style.display = 'inline-block'; stage.classList.add('paused');
      phaseLabel.textContent = '一時停止';
    } else if (state.questionLength > 0 && state.revealIndex >= state.questionLength) {
      caretEl.style.display = 'none'; stage.classList.remove('paused');
      phaseLabel.textContent = '出題完了';
    } else {
      caretEl.style.display = 'none'; stage.classList.remove('paused');
      phaseLabel.textContent = '待機中';
    }
    qIndexEl.textContent = state.qNumber > 0 ? `第${toFullWidth(state.qNumber)}問` : '';

    // スコア表示トグルの見た目を同期
    updateShowScoreButton(state);

    if (state.revealing) hideExplanationBanner();

    renderRanking(state);
    renderScoreboard(state);
    if (isQuestionEditorFocused()) renderQListHighlight();
    else renderQList();
    if (sliderToMs(speedSlider.value) !== state.revealSpeed) {
      speedSlider.value = msToSlider(state.revealSpeed);
      speedVal.textContent = speedLabel(state.revealSpeed);
    }
    if (state.answeringId) phaseLabel.textContent = '回答中';
    else if (state.questionSettled) phaseLabel.textContent = '判定終了';
    else if (state.buzzOpen && !state.revealing) phaseLabel.textContent = '早押し受付中';
    updateAnswerBanner(state);
    updateAutoBanner(state);
    if (state.results && !resultsBackdrop.open) showResults(state.results, false);
    if (!state.results && resultsBackdrop.open) closeModal('results-backdrop');
    if (state.explanation) showExplanation(state.explanation);
    else hideExplanationBanner();
  });

  socket.on('host:state', (h) => {
    if (typeof h.currentIndex === 'number') hostCurrentIndex = h.currentIndex;
    if (isQuestionEditorFocused()) renderQListHighlight();
    else renderQList();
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
    phaseLabel.textContent = '出題完了';
  });
  socket.on('revealPause', () => {
    stage.classList.add('paused');
    phaseLabel.textContent = '早押し受付';
  });
  socket.on('questionStart', ({ qIndex, qNumber }) => {
    currentAnswer = questions[qIndex] ? { ...questions[qIndex] } : null;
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
    // 出題済み表示（state 到着前でもリストに反映）
    if (typeof qIndex === 'number' && qIndex >= 0) {
      hostCurrentIndex = qIndex;
      if (!lastState) lastState = { askedIds: [], askedIndices: [] };
      if (!Array.isArray(lastState.askedIndices)) lastState.askedIndices = [];
      if (!lastState.askedIndices.includes(qIndex)) lastState.askedIndices.push(qIndex);
      const q = questions[qIndex];
      if (q && q.id) {
        if (!Array.isArray(lastState.askedIds)) lastState.askedIds = [];
        if (!lastState.askedIds.includes(q.id)) lastState.askedIds.push(q.id);
      }
      if (isQuestionEditorFocused()) renderQListHighlight();
      else renderQList();
    }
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
    currentAnswer = null;
    if (Number.isInteger(index) && questions[index]) { selectedIdx = hostCurrentIndex = index; loadEditor(); }
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    clearRevealQueue();
    phaseLabel.textContent = '次の問題';
  });
  socket.on('nextQuestion', () => {
    currentAnswer = null;
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    clearRevealQueue();
    phaseLabel.textContent = '待機中';
  });

  socket.on('dedenSound', () => QuizSound.play('deden'));
  socket.on('buzzSound', () => QuizSound.play('buzz'));
  socket.on('answerStart', ({ socketId, deadline }) => showAnswerBanner(socketId, deadline));
  socket.on('answerStop', () => {
    hideAnswerBanner();
    QuizSound.stopCountdown();
  });
  socket.on('timersStop', () => {
    hideAnswerBanner();
    hideAutoBanner();
    QuizSound.stopCountdown();
  });
  socket.on('countdownStop', () => QuizSound.stopCountdown());
  socket.on('judgement', ({ type }) => {
    hideAnswerBanner();
    hideAutoBanner();
    QuizSound.stopCountdown();
    if (type === 'correct') { QuizSound.play('correct'); flashColor('correct'); }
    else { QuizSound.play('wrong'); flashColor('wrong'); }
  });
  socket.on('roomClosed', () => {
    sessionStorage.removeItem(tokenKey);
    unavailable('この部屋は終了しました。', true);
  });

  // 自動進行
  socket.on('autoAdvanceStart', ({ deadline }) => showAutoBanner(deadline));
  socket.on('autoAdvanceStop', () => {
    hideAutoBanner();
    QuizSound.stopCountdown();
  });
  socket.on('countdownStart', () => { unlockSound(); QuizSound.startCountdown(); });
  socket.on('countdownEnd', () => QuizSound.playCountdownEnd());

  function hideExplanationBanner() {
    document.getElementById('explanation-banner').classList.remove('show');
  }
  // 解説（正解/不正解の判定後のみサーバーから送られる）
  function showExplanation({ answer, explanation }) {
    const ans = (answer || '').trim();
    const exp = (explanation || '').trim();
    if (!ans && !exp) return;
    document.getElementById('exp-answer').textContent = ans ? `正解: ${ans}` : '';
    document.getElementById('exp-text').textContent = exp;
    document.getElementById('explanation-banner').classList.add('show');
  }
  socket.on('showExplanation', showExplanation);
  socket.on('hideExplanation', hideExplanationBanner);

  // 結果発表
  socket.on('showResults', ({ players }) => showResults(players, true));
  socket.on('hideResults', () => closeModal('results-backdrop'));
  socket.on('quizReplayed', () => {
    currentAnswer = null;
    closeModal('results-backdrop');
    typedEl.textContent = '';
    caretEl.style.display = 'none';
    phaseLabel.textContent = '待機中';
    qIndexEl.textContent = '';
    document.getElementById('explanation-banner').classList.remove('show');
    hideAutoBanner();
    if (lastState) {
      lastState.askedIds = [];
      lastState.askedIndices = [];
      lastState.qNumber = 0;
      lastState.currentIndex = -1;
      lastState.players.forEach(p => { p.score = 0; });
    }
    hostCurrentIndex = -1;
    if (lastState) {
      renderScoreboard(lastState);
    }
    renderQList();
  });

  // リアクション（参加者のボタン押下を全員に飛ばす）
  socket.on('reaction', ({ emoji, nickname }) => {
    spawnReaction(emoji, nickname);
  });

  // ===== 描画ヘルパ =====
  const titleOverlay = document.getElementById('title-overlay');
  let titleTimer1 = null, titleTimer2 = null;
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
      updateControls();
      // 溜まっていた文字をリビール速度で順に流す
      startRevealReplayIfNeeded();
      caretEl.style.display = 'inline-block';
    }, 1800);
  }

  function renderRanking(state) {
    rankingList.innerHTML = '';
    state.buzzes.forEach((b, i) => {
      const li = document.createElement('li');
      if (state.answeringId === b.socketId) li.classList.add('answering');
      if (state.missed && state.missed.includes(b.socketId)) li.classList.add('missed');
      li.innerHTML = `
        <span class="pos">${i + 1}</span>
        <span class="nick">${escapeHtml(b.nickname)}</span>
        <span class="time">${b.time.toFixed(2)} 秒</span>`;
      rankingList.appendChild(li);
    });
    if (!state.buzzes.length) {
      rankingList.innerHTML = '<li style="grid-template-columns:1fr;color:var(--muted);">押した人から順に表示されます。</li>';
    }
  }
  function renderScoreboard(state) {
    scoreList.innerHTML = '';
    if (!state.players.length) {
      scoreList.innerHTML = '<li style="grid-template-columns:1fr;color:var(--muted);">参加者が入室すると表示されます。</li>';
      return;
    }
    const sorted = [...state.players].sort((a, b) => (b.score || 0) - (a.score || 0));
    let rank = 0;
    sorted.forEach((p, i) => {
      if (!i || sorted[i - 1].score !== p.score) rank = i + 1;
      const li = document.createElement('li');
      li.innerHTML = `
        <span class="pos">${rank}</span>
        <span class="nick">${escapeHtml(p.nickname)}</span>
        <span class="score">
          <span style="margin-right:6px;">${p.score || 0}</span>
          <span class="ctrls">
            <button class="btn small ghost" aria-label="${escapeAttr(p.nickname)}を1点減点" data-act="dec" data-id="${p.id}">-1</button>
            <button class="btn small ghost" aria-label="${escapeAttr(p.nickname)}に1点加点" data-act="inc" data-id="${p.id}">+1</button>
          </span>
        </span>`;
      scoreList.appendChild(li);
    });
  }
  scoreList.addEventListener('click', (e) => {
    const t = e.target.closest('button[data-act]');
    if (!t) return;
    const id = t.getAttribute('data-id');
    const delta = t.getAttribute('data-act') === 'inc' ? 1 : -1;
    hostEmit('host:adjustScore', { socketId: id, delta });
  });

  function showAnswerBanner(socketId, deadline) {
    answerBanner.style.display = 'flex';
    if (lastState) {
      const p = lastState.players.find(p => p.id === socketId);
      const b = lastState.buzzes.find(b => b.socketId === socketId);
      whoEl.textContent = (p && p.nickname) || (b && b.nickname) || '?';
    }
    if (answerInterval) clearInterval(answerInterval);
    const update = () => {
      const remain = Math.max(0, (deadline - Date.now()) / 1000);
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

  function showAutoBanner(deadline) {
    autoBanner.style.display = 'flex';
    if (autoInterval) clearInterval(autoInterval);
    const update = () => {
      const remain = Math.max(0, (deadline - Date.now()) / 1000);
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
    QuizSound.stopCountdown();
  }
  function updateAutoBanner(state) {
    if (state.autoAdvanceDeadline && state.autoAdvanceDeadline > Date.now() && !state.answeringId) {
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

  function showResults(players, sound) {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    let rank = 0;
    podiumEl.replaceChildren();
    sorted.forEach((player, i) => {
      if (i === 0 || sorted[i - 1].score !== player.score) rank = i + 1;
      const row = document.createElement('div');
      row.className = 'podium-row show';
      row.innerHTML = '<span class="medal">' + rank + '位</span><span class="nick">' + escapeHtml(player.nickname) + '</span><span class="pts">' + player.score + '点</span>';
      podiumEl.appendChild(row);
    });
    if (!sorted.length) podiumEl.textContent = '参加者はまだいません。';
    resultsActions.style.display = '';
    openModal('results-backdrop');
    if (sound) QuizSound.playResultsReveal();
  }

  // ===== リアクション =====
  const reactionLayer = document.getElementById('reaction-layer');
  function spawnReaction(emoji, nickname) {
    if (!emoji || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const s = document.createElement('div');
    s.className = 'reaction-fly';
    s.textContent = emoji;
    const startX = 20 + Math.random() * (window.innerWidth - 40);
    const startY = window.innerHeight - 80;
    const dx = (Math.random() - 0.5) * 200;
    s.style.left = startX + 'px';
    s.style.top = startY + 'px';
    s.style.setProperty('--dx', dx + 'px');
    if (nickname) s.title = nickname;
    reactionLayer.appendChild(s);
    setTimeout(() => { try { reactionLayer.removeChild(s); } catch (_) {} }, 2700);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }
  function escapeAttr(s) { return escapeHtml(s); }
  function toFullWidth(n) {
    return String(n).replace(/[0-9]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x30 + 0xFF10));
  }
})();
