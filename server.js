/**
 * 早押しクイズ サーバ (v1.1)
 *
 * 機能:
 *  - 部屋作成 / 参加 / ニックネーム
 *  - 出題文の 1 文字ずつ全クライアント同期配信
 *  - 早押し（上位5名・1/100秒精度・サーバ受信時刻ベース）
 *  - 10 秒カウント（0 で自動不正解 → 次順位者へ）
 *  - 「続きを流す」「最初から」「次の問題」での順位リセット
 *  - スコア表（参加者ごとの正解数を集計、全員の画面に表示）
 *  - 効果音差し替え（デデン / ピンポン / ブー / ブザー）… 主催者ブラウザ内のみ
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const zlib = require('node:zlib');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const AnswerFormats = require('./public/answer-formats');
const AvatarArt = require('./public/avatar-art');
const Teams = require('./team-game');
const ITEM_CATALOG = require('./public/items-catalog.js');
const ITEM_BY_ID = Object.fromEntries(ITEM_CATALOG.map(it => [it.id, it]));
const DEFAULT_ENABLED_ITEMS = ITEM_CATALOG.map(item => item.id);

const ROOT = process.pkg ? path.dirname(process.execPath) : __dirname;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MAX_ROOMS = 500;
const MAX_PLAYERS_PER_ROOM = 80;

// ----------------------------------------------------------------------
// .env 読み込み（任意）
// ----------------------------------------------------------------------
function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 0) continue;
    const key = t.slice(0, i).trim();
    let val = t.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnvFile();

// ----------------------------------------------------------------------
// Express + Socket.IO
// ----------------------------------------------------------------------
const app = express();
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  maxHttpBufferSize: 2e6
});

app.use(express.json({ limit: '1mb' }));

// セキュリティヘッダ・旧アップロードパスの無効化
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use('/uploads', (_req, res) => {
  res.status(410).json({ ok: false, error: 'uploads_disabled' });
});
app.use('/api/upload', (_req, res) => {
  res.status(410).json({ ok: false, error: 'uploads_disabled' });
});
app.use('/api/sets', (_req, res) => {
  res.status(410).json({ ok: false, error: 'sets_api_removed_use_browser_storage' });
});

function sendPublicHtml(res, filename) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.sendFile(path.join(PUBLIC_DIR, filename));
}

// The help exercise displays the separate WebP. Do not download its encoded
// copy in the sample file as well. Keep the importable file self-contained.
app.get('/examples/answer-formats.json', (req, res, next) => {
  if (req.query.practice !== '1') return next();
  const { questions } = require('./public/examples/answer-formats.json');
  res.json({ questions: questions.filter(q => q.format?.type === 'point')
    .map(q => ({ ...q, format: { ...q.format, image: '' } })) });
});

// In a LAN classroom the host computer also serves the files, with no CDN.
// Compress shared text assets once per file revision. Leave user data, audio,
// images and range requests out of this cache.
const compressed = new Map();
const gzip = require('node:util').promisify(zlib.gzip);
app.get(/^\/[a-z0-9_-]+\.(?:css|js|mjs|svg)$/i, async (req, res, next) => {
  res.vary('Accept-Encoding');
  if (req.headers.range || req.acceptsEncodings('gzip', 'identity') !== 'gzip') return next();
  const filename = path.join(PUBLIC_DIR, req.path.slice(1));
  try {
    const stat = await fs.promises.stat(filename);
    if (!stat.isFile() || stat.size < 1024) return next();
    let entry = compressed.get(filename);
    if (!entry || entry.mtime !== stat.mtimeMs || entry.size !== stat.size) {
      entry = { mtime: stat.mtimeMs, size: stat.size, data: fs.promises.readFile(filename).then(data => gzip(data)) };
      compressed.set(filename, entry);
    }
    const data = await entry.data;
    res.type(path.extname(filename)).set({ 'Content-Encoding': 'gzip', 'Cache-Control': 'public, max-age=0, must-revalidate' }).send(data);
  } catch {
    compressed.delete(filename);
    next();
  }
});

app.use(express.static(PUBLIC_DIR, {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
    }
  }
}));

app.get('/', (_req, res) => sendPublicHtml(res, 'index.html'));
app.get('/guide', (_req, res) => sendPublicHtml(res, 'guide.html'));
app.get('/terms', (_req, res) => sendPublicHtml(res, 'terms.html'));
app.get('/host', (_req, res) => sendPublicHtml(res, 'host.html'));
app.get('/player', (_req, res) => sendPublicHtml(res, 'player.html'));
app.get('/audience', (_req, res) => sendPublicHtml(res, 'audience.html'));

// ----------------------------------------------------------------------
// レート制限（メモリ内・単一プロセス向け）
// ----------------------------------------------------------------------
const rateBuckets = new Map();
function clientIpFromSocket(socket) {
  const h = socket.handshake.headers || {};
  const xf = h['x-forwarded-for'];
  if (app.get('trust proxy') && typeof xf === 'string' && xf.length) return xf.split(',')[0].trim();
  return socket.handshake.address || 'unknown';
}
function checkRateLimit(key, max, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  return bucket.count <= max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of rateBuckets.entries()) {
    if (now >= b.resetAt) rateBuckets.delete(k);
  }
}, 60_000);

function sanitizeNickname(raw) {
  return String(raw || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[<>&]/g, '')
    .trim()
    .slice(0, 20) || '名無し';
}

// The room also accepts initials. Never rewrite a legacy four-character code
// on reconnect or while publishing scores.
function validAvatar(value) {
  return value === '' || AvatarArt.valid(value);
}

function sanitizeQuestions(arr, previous) {
  const ids = new Set();
  return arr.slice(0, 200).filter(q => q && typeof q === 'object').map((q, index) => {
    let id = typeof q.id === 'string' && q.id ? q.id.slice(0, 32) : previous[index]?.id;
    if (!id || ids.has(id)) id = crypto.randomBytes(6).toString('hex');
    ids.add(id);
    return {
      id,
      text: String(q.text || '').slice(0, 2000),
      answer: String(q.answer || '').slice(0, 500),
      format: AnswerFormats.normalizeFormat(q.format),
      explanation: String(q.explanation || '').slice(0, 2000),
      points: Number.isFinite(Number(q.points)) ? Math.max(-99, Math.min(999, Math.round(Number(q.points)))) : 1
    };
  });
}

// ----------------------------------------------------------------------
// 部屋管理
// ----------------------------------------------------------------------
const rooms = new Map();
const RECONNECT_GRACE_MS = 60000;

app.get('/api/rooms/:code/round-image/:key', (req, res) => {
  const image = rooms.get(req.params.code)?.roundImage;
  res.setHeader('Cache-Control', 'no-store');
  if (!image || image.key !== req.params.key) return res.sendStatus(404);
  res.type(image.mime).send(image.bytes);
});

function generateRoomCode() {
  const first = crypto.randomInt(9000);
  for (let offset = 0; offset < 9000; offset++) {
    const code = String(1000 + (first + offset) % 9000);
    if (!rooms.has(code)) return code;
  }
  throw new Error('No room codes available');
}

function makeRoom(hostSocketId) {
  const code = generateRoomCode();
  const room = {
    code,
    hostId: hostSocketId,
    hostToken: crypto.randomBytes(32).toString('hex'),
    hostExpiry: null,
    pendingStateTimer: null,
    publicStream: null,
    hostStream: null,
    lastHostIndex: null,
    players: new Map(), // stable public playerId -> participant, including transient connection information
    teamRule: 'off',
    teamScoring: 'buzz',
    race: null,
    teams: [],
    seatSerial: 0,
    usedTeamIds: new Set(),
    results: null,
    explanation: null,
    lastJudgement: null,
    questionSettled: false,
    activeQuestion: null,
    answerFormat: null,
    roundImage: null,

    // ホストが編集中の問題リスト
    questions: [],
    questionRevision: 0,
    currentIndex: -1,

    // 出題進行
    question: '',
    revealIndex: 0,
    revealSpeed: 150,
    revealTimer: null,
    revealing: false,
    questionStartedAt: null,

    // 早押し
    buzzes: [],
    answeringId: null,
    answerDeadline: null,
    answerTimer: null,
    missed: new Set(),

    // 自動進行（出題完了 → 30秒 → 自動的に次の問題）
    autoAdvanceTimer: null,
    autoAdvanceWarnTimer: null,
    autoAdvanceDeadline: null,

    // 出題開始タイトル（「第N問」演出）の遅延タイマ
    pendingRevealTimer: null,

    // 問題番号カウンタ（リスト/フリー入力問わず出題ごとに +1）
    qNumber: 0,

    // 出題済みの問題 id / リスト index（ホストが「もう一度」リプレイするまで保持）
    askedQuestionIds: new Set(),

    // 参加者にスコアを見せるか（主催者がトグル可能・デフォルトは表示）
    showScoreToPlayers: true,

    // お助けアイテム
    itemsEnabled: false,
    itemsConfigLocked: false,
    enabledItems: new Set(DEFAULT_ENABLED_ITEMS),
    itemQueue: [], // { userId, itemId } 次の問題で発動
    itemExclusiveHolds: new Map(), // exclusiveGroup -> { userId }
    questionItemEffects: new Map(), // socketId -> { delayMs, flip, flash, slow2x }
    playerBenefits: new Map(), // socketId -> { bonusQ, lucky3, ... }
    itemFeed: []
  };
  rooms.set(code, room);
  return room;
}

function allowedItem(room, id) {
  return Object.hasOwn(ITEM_BY_ID, id) && (!room.teams.length || !ITEM_BY_ID[id].individualOnly);
}

function enabledItemIds(room) {
  return [...room.enabledItems].filter(id => allowedItem(room, id));
}

// Recheck reservations after a rule change or move. Nothing is spent until
// the next question starts, so incompatible reservations can be returned.
function reconcileTeamItems(room) {
  const withBonus = new Set();
  for (const { userId, itemId } of room.itemQueue) {
    const teamId = room.players.get(userId)?.teamId;
    const bonus = teamId && ITEM_BY_ID[itemId].teamBonus;
    if (!allowedItem(room, itemId) || (bonus && withBonus.has(teamId))) {
      refundQueuedItem(room, userId, itemId);
      pushItemFeedPrivate(room, userId, 'チーム分けが変わったため「' + ITEM_BY_ID[itemId].name + '」の予約を取り消し、使用回数を戻しました。');
    } else if (bonus) withBonus.add(teamId);
  }
}

function updateItemsConfig(room, enabled, enabledIds) {
  if (room.itemsConfigLocked || room.qNumber > 0) return false;
  if (enabled !== undefined) room.itemsEnabled = enabled === true || enabled === 'true' || enabled === 1;
  if (Array.isArray(enabledIds)) {
    const keep = [...room.enabledItems].filter(id => !allowedItem(room, id));
    room.enabledItems = new Set([...keep, ...enabledIds.filter(id => typeof id === 'string' && allowedItem(room, id))]);
  }
  for (const { userId, itemId } of room.itemQueue) {
    if (room.itemsEnabled && room.enabledItems.has(itemId)) continue;
    refundQueuedItem(room, userId, itemId);
    pushItemFeedPrivate(room, userId, '司会が設定を変更したため、予約したアイテムを手持ちに戻しました。');
  }
  if (!room.itemsEnabled || !room.enabledItems.has('shield')) {
    for (const [playerId, player] of room.players) {
      if (!player.shieldStacks) continue;
      player.heldItems.shield = (player.heldItems.shield || 0) + player.shieldStacks;
      const used = (player.itemUses.shield || 0) - player.shieldStacks;
      if (used > 0) player.itemUses.shield = used;
      else delete player.itemUses.shield;
      player.shieldStacks = 0;
      pushItemFeedPrivate(room, playerId, '司会が設定を変更したため、張っていたシールドを手持ちに戻しました。');
    }
  }
  return true;
}

function lockItemsConfig(room) {
  if ((room.qNumber || 0) < 1) return;
  room.itemsConfigLocked = true;
}

function ensurePlayerItems(room, socketId) {
  const p = room.players.get(socketId);
  if (!p) return null;
  if (!p.heldItems) p.heldItems = {}; // itemId -> 所持数（ランダム配布）
  if (!p.itemUses) p.itemUses = {};
  if (p.queuedItemId === undefined) p.queuedItemId = null;
  if (p.shieldStacks === undefined) p.shieldStacks = 0;
  return p;
}

// A tied group shares its competition rank (1, 2, 2, 4).
function getRankGroups(room) {
  const standings = [...room.players.entries()].sort((a, b) => b[1].score - a[1].score);
  const groups = [];
  standings.forEach(([id, player], index) => {
    const last = groups[groups.length - 1];
    if (last && last.score === player.score) last.ids.push(id);
    else groups.push({ rank: index + 1, score: player.score, ids: [id] });
  });
  return groups;
}

const SWAP_LEADER_MAX_GAP = 5;

function validateItemUse(room, playerId, itemId) {
  const groups = getRankGroups(room);
  const index = groups.findIndex(group => group.ids.includes(playerId));
  if (index < 0) return { ok: false, error: 'not_player' };
  const leader = groups[0];
  switch (itemId) {
    case 'steal_stealth':
    case 'steal_loud':
    case 'swap_leader': {
      if (index === 0) return { ok: false, error: 'already_first' };
      if (leader.ids.length > 1) return { ok: false, error: 'ambiguous_rank' };
      if (itemId === 'swap_leader') {
        if (leader.score - groups[index].score > SWAP_LEADER_MAX_GAP) return { ok: false, error: 'gap_too_large' };
      } else if (leader.score < 1) {
        return { ok: false, error: 'leader_no_points' };
      }
      return { ok: true, target: room.players.get(leader.ids[0]) };
    }
    case 'snipe': {
      if (index === 0) return { ok: false, error: 'already_first' };
      const above = groups[index - 1];
      if (above.ids.length > 1) return { ok: false, error: 'ambiguous_rank' };
      if (above.score < 2) return { ok: false, error: 'target_too_poor' };
      return { ok: true, target: room.players.get(above.ids[0]) };
    }
    case 'tax_leader': {
      if (room.players.size < 2) return { ok: false, error: 'need_more_players' };
      if (leader.ids.length !== 1) return { ok: false, error: 'ambiguous_rank' };
      if (leader.score < 1) return { ok: false, error: 'leader_no_points' };
      const seats = Math.min(2, leader.score, room.players.size - 1);
      const recipients = [];
      for (const group of groups.slice(1)) {
        if (recipients.length + group.ids.length > seats) return { ok: false, error: 'ambiguous_rank' };
        recipients.push(...group.ids.map(id => room.players.get(id)));
        if (recipients.length === seats) break;
      }
      return { ok: true, target: room.players.get(leader.ids[0]), recipients };
    }
    case 'underdog2x':
      if (groups[index].rank < 4) return { ok: false, error: 'rank_too_high' };
      break;
  }
  return { ok: true };
}

function applyRankTransfer(room, playerId, itemId) {
  const actor = room.players.get(playerId);
  if (!actor) return;
  const outcome = validateItemUse(room, playerId, itemId);
  if (!outcome.ok) {
    const reasons = {
      already_first: 'あなたが1位になりました',
      ambiguous_rank: '対象の順位で同点のため、相手を特定できません',
      gap_too_large: '1位との差が5点を超えました',
      target_too_poor: 'すぐ上の順位の得点が2点未満です',
      leader_no_points: '1位の得点が1点未満です',
      need_more_players: '参加者が2人未満です'
    };
    refundQueuedItem(room, playerId, itemId);
    pushItemFeedPrivate(room, playerId, reasons[outcome.error] + '。「' + ITEM_BY_ID[itemId].name + '」を手持ちに戻しました。');
    return;
  }

  const { target, recipients } = outcome;
  if (itemId === 'tax_leader') {
    target.score -= recipients.length;
    for (const recipient of recipients) recipient.score++;
    const names = recipients.map(p => p.nickname + 'さん').join('・');
    pushItemFeed(room, target.nickname + 'さんから' + recipients.length + '点を徴収し、' + names + 'に各1点を配りました。', {
      withoutScore: target.nickname + 'さんに「トップ課税」が適用されました。'
    });
  } else if (itemId === 'swap_leader') {
    [actor.score, target.score] = [target.score, actor.score];
    pushItemFeed(room, actor.nickname + 'さんが「逆転のカード」で' + target.nickname + 'さんと得点を入れ替えました。');
  } else {
    const amount = itemId === 'snipe' ? 2 : 1;
    target.score -= amount;
    actor.score += amount;
    if (itemId !== 'steal_stealth') {
      pushItemFeed(room, actor.nickname + 'さんが' + target.nickname + 'さんから' + amount + '点を奪いました。');
    }
  }
  if (itemId === 'steal_stealth') {
    emitItemAnimation(room, itemId, playerId, 'activate', playerId);
  } else {
    const details = { targetId: target.id };
    if (recipients && room.showScoreToPlayers) details.amount = recipients.length;
    emitItemAnimation(room, itemId, playerId, 'activate', room.code, details);
  }
}

function pickGrantCandidates(room, mode) {
  if (room.teams.length) {
    const teams = Teams.standings(room);
    const eligibleIds = new Set(teams.filter(team =>
      mode !== 'exclude_top3' || teams.filter(other => other.score > team.score).length >= 3
    ).map(t => t.id));
    return [...room.players].filter(([, p]) => p.socketId && eligibleIds.has(p.teamId)).map(([id]) => id);
  }
  return getRankGroups(room)
    .filter(group => mode !== 'exclude_top3' || group.rank >= 4)
    .flatMap(group => group.ids)
    .filter(id => !!room.players.get(id).socketId);
}

function itemWindowOpen(room) {
  return Boolean(room.hostId && !room.results && (!room.activeQuestion || room.questionSettled));
}

function itemUseLimit(def) {
  return def.once ? 1 : def.maxUses;
}

function canReceiveItem(player, itemId) {
  const held = player.heldItems[itemId] || 0;
  const used = player.itemUses[itemId] || 0;
  return held + used < itemUseLimit(ITEM_BY_ID[itemId]);
}

/** 主催者が指定したアイテムを1人に配布 */
function grantItemToPlayer(room, socketId, itemId) {
  const p = ensurePlayerItems(room, socketId);
  const def = ITEM_BY_ID[itemId];
  if (!p || !p.socketId) return { ok: false, error: 'no_player' };
  if (!canReceiveItem(p, itemId)) return { ok: false, error: 'use_limit' };
  p.heldItems[itemId] = (p.heldItems[itemId] || 0) + 1;
  const recipient = itemId === 'steal_stealth' ? socketId : null;
  pushItemFeed(room, `${def.name} → ${p.nickname}`, {
    recipientId: recipient,
    grant: { itemId, playerId: socketId, nickname: p.nickname, question: room.qNumber }
  });
  io.to(socketId).emit('itemGranted', { itemId, itemName: def.name, nickname: p.nickname });
  emitItemInventory(room, socketId);
  return { ok: true, socketId, itemId, nickname: p.nickname };
}

