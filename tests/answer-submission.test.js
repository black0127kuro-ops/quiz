'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { startRoomServer, request, until } = require('./room-helper');

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ioAAAAASUVORK5CYII=';
const point = { type: 'point', image: png, alt: '白い正方形', x: 0.5, y: 0.5, radius: 0.1 };
const question = (format, extra = {}) => ({ id: 'one', text: 'テスト問題です。', points: 3, format, ...extra });

async function roomWith(t, questions) {
  const connect = await startRoomServer(t);
  const host = await connect(), screen = await connect();
  const { code, hostToken } = await request(host, 'createRoom');
  const command = (event, data) => request(host, event, { code, ...data });
  assert.ok((await command('host:setQuestions', { questions })).ok);
  await request(screen, 'watchRoom', { code });
  async function join(nickname, playerToken) {
    const client = await connect();
    client.seat = await request(client, 'joinRoom', { code, nickname, playerToken });
    assert.ok(client.seat.ok);
    return client;
  }
  const a = await join('甲'), b = await join('乙');
  async function start(index) {
    assert.ok((await command('host:startQuestionAt', { index })).ok);
    await until(() => screen.state?.buzzOpen);
  }
  async function take(client) {
    client.emit('buzz');
    await until(() => screen.state.answeringId === client.seat.playerId);
    return { qNumber: screen.state.qNumber, answerDeadline: screen.state.answerDeadline };
  }
  return { host, screen, code, hostToken, a, b, command, join, connect, start, take };
}

test('automatic answers follow the buzz queue, keep the original key, and allow only one judgement per turn', async t => {
  const choices = ['春', '夏', '秋'];
  const original = question({ type: 'choice', options: choices, correctIndex: 1 }, { explanation: '確定後のみ公開' });
  const g = await roomWith(t, [original]);
  const { host, screen, a, b } = g;
  let judgements = 0;
  screen.on('judgement', () => { judgements++; });
  host.emit('host:setShowScore', { code: g.code, enabled: false });
  await g.start(0);
  assert.deepEqual(screen.state.answerFormat, { type: 'choice', options: choices });
  assert.equal(screen.state.explanation, null);
  const turn = await g.take(a);
  b.emit('buzz');
  await until(() => screen.state.buzzes.length === 2);
  const submit = (client, snapshot, value) => request(client, 'submitAnswer', { ...snapshot, value });
  assert.equal((await submit(b, turn, 1)).error, 'not_answering');
  assert.equal((await submit(screen, turn, 1)).error, 'not_answering');
  assert.equal((await submit(a, { ...turn, qNumber: 0 }, 1)).error, 'stale_turn');
  assert.equal((await submit(a, { ...turn, answerDeadline: turn.answerDeadline - 1 }, 1)).error, 'stale_turn');
  assert.equal((await submit(a, turn, 99)).error, 'invalid_answer');
  host.emit('host:correct', { code: g.code });
  host.emit('host:wrong', { code: g.code });
  await g.command('host:setQuestions', { questions: [question({ ...original.format, correctIndex: 0 })] });
  assert.equal(judgements, 0);
  assert.deepEqual(await submit(a, turn, 0), { ok: true, correct: false });
  await until(() => screen.state.answeringId === b.seat.playerId);
  assert.equal(screen.state.explanation, null);
  assert.equal((await submit(a, turn, 1)).error, 'not_answering');
  const second = { qNumber: screen.state.qNumber, answerDeadline: screen.state.answerDeadline };
  const resumed = await g.join('乙', b.seat.playerToken);
  assert.equal((await submit(b, second, 1)).error, 'not_answering');
  const replies = await Promise.all([submit(resumed, second, 1), submit(resumed, second, 1)]);
  assert.deepEqual(replies, [{ ok: true, correct: true }, { ok: false, error: 'not_answering' }]);
  await until(() => screen.state.questionSettled);
  assert.equal(screen.state.explanation.answer, choices[1]);
  assert.equal(screen.state.explanation.explanation, original.explanation);
  assert.equal(judgements, 2);
  assert.equal(host.state.players.find(p => p.id === b.seat.playerId).score, 3);
  assert.equal(Object.hasOwn(screen.state.lastJudgement, 'points'), false);
  assert.equal(Object.hasOwn(screen.state.lastJudgement, 'value'), false);
});

