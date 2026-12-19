'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');
const Teams = require('../team-game');
const examples = require('../public/examples/answer-formats.json');

async function setup(t) {
  const connect = await startRoomServer(t);
  const host = await connect(), screen = await connect();
  const { code, hostToken } = await request(host, 'createRoom');
  const send = (name, data = {}) => request(host, 'host:' + name, { code, ...data });
  await request(screen, 'watchRoom', { code });
  await until(() => !!screen.state && !!host.state);
  async function join(nickname, playerToken, client) {
    client ||= await connect();
    client.seat = await request(client, 'joinRoom', { code, nickname, playerToken });
    assert.ok(client.seat.ok);
    return client;
  }
  const start = async (index = 0) => {
    assert.ok((await send('startQuestionAt', { index })).ok);
    await until(() => screen.state.currentIndex === index && screen.state.questionStartedAt && !screen.state.questionSettled);
    return screen.state;
  };
  const use = async (player, itemId) => {
    assert.ok((await send('grantItem', { mode: 'target', targetSocketId: player.seat.playerId, itemId })).ok);
    const result = new Promise(resolve => player.once('itemUseResult', resolve));
    player.emit('useItem', { itemId });
    assert.ok((await result).ok);
  };
  return { connect, host, screen, code, hostToken, send, join, start, use };
}

const answer = (client, state, value) => request(client, 'submitAnswer', {
  qNumber: state.qNumber, answerDeadline: state.race.deadlines[client.seat.playerId], value
});
const boolean = { id: 'q1', text: '問', format: { type: 'boolean', correct: true } };
const race = { names: ['空', '海'], rule: 'open', scoring: 'race' };

test('80 arrivals and simultaneous submissions share roster updates without dropping any seats or answers', { timeout: 20000 }, async t => {
  const { host, screen, send, connect, join, start } = await setup(t);
  const seats = await Promise.all(Array.from({ length: 80 }, () => connect()));
  let snapshots = 0, items = 0;
  screen.on('state', () => snapshots++);
  host.on('itemHostState', () => items++);
  await Promise.all(seats.map((client, i) => join('生徒' + i, undefined, client)));
  await until(() => screen.state.players.length === 80 && host.state.players.length === 80);
  assert.ok(snapshots < 40, 'a burst of joins is batched');
  assert.equal(items, 0);
  await send('setTeams', race);
  await send('setQuestions', { questions: [boolean] });
  const initial = await start();
  await until(() => !screen.state.revealing && !host.state.revealing);
  snapshots = items = 0;
  const replies = await Promise.all(seats.map(client => answer(client, initial, false)));
  assert.ok(replies.every(reply => reply.ok && !reply.correct));
  await until(() => screen.state.questionSettled && host.state.questionSettled);
  assert.ok(snapshots < 40, 'answers do not cause one full broadcast per student');
  assert.equal(items, 0);
  assert.equal(new Set(screen.state.race.submittedIds).size, 80);
  assert.deepEqual(screen.state.race.eligibleIds, []);
  assert.deepEqual(screen.state.race, host.state.race);
});

test('replacing the host and a player keeps the active turn and locks out both old tabs', async t => {
  const { host, screen, send, connect, join, code, hostToken, start } = await setup(t);
  const first = await join('リク');
  await send('setQuestions', { questions: [{ text: '問題 🎤', answer: '回答' }] });
  const chunks = [];
  screen.on('reveal', ({ char }) => chunks.push(char));
  host.emit('host:setSpeed', { code, ms: 20 });
  await start();
  await until(() => !screen.state.revealing);
  assert.equal(chunks.join(''), '問題 🎤');
  assert.ok(chunks.every(s => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(s)));
  first.emit('buzz');
  await until(() => screen.state.answeringId === first.seat.playerId);
  const { answeringId, answerDeadline } = screen.state;
  assert.equal((await send('replayQuiz')).error, 'busy');
  assert.equal((await send('setQuestionText', { text: '別の問題' })).error, 'busy');
  const replaced = [host, first].map(client => new Promise(resolve => client.once('sessionReplaced', resolve)));
  const returning = await join('ほかの名前', first.seat.playerToken), newHost = await connect();
  assert.ok((await request(newHost, 'reattachHost', { code, hostToken })).ok);
  await Promise.all(replaced);
  await until(() => returning.state?.answerDeadline === answerDeadline && newHost.state?.answerDeadline === answerDeadline);
  assert.equal(returning.seat.playerId, first.seat.playerId);
  assert.equal(returning.seat.nickname, 'リク');
  assert.equal(newHost.state.players.length, 1);
  assert.equal((await send('closeRoom')).error, 'not_host');
  assert.equal((await request(first, 'leaveRoom')).ok, false);
  host.emit('host:wrong', { code, answeringId, answerDeadline });
  newHost.emit('host:correct', { code, answeringId, answerDeadline });
  await until(() => screen.state.questionSettled);
  assert.equal(screen.state.players[0].score, 1);
  assert.equal(screen.state.lastJudgement.type, 'correct');
});