function consumeHeldItem(p, itemId) {
  const n = (p.heldItems[itemId] || 0) - 1;
  if (n <= 0) delete p.heldItems[itemId];
  else p.heldItems[itemId] = n;
  p.itemUses[itemId] = (p.itemUses[itemId] || 0) + 1;
}

function refundQueuedItem(room, playerId, itemId) {
  const p = room.players.get(playerId);
  if (!p || p.queuedItemId !== itemId) return;
  p.heldItems[itemId] = (p.heldItems[itemId] || 0) + 1;
  if (p.itemUses[itemId] > 1) p.itemUses[itemId] -= 1;
  else delete p.itemUses[itemId];
  p.queuedItemId = null;
  room.itemQueue = room.itemQueue.filter(entry => entry.userId !== playerId);
  const group = ITEM_BY_ID[itemId].exclusiveGroup;
  if (room.itemExclusiveHolds.get(group)?.userId === playerId) room.itemExclusiveHolds.delete(group);
}

function emitItemAnimation(room, itemId, actorId, phase = 'activate', recipients = room.code, details = {}) {
  io.to(recipients).emit('itemAnimation', {
    itemId, phase, actorId, actorName: room.players.get(actorId).nickname, ...details
  });
}

function applyHarmToOthers(room, attackerId, itemId, property, value) {
  const affected = [];
  const friendlyTeam = room.players.get(attackerId)?.teamId;
  for (const [id, victim] of room.players) {
    if (id === attackerId || (friendlyTeam && friendlyTeam === victim.teamId)) continue;
    if (victim.shieldStacks > 0) {
      victim.shieldStacks--;
      pushItemFeed(room, `${victim.nickname}さんのシールドが「${ITEM_BY_ID[itemId].name}」を防ぎました。残り${victim.shieldStacks}枚です。`);
      emitItemInventory(room, id);
      emitItemAnimation(room, 'shield', id, 'block');
      continue;
    }
    const effects = room.questionItemEffects.get(id) || {};
    if (effects[property] === value) continue;
    effects[property] = value;
    room.questionItemEffects.set(id, effects);
    affected.push(id);
  }
  if (affected.length) {
    emitItemAnimation(room, itemId, attackerId, 'activate', [...affected, attackerId, room.hostId, 'watch:' + room.code]);
  }
}

function resetRoomItems(room) {
  room.itemsConfigLocked = false;
  room.itemQueue = [];
  room.itemExclusiveHolds = new Map();
  room.questionItemEffects = new Map();
  room.playerBenefits = new Map();
  room.itemFeed = [];
  for (const p of room.players.values()) {
    p.heldItems = {};
    p.itemUses = {};
    p.privateItemFeed = [];
    p.queuedItemId = null;
    p.shieldStacks = 0;
  }
}

function visibleItemFeed(room, msg) {
  return !room.showScoreToPlayers && msg.withoutScore ? { ...msg, text: msg.withoutScore } : msg;
}

function emitItemHistory(room, playerId) {
  const player = room.players.get(playerId);
  if (!player?.socketId) return;
  const history = room.itemFeed.filter(msg => !msg.recipientId || msg.recipientId === playerId);
  history.push(...(player.privateItemFeed || []));
  history.sort((a, b) => a.at - b.at);
  io.to(playerId).emit('itemFeedHistory', history.slice(-20).map(msg => visibleItemFeed(room, msg)));
}