test('text aliases, boolean false and oral judgement keep their distinct submission rules across rounds', async t => {
  const text = question({ type: 'text', aliases: ['トウキョウ'] }, { answer: '東京' });
  const bool = question({ type: 'boolean', correct: false }, { id: 'two' });
  const oral = { id: 'old', text: '旧形式の口頭問題', answer: '口頭の正解' };
  const g = await roomWith(t, [text, bool, oral]);
  await g.start(0);
  const first = await g.take(g.a);
  assert.deepEqual(g.screen.state.answerFormat, { type: 'text' });
  assert.equal((await request(g.a, 'submitAnswer', { ...first, value: '' })).error, 'invalid_answer');
  assert.deepEqual(await request(g.a, 'submitAnswer', { ...first, value: 'トウキョウ' }), { ok: true, correct: true });
  await until(() => g.screen.state.explanation?.answer === '東京');
  await g.start(1);
  const second = await g.take(g.a);
  assert.deepEqual(g.screen.state.answerFormat, { type: 'boolean' });
  assert.equal((await request(g.a, 'submitAnswer', { ...first, value: false })).error, 'stale_turn');
  assert.equal((await request(g.a, 'submitAnswer', { ...second, value: 'false' })).error, 'invalid_answer');
  assert.deepEqual(await request(g.a, 'submitAnswer', { ...second, value: false }), { ok: true, correct: true });
  await until(() => g.screen.state.questionSettled);
  await g.start(2);
  const third = await g.take(g.a);
  assert.deepEqual(g.screen.state.answerFormat, { type: 'oral' });
  assert.equal((await request(g.a, 'submitAnswer', { ...third, value: '口頭の正解' })).error, 'oral_only');
  g.host.emit('host:correct', { code: g.code, answeringId: g.a.seat.playerId, answerDeadline: third.answerDeadline });
  await until(() => g.screen.state.questionSettled);
  assert.equal(g.host.state.players.find(p => p.id === g.a.seat.playerId).score, 7);
});

test('a click on the reference image cannot consume a turn even inside a target radius', async t => {
  const answerArea = { left:.51, top:.16, right:1, bottom:.92 };
  const g = await roomWith(t, [question({ ...point, x:.52, answerArea })]);
  await g.start(0);
  assert.deepEqual(g.screen.state.answerFormat.answerArea, answerArea);
  const turn = await g.take(g.a);
  for (const value of [{x:.48,y:.5},{x:.73,y:0},{x:.91,y:.94}]) {
    assert.equal((await request(g.a,'submitAnswer',{...turn,value})).error, 'invalid_answer');
    assert.equal(g.screen.state.answeringId, g.a.seat.playerId);
  }
  assert.deepEqual(await request(g.a,'submitAnswer',{...turn,value:{x:.52,y:.5}}), {ok:true,correct:true});
});

test('a point round serves only its active image and reveals coordinates only after the question ends', async t => {
  const g = await roomWith(t, [question(point), question(point, { id: 'two' })]);
  const notices = [];
  g.screen.onAny((event, payload) => { notices.push({ event, payload }); });
  await g.start(0);
  const base = g.host.io.uri;
  const prompt = g.screen.state.answerFormat;
  assert.deepEqual(Object.keys(prompt).sort(), ['alt', 'image', 'requiredCount', 'type']);
  assert.equal(prompt.requiredCount, 1);
  assert.equal(prompt.alt, point.alt);
  assert.ok(prompt.image.startsWith('/api/rooms/' + g.code + '/'));
  const response = await fetch(new URL(prompt.image, base));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'), png.split(',')[1]);
  const turn = await g.take(g.a);
  assert.equal((await request(g.a, 'submitAnswer', { ...turn, value: { x: 0.5, y: 2 } })).error, 'invalid_answer');
  assert.doesNotMatch(JSON.stringify(notices), /data:image|"(radius|correctIndex|aliases)"|"(x|y)":/);
  assert.deepEqual(await request(g.a, 'submitAnswer', { ...turn, value: { x: 0.53, y: 0.55 } }), { ok: true, correct: true });
  await until(() => g.screen.state.explanation);
  assert.deepEqual(g.screen.state.explanation.point, { x: 0.5, y: 0.5, radius: 0.1 });
  const restored = await g.connect();
  await request(restored, 'watchRoom', { code: g.code });
  await until(() => restored.state?.explanation);
  assert.deepEqual(restored.state.answerFormat, prompt);
  g.host.emit('host:nextQuestion', { code: g.code });
  await until(() => g.screen.state.answerFormat === null);
  assert.equal((await fetch(new URL(prompt.image, base))).status, 404);
  await g.start(1);
  assert.notEqual(g.screen.state.answerFormat.image, prompt.image);
  assert.equal(g.screen.state.explanation, null);
  const next = await g.take(g.a);
  assert.deepEqual(await request(g.a, 'submitAnswer', { ...next, value: { x: 0.9, y: 0.9 } }), { ok: true, correct: false });
  await g.command('host:replayQuiz');
  await until(() => g.screen.state.qNumber === 0);
  assert.equal(g.screen.state.answerFormat, null);
  assert.equal(g.screen.state.explanation, null);
});

