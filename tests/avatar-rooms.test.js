'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');

async function setup(t) {
  const connect = await startRoomServer(t);
  const host = await connect(), screen = await connect();
  const { code } = await request(host, 'createRoom');
  assert.ok((await request(screen, 'watchRoom', { code })).ok);
  async function join(options = {}) {
    const client = await connect();
    client.seat = await request(client, 'joinRoom', { code, nickname: 'アオ', ...options });
    assert.ok(client.seat.ok);
    return client;
  }
  return { connect, host, screen, code, join };
}

const player = (client, id) => client.state?.players.find(p => p.id === id);
const set = (client, avatar) => request(client, 'setAvatar', { avatar });
const invalid = { ok: false, error: 'invalid_avatar' };

test('avatars preserve leading zeros, legacy initials and valid ranges, and reject malformed settings', async t => {
  const { host, screen, code, connect, join } = await setup(t);
  const client = await connect();
  const invalidValues = [
    null, 1234, false, {}, ['0000'], '000', '00000', '０１２３', '0000 ', '0600', '0080', '0008', 'A000',
    123456, ['000000'], '0000000', 'o00000', '0a0000', '00g000', '000c00', '000080', '000006',
    'N9fb75', 'n9FB75', '000０００', '000000\n'
  ];
  for (const avatar of invalidValues) {
    assert.deepEqual(await request(client, 'joinRoom', { code, nickname: 'リク', avatar }), invalid);
  }
  const a = await join({ avatar: '0000' }), b = await join({ avatar: '9577' });
  const c = await join(), d = await join({ avatar: '' });
  assert.deepEqual([a,b,c,d].map(member => member.seat.avatar), ['0000', '9577', '', '']);
  await until(() => [host, screen, a, b, c, d].every(view => view.state?.players.length === 4));
  for (const avatar of [...invalidValues, undefined]) assert.deepEqual(await set(a, avatar), invalid);
  for (const view of [host, screen, a, b, c, d]) {
    assert.equal(player(view, a.seat.playerId).avatar, '0000');
    assert.equal(player(view, b.seat.playerId).avatar, '9577');
    assert.ok(!Object.hasOwn(player(view, c.seat.playerId), 'avatar'));
    assert.ok(!Object.hasOwn(player(view, d.seat.playerId), 'avatar'));
  }
});

test('expanded avatars and unchanged legacy codes can coexist and survive a reconnect', async t => {
  const { host, screen, join } = await setup(t);
  const legacy = await join({ avatar: '9577' });
  const min = await join({ avatar: '000000' });
  const max = await join({ avatar: 'n9fb75' });
  const views = [host, screen, legacy, min, max];
  const codes = ['9577', '000000', 'n9fb75'];
  assert.deepEqual([legacy, min, max].map(client => client.seat.avatar), codes);
  await until(() => views.every(view => view.state?.players.length === 3));
  for (const view of views) assert.deepEqual(view.state.players.map(p => p.avatar), codes);

  const { playerId, playerToken } = legacy.seat;
  for (const avatar of ['a6aa11', 'k8c925', 'n9fb75']) {
    assert.deepEqual(await set(legacy, avatar), { ok: true, avatar });
    await until(() => views.every(view => player(view, playerId)?.avatar === avatar));
  }
  legacy.disconnect();
  await until(() => player(screen, playerId)?.connected === false);
  const back = await join({ playerToken, avatar: '0000' });
  assert.equal(back.seat.avatar, 'n9fb75');
  assert.deepEqual(await set(back, '0000'), { ok: true, avatar: '0000' });
  await until(() => player(screen, playerId).avatar === '0000');
  assert.deepEqual(await set(back, ''), { ok: true, avatar: '' });
  await until(() => !Object.hasOwn(player(host, playerId), 'avatar'));
});