function pushItemFeed(room, text, { recipientId, withoutScore, grant } = {}) {
  const msg = { id: crypto.randomUUID(), text, at: Date.now(), scope: recipientId ? 'private' : 'public' };
  if (grant) msg.grant = grant;
  if (recipientId) msg.recipientId = recipientId;
  if (withoutScore) msg.withoutScore = withoutScore;
  room.itemFeed.push(msg);
  if (room.itemFeed.length > 40) room.itemFeed.shift();
  const target = io.to(recipientId || room.code);
  if (room.hostId) {
    io.to(room.hostId).emit('itemFeed', msg);
    target.except(room.hostId).emit('itemFeed', visibleItemFeed(room, msg));
  } else {
    target.emit('itemFeed', visibleItemFeed(room, msg));
  }
}

function pushItemFeedPrivate(room, socketId, text) {
  const p = room.players.get(socketId);
  if (!p) return;
  const msg = { id: crypto.randomUUID(), text, at: Date.now(), scope: 'private' };
  if (!p.privateItemFeed) p.privateItemFeed = [];
  p.privateItemFeed.push(msg);
  if (p.privateItemFeed.length > 20) p.privateItemFeed.shift();
  io.to(socketId).emit('itemFeed', msg);
}

function canUseItem(room, socketId, itemId) {
  if (!room.itemsEnabled) return { ok: false, error: 'items_off' };
  if (typeof itemId !== 'string' || !Object.hasOwn(ITEM_BY_ID, itemId)) return { ok: false, error: 'unknown_item' };
  const def = ITEM_BY_ID[itemId];
  const p = ensurePlayerItems(room, socketId);
  if (!p) return { ok: false, error: 'not_player' };
  if (!itemWindowOpen(room)) return { ok: false, error: 'busy' };
  if (!allowedItem(room, itemId) || !room.enabledItems.has(itemId)) return { ok: false, error: 'item_disabled' };
  if (!def.instant && p.queuedItemId) return { ok: false, error: 'queued_item_exists' };
  if ((p.itemUses[itemId] || 0) >= itemUseLimit(def)) return { ok: false, error: 'use_limit' };
  if ((p.heldItems[itemId] || 0) < 1) return { ok: false, error: 'no_item' };
  if (p.teamId && def.teamBonus && room.itemQueue.some(entry =>
    ITEM_BY_ID[entry.itemId].teamBonus && room.players.get(entry.userId)?.teamId === p.teamId)) {
    return { ok: false, error: 'team_bonus_queued' };
  }
  return { ok: true, def, p };
}

function checkExclusiveHold(room, socketId, def) {
  const group = def.exclusiveGroup;
  if (!group) return { ok: true };
  if (!room.itemExclusiveHolds) room.itemExclusiveHolds = new Map();
  const hold = room.itemExclusiveHolds.get(group);
  if (hold && hold.userId !== socketId) {
    return { ok: false, hold };
  }
  return { ok: true };
}

function setExclusiveHold(room, socketId, def) {
  if (!def.exclusiveGroup) return;
  if (!room.itemExclusiveHolds) room.itemExclusiveHolds = new Map();
  room.itemExclusiveHolds.set(def.exclusiveGroup, { userId: socketId });
}

function executeSteals(room) {
  for (const [playerId, benefit] of room.playerBenefits) {
    if (!benefit.steal) continue;
    applyRankTransfer(room, playerId, benefit.steal);
    delete benefit.steal;
  }
}

function applyItemQueueForQuestion(room) {
  room.questionItemEffects = new Map();
  room.playerBenefits = new Map();
  const qNum = room.qNumber || 1;

  for (const { userId, itemId } of room.itemQueue) {
    const user = room.players.get(userId);
    if (!user || !allowedItem(room, itemId)) continue;
    const beneficiary = user.teamId || userId;

    switch (itemId) {
      case 'delay5':
        applyHarmToOthers(room, userId, itemId, 'delayMs', 5000);
        break;
      case 'steal_stealth':
      case 'steal_loud':
        room.playerBenefits.set(userId, { ...(room.playerBenefits.get(userId) || {}), steal: itemId });
        break;
      case 'flip':
        applyHarmToOthers(room, userId, itemId, 'flip', true);
        break;
      case 'flash':
        applyHarmToOthers(room, userId, itemId, 'flash', true);
        break;
      case 'bonusQ':
        room.playerBenefits.set(beneficiary, { bonusQ: qNum });
        break;
      case 'slow2x':
        applyHarmToOthers(room, userId, itemId, 'slow2x', true);
        break;
      case 'lucky3':
        room.playerBenefits.set(beneficiary, { lucky3: true });
        break;
      case 'timestop':
        applyHarmToOthers(room, userId, itemId, 'answerMs', roundAnswerMs(room) - 3000);
        break;
      case 'mirror':
        applyHarmToOthers(room, userId, itemId, 'mirror', true);
        break;
      case 'jackpot':
        room.playerBenefits.set(beneficiary, { jackpot: true });
        break;
      case 'swap_leader':
      case 'snipe':
      case 'tax_leader':
        applyRankTransfer(room, userId, itemId);
        break;
      case 'underdog2x':
        // Eligibility was confirmed when the player reserved this item.
        room.playerBenefits.set(userId, { ...(room.playerBenefits.get(userId) || {}), underdog2x: true });
        break;
      default:
        break;
    }
  }
  executeSteals(room);
  for (const { userId } of room.itemQueue) {
    const p = room.players.get(userId);
    if (p) p.queuedItemId = null;
  }
  room.itemQueue = [];
  room.itemExclusiveHolds = new Map();
}

function emitItemInventory(room, socketId) {
  const p = ensurePlayerItems(room, socketId);
  if (!p?.socketId) return;
  const held = Object.fromEntries(Object.entries(p.heldItems).filter(([id]) => allowedItem(room, id)));
  const hasHeld = Object.values(held).some(n => n > 0);
  const inventory = {
    enabled: room.itemsEnabled === true || hasHeld,
    configLocked: room.itemsConfigLocked === true,
    enabledIds: enabledItemIds(room),
    held,
    uses: { ...p.itemUses },
    queued: p.queuedItemId,
    shieldStacks: p.shieldStacks || 0
  };
  const signature = JSON.stringify(inventory);
  if (p.lastInventory === signature) return;
  p.lastInventory = signature;
  io.to(socketId).emit('itemInventory', inventory);
}

function syncAllItemInventories(room) {
  for (const id of room.players.keys()) emitItemInventory(room, id);
  emitHostItemState(room);
}

function emitHostItemState(room) {
  if (room.hostId) {
    const inventory = {
      enabled: room.itemsEnabled,
      configLocked: room.itemsConfigLocked,
      enabledIds: enabledItemIds(room),
      feed: room.itemFeed.slice(-20)
    };
    const signature = JSON.stringify(inventory);
    if (room.lastHostInventory === signature) return;
    room.lastHostInventory = signature;
    io.to(room.hostId).emit('itemHostState', inventory);
  }
}

function isBuzzOpen(room) {
  if (room.race) return false;
  const used = room.teams.length ? room.usedTeamIds.size : room.buzzes.length;
  return !!(room.hostId && room.questionStartedAt && !room.questionSettled && !room.results && used < 5);
}

function nextQuestionIndex(room) {
  if (room.currentIndex < 0) return -1;
  return room.questions.findIndex((q, i) => i > room.currentIndex && q.text.trim() && !AnswerFormats.validateFormat(q));
}

function visibleJudgement(room) {
  const judgement = room.lastJudgement;
  if (!judgement || room.showScoreToPlayers || judgement.type !== 'correct') return judgement;
  return { type: judgement.type, socketId: judgement.socketId, nickname: judgement.nickname,
    ...(judgement.teamId ? { teamId: judgement.teamId } : {}) };
}

function recordJudgement(room, judgement) {
  const player = room.players.get(judgement.socketId);
  room.lastJudgement = { ...judgement, nickname: player.nickname, ...(player.teamId ? { teamId: player.teamId } : {}) };
  const others = io.to(room.code);
  if (room.hostId) {
    io.to(room.hostId).emit('judgement', room.lastJudgement);
    others.except(room.hostId).emit('judgement', visibleJudgement(room));
  } else {
    others.emit('judgement', visibleJudgement(room));
  }
}

function publicState(room, forHost = false) {
  const showScores = forHost || room.showScoreToPlayers;
  // Reading stops at the buzzer. Once judged, everyone can review the entire prompt.
  // Never reveal a prepared (unplayed) question when the host opens the final scores.
  const visibleText = room.questionSettled && room.activeQuestion
    ? room.activeQuestion.text : room.question.slice(0, room.revealIndex);
  return {
    code: room.code,
    serverNow: Date.now(),
    hostConnected: !!room.hostId,
    itemWindowOpen: itemWindowOpen(room),
    buzzOpen: isBuzzOpen(room),
    questionSettled: room.questionSettled,
    questionActive: Boolean(room.activeQuestion),
    answerFormat: room.answerFormat,
    lastJudgement: forHost ? room.lastJudgement : visibleJudgement(room),
    results: room.results,
    explanation: room.explanation,
    ...Teams.state(room, showScores),
    players: Array.from(room.players.entries()).map(([id, p]) => ({
      id,
      nickname: p.nickname,
      ...(p.avatar ? { avatar: p.avatar } : {}),
      ...(p.teamId ? { teamId: p.teamId } : {}),
      connected: !!p.socketId,
      ...(showScores ? { score: p.score } : {})
    })),
    revealIndex: visibleText.length,
    revealSpeed: room.revealSpeed,
    revealing: room.revealing,
    questionStartedAt: room.questionStartedAt,
    questionLength: room.question.length,
    questionVisible: visibleText,
    buzzes: room.buzzes.map(b => ({
      socketId: b.socketId,
      nickname: b.nickname,
      ...(b.teamId ? { teamId: b.teamId } : {}),
      ...(showScores && room.race ? { points: b.points } : {}),
      time: b.time
    })),
    missed: Array.from(room.missed),
    answeringId: room.answeringId,
    answerDeadline: room.answerDeadline,
    answerMs: room.answeringId ? playerAnswerMs(room, room.answeringId) : null,
    autoAdvanceDeadline: room.autoAdvanceDeadline,
    currentIndex: room.currentIndex,
    questionsCount: room.questions.length,
    qNumber: room.qNumber || 0,
    ...(forHost ? {
      nextQuestionIndex: nextQuestionIndex(room),
      askedIds: Array.from(room.askedQuestionIds),
      askedIndices: room.questions.flatMap((q, i) => room.askedQuestionIds.has(q.id) ? [i] : [])
    } : {}),
    showScoreToPlayers: room.showScoreToPlayers === true,
    itemsEnabled: room.itemsEnabled === true,
    itemsConfigLocked: room.itemsConfigLocked === true
  };
}

// A classroom may join, disconnect, or submit within a single frame. Apply every
// action immediately but share one snapshot. A turn change always flushes first.
function queueStateBroadcast(room) {
  Teams.refreshRepresentatives(room);
  if (room.pendingStateTimer) return;
  room.pendingStateTimer = setTimeout(() => {
    room.pendingStateTimer = null;
    if (rooms.get(room.code) === room) broadcastState(room);
  }, 20);
}

// Keep host-only fields and hidden scores on separate streams. The previous
// frame stores values (including serialized mutable arrays), never live game
// objects. One comparison per room, regardless of classroom size.
function streamFor(socket) {
  return socket?.handshake.auth?.roomSync === 1;
}

