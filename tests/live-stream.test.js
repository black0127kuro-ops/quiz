'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');

async function setup(t) {
  const connect = await startRoomServer(t);
  const open = () => connect({ live: true });
  const [host, screen, legacy, a, b] = await Promise.all([open(), open(), connect(), open(), open()]);
  const { code, hostToken } = await request(host, 'createRoom');
  const send = (name, data) => request(host, 'host:' + name, { code, ...data });
  for (const viewer of [screen, legacy]) await request(viewer, 'watchRoom', { code });
  const one = await request(a, 'joinRoom', { code, nickname: '甲', avatar: 'k72b53' });
  const two = await request(b, 'joinRoom', { code, nickname: '乙' });
  await until(() => [host, screen, legacy, a, b].every(s => s.state?.players.length === 2));
  return { open, host, hostToken, code, screen, legacy, send, a, b, one, two };
}

test('one changed seat, score privacy, results, and departures match the full view', async t => {
  const { host, code, screen, legacy, a, b, one } = await setup(t);
  const updates = [];
  screen.on('state:patch', (...args) => updates.push(args));
  const agree = async check => {
    await until(() => [screen, legacy, a, b].every(s => check(s.state)));
    const { serverNow, ...reference } = legacy.state;
    for (const client of [screen, a, b]) {
      const { serverNow, ...actual } = client.state;
      assert.deepEqual(actual, reference);
      assert.equal('askedIndices' in actual, false);
    }
  };
  host.emit('host:adjustScore', { code, socketId: one.playerId, delta: 3 });
  await agree(s => s.players[0].score === 3);
  assert.equal(updates[0][1].players, undefined);
  assert.equal(updates[0][2].put.length, 1);
  assert.equal(updates[0][2].put[0].id, one.playerId);
  host.emit('host:setShowScore', { code, enabled: false });
  await agree(s => s.players.every(p => !('score' in p)));
  assert.equal(host.state.players[0].score, 3);
  await request(a, 'setAvatar', { avatar: '' });
  await agree(s => !('avatar' in s.players[0]));
  host.emit('host:showResults', { code });
  await agree(s => s.results?.[0].score === 3);
  assert.equal(updates.at(-1)[1].results, true);
  await request(a, 'setAvatar', { avatar: '1234' });
  await agree(s => s.results[0].avatar === '1234');
  host.emit('host:hideResults', { code });
  await agree(s => !s.results);
  await request(a, 'leaveRoom');
  await until(() => [legacy, screen, host, b].every(c => c.state.players.length === 1));
  assert.deepEqual(screen.state.players, legacy.state.players);
});

test('a missing patch is recovered from a new public snapshot without leaking host-only state', async t => {
  const { host, code, screen, legacy, one } = await setup(t);
  const [receive] = screen.listeners('state:patch');
  screen.off('state:patch', receive);
  const dropped = new Promise(resolve => screen.once('state:patch', resolve));
  host.emit('host:adjustScore', { code, socketId: one.playerId, delta: 2 });
  await dropped;
  assert.equal(screen.state.players[0].score, 0);
  screen.on('state:patch', receive);
  let restored = 0;
  screen.on('state', () => restored++);
  host.emit('host:setSpeed', { code, ms: 100 });
  await until(() => restored === 1 && screen.state.revealSpeed === 100);
  assert.deepEqual(screen.state.players, legacy.state.players);
  assert.equal(screen.state.players[0].score, 2);
  assert.equal('askedIds' in screen.state, false);
  host.emit('host:setSpeed', { code, ms: 120 });
  await until(() => screen.state.revealSpeed === 120);
  assert.equal(restored, 1);
});

test('a first join with a lost acknowledgement is idempotent across connections', async t => {
  const { host, code, screen, open } = await setup(t);
  const seat = await open();
  const joinNonce = 'c7'.repeat(32);
  const join = { code, nickname: 'あおい', joinNonce };
  const first = await request(seat, 'joinRoom', join);
  seat.disconnect();
  const next = await open();
  const retry = await request(next, 'joinRoom', join);
  assert.equal(retry.playerId, first.playerId);
  assert.equal(retry.playerToken, first.playerToken);
  await until(() => next.state?.players.length === 3 && screen.state.players[2]?.connected);
  for (const c of [screen, host, next]) {
    assert.doesNotMatch(JSON.stringify(c.state), new RegExp(joinNonce + '|' + retry.playerToken));
  }
  const other = await open();
  const sameName = await request(other, 'joinRoom', { ...join, joinNonce: 'ae'.repeat(32) });
  assert.notEqual(sameName.playerId, first.playerId);
  await until(() => host.state.players.length === 4);
});

test('a delayed resume from the previous answerer cannot erase the next turn', async t => {
  const { host, code, send, a, b, screen, one, two } = await setup(t);
  await send('setQuestions', { questions: [{ text: '順番を確認するための問題です。' }] });
  await send('startQuestionAt', { index: 0 });
  await until(() => a.state.buzzOpen);
  a.emit('buzz');
  await until(() => host.state.answeringId === one.playerId);
  b.emit('buzz');
  await until(() => host.state.buzzes.length === 2);
  const { qNumber, currentIndex, answeringId, answerDeadline } = host.state;
  const turn = { code, qNumber, currentIndex, answeringId, answerDeadline };
  host.emit('host:wrong', turn);
  await until(() => host.state.answeringId === two.playerId);
  assert.equal((await send('resumeQuestion', turn)).error, 'stale_turn');
  host.emit('host:correct', { code, answeringId: two.playerId, answerDeadline: host.state.answerDeadline });
  await until(() => screen.state.questionSettled);
  assert.deepEqual(screen.state.players.map(p => p.score), [0, 1]);
});