test('unplayable drafts are preserved, skipped for preparation, and oversized image sets cannot replace a room', async t => {
  const intro = { id: 'start', text: '既存の問題' };
  const broken = question({ type: 'choice', options: ['一つ'], correctIndex: 0 }, { id: 'draft' });
  const last = question({ type: 'boolean', correct: true }, { id: 'end' });
  const g = await roomWith(t, [intro, broken, last]);
  const manual = await g.command('host:startQuestionAt', { index: 1 });
  assert.equal(manual.error, 'invalid_format');
  assert.ok(manual.message);
  await g.start(0);
  assert.equal(g.host.state.nextQuestionIndex, 2);
  g.host.emit('host:nextQuestion', { code: g.code });
  await until(() => g.host.state.currentIndex === 2);
  const oversized = Array.from({ length: 15 }, (_, i) => question({ ...point, image: 'data:image/png;base64,' + 'A'.repeat(100000) }, { id: String(i) }));
  assert.equal((await g.command('host:setQuestions', { questions: oversized })).error, 'set_too_large');
  assert.equal((await g.command('host:setQuestions', { questions: [question({ type: 'unknown' })] })).error, 'invalid_format');
  const freshHost = await g.connect();
  const data = await request(freshHost, 'reattachHost', { code: g.code, hostToken: g.hostToken });
  assert.deepEqual(data.questions.map(q => q.id), ['start', 'draft', 'end']);
  assert.equal(data.questions[1].format.type, 'choice');
});

test('the time-stop item shortens an automatic turn and timeout transfers the right to the next buzzer', async t => {
  const g = await roomWith(t, [question({ type: 'boolean', correct: true })]);
  await g.command('host:setItemsConfig', { enabled: true, enabledIds: ['timestop'] });
  assert.ok((await g.command('host:grantItem', { mode: 'target', itemId: 'timestop', targetSocketId: g.b.seat.playerId })).ok);
  const result = new Promise(resolve => g.b.once('itemUseResult', resolve));
  g.b.emit('useItem', { itemId: 'timestop' });
  assert.ok((await result).ok);
  await g.start(0);
  const first = await g.take(g.a);
  g.b.emit('buzz');
  await until(() => g.screen.state.buzzes.length === 2);
  const remaining = first.answerDeadline - g.screen.state.serverNow;
  assert.ok(remaining > 5500 && remaining <= 7000);
  await delay(Math.max(0, first.answerDeadline - Date.now()));
  await until(() => g.screen.state.answeringId === g.b.seat.playerId);
  assert.equal(g.screen.state.lastJudgement.auto, true);
  assert.equal(g.screen.state.explanation, null);
  assert.equal((await request(g.a, 'submitAnswer', { ...first, value: true })).error, 'not_answering');
  const second = { qNumber: g.screen.state.qNumber, answerDeadline: g.screen.state.answerDeadline };
  assert.ok(second.answerDeadline - g.screen.state.serverNow > 9000);
  assert.deepEqual(await request(g.b, 'submitAnswer', { ...second, value: true }), { ok: true, correct: true });
  await until(() => g.screen.state.questionSettled);
  assert.equal(g.host.state.players.find(p => p.id === g.a.seat.playerId).score, 0);
  assert.equal(g.host.state.players.find(p => p.id === g.b.seat.playerId).score, 3);
});