function advanceStream(stream, state, published = false) {
  const changes = { serverNow: state.serverNow };
  for (const [key, value] of Object.entries(state)) {
    if (key === 'players' || key === 'serverNow') continue;
    const signature = value && typeof value === 'object' ? JSON.stringify(value) : value;
    if (stream.fields[key] !== signature) changes[key] = value;
    stream.fields[key] = signature;
  }
  // Seats keep insertion order; a replacement record also removes optional
  // fields (e.g. clearing an avatar or switching off the public scoreboard).
  const seats = new Map(), put = [], remove = [];
  for (const player of state.players) {
    const value = JSON.stringify(player);
    seats.set(player.id, value);
    if (value !== stream.seats.get(player.id)) put.push(player);
  }
  for (const id of stream.seats.keys()) if (!seats.has(id)) remove.push(id);
  stream.seats = seats;
  let roster;
  if (put.length || remove.length) {
    if (put.length + remove.length >= seats.size) changes.players = state.players;
    else roster = { put, remove, count: seats.size };
  }
  // Per-seat time limits are invariant while a race is collecting answers.
  // Only the submitted and eligible lists change from one response to the next.
  if (changes.race !== undefined) {
    const limits = changes.race && JSON.stringify(changes.race.deadlines);
    if (limits && stream.limits === limits && stream.deadline === state.race.deadline) {
      const { deadlines, ...remaining } = changes.race;
      changes.race = remaining;
    }
    stream.limits = limits;
    stream.deadline = state.race?.deadline;
  }
  // The ordered showResults cue already carries the complete leaderboard.
  // Later edits (e.g. avatar changes) still send the replacement results.
  if (published) changes.results = true;
  if (!roster && Object.keys(changes).length === 1) return null;
  const patch = [++stream.revision, changes];
  if (roster) patch.push(roster);
  return patch;
}

function newStream() {
  return { revision: 0, fields: Object.create(null), seats: new Map() };
}

function subscribeView(socket, room) {
  const pending = streamFor(socket);
  socket.join((pending ? 'initial:' : 'full:') + room.code);
  if (!pending) socket.emit('state', publicState(room));
  else if (!room.pendingStateTimer) queueStateBroadcast(room);
}

function emitHostState(room, published = false) {
  if (!room.hostId) return;
  const host = io.sockets.sockets.get(room.hostId);
  if (!host) return;
  const state = publicState(room, true);
  if (streamFor(host)) {
    const first = !room.hostStream;
    const stream = room.hostStream ||= newStream();
    const patch = advanceStream(stream, state, published);
    if (first) host.emit('state', state, stream.revision);
    else if (patch) host.emit('state:patch', ...patch);
    return;
  }
  host.emit('state', state);
  if (room.lastHostIndex !== room.currentIndex) {
    room.lastHostIndex = room.currentIndex;
    io.to(room.hostId).emit('host:state', { currentIndex: room.currentIndex });
  }
}

function broadcastState(room, published = false) {
  clearTimeout(room.pendingStateTimer);
  room.pendingStateTimer = null;
  Teams.refreshRepresentatives(room);
  const groups = io.sockets.adapter.rooms;
  const live = 'live:' + room.code, initial = 'initial:' + room.code, full = 'full:' + room.code;
  const state = publicState(room);
  if (groups.has(full)) io.to(full).emit('state', state);
  if (groups.has(live) || groups.has(initial)) {
    const stream = room.publicStream ||= newStream();
    const patch = advanceStream(stream, state, published);
    if (patch && groups.has(live)) io.to(live).emit('state:patch', ...patch);
    // New and returning connections receive exactly the baseline that was
    // used for this revision, even when a whole class joins simultaneously.
    if (groups.has(initial)) {
      io.to(initial).emit('state', state, stream.revision);
      io.in(initial).socketsJoin(live);
      io.in(initial).socketsLeave(initial);
    }
  } else room.publicStream = null;
  emitHostState(room, published);
}

// ----------------------------------------------------------------------
// 出題リビール / 早押し / 10 秒カウント
// ----------------------------------------------------------------------
function clearRevealTimer(room) {
  if (room.revealTimer) {
    clearTimeout(room.revealTimer);
    room.revealTimer = null;
  }
  if (room.pendingRevealTimer) {
    clearTimeout(room.pendingRevealTimer);
    room.pendingRevealTimer = null;
  }
  room.revealing = false;
}

function startReveal(room) {
  clearRevealTimer(room);
  if (room.revealIndex >= room.question.length) {
    room.revealing = false;
    broadcastState(room);
    return;
  }
  room.revealing = true;
  if (room.questionStartedAt === null) {
    room.questionStartedAt = Date.now();
  }
  // Anchor each segment to its clock. A busy event loop should not consume
  // seconds of the race's answer window by accumulating one late tick per letter.
  const start = Date.now();
  const initial = room.revealIndex;
  const step = Math.max(20, room.revealSpeed);
  const schedule = index => {
    room.revealTimer = setTimeout(tick, start + (index - initial) * step - Date.now());
  };
  const tick = () => {
    if (rooms.get(room.code) !== room) return;
    const due = Math.min(room.question.length, initial + Math.floor((Date.now() - start) / step));
    let end = due;
    if (end < room.question.length && /[\uD800-\uDBFF]/.test(room.question[end - 1]) &&
        /[\uDC00-\uDFFF]/.test(room.question[end])) end--;
    if (end > room.revealIndex) {
      const char = room.question.slice(room.revealIndex, end);
      room.revealIndex = end;
      io.to(room.code).emit('reveal', { index: end, char });
    }
    if (room.revealIndex >= room.question.length) {
      clearRevealTimer(room);
      io.to(room.code).emit('revealEnd');
      // 早押しなしで出題完了 → 解説は出さず自動進行のみ（解説は正解/不正解後）
      if (!room.race && room.buzzes.length === 0 && !room.answeringId) {
        scheduleAutoAdvance(room);
      }
      broadcastState(room);
    } else schedule(due + 1);
  };
  schedule(initial + 1);
  broadcastState(room);
}

function resetBuzzesAndAnswer(room) {
  room.race = null;
  room.usedTeamIds.clear();
  room.buzzes = [];
  room.missed = new Set();
  clearAnswerTimer(room);
  room.answeringId = null;
  room.answerDeadline = null;
}

// ----------------------------------------------------------------------
// 自動進行（出題完了 → 30秒 → 自動的に次の問題）
// ----------------------------------------------------------------------
const AUTO_ADVANCE_MS = 30000;
const AUTO_ADVANCE_WARN_MS = 10000; // 10秒前にホストへカウントダウン開始通知

function clearAutoAdvance(room) {
  const active = room.autoAdvanceDeadline !== null;
  if (room.autoAdvanceTimer) { clearTimeout(room.autoAdvanceTimer); room.autoAdvanceTimer = null; }
  if (room.autoAdvanceWarnTimer) { clearTimeout(room.autoAdvanceWarnTimer); room.autoAdvanceWarnTimer = null; }
  room.autoAdvanceDeadline = null;
  if (active) io.to(room.code).emit('autoAdvanceStop');
}

function stopAllQuestionTimers(room) {
  clearAnswerTimer(room);
  room.answeringId = null;
  room.answerDeadline = null;
  clearAutoAdvance(room);
  io.to(room.code).emit('answerStop');
  io.to(room.code).emit('timersStop');
  if (room.hostId) io.to(room.hostId).emit('countdownStop');
}

function scheduleAutoAdvance(room) {
  // 次の問題が無ければスケジュールしない
  if (nextQuestionIndex(room) < 0) return;

  clearAutoAdvance(room);
  const now = Date.now();
  room.autoAdvanceDeadline = now + AUTO_ADVANCE_MS;
  io.to(room.code).emit('autoAdvanceStart', { deadline: room.autoAdvanceDeadline });

  room.autoAdvanceWarnTimer = setTimeout(() => {
    if (!rooms.has(room.code)) return;
    if (room.autoAdvanceDeadline === null) return;
    if (room.hostId) io.to(room.hostId).emit('countdownStart');
  }, AUTO_ADVANCE_MS - AUTO_ADVANCE_WARN_MS);

  room.autoAdvanceTimer = setTimeout(() => {
    if (!rooms.has(room.code)) return;
    if (room.autoAdvanceDeadline === null) return;
    if (room.hostId) io.to(room.hostId).emit('countdownEnd');
    autoAdvanceToNext(room);
  }, AUTO_ADVANCE_MS);
}

function autoAdvanceToNext(room) {
  // 状態クリア
  if (room.autoAdvanceTimer) { clearTimeout(room.autoAdvanceTimer); room.autoAdvanceTimer = null; }
  if (room.autoAdvanceWarnTimer) { clearTimeout(room.autoAdvanceWarnTimer); room.autoAdvanceWarnTimer = null; }
  room.autoAdvanceDeadline = null;
  io.to(room.code).emit('autoAdvanceStop');

  const next = nextQuestionIndex(room);
  if (next < 0) {
    broadcastState(room);
    return;
  }
  const q = room.questions[next];
  room.currentIndex = next;
  room.question = q.text || '';
  room.revealIndex = 0;
  resetBuzzesAndAnswer(room);
  startQuestionWithTitle(room);
}

// ----------------------------------------------------------------------
// 出題開始（「第N問」のタイトル演出を挟んでから 1 文字ずつのリビールに入る）
// ----------------------------------------------------------------------
const TITLE_INTRO_MS = 1800;
function startQuestionWithTitle(room) {
  ensureRoomTracking(room);
  clearPublishedAnswers(room);
  room.activeQuestion = { ...(room.questions[room.currentIndex] || { text: room.question }) };
  room.answerFormat = AnswerFormats.publicFormat(room.activeQuestion);
  if (room.answerFormat.type === 'point') {
    const image = room.answerFormat.image;
    const key = crypto.randomUUID();
    room.roundImage = {
      key,
      mime: image.slice(5, image.indexOf(';')),
      bytes: Buffer.from(image.slice(image.indexOf(',') + 1), 'base64')
    };
    room.answerFormat = { ...room.answerFormat, image: '/api/rooms/' + room.code + '/round-image/' + key };
  }
  // 既存タイマをクリア
  clearRevealTimer(room);
  // questionStartedAt はリビール開始時に確定（タイトル中のバズ受付を防ぐため null のまま）
  room.questionStartedAt = null;
  room.qNumber = (room.qNumber || 0) + 1;
  if (room.teamScoring === 'race' && room.answerFormat.type !== 'oral') {
    room.race = { deadline: null, deadlines: {}, submitted: new Set(), roster: new Set(room.players.keys()) };
  }
  Teams.startRound(room);
  lockItemsConfig(room);
  // 出題済みフラグ
  if (room.currentIndex >= 0 && room.questions[room.currentIndex]) {
    const qid = room.questions[room.currentIndex].id;
    if (qid) room.askedQuestionIds.add(qid);
  }
  applyItemQueueForQuestion(room);
  syncAllItemInventories(room);
  const qStartBase = {
    length: room.question.length,
    speed: room.revealSpeed,
    qIndex: room.currentIndex,
    qNumber: room.qNumber
  };
  for (const [sid] of room.players) {
    const v = room.questionItemEffects.get(sid) || {};
    io.to(sid).emit('questionStart', {
      ...qStartBase,
      itemEffects: {
        delayMs: v.delayMs || 0,
        flip: !!v.flip,
        mirror: !!v.mirror,
        flash: !!v.flash,
        slow2x: !!v.slow2x,
        answerMs: playerAnswerMs(room, sid),
        fullText: v.flash ? room.question : ''
      }
    });
  }
  if (room.hostId) io.to(room.hostId).emit('questionStart', qStartBase);
  io.to('watch:' + room.code).emit('questionStart', qStartBase);
  if (room.hostId) io.to(room.hostId).emit('dedenSound');
  // 出題リセット直後の状態を即時ブロードキャスト（古い buzzes/missed を残さない）
  broadcastState(room);
  room.pendingRevealTimer = setTimeout(() => {
    if (!rooms.has(room.code)) return;
    if (!room.question) return;
    room.pendingRevealTimer = null;
    room.questionStartedAt = Date.now();
    if (room.race) startRace(room);
    startReveal(room);
  }, TITLE_INTRO_MS);
}

