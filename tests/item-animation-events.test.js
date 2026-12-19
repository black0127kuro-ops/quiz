'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');
const catalog = require('../public/items-catalog');

async function game(t, names) {
  const connect = await startRoomServer(t);
  function listen(client) {
    client.animations = [];
    client.on('itemAnimation', event => client.animations.push(event));
    return client;
  }
  const host = listen(await connect());
  const { code } = await request(host, 'createRoom');
  const organizer = (event, data = {}) => request(host, event, { code, ...data });
  const watcher = listen(await connect());
  await request(watcher, 'watchRoom', { code });
  async function join(nickname, playerToken) {
    const client = listen(await connect());
    client.seat = await request(client, 'joinRoom', { code, nickname, playerToken });
    assert.ok(client.seat.ok);
    return client;
  }
  const seats = [];
  for (const name of names) seats.push(await join(name));
  const clients = [host, watcher, ...seats];
  const enabledIds = catalog.map(item => item.id);
  await organizer('host:setQuestions', { questions: [{ text: '雪の色は？', answer: '白', points: 2 }] });
  await organizer('host:setItemsConfig', { enabled: true, enabledIds });
  async function reserve(player, itemId) {
    const grant = await organizer('host:grantItem', { mode: 'target', targetSocketId: player.seat.playerId, itemId });
    assert.ok(grant.ok);
    const reply = new Promise(resolve => player.once('itemUseResult', resolve));
    player.emit('useItem', { itemId });
    return reply;
  }
  async function start() {
    const next = (host.state?.qNumber || 0) + 1;
    assert.ok((await organizer('host:startQuestionAt', { index: 0, itemsEnabled: true, enabledIds })).ok);
    await until(() => clients.every(c => !c.connected || c.state?.qNumber === next));
  }
  async function adjust(player, delta) {
    const score = () => host.state.players.find(p => p.id === player.seat.playerId).score;
    const expected = score() + delta;
    host.emit('host:adjustScore', { code, socketId: player.seat.playerId, delta });
    await until(() => score() === expected);
  }
  const settle = () => organizer('host:showExplanation');
  return { host, watcher, code, seats, clients, reserve, start, adjust, join, settle };
}

function animation(itemId, actor, phase = 'activate') {
  return { itemId, phase, actorId: actor.seat.playerId, actorName: actor.seat.nickname };
}

test('harm goes only to affected players, its owner and observers, and is not replayed to returning players', async t => {
  const m = await game(t, ['使用者', '盾の人', '対象者']);
  const [actor, protectedPlayer, victim] = m.seats;
  assert.ok((await m.reserve(protectedPlayer, 'shield')).ok);
  assert.ok((await m.reserve(actor, 'mirror')).ok);
  for (const client of m.clients) assert.deepEqual(client.animations, []);
  await m.start();
  const block = animation('shield', protectedPlayer, 'block');
  const hit = animation('mirror', actor);
  for (const client of [actor, victim, m.host, m.watcher]) assert.deepEqual(client.animations, [block, hit]);
  assert.deepEqual(protectedPlayer.animations, [block]);
  victim.close();
  const back = await m.join('別の入力名', victim.seat.playerToken);
  await until(() => back.state?.qNumber === 1);
  assert.equal(back.seat.itemEffects.mirror, true);
  assert.deepEqual(back.animations, []);
  await m.settle();
  assert.ok((await m.reserve(protectedPlayer, 'shield')).ok);
  assert.ok((await m.reserve(back, 'shield')).ok);
  assert.ok((await m.reserve(actor, 'mirror')).ok);
  await m.start();
  await until(() => back.state.qNumber === 2);
  assert.deepEqual(m.watcher.animations, [block, hit, block, animation('shield', back, 'block')]);
  assert.deepEqual(back.animations, [block, animation('shield', back, 'block')]);
});