test('a returning contestant can finish a race after a network drop, but a deliberate exit frees the last slot', async t => {
  const { screen, send, join, start } = await setup(t);
  const a = await join('一'), b = await join('二');
  await send('setTeams', race);
  await send('setQuestions', { questions: [boolean, { ...boolean, id: 'q2' }] });
  const initial = await start();
  assert.equal((await send('replayQuiz')).error, 'busy');
  b.disconnect();
  await until(() => !screen.state.players[1].connected);
  assert.ok((await answer(a, initial, true)).correct);
  await until(() => screen.state.buzzes.length === 1);
  assert.equal(screen.state.questionSettled, false);
  const back = await join('復帰', b.seat.playerToken);
  assert.ok((await answer(back, initial, true)).correct);
  await until(() => screen.state.questionSettled);
  assert.deepEqual(screen.state.buzzes.map(b => b.points), [4, 3]);
  const next = await start(1);
  assert.ok((await answer(a, next, true)).correct);
  await request(back, 'leaveRoom');
  await until(() => screen.state.questionSettled);
  assert.equal(screen.state.buzzes.length, 1);
});

test('a shortened personal deadline closes the race when no other team can answer', { timeout: 16000 }, async t => {
  const { host, screen, send, join, start, use } = await setup(t);
  const a = await join('甲'), b = await join('乙');
  await send('setTeams', race);
  await send('setQuestions', { questions: [boolean] });
  await send('setItemsConfig', { enabled: true });
  await use(a, 'timestop');
  const initial = await start();
  const deadline = initial.race.deadlines[b.seat.playerId];
  assert.equal(deadline, initial.race.deadline - 3000);
  const finished = new Promise(resolve => host.once('raceFinished', resolve));
  assert.ok((await answer(a, initial, true)).correct);
  assert.deepEqual(await finished, { correctCount: 1 });
  await until(() => screen.state.questionSettled);
  assert.ok(screen.state.serverNow >= deadline);
  assert.ok(screen.state.serverNow < initial.race.deadline);
  assert.deepEqual(screen.state.race.eligibleIds, []);
});

test('a substitute must still have time left, and an expired representative cannot pass their turn', () => {
  const room = { players: new Map(), teams: [], usedTeamIds: new Set(), qNumber: 0 };
  for (let i = 1; i <= 5; i++) {
    const id = 'p' + i;
    room.players.set(id, { id, seat: i, socketId: id, score: 0 });
  }
  Teams.configure(room, { ...race, rule: 'relay' });
  room.activeQuestion = boolean;
  const later = Date.now() + 30000;
  room.race = {
    roster: new Set(room.players.keys()), deadline: later, submitted: new Set(),
    deadlines: { p1: later, p2: later, p3: later, p4: later, p5: later }
  };
  Teams.startRound(room);
  room.race.deadlines.p3 = Date.now() - 1;
  room.players.get('p1').socketId = null;
  Teams.refreshRepresentatives(room);
  assert.equal(room.teams[0].representativeId, 'p5');
  room.race.deadlines.p2 = Date.now() - 1;
  room.players.get('p2').socketId = null;
  Teams.refreshRepresentatives(room);
  assert.ok(room.usedTeamIds.has('t2'));
  assert.deepEqual(Teams.state(room, true).race.eligibleIds, ['p5']);
});