test('only an exact revision can reuse question positions, including a moved image', async t => {
  const { host, hostToken, code, send } = await setup(t);
  const restore = () => request(host, 'reattachHost', { code, hostToken });
  assert.equal((await restore()).compactQuestions, true);
  const point = require('../public/examples/answer-formats.json').questions.at(-1);
  const save = (questions, baseRevision) => send('setQuestions', { questions, baseRevision, compact: true });
  assert.ok((await save([{ text: '問1' }, point, { text: '問3' }], 0)).ok);
  const original = await restore();
  for (const refs of [[-1], [3], [1, 1], [0.1]]) assert.equal((await save(refs, 1)).ok, false);
  assert.equal((await save([1])).ok, false);
  assert.equal((await save([1, { text: '修正' }, 0], 1)).questionRevision, 2);
  assert.equal((await save([1], 1)).error, 'stale_list');
  const after = await restore();
  assert.deepEqual(after.questions[0], original.questions[1]);
  assert.equal(after.questions[1].text, '修正');
  assert.deepEqual(after.questions[2], original.questions[0]);
});

test('a compact projector changes rooms without following the original stream or receiving private data', async t => {
  const { open, screen, host, code } = await setup(t);
  const other = await open();
  const created = await request(other, 'createRoom');
  await request(screen, 'watchRoom', { code: created.code });
  await until(() => screen.state.code === created.code);
  const frames = [];
  screen.onAny(event => frames.push(event));
  host.emit('host:setSpeed', { code, ms: 100 });
  await request(host, 'host:closeRoom', { code });
  other.emit('host:setSpeed', { code: created.code, ms: 210 });
  await until(() => screen.state.revealSpeed === 210);
  assert.equal(screen.state.code, created.code);
  assert.deepEqual(screen.state.players, []);
  assert.deepEqual(frames, ['state:patch']);
});

test('80 simultaneous digital submissions survive a reconnect wave and settle exactly once', { timeout: 20000 }, async t => {
  const connect = await startRoomServer(t);
  const open = () => connect({ live: true });
  const [host, screen, ...seats] = await Promise.all(Array.from({ length: 82 }, open));
  const { code } = await request(host, 'createRoom');
  await request(screen, 'watchRoom', { code });
  const people = await Promise.all(seats.map((seat, i) =>
    request(seat, 'joinRoom', { code, nickname: '生徒' + i, avatar: 'k72b53' })));
  await until(() => screen.state?.players.length === 80);
  assert.ok((await request(host, 'host:setTeams', { code, names: ['晴', '雨'], rule: 'open', scoring: 'race' })).ok);
  const questions = [{ text: '問', format: { type: 'boolean', correct: true } }];
  await request(host, 'host:setQuestions', { code, questions });
  await request(host, 'host:startQuestionAt', { code, index: 0 });
  await until(() => [host, screen, ...seats].every(s => s.state?.race?.deadline));
  const { qNumber, race } = screen.state;
  const raceUpdates = [];
  screen.on('state:patch', (seq, changes) => {
    if (changes.race) raceUpdates.push(changes.race);
  });
  const targets = seats.map((_, i) => i).filter(i => i % 2 === 0);
  for (const i of targets) seats[i].close();
  await until(() => screen.state.players.filter(p => !p.connected).length === targets.length);
  await Promise.all(targets.map(async i => {
    const replacement = await open();
    const back = await request(replacement, 'joinRoom', { code, playerToken: people[i].playerToken });
    assert.equal(back.playerId, people[i].playerId);
    seats[i] = replacement;
  }));
  await until(() => seats.every(s => s.state?.race?.deadline === race.deadline && s.state.players.every(p => p.connected)));
  const results = await Promise.all(seats.map((s, i) => request(s, 'submitAnswer', {
    qNumber, answerDeadline: race.deadlines[people[i].playerId], value: false
  })));
  assert.ok(results.every(r => r.ok && !r.correct));
  await until(() => [...seats, host, screen].every(s => s.state.questionSettled));
  assert.equal(new Set(screen.state.race.submittedIds).size, 80);
  assert.equal(screen.state.buzzes.length, 0);
  assert.ok(raceUpdates.length > 0 && raceUpdates.every(update => !('deadlines' in update)));
  assert.deepEqual(screen.state.race.deadlines, race.deadlines);
  for (const client of seats) assert.deepEqual(client.state.race, host.state.race);
});

test('a burst of reactions is counted without duplicating a seat or changing the score', async t => {
  const { a, b, host, screen } = await setup(t);
  const reactions = [];
  screen.on('reaction', event => reactions.push(event));
  for (const seat of [a, b, host]) {
    seat.emit('reaction', { emoji: '👏' });
    seat.emit('reaction', { emoji: '👏' });
  }
  await until(() => reactions.reduce((sum, event) => sum + event.count, 0) >= 3);
  assert.equal(reactions.reduce((sum, event) => sum + event.count, 0), 3);
  assert.deepEqual(screen.state.players.map(p => p.score), [0, 0]);
});