test('multiple harms publish once per effective use, including non-stacking copies', async t => {
  const m = await game(t, ['一人目', '二人目', '三人目']);
  const [one, two, other] = m.seats;
  const expected = [];
  for (const itemId of ['delay5', 'flip', 'flash', 'slow2x', 'timestop', 'mirror']) {
    assert.ok((await m.reserve(one, itemId)).ok);
    assert.ok((await m.reserve(two, itemId)).ok);
    await m.start();
    expected.push(animation(itemId, one), animation(itemId, two));
    for (const client of [one, two, m.host, m.watcher]) assert.deepEqual(client.animations, expected);
    assert.deepEqual(other.animations, expected.filter(e => e.actorId === one.seat.playerId));
    await m.settle();
  }
});

test('successful transfers have explicit audiences and exact payloads while refused and refunded uses emit nothing', async t => {
  const m = await game(t, ['首位', '使用者']);
  const [leader, actor] = m.seats;
  assert.equal((await m.reserve(actor, 'steal_loud')).error, 'already_first');
  await m.adjust(leader, 4);
  const publicEvents = [];
  const privateEvents = [];
  for (const itemId of ['steal_stealth', 'snipe', 'tax_leader', 'swap_leader']) {
    if (itemId !== 'steal_stealth') {
      const scores = m.host.state.players.map(p => p.score);
      await m.adjust(leader, 4 - (scores[0] - scores[1]));
    }
    assert.ok((await m.reserve(actor, itemId)).ok);
    await m.start();
    const event = animation(itemId, actor);
    if (itemId !== 'steal_stealth') {
      event.targetId = leader.seat.playerId;
      if (itemId === 'tax_leader') event.amount = 1;
      publicEvents.push(event);
    }
    privateEvents.push(event);
    assert.deepEqual(actor.animations, privateEvents);
    for (const other of [m.host, m.watcher, leader]) assert.deepEqual(other.animations, publicEvents);
    await m.settle();
  }
  await m.adjust(leader, 8);
  const reply = new Promise(resolve => actor.once('itemUseResult', resolve));
  actor.emit('useItem', { itemId: 'steal_loud' }); // The initially rejected card is still held.
  assert.ok((await reply).ok);
  await m.adjust(leader, -8);
  await m.start();
  assert.deepEqual(actor.animations, privateEvents);
  for (const other of [m.host, m.watcher, leader]) assert.deepEqual(other.animations, publicEvents);
  await m.settle();
  await m.adjust(leader, 8);
  const retry = new Promise(resolve => actor.once('itemUseResult', resolve));
  actor.emit('useItem', { itemId: 'steal_loud' });
  assert.ok((await retry).ok);
  await m.start();
  const steal = { ...animation('steal_loud', actor), targetId: leader.seat.playerId };
  assert.deepEqual(actor.animations, [...privateEvents, steal]);
  for (const other of [m.host, m.watcher, leader]) assert.deepEqual(other.animations, [...publicEvents, steal]);
});

test('a bonus animation follows its owner’s winning answer only, without disclosing score fields', async t => {
  const m = await game(t, ['甲', '乙', '丙', '丁']);
  const actor = m.seats[3];
  for (const other of m.seats.slice(0, 3)) await m.adjust(other, 10);
  const expected = [];
  for (const itemId of ['underdog2x', 'bonusQ', 'lucky3', 'jackpot']) {
    assert.ok((await m.reserve(actor, itemId)).ok);
    await m.start();
    for (const client of m.clients) assert.deepEqual(client.animations, expected);
    await until(() => actor.state.buzzOpen);
    actor.emit('buzz');
    await until(() => m.host.state.answeringId === actor.seat.playerId);
    const { answeringId, answerDeadline } = m.host.state;
    m.host.emit('host:correct', { code: m.code, answeringId, answerDeadline });
    m.host.emit('host:correct', { code: m.code, answeringId, answerDeadline });
    await until(() => m.clients.every(c => c.state.questionSettled));
    expected.push(animation(itemId, actor));
    for (const client of m.clients) assert.deepEqual(client.animations, expected);
  }
  assert.ok((await m.reserve(m.seats[0], 'jackpot')).ok);
  await m.start();
  await m.settle();
  for (const client of m.clients) assert.deepEqual(client.animations, expected);
});