test('compact question saves reuse images by stable ID and validate the restored set before replacing it', async t => {
  const { host, send, code, hostToken } = await setup(t);
  const puzzle = { ...examples.questions.find(q => q.format?.type === 'point'), id: 'harbor' };
  const { image, ...fields } = puzzle.format;
  const edited = { ...puzzle, text: 'もう一度探そう', format: { ...fields, reuseImage: true } };
  const save = questions => send('setQuestions', { compact: true, questions });
  const missing = { ok: false, error: 'missing_image' };
  assert.deepEqual(await save([edited]), missing);
  assert.deepEqual(await save([puzzle, boolean]), { ok: true });
  assert.deepEqual(await save([boolean, edited]), { ok: true });
  assert.deepEqual(await save([{ ...edited, id: boolean.id }]), missing);
  const copies = Array(Math.ceil(1300001 / image.length)).fill(edited);
  assert.equal((await save(copies)).error, 'set_too_large');
  const restored = await request(host, 'reattachHost', { code, hostToken });
  assert.equal(restored.questions.length, 2);
  assert.equal(restored.questions[1].text, edited.text);
  assert.equal(restored.questions[1].format.image, image);
  assert.equal(restored.questions[1].format.reuseImage, undefined);
  assert.deepEqual(restored.questions[1].format.answerArea, fields.answerArea);
});

test('a hidden score transfer identifies only its affected player without disclosing the amount', async t => {
  const { host, screen, send, code, join, use } = await setup(t);
  const a = await join('首位'), b = await join('使用者');
  await join('同点');
  host.emit('host:setShowScore', { code, enabled: false });
  host.emit('host:adjustScore', { code, socketId: a.seat.playerId, delta: 5 });
  await send('setQuestions', { questions: [boolean] });
  await send('setItemsConfig', { enabled: true });
  await use(b, 'tax_leader');
  const animation = new Promise(resolve => screen.once('itemAnimation', resolve));
  const feed = [];
  screen.on('itemFeed', event => feed.push(event));
  await send('startQuestionAt', { index: 0 });
  const event = await animation;
  assert.equal(event.actorId, b.seat.playerId);
  assert.equal(event.targetId, a.seat.playerId);
  assert.equal('amount' in event, false);
  assert.ok(feed.some(msg => msg.text.includes('トップ課税')));
  assert.doesNotMatch(JSON.stringify(feed), /[12]点/);
  const history = new Promise(resolve => b.once('itemFeedHistory', resolve));
  await request(b, 'joinRoom', { code, playerToken: b.seat.playerToken });
  assert.doesNotMatch(JSON.stringify(await history), /[12]点/);
});

test('an observer can switch rooms without receiving subsequent events from the first room', async t => {
  const { screen, code, send, connect, join } = await setup(t);
  const other = await connect();
  const second = await request(other, 'createRoom');
  await join('最初の部屋');
  assert.ok((await request(screen, 'watchRoom', { code: second.code })).ok);
  await until(() => screen.state.code === second.code);
  const deliveries = [];
  screen.onAny(event => deliveries.push(event));
  await send('setQuestions', { questions: [boolean] });
  await send('startQuestionAt', { index: 0 });
  await send('closeRoom');
  await request(other, 'host:setQuestions', { code: second.code, questions: [boolean] });
  await until(() => screen.state.questionsCount === 1);
  assert.equal(screen.state.code, second.code);
  assert.deepEqual(screen.state.players, []);
  assert.deepEqual(deliveries, ['state']);
  const previous = await request(screen, 'checkRoom', { code });
  assert.equal(previous.error, 'room_not_found');
});

test('a returning host cannot overwrite a more recent list with a stale draft', async t => {
  const { host, send, screen, code, hostToken } = await setup(t);
  const save = (questions, baseRevision) => send('setQuestions', { questions, baseRevision, compact: true });
  const first = await save([boolean], 0);
  assert.deepEqual(first, { ok: true, questionRevision: 1 });
  const late = await save([], 0);
  assert.equal(late.error, 'stale_list');
  const restored = await request(host, 'reattachHost', { code, hostToken });
  assert.equal(restored.questions[0].text, boolean.text);
  assert.equal(restored.questionRevision, 1);
  assert.equal((await save([], 1)).questionRevision, 2);
  assert.equal(Object.hasOwn(screen.state, 'questionRevision'), false);
});