test('only the current seat may change its avatar, including after reconnection and tab replacement', async t => {
  const { host, screen, code, join } = await setup(t);
  const a = await join({ avatar: '1123' }), b = await join({ avatar: '2245' });
  const { playerId, playerToken } = a.seat;
  const forbidden = { ok: false, error: 'not_player' };
  assert.deepEqual(await set(host, '1247'), forbidden);
  assert.deepEqual(await set(screen, '1247'), forbidden);
  host.emit('host:setShowScore', { code, enabled: false });
  assert.deepEqual(await request(a, 'setAvatar', { avatar: '0576', playerId: b.seat.playerId }),
    { ok: true, avatar: '0576' });
  await until(() => [host, screen, a, b].every(view => player(view, playerId)?.avatar === '0576'));
  assert.equal(player(screen, b.seat.playerId).avatar, '2245');
  assert.ok(!Object.hasOwn(player(screen, playerId), 'score'));
  assert.ok(!JSON.stringify(screen.state).includes(playerToken));
  a.disconnect();
  await until(() => !player(screen, playerId).connected);
  assert.equal(player(screen, playerId).avatar, '0576');
  const back = await join({ playerToken, avatar: '1111' });
  assert.equal(back.seat.playerId, playerId);
  assert.equal(back.seat.avatar, '0576');
  const replacement = await join({ playerToken });
  assert.equal(replacement.seat.avatar, '0576');
  assert.deepEqual(await set(back, '1134'), forbidden);
  assert.deepEqual(await set(replacement, ''), { ok: true, avatar: '' });
  await until(() => [host, screen, b, replacement].every(view => !player(view, playerId)?.avatar));
  assert.equal(screen.state.players.length, 2);
  assert.equal((await join({ playerToken, avatar: '9577' })).seat.avatar, '');
});

test('an avatar change preserves a live turn, updates individual results and survives replay in a team', async t => {
  const { host, screen, code, join, connect } = await setup(t);
  const a = await join({ avatar: '2143' });
  const id = a.seat.playerId;
  const send = (event, args = {}) => request(host, 'host:' + event, { code, ...args });
  await send('setQuestions', { questions: [{ text: '問題', answer: '正解', points: 4 }] });
  await send('startQuestionAt', { index: 0 });
  await until(() => a.state?.buzzOpen);
  a.emit('buzz');
  await until(() => screen.state?.answeringId === id);
  const { answeringId, answerDeadline } = screen.state;
  assert.ok((await set(a, 'n9fb75')).ok);
  await until(() => player(screen, id).avatar === 'n9fb75');
  assert.equal(screen.state.answerDeadline, answerDeadline);
  host.emit('host:correct', { code, answeringId, answerDeadline });
  await until(() => player(screen, id).score === 4);
  const published = new Promise(resolve => screen.once('showResults', resolve));
  host.emit('host:showResults', { code });
  assert.deepEqual((await published).players, [{ id, nickname: 'アオ', score: 4, avatar: 'n9fb75' }]);
  assert.ok((await set(a, '')).ok);
  await until(() => screen.state.results && !Object.hasOwn(screen.state.results[0], 'avatar'));
  assert.ok((await set(a, '09cb75')).ok);
  await until(() => host.state.results[0].avatar === '09cb75');
  const late = await connect();
  await request(late, 'watchRoom', { code });
  await until(() => late.state?.results?.[0]?.avatar === '09cb75');
  assert.equal(late.state.results[0].score, 4);
  await send('replayQuiz');
  await send('setTeams', { names: ['赤', '青'], rule: 'relay' });
  await send('movePlayer', { playerId: id, teamId: 't2' });
  await until(() => player(screen, id).teamId === 't2');
  assert.equal(player(screen, id).avatar, '09cb75');
  assert.equal(player(screen, id).score, 0);
  assert.equal(screen.state.teams[1].representativeId, id);
  assert.ok((await set(a, '7167')).ok);
  await until(() => [host, screen, late, a].every(view => player(view, id).avatar === '7167'));
  host.emit('host:showResults', { code });
  await until(() => screen.state.results);
  assert.deepEqual(screen.state.results, [{ id: 't2', nickname: '青', score: 0 }]);
});

test('avatar changes are limited by stable seat while other classmates can update normally', async t => {
  const { host, screen, join } = await setup(t);
  const a = await join(), b = await join();
  const values = Array.from({ length: 10 }, (_, i) => i + '000');
  const replies = await Promise.all(values.map(value => set(a, value)));
  assert.deepEqual(replies.map(reply => reply.avatar), values);
  const limited = { ok: false, error: 'rate_limited' };
  assert.deepEqual(await set(a, '0577'), limited);
  assert.deepEqual(await set(a, '9000'), { ok: true, avatar: '9000' });
  const back = await join({ playerToken: a.seat.playerToken });
  assert.deepEqual(await set(back, '0577'), limited);
  assert.deepEqual(await set(b, '0577'), { ok: true, avatar: '0577' });
  await until(() => [host, screen, b, back].every(view =>
    player(view, a.seat.playerId)?.avatar === '9000' && player(view, b.seat.playerId)?.avatar === '0577'));
});