function clearAnswerTimer(room) {
  if (room.answerTimer) {
    clearTimeout(room.answerTimer);
    room.answerTimer = null;
  }
}

function stopAnswerCountdown(room) {
  clearAnswerTimer(room);
  room.answeringId = null;
  room.answerDeadline = null;
  io.to(room.code).emit('answerStop');
}

function isCurrentAnswer(room, answeringId, answerDeadline) {
  return room && room.answeringId &&
    (answeringId === undefined || answeringId === room.answeringId) &&
    (answerDeadline === undefined || answerDeadline === room.answerDeadline);
}

function roundAnswerMs(room) {
  const format = room.activeQuestion?.format;
  return format?.type === 'point' ? (format.seconds ?? 10) * 1000 : 10000;
}

function playerAnswerMs(room, playerId) {
  return room.questionItemEffects.get(playerId)?.answerMs ?? roundAnswerMs(room);
}

function startRace(room) {
  const race = room.race;
  const revealEnd = room.questionStartedAt + Math.max(20, room.revealSpeed) * room.question.length;
  race.deadline = revealEnd + roundAnswerMs(room);
  for (const id of race.roster) race.deadlines[id] = revealEnd + playerAnswerMs(room, id);
  // An item can shorten just some contestants' windows. Reconcile eligibility
  // at each distinct cutoff, not only at the nominal end of the question.
  const cutoffs = [...new Set([...Object.values(race.deadlines), race.deadline])].sort((a, b) => a - b);
  function schedule() {
    const cutoff = cutoffs[0];
    room.answerTimer = setTimeout(() => {
      if (room.race !== race || room.questionSettled || rooms.get(room.code) !== room) return;
      const now = Date.now();
      if (now < cutoff) return schedule();
      Teams.refreshRepresentatives(room);
      if (now >= race.deadline || !Teams.pendingAnswers(room, now)) return finishRace(room);
      cutoffs.shift();
      schedule();
      broadcastState(room);
    }, cutoff - Date.now());
  }
  schedule();
}

function finishRace(room) {
  if (!room.race || room.questionSettled) return;
  clearRevealTimer(room);
  stopAllQuestionTimers(room);
  sendExplanation(room);
  if (room.hostId) io.to(room.hostId).emit('raceFinished', { correctCount: room.buzzes.length });
  broadcastState(room);
}

function submitRaceEntry(room, playerId, { qNumber, answerDeadline, value }, ack) {
  const race = room.race;
  const now = Date.now();
  const player = room.players.get(playerId);
  if (qNumber !== room.qNumber || answerDeadline !== race.deadlines[playerId]) {
    return ack({ ok: false, error: 'stale_turn' });
  }
  if (now >= race.deadlines[playerId]) return ack({ ok: false, error: 'expired' });
  if (!Teams.canAnswer(room, player, now)) return ack({ ok: false, error: 'not_answering' });
  const correct = AnswerFormats.grade(room.activeQuestion, value);
  if (correct === null) return ack({ ok: false, error: 'invalid_answer' });
  race.submitted.add(playerId);
  // A wrong representative cannot earn a second attempt by reconnecting.
  if (correct || room.teamRule !== 'open') room.usedTeamIds.add(player.teamId);
  if (correct) {
    const { points } = awardCorrect(room, playerId, Math.max(0, 3 - room.buzzes.length));
    room.buzzes.push({ socketId: playerId, teamId: player.teamId, nickname: player.nickname,
      time: (now - room.questionStartedAt) / 1000, points });
  }
  if (Teams.pendingAnswers(room, now)) queueStateBroadcast(room);
  else finishRace(room);
  ack({ ok: true, correct });
}

function startAnswerCountdown(room, socketId) {
  clearAnswerTimer(room);
  room.answeringId = socketId;
  const answerMs = playerAnswerMs(room, socketId);
  room.answerDeadline = Date.now() + answerMs;
  io.to(room.code).emit('answerStart', {
    socketId,
    deadline: room.answerDeadline,
    answerMs
  });
  broadcastState(room);
  room.answerTimer = setTimeout(() => {
    handleIncorrect(room, true);
  }, room.answerDeadline - Date.now());
}

function pickNextAnswerer(room) {
  for (const b of room.buzzes) {
    if (!room.missed.has(b.socketId)) return b.socketId;
  }
  return null;
}

function handleIncorrect(room, auto = false) {
  if (!room.answeringId) return;
  const losingId = room.answeringId;
  room.missed.add(losingId);
  clearAnswerTimer(room);
  room.answeringId = null;
  room.answerDeadline = null;
  io.to(room.code).emit('answerStop');
  recordJudgement(room, { type: 'wrong', socketId: losingId, auto });
  const next = pickNextAnswerer(room);
  if (next) {
    startAnswerCountdown(room, next);
  } else {
    // 候補者がいなくなった → 自動進行カウント開始 + 解説送信
    sendExplanation(room);
    scheduleAutoAdvance(room);
    broadcastState(room);
  }
}

function handleCorrect(room) {
  const winnerId = room.answeringId;
  if (!winnerId) return;
  stopAllQuestionTimers(room);
  const score = awardCorrect(room, winnerId);
  recordJudgement(room, { type: 'correct', socketId: winnerId, ...score });
  clearRevealTimer(room);
  sendExplanation(room);
  broadcastState(room);
}

function awardCorrect(room, winnerId, speedBonus = 0) {
  // 得点加算（問題ごとの配点を使用、デフォルトは 1pt）
  const q = room.activeQuestion;
  const pts = (q && Number.isFinite(Number(q.points))) ? Number(q.points) : 1;
  const p = room.players.get(winnerId);
  let bonus = 0;
  const ben = room.playerBenefits.get(p?.teamId || winnerId);
  if (ben && p) {
    if (ben.bonusQ) {
      bonus += ben.bonusQ;
      emitItemAnimation(room, 'bonusQ', winnerId);
      pushItemFeed(room, `${p.nickname}さんに問題番号ボーナスの${ben.bonusQ}点を加えました。`, {
        withoutScore: `${p.nickname}さんが問題番号ボーナスを獲得しました。`
      });
      delete ben.bonusQ;
    }
    if (ben.lucky3) {
      bonus += 3;
      emitItemAnimation(room, 'lucky3', winnerId);
      pushItemFeed(room, `${p.nickname}さんが「ラッキー+3」でボーナスを獲得しました。`);
      delete ben.lucky3;
    }
  }
  let total = pts + bonus;
  if (ben && ben.underdog2x && p) {
    const doubled = total * 2;
    emitItemAnimation(room, 'underdog2x', winnerId);
    pushItemFeed(room, `${p.nickname}さんの「下克上ダブル」で、${total}点が${doubled}点になりました。`, {
      withoutScore: `${p.nickname}さんの「下克上ダブル」で獲得点が2倍になりました。`
    });
    total = doubled;
    delete ben.underdog2x;
  }
  if (ben && ben.jackpot && p) {
    const doubled = total * 2;
    emitItemAnimation(room, 'jackpot', winnerId);
    pushItemFeed(room, `${p.nickname}さんの「ジャックポット」で、${total}点が${doubled}点になりました。`, {
      withoutScore: `${p.nickname}さんの「ジャックポット」で獲得点が2倍になりました。`
    });
    total = doubled;
    delete ben.jackpot;
  }
  total += speedBonus;
  if (p) p.score = (p.score || 0) + total;
  if (p?.teamId) Teams.find(room, p.teamId).score += total;
  return { points: total, basePoints: pts, bonus };
}

function clearPublishedAnswers(room) {
  room.race = null;
  room.activeQuestion = null;
  room.answerFormat = null;
  room.roundImage = null;
  room.lastJudgement = null;
  room.questionSettled = false;
  room.explanation = null;
  if (room.results) io.to(room.code).emit('hideResults');
  room.results = null;
  io.to(room.code).emit('hideExplanation');
}

function sendExplanation(room) {
  room.questionSettled = true;
  const q = room.activeQuestion;
  if (!q) return;
  const payload = {
    ...AnswerFormats.solution(q),
    explanation: q.explanation || ''
  };
  if (!payload.answer && !payload.explanation && !payload.point) return;
  room.explanation = payload;
  io.to(room.code).emit('showExplanation', payload);
}

// ----------------------------------------------------------------------
// Socket.IO ハンドラ
// ----------------------------------------------------------------------
function ensureRoomTracking(room) {
  if (!room.askedQuestionIds) room.askedQuestionIds = new Set();
}

/** ホスト操作: 部屋コード + 現在の socket が部屋主であることを確認 */
function resolveHostRoom(socket, code) {
  const c = String(code || socket.data.roomCode || '').trim();
  if (!c) return null;
  const room = rooms.get(c);
  if (!room || room.hostId !== socket.id) return null;
  ensureRoomTracking(room);
  return room;
}

// A host may act on a screen that still predates a buzz or a question change.
function resolveProgressRoom(socket, snapshot, ack, { allowAnswering = false, allowRace = false } = {}) {
  const room = resolveHostRoom(socket, snapshot.code);
  if (!room) {
    ack({ ok: false, error: 'not_host' });
    return null;
  }
  if ((snapshot.qNumber !== undefined && snapshot.qNumber !== room.qNumber) ||
      (snapshot.currentIndex !== undefined && snapshot.currentIndex !== room.currentIndex)) {
    ack({ ok: false, error: 'stale_question' });
    return null;
  }
  if ((!allowAnswering && room.answeringId) ||
      (room.race && !room.questionSettled && (!allowRace || !room.race.deadline))) {
    ack({ ok: false, error: 'busy' });
    return null;
  }
  return room;
}

function clearSocketMembership(socket) {
  const { roomCode, playerId, role } = socket.data;
  if (roomCode) socket.leave(roomCode);
  if (roomCode && role !== 'host') {
    for (const prefix of ['full:', 'initial:', 'live:']) socket.leave(prefix + roomCode);
  }
  if (role === 'watch') socket.leave('watch:' + roomCode);
  if (playerId) socket.leave(playerId);
  socket.data = {};
}

function replaceConnection(oldSocketId, socket) {
  if (!oldSocketId || oldSocketId === socket.id) return;
  const previous = io.sockets.sockets.get(oldSocketId);
  if (previous) {
    clearSocketMembership(previous);
    previous.emit('sessionReplaced');
  }
}