test('spot-the-difference validates separate marks, hides target locations, and preserves each responder’s time limit', async t => {
  const targets = [{ x: .17, y: .18, radius: .05 }, { x: .79, y: .77, radius: .04 }];
  const format = { type: 'point', image: png, alt: '左右の風景を比べる', targets, rule: 'all', seconds: 30 };
  const one = question(format);
  const any = question({ ...format, rule: 'any', seconds: 120 }, { id: 'two' });
  const g = await roomWith(t, [one, any]);
  const invalidTimer = await g.command('host:setQuestions', { questions: [question({ ...format, seconds: 121 })] });
  assert.equal(invalidTimer.error, 'invalid_format');
  const tooManyTargets = Array.from({ length: 9 }, (_, i) => ({ x: .1 * i, y: .4, radius: .02 }));
  const invalidRegions = await g.command('host:setQuestions', { questions: [question({ ...format, targets: tooManyTargets })] });
  assert.equal(invalidRegions.error, 'invalid_format');
  const observed = [];
  g.screen.onAny((event, payload) => observed.push({ event, payload }));
  await g.command('host:setItemsConfig', { enabled: true, enabledIds: ['timestop'] });
  assert.ok((await g.command('host:grantItem', { mode: 'target', itemId: 'timestop', targetSocketId: g.b.seat.playerId })).ok);
  const reserved = new Promise(resolve => g.b.once('itemUseResult', resolve));
  g.b.emit('useItem', { itemId: 'timestop' });
  assert.ok((await reserved).ok);
  const firstPrompt = new Promise(resolve => g.a.once('questionStart', resolve));
  const secondPrompt = new Promise(resolve => g.b.once('questionStart', resolve));
  await g.start(0);
  assert.equal((await firstPrompt).itemEffects.answerMs, 27000);
  assert.equal((await secondPrompt).itemEffects.answerMs, 30000);
  assert.equal(g.screen.state.answerFormat.requiredCount, 2);
  const started = new Promise(resolve => g.screen.once('answerStart', resolve));
  const turn = await g.take(g.a);
  assert.equal((await started).answerMs, 27000);
  assert.equal(g.screen.state.answerMs, 27000);
  assert.ok(turn.answerDeadline - g.screen.state.serverNow > 26000);
  const resumed = await g.join('甲', g.a.seat.playerToken);
  await until(() => resumed.state?.answerMs === 27000);
  assert.equal(resumed.seat.itemEffects.answerMs, 27000);
  assert.equal(resumed.state.answerDeadline, turn.answerDeadline);
  g.b.emit('buzz');
  await until(() => g.screen.state.buzzes.length === 2);
  const submit = (client, snapshot, points) => request(client, 'submitAnswer', { ...snapshot, value: { points } });
  assert.equal((await submit(resumed, turn, [{ x: .17, y: .18 }])).error, 'invalid_answer');
  assert.equal(g.screen.state.answeringId, g.a.seat.playerId);
  assert.deepEqual(await submit(resumed, turn, [{ x: .17, y: .18 }, { x: .18, y: .19 }]), { ok: true, correct: false });
  await until(() => g.screen.state.answeringId === g.b.seat.playerId);
  assert.equal(g.screen.state.answerMs, 30000);
  assert.equal(g.screen.state.explanation, null);
  assert.doesNotMatch(JSON.stringify(observed), /data:image|"(targets|radius|x|y)":/);
  const next = { qNumber: g.screen.state.qNumber, answerDeadline: g.screen.state.answerDeadline };
  const marks = [{ x: .80, y: .77 }, { x: .18, y: .18 }];
  assert.deepEqual(await submit(g.b, next, marks), { ok: true, correct: true });
  await until(() => g.screen.state.explanation?.points?.length === 2);
  assert.deepEqual(g.screen.state.explanation.points, targets);
  assert.deepEqual(g.screen.state.explanation.point, targets[0]);
  assert.equal(g.screen.state.answerMs, null);
  await g.start(1);
  assert.equal(g.screen.state.answerFormat.requiredCount, 1);
  assert.equal(g.screen.state.explanation, null);
  const final = await g.take(g.b);
  assert.equal(g.screen.state.answerMs, 120000);
  assert.deepEqual(await request(g.b, 'submitAnswer', { ...final, value: { x: .79, y: .77 } }), { ok: true, correct: true });
  await until(() => g.screen.state.explanation);
  assert.deepEqual(g.screen.state.explanation.points, targets);
});
