'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');

test('a digital answer survives both screens reconnecting, with the original deadline and one award', async t => {
  const connect = await startRoomServer(t);
  const open = () => connect({ live: true });
  const [host, seat, screen] = await Promise.all([open(), open(), open()]);
  const { code, hostToken } = await request(host, 'createRoom');
  const { playerId, playerToken } = await request(seat, 'joinRoom', { code, nickname: 'あおい', avatar: 'k7bb53' });
  assert.ok((await request(screen, 'watchRoom', { code })).ok);
  const questions = [{ id: 'snow', text: '雪の色は？', format: { type: 'text' }, answer: '白', points: 2 }];
  assert.ok((await request(host, 'host:setQuestions', { code, questions })).ok);
  assert.ok((await request(host, 'host:startQuestionAt', { code, index: 0 })).ok);
  await until(() => seat.state?.buzzOpen);
  const { qNumber, questionStartedAt } = seat.state;
  seat.emit('buzz', { qNumber, questionStartedAt });
  await until(() => seat.state.answeringId === playerId && screen.state?.answeringId === playerId);
  const { answerDeadline } = seat.state;
  host.disconnect();
  seat.disconnect();
  await until(() => !screen.state.hostConnected && !screen.state.players[0].connected);

  // An automatic answer remains time-limited even when the host isn't online.
  const returning = await open();
  const back = await request(returning, 'joinRoom', { code, playerToken });
  assert.equal(back.playerId, playerId);
  await until(() => returning.state?.answeringId === playerId);
  assert.equal(returning.state.hostConnected, false);
  assert.equal(returning.state.buzzOpen, false);
  assert.equal(returning.state.answerDeadline, answerDeadline);
  assert.equal(returning.state.answerFormat.type, 'text');
  const submit = () => request(returning, 'submitAnswer', { qNumber, answerDeadline, value: '白' });
  const attempts = await Promise.all([submit(), submit()]);
  assert.deepEqual(attempts, [{ ok: true, correct: true }, { ok: false, error: 'not_answering' }]);
  await until(() => screen.state.questionSettled && returning.state.questionSettled);
  const reattached = await open();
  assert.ok((await request(reattached, 'reattachHost', { code, hostToken })).ok);
  await until(() => reattached.state?.questionSettled && returning.state.hostConnected && screen.state.hostConnected);
  for (const { state } of [returning, screen, reattached]) {
    assert.equal(state.players.length, 1);
    assert.equal(state.players[0].avatar, 'k7bb53');
    assert.equal(state.players[0].score, 2);
    assert.equal(state.lastJudgement.socketId, playerId);
    assert.equal(state.lastJudgement.type, 'correct');
    assert.equal(state.answerDeadline, null);
  }
});