function attachHost(socket, room, ack) {
  replaceConnection(room.hostId, socket);
  clearTimeout(room.hostExpiry);
  room.hostExpiry = null;
  room.hostId = socket.id;
  room.lastHostIndex = null;
  room.hostStream = null;
  room.lastHostInventory = null;
  socket.join(room.code);
  socket.data = { role: 'host', roomCode: room.code };
  ack({
    ok: true,
    code: room.code,
    hostToken: room.hostToken,
    compactQuestions: true,
    questions: room.questions,
    questionRevision: room.questionRevision,
    currentIndex: room.currentIndex,
    activeQuestion: room.activeQuestion
  });
  broadcastState(room);
  emitHostItemState(room);
}

function closeRoom(room) {
  clearTimeout(room.hostExpiry);
  clearTimeout(room.pendingStateTimer);
  clearTimeout(room.reactionTimer);
  for (const p of room.players.values()) clearTimeout(p.expiry);
  clearRevealTimer(room);
  clearAnswerTimer(room);
  clearAutoAdvance(room);
  io.to(room.code).emit('roomClosed');
  const members = io.sockets.adapter.rooms.get(room.code) || [];
  for (const socketId of Array.from(members)) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) clearSocketMembership(socket);
  }
  rooms.delete(room.code);
}

function removePlayer(room, playerId) {
  const participant = room.players.get(playerId);
  if (!participant) return;
  clearTimeout(participant.expiry);
  room.players.delete(playerId);
  room.missed.delete(playerId);
  room.questionItemEffects.delete(playerId);
  room.playerBenefits.delete(playerId);
  room.itemQueue = room.itemQueue.filter(entry => entry.userId !== playerId);
  for (const [key, hold] of room.itemExclusiveHolds) {
    if (hold.userId === playerId) room.itemExclusiveHolds.delete(key);
  }
  if (!room.race) room.buzzes = room.buzzes.filter(entry => entry.socketId !== playerId);
  if (room.answeringId === playerId) {
    stopAnswerCountdown(room);
    const next = pickNextAnswerer(room);
    if (next) return startAnswerCountdown(room, next);
    sendExplanation(room);
    scheduleAutoAdvance(room);
    return broadcastState(room);
  }
  if (room.race?.deadline && !room.questionSettled) {
    Teams.refreshRepresentatives(room);
    if (!Teams.pendingAnswers(room, Date.now())) return finishRace(room);
  }
  queueStateBroadcast(room);
}

function findReturningPlayer(room, token) {
  if (typeof token !== 'string' || token.length !== 64) return null;
  for (const entry of room.players) {
    if (entry[1].token === token) return entry;
  }
  return null;
}

io.on('connection', (socket) => {
  // Existing game events take an options object and may include an acknowledgement.
  // Normalize the optional arguments before handlers destructure them.
  socket.use((packet, next) => {
    if (packet[0] === 'buzz') return next();
    if (typeof packet[1] === 'function' || packet.length === 1) packet.splice(1, 0, {});
    if (!packet[1] || typeof packet[1] !== 'object' || Array.isArray(packet[1])) {
      const reply = packet[packet.length - 1];
      if (typeof reply === 'function') reply({ ok: false, error: 'invalid_request' });
      return;
    }
    if (typeof packet[2] !== 'function') packet[2] = () => {};
    next();
  });
  const findRoom = code => typeof code === 'string' && rooms.get(code.trim());

  socket.on('createRoom', (_payload, ack) => {
    if (socket.data.role) {
      if (socket.data.role === 'host') return attachHost(socket, rooms.get(socket.data.roomCode), ack);
      return ack({ ok: false, error: 'already_connected' });
    }
    if (!checkRateLimit('create:' + clientIpFromSocket(socket), 20, 3600000)) return ack({ ok:false, error:'rate_limited' });
    if (rooms.size >= MAX_ROOMS) return ack({ ok:false, error:'server_busy' });
    attachHost(socket, makeRoom(socket.id), ack);
  });

  socket.on('reattachHost', ({ code, hostToken }, ack) => {
    const room = findRoom(code);
    if (!room) return ack({ ok:false, error:'room_not_found' });
    if (typeof hostToken !== 'string' || hostToken !== room.hostToken) return ack({ ok:false, error:'invalid_host_token' });
    if (socket.data.role && !(socket.data.role === 'host' && socket.data.roomCode === room.code)) return ack({ ok:false, error:'already_connected' });
    attachHost(socket, room, ack);
  });

  socket.on('host:closeRoom', ({ code }, ack) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return ack({ ok:false, error:'not_host' });
    ack({ ok:true });
    closeRoom(room);
  });

  socket.on('checkRoom', ({ code, playerToken }, ack) => {
    if (!checkRateLimit('check:' + clientIpFromSocket(socket), 240, 60000)) return ack({ ok:false, error:'rate_limited' });
    const room = findRoom(code);
    if (!room) return ack({ ok:false, error:'room_not_found' });
    if (room.players.size >= MAX_PLAYERS_PER_ROOM && !findReturningPlayer(room, playerToken)) return ack({ ok:false, error:'room_full' });
    ack({ ok:true, code:room.code });
  });

  socket.on('watchRoom', ({ code }, ack) => {
    const room = findRoom(code);
    if (!room) return ack({ ok:false, error:'room_not_found' });
    if (socket.data.role && socket.data.role !== 'watch') return ack({ ok:false, error:'already_connected' });
    clearSocketMembership(socket);
    socket.data = { role:'watch', roomCode:room.code };
    socket.join(room.code);
    socket.join('watch:' + room.code);
    ack({ ok:true, code:room.code });
    subscribeView(socket, room);
  });

  socket.on('state:refresh', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !streamFor(socket)) return;
    const now = Date.now();
    if (socket.data.refreshAfter > now) return;
    socket.data.refreshAfter = now + 500;
    if (room.hostId === socket.id) {
      room.hostStream = null;
      emitHostState(room);
    } else if (socket.data.role === 'watch' || socket.data.role === 'player') {
      socket.leave('live:' + room.code);
      subscribeView(socket, room);
    }
  });

  socket.on('joinRoom', ({ code, nickname, playerToken, joinNonce, avatar = '' }, ack) => {
    const room = findRoom(code);
    if (!room) {
      const allowed = checkRateLimit('join:' + clientIpFromSocket(socket), 240, 60000);
      return ack({ ok: false, error: allowed ? 'room_not_found' : 'rate_limited' });
    }
    const boundHere = socket.data.roomCode === room.code && socket.data.role === 'player';
    if (socket.data.role && !boundHere) return ack({ ok:false, error:'already_connected' });
    let entry = boundHere ? [socket.data.playerId, room.players.get(socket.data.playerId)] : findReturningPlayer(room, playerToken);
    // A transport may drop after we assign the first seat but before its
    // acknowledgement arrives. Retry only the same random, private request.
    const nonce = !playerToken && typeof joinNonce === 'string' && /^[a-f0-9]{64}$/.test(joinNonce) ? joinNonce : null;
    if (!entry && nonce) {
      for (const candidate of room.players) {
        if (candidate[1].joinNonce === nonce) { entry = candidate; break; }
      }
    }
    if (!entry) {
      if (!checkRateLimit('join:' + clientIpFromSocket(socket), 240, 60000)) return ack({ ok:false, error:'rate_limited' });
      if (playerToken) return ack({ ok:false, error:'invalid_player_token' });
      if (room.players.size >= MAX_PLAYERS_PER_ROOM) return ack({ ok:false, error:'room_full' });
      if (typeof nickname !== 'string' || !nickname.trim()) return ack({ ok:false, error:'invalid_nickname' });
      if (!validAvatar(avatar)) return ack({ ok: false, error: 'invalid_avatar' });
      const id = 'p_' + crypto.randomBytes(16).toString('hex');
      const p = { nickname:sanitizeNickname(nickname), avatar, score:0, joinedAt:Date.now(), token:crypto.randomBytes(32).toString('hex') };
      p.id = id;
      p.joinNonce = nonce;
      p.seat = ++room.seatSerial;
      Teams.seat(room, p);
      room.players.set(id,p);
      entry = [id,p];
    }
    const [id, p] = entry;
    replaceConnection(p.socketId, socket);
    if (p.token === playerToken) p.joinNonce = null;
    p.lastInventory = null;
    clearTimeout(p.expiry);
    p.expiry = null;
    p.socketId = socket.id;
    ensurePlayerItems(room,id);
    socket.data = { role:'player', roomCode:room.code, playerId:id };
    socket.join(room.code);
    socket.join(id); // private inventory and question effects follow the public player ID across transports
    const effects = room.questionItemEffects.get(id);
    const itemEffects = room.activeQuestion && !room.questionSettled && effects ? {
      delayMs: effects.delayMs || 0,
      flip: !!effects.flip,
      mirror: !!effects.mirror,
      slow2x: !!effects.slow2x,
      answerMs: playerAnswerMs(room, id)
    } : null;
    ack({ ok: true, code: room.code, nickname: p.nickname, avatar: p.avatar, playerId: id, playerToken: p.token, itemEffects });
    queueStateBroadcast(room);
    if (boundHere) socket.leave('live:' + room.code);
    subscribeView(socket, room);
    emitItemInventory(room,id);
    emitItemHistory(room, id);
  });

  socket.on('setAvatar', ({ avatar }, ack) => {
    const { role, roomCode, playerId } = socket.data;
    const room = rooms.get(roomCode);
    const player = room?.players.get(playerId);
    if (role !== 'player' || player?.socketId !== socket.id) return ack({ ok: false, error: 'not_player' });
    if (!validAvatar(avatar)) return ack({ ok: false, error: 'invalid_avatar' });
    if (avatar === player.avatar) return ack({ ok: true, avatar });
    // Limit changes per seat, not per shared classroom network.
    if (!checkRateLimit('avatar:' + playerId, 10, 10000)) return ack({ ok: false, error: 'rate_limited' });
    player.avatar = avatar;
    const result = room.results?.find(entry => entry.id === playerId);
    if (result) {
      if (avatar) result.avatar = avatar;
      else delete result.avatar;
    }
    queueStateBroadcast(room);
    ack({ ok: true, avatar });
  });

  socket.on('leaveRoom', (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role === 'host') return ack({ ok:false, error:'not_player' });
    const playerId = socket.data.playerId;
    clearSocketMembership(socket);
    if (playerId) removePlayer(room,playerId);
    ack({ ok:true });
  });

  // --- 早押し ---
  socket.on('buzz', snapshot => {
    const { roomCode: code, playerId } = socket.data;
    const room = rooms.get(code);
    if (!room || socket.data.role !== 'player' || !isBuzzOpen(room)) return;
    if (snapshot?.qNumber !== undefined && snapshot.qNumber !== room.qNumber) return;
    if (snapshot?.questionStartedAt !== undefined && snapshot.questionStartedAt !== room.questionStartedAt) return;
    if (room.buzzes.some(b => b.socketId === playerId) || room.missed.has(playerId)) return;
    const player = room.players.get(playerId);
    if (!player) return;
    if (room.teams.length) {
      const team = Teams.find(room, player.teamId);
      if (!team || room.usedTeamIds.has(team.id)) return;
      if (room.teamRule !== 'open' && team.representativeId !== playerId) return;
      room.usedTeamIds.add(team.id);
      team.played = true;
    }

    // 自動進行カウント中であればキャンセル
    clearAutoAdvance(room);

    const now = Date.now();
    const time = room.questionStartedAt ? (now - room.questionStartedAt) / 1000 : 0;
    room.buzzes.push({ socketId: playerId, teamId: player.teamId, nickname: player.nickname, time: Math.max(0, time), ts: now });
    if (room.buzzes.length === 1) {
      clearRevealTimer(room);
      io.to(room.code).emit('revealPause', { index: room.revealIndex });
      if (room.hostId) io.to(room.hostId).emit('buzzSound');
      startAnswerCountdown(room, playerId);
    } else {
      if (room.hostId) io.to(room.hostId).emit('buzzSound');
      // Only the first button opens a turn. Coalesce subsequent queue paints,
      // while recording every eligible press at its original receipt time.
      queueStateBroadcast(room);
    }
  });

  // --- 回答権を持つ参加者の自動採点 ---
  socket.on('submitAnswer', ({ qNumber, answerDeadline, value }, ack) => {
    const { roomCode, role, playerId } = socket.data;
    const room = rooms.get(roomCode);
    if (role !== 'player' || !room || room.players.get(playerId)?.socketId !== socket.id ||
        room.questionSettled || room.results) {
      return ack({ ok: false, error: 'not_answering' });
    }
    if (room.race) return submitRaceEntry(room, playerId, { qNumber, answerDeadline, value }, ack);
    if (room.answeringId !== playerId) return ack({ ok: false, error: 'not_answering' });
    if (qNumber !== room.qNumber || answerDeadline !== room.answerDeadline) {
      return ack({ ok: false, error: 'stale_turn' });
    }
    if (room.answerFormat.type === 'oral') return ack({ ok: false, error: 'oral_only' });
    if (Date.now() >= room.answerDeadline) {
      handleIncorrect(room, true);
      return ack({ ok: false, error: 'expired' });
    }
    const correct = AnswerFormats.grade(room.activeQuestion, value);
    if (correct === null) return ack({ ok: false, error: 'invalid_answer' });
    if (correct) handleCorrect(room);
    else handleIncorrect(room, false);
    ack({ ok: true, correct });
  });

  // --- 問題リスト操作（ホスト） ---
  socket.on('host:setQuestions', ({ code, questions, compact, baseRevision }, ack) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return ack && ack({ ok: false, error: 'not_host' });
    if (baseRevision !== undefined && baseRevision !== room.questionRevision) {
      return ack({ ok: false, error: 'stale_list', message: '別の画面で問題が更新されました。再接続して確認してください。' });
    }
    if (!Array.isArray(questions) || questions.length > 200) return ack({ ok: false, error: 'invalid_questions' });
    // A compact save is relative to a single confirmed host revision. Resolve
    // references from the old list before validating the complete replacement.
    const referred = new Set();
    for (const [index, value] of questions.entries()) {
      if (typeof value !== 'number') continue;
      if (compact !== true || baseRevision !== room.questionRevision || !Number.isInteger(value) ||
          !room.questions[value] || referred.has(value)) return ack({ ok: false, error: 'invalid_questions' });
      referred.add(value);
      questions[index] = room.questions[value];
    }
    // The host can reference images already stored in this room. Resolve by
    // stable question ID before validation, even if the list was reordered.
    const originals = new Map(room.questions.map(q => [q.id, q.format]));
    for (const [index, question] of questions.entries()) {
      const format = question?.format;
      if (format?.type !== 'point' || format.reuseImage !== true || Object.hasOwn(format, 'image')) continue;
      const original = originals.get(question.id);
      if (original?.type !== 'point' || !original.image) return ack({ ok: false, error: 'missing_image' });
      const { reuseImage, ...fields } = format;
      questions[index] = { ...question, format: { ...fields, image: original.image } };
    }
    const sizeError = AnswerFormats.setSizeError(questions);
    if (sizeError) return ack({ ok: false, error: 'set_too_large', message: sizeError });
    for (const [index, q] of questions.entries()) {
      const message = AnswerFormats.draftError(q?.format);
      if (message) return ack({ ok: false, error: 'invalid_format', message, index });
    }
    const selected = room.activeQuestion || room.questions[room.currentIndex];
    const beforeIndex = room.currentIndex;
    const beforeLength = room.question.length;
    const beforeTotal = room.questions.length;
    const beforeDeadline = room.autoAdvanceDeadline;
    room.questions = sanitizeQuestions(questions, room.questions);
    room.questionRevision++;
    if (selected) {
      room.currentIndex = room.questions.findIndex(q => q.id === selected.id);
      if (!room.activeQuestion) {
        room.question = room.questions[room.currentIndex]?.text || '';
        room.revealIndex = 0;
      }
      if (room.autoAdvanceDeadline && nextQuestionIndex(room) < 0) clearAutoAdvance(room);
    }
    ack(compact === true ? { ok: true, ...(baseRevision !== undefined ? { questionRevision: room.questionRevision } : {}) }
      : { ok: true, questions: room.questions });
    if (beforeIndex !== room.currentIndex || beforeLength !== room.question.length ||
        beforeTotal !== room.questions.length || beforeDeadline !== room.autoAdvanceDeadline) {
      broadcastState(room);
    } else {
      // Draft edits may change the next playable question, but are private to the host.
      emitHostState(room);
    }
  });

  socket.on('host:loadSet', ({ code }, ack) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return ack && ack({ ok: false, error: 'not_host' });
    ack({ ok:false, error:'sets_api_removed_use_browser_storage' });
  });

  // --- スコア操作（ホスト） ---
  for (const [event, change] of [
    ['host:setTeams', Teams.configure],
    ['host:movePlayer', Teams.move],
    ['host:adjustTeamScore', Teams.adjust]
  ]) {
    socket.on(event, (payload, ack) => {
      const room = resolveHostRoom(socket, payload.code);
      if (!room) return ack({ ok: false, error: 'not_host' });
      const result = change(room, payload);
      if (!result.ok) return ack(result);
      const configuration = change !== Teams.adjust;
      if (configuration) reconcileTeamItems(room);
      broadcastState(room);
      if (configuration) syncAllItemInventories(room);
      ack(result);
    });
  }

  socket.on('host:resetScores', ({ code } = {}) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return;
    for (const p of room.players.values()) p.score = 0;
    for (const team of room.teams) team.score = 0;
    broadcastState(room);
  });
  socket.on('host:adjustScore', ({ code, socketId, delta }) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return;
    const p = room.players.get(socketId);
    if (!p || !Number.isSafeInteger(delta)) return;
    // The editor's -99…999 limits apply to a single question, not to total scores.
    const corrected = p.score + delta;
    if (!Number.isSafeInteger(corrected)) return;
    if (p.teamId && !Teams.adjust(room, { teamId: p.teamId, delta }).ok) return;
    p.score = corrected;
    broadcastState(room);
  });

  // --- 出題開始 / 続き / 次の問題 ---
  socket.on('host:startQuestionAt', ({ code, index, qNumber, questionId, itemsEnabled, enabledIds }, ack) => {
    const room = resolveProgressRoom(socket, { code, qNumber }, ack);
    if (!room) return;
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= room.questions.length) {
      return ack && ack({ ok: false, error: 'out_of_range' });
    }
    const q = room.questions[i];
    if (questionId !== undefined && questionId !== q.id) return ack({ ok: false, error: 'stale_question' });
    if (room.pendingRevealTimer && room.currentIndex === i) return ack({ ok: true });
    if (!q.text.trim()) return ack({ ok: false, error: 'empty_question' });
    const error = AnswerFormats.validateFormat(q);
    if (error) return ack({ ok: false, error: 'invalid_format', message: error });
    updateItemsConfig(room, itemsEnabled, enabledIds);
    room.currentIndex = i;
    room.question = q.text || '';
    room.revealIndex = 0;
    resetBuzzesAndAnswer(room);
    clearAutoAdvance(room);
    startQuestionWithTitle(room);
    ack && ack({ ok: true });
  });

  // 自由入力で出題（保存しない単発）
  socket.on('host:setQuestionText', (snapshot, ack) => {
    const room = resolveProgressRoom(socket, snapshot, ack);
    if (!room) return;
    const { text } = snapshot;
    clearPublishedAnswers(room);
    room.question = String(text || '').slice(0, 2000);
    room.revealIndex = 0;
    room.questionStartedAt = null;
    room.currentIndex = -1;
    resetBuzzesAndAnswer(room);
    clearRevealTimer(room);
    clearAutoAdvance(room);
    ack && ack({ ok: true });
    broadcastState(room);
  });

  socket.on('host:startQuestion', (snapshot, ack) => {
    const room = resolveProgressRoom(socket, snapshot, ack);
    if (!room) return;
    if (room.pendingRevealTimer || !room.question.trim()) return;
    if (room.currentIndex >= 0 && AnswerFormats.validateFormat(room.questions[room.currentIndex])) return;
    updateItemsConfig(room, snapshot.itemsEnabled, snapshot.enabledIds);
    resetBuzzesAndAnswer(room);
    clearAutoAdvance(room);
    room.revealIndex = 0;
    startQuestionWithTitle(room);
  });

  socket.on('host:resumeQuestion', (snapshot, ack) => {
    const room = resolveProgressRoom(socket, snapshot, ack, { allowAnswering: true });
    if (room && ((snapshot.answeringId !== undefined && snapshot.answeringId !== room.answeringId) ||
        (snapshot.answerDeadline !== undefined && snapshot.answerDeadline !== room.answerDeadline))) {
      return ack({ ok: false, error: 'stale_turn' });
    }
    if (!room || !room.questionStartedAt || room.questionSettled || room.results ||
        room.revealing || room.revealIndex >= room.question.length) return;
    stopAnswerCountdown(room);
    resetBuzzesAndAnswer(room);
    room.lastJudgement = null;
    clearAutoAdvance(room);
    io.to(room.code).emit('questionResume');
    startReveal(room);
  });

  socket.on('host:nextQuestion', (snapshot, ack) => {
    const room = resolveProgressRoom(socket, snapshot, ack);
    if (!room) return;
    clearRevealTimer(room);
    clearPublishedAnswers(room);
    resetBuzzesAndAnswer(room);
    clearAutoAdvance(room);
    // 自動で次の問題に進める（リストがあれば）
    const next = nextQuestionIndex(room);
    if (next >= 0) {
      const q = room.questions[next];
      room.currentIndex = next;
      room.question = q.text || '';
      room.revealIndex = 0;
      room.questionStartedAt = null;
      io.to(room.code).emit('questionPrepared', {
        length: room.question.length,
        index: next
      });
    } else {
      room.currentIndex = -1;
      room.question = '';
      room.revealIndex = 0;
      room.questionStartedAt = null;
      io.to(room.code).emit('nextQuestion');
    }
    broadcastState(room);
  });

  socket.on('host:setSpeed', ({ code, ms }) => {
    const room = resolveHostRoom(socket, code);
    if (!room || (room.race && !room.questionSettled)) return;
    const speed = Math.max(20, Math.min(2000, Number(ms) || 150));
    if (speed === room.revealSpeed) return;
    room.revealSpeed = speed;
    if (room.revealing) {
      // 進行中なら新しい速度で再起動
      return startReveal(room);
    }
    broadcastState(room);
  });

  socket.on('host:correct', ({ code, answeringId, answerDeadline } = {}) => {
    const room = resolveHostRoom(socket, code);
    if (room?.answerFormat?.type !== 'oral' || !isCurrentAnswer(room, answeringId, answerDeadline)) return;
    if (Date.now() >= room.answerDeadline) handleIncorrect(room, true);
    else handleCorrect(room);
  });

  socket.on('host:grantItem', ({ code, mode = 'random', itemId, targetSocketId } = {}, ack) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return ack({ ok: false, error: 'not_host' });
    if (!room.itemsEnabled) return ack({ ok: false, error: 'items_off' });
    if (!itemWindowOpen(room)) return ack({ ok: false, error: 'busy' });
    if (!['target', 'random', 'exclude_top3'].includes(mode)) return ack({ ok: false, error: 'bad_mode' });
    const randomItem = itemId == null || itemId === '' || itemId === 'random';
    if (!randomItem && (!room.enabledItems.has(itemId) || !allowedItem(room, itemId))) return ack({ ok: false, error: 'bad_item' });

    if (mode === 'target') {
      if (randomItem) return ack({ ok: false, error: 'bad_item' });
      return ack(grantItemToPlayer(room, targetSocketId, itemId));
    }

    const itemIds = randomItem ? enabledItemIds(room) : [itemId];
    if (!itemIds.length) return ack({ ok: false, error: 'no_item_pool' });
    const candidates = pickGrantCandidates(room, mode);
    if (!candidates.length) return ack({ ok: false, error: 'no_eligible_players' });
    const pairs = [];
    for (const playerId of candidates) {
      const p = room.players.get(playerId);
      for (const id of itemIds) {
        if (canReceiveItem(p, id)) pairs.push({ playerId, itemId: id });
      }
    }
    if (!pairs.length) return ack({ ok: false, error: 'no_eligible_grant' });
    // Give each eligible team the same odds, even if one has more students.
    let draw = pairs;
    if (room.teams.length) {
      const ids = [...new Set(pairs.map(pair => room.players.get(pair.playerId).teamId))];
      const chosen = ids[crypto.randomInt(ids.length)];
      draw = pairs.filter(pair => room.players.get(pair.playerId).teamId === chosen);
    }
    const selected = draw[crypto.randomInt(draw.length)];
    ack(grantItemToPlayer(room, selected.playerId, selected.itemId));
  });
  socket.on('host:wrong', ({ code, answeringId, answerDeadline } = {}) => {
    const room = resolveHostRoom(socket, code);
    if (room?.answerFormat?.type === 'oral' && isCurrentAnswer(room, answeringId, answerDeadline)) {
      handleIncorrect(room, Date.now() >= room.answerDeadline);
    }
  });

  // The host can cue the room once everyone is ready, without starting the question timer.
  socket.on('host:opening', ({ code } = {}) => {
    const room = resolveHostRoom(socket, code);
    if (!room || room.results || room.activeQuestion || room.qNumber) return;
    const now = Date.now();
    if (room.openingUntil > now) return;
    room.openingUntil = now + 2500;
    io.to(room.code).emit('opening');
  });

  // 結果発表
  socket.on('host:showResults', (snapshot, ack) => {
    const room = resolveProgressRoom(socket, snapshot, ack);
    if (!room) return;
    const players = room.teams.length ? Teams.standings(room) : Array.from(room.players.entries())
      .map(([id, p]) => ({ id, nickname: p.nickname, score: p.score || 0, ...(p.avatar ? { avatar: p.avatar } : {}) }))
      .sort((a, b) => b.score - a.score);
    clearRevealTimer(room);
    stopAllQuestionTimers(room);
    room.questionSettled = true;
    room.results = players;
    io.to(room.code).emit('showResults', { players, ...(room.teams.length ? { teamRule: room.teamRule } : {}) });
    broadcastState(room, true);
  });
  socket.on('host:hideResults', ({ code } = {}) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return;
    room.results = null;
    io.to(room.code).emit('hideResults');
    broadcastState(room);
  });

  // もう一度クイズ（部屋を解散せずスコア・出題済をリセット）
  socket.on('host:replayQuiz', (snapshot, ack) => {
    const room = resolveProgressRoom(socket, snapshot, ack);
    if (!room) return;
    clearRevealTimer(room);
    clearAnswerTimer(room);
    clearAutoAdvance(room);
    clearPublishedAnswers(room);
    for (const p of room.players.values()) p.score = 0;
    Teams.reset(room);
    room.askedQuestionIds = new Set();
    room.qNumber = 0;
    room.currentIndex = -1;
    room.question = '';
    room.revealIndex = 0;
    room.questionStartedAt = null;
    room.buzzes = [];
    room.missed = new Set();
    room.answeringId = null;
    room.answerDeadline = null;
    resetRoomItems(room);
    io.to(room.code).emit('nextQuestion');
    io.to(room.code).emit('quizReplayed');
    if (typeof ack === 'function') ack({ ok: true });
    broadcastState(room);
    syncAllItemInventories(room);
  });

  // お助けアイテム設定（主催者・第1問開始後は変更不可）
  socket.on('host:setItemsConfig', ({ code, enabled, enabledIds }, ack) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return ack && ack({ ok: false, error: 'not_host' });
    if (!updateItemsConfig(room, enabled, enabledIds)) {
      syncAllItemInventories(room);
      if (typeof ack === 'function') ack({ ok: false, error: 'locked' });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastState(room);
    syncAllItemInventories(room);
  });

  socket.on('useItem', ({ itemId }) => {
    const { roomCode: code, playerId } = socket.data;
    const room = rooms.get(code);
    if (!room || socket.data.role !== 'player') return;
    const check = canUseItem(room, playerId, itemId);
    if (!check.ok) {
      socket.emit('itemUseResult', { ok: false, error: check.error });
      return;
    }
    const { p, def } = check;
    const ex = checkExclusiveHold(room, playerId, def);
    if (!ex.ok) {
      pushItemFeedPrivate(room, playerId, '同じ種類の効果がすでに予約されています。アイテムは手持ちに残ります。');
      socket.emit('itemUseResult', { ok: false, error: 'blocked_exclusive' });
      return;
    }

    const useCheck = validateItemUse(room, playerId, itemId);
    if (!useCheck.ok) {
      socket.emit('itemUseResult', { ok: false, error: useCheck.error });
      return;
    }

    consumeHeldItem(p, itemId);

    if (itemId === 'shield') {
      p.shieldStacks = (p.shieldStacks || 0) + 1;
      socket.emit('itemUseResult', {
        ok: true,
        itemId,
        message: `シールドを1枚装備しました。合計${p.shieldStacks}枚です。`
      });
      emitItemInventory(room, playerId);
      pushItemFeed(room, `${p.nickname}さんがシールドを装備しました。現在${p.shieldStacks}枚です。`);
      return;
    }

    setExclusiveHold(room, playerId, def);
    p.queuedItemId = itemId;
    room.itemQueue.push({ userId: playerId, itemId });
    socket.emit('itemUseResult', { ok: true, itemId, message: `次の問題に「${def.name}」を予約しました。` });
    emitItemInventory(room, playerId);
    if (itemId !== 'steal_stealth') {
      pushItemFeed(room, `${p.nickname}さんが次の問題に「${def.name}」を予約しました。`);
    }
  });

  // 参加者へのスコア表示 ON/OFF
  socket.on('host:setShowScore', ({ code, enabled }) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return;
    room.showScoreToPlayers = enabled === true;
    broadcastState(room);
    if (room.itemFeed.some(msg => msg.withoutScore)) {
      for (const id of room.players.keys()) emitItemHistory(room, id);
    }
  });

  // 解説バナー閉じる
  socket.on('host:showExplanation', (snapshot, ack) => {
    const room = resolveProgressRoom(socket, snapshot, ack, { allowRace: true });
    if (!room) return;
    if (!room.activeQuestion || room.results) return ack({ ok:false, error:'no_question' });
    if (room.race && !room.questionSettled) {
      finishRace(room);
      return ack({ ok:true });
    }
    clearRevealTimer(room);
    stopAllQuestionTimers(room);
    sendExplanation(room);
    broadcastState(room);
    ack({ ok:true });
  });
  socket.on('host:hideExplanation', ({ code } = {}) => {
    const room = resolveHostRoom(socket, code);
    if (!room) return;
    room.explanation = null;
    io.to(room.code).emit('hideExplanation');
    broadcastState(room);
  });

  // リアクション (👏🎉😆😱🤔💡 等)
  socket.on('reaction', ({ emoji }) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || (socket.data.role !== 'player' && socket.data.role !== 'host')) return;
    const allow = ['👏', '🎉', '😆', '😱', '🤔', '💡', '🔥', '💯'];
    if (!allow.includes(emoji)) return;
    const now = Date.now();
    if (socket.data.nextReaction > now) return;
    socket.data.nextReaction = now + 250;
    const nickname = room.players.get(socket.data.playerId)?.nickname || '主催者';
    // A simultaneous round of applause needs only one animation per screen.
    // Never delay or drop game events to make room for these decorations.
    if (!room.reactions) {
      room.reactions = new Map();
      room.reactionTimer = setTimeout(() => {
        for (const event of room.reactions.values()) io.to(code).emit('reaction', event);
        room.reactions = room.reactionTimer = null;
      }, 90);
    }
    const existing = room.reactions.get(emoji);
    if (existing) existing.count++;
    else room.reactions.set(emoji, { emoji, nickname, count: 1 });
  });

  socket.on('disconnect', () => {
    const { roomCode, role, playerId } = socket.data;
    const room = rooms.get(roomCode);
    if (!room) return;
    if (role === 'host' && room.hostId === socket.id) {
      room.hostId = null;
      room.hostExpiry = setTimeout(() => closeRoom(room), RECONNECT_GRACE_MS);
    } else if (role === 'player') {
      const p = room.players.get(playerId);
      if (!p || p.socketId !== socket.id) return;
      p.socketId = null;
      p.expiry = setTimeout(() => removePlayer(room,playerId), RECONNECT_GRACE_MS);
      return queueStateBroadcast(room);
    } else return;
    broadcastState(room);
  });
});

const PORT = process.env.PORT || 3000;

function listLanIpv4Addresses() {
  const addrs = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info && info.family === 'IPv4' && !info.internal) {
        addrs.push({ name, address: info.address });
      }
    }
  }
  return addrs;
}

server.listen(PORT, '0.0.0.0', () => {
  const port = server.address().port;
  console.log(`[quiz-buzzer] 起動しました（ポート ${port}）`);
  console.log(`  このPC:     http://localhost:${port}`);
  const lan = listLanIpv4Addresses();
  if (lan.length) {
    console.log('  同じWi‑Fi/LANの端末からは次のURLで開けます:');
    lan.forEach(({ name, address }) => {
      console.log(`    http://${address}:${port}  (${name})`);
    });
  } else {
    console.log('  LAN用IPv4が見つかりませんでした。Wi‑Fi接続を確認してください。');
  }
  console.log('  ※ インターネット公開は不要です。主催者PCで npm start するだけでLAN内クイズが使えます。');
});
