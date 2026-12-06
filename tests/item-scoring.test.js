'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');
const catalog = require('../public/items-catalog');

async function match(t, initialScores) {
  const connect = await startRoomServer(t);
  const host = await connect();
  const { code } = await request(host, 'createRoom');
  const seats = [];
  for (const [index, score] of initialScores.entries()) {
    const client = await connect();
    const seat = { client, feed: [] };
    client.on('itemInventory', inventory => { seat.inventory = inventory; });
    client.on('itemFeed', message => seat.feed.push(message));
    const nickname = '参加者' + (index + 1);
    const { playerId } = await request(client, 'joinRoom', { code, nickname });
    seat.id = playerId;
    seats.push(seat);
    if (score) await adjust(index, score);
  }
  const enabledIds = catalog.map(item => item.id);
  await request(host, 'host:setItemsConfig', { code, enabled: true, enabledIds });
  const question = { text: '何色ですか？', answer: '赤', points: 2 };
  await request(host, 'host:setQuestions', { code, questions: [question, question] });
  await until(() => host.state?.players.length === initialScores.length);

  function scores() { return seats.map(seat => host.state.players.find(p => p.id === seat.id)?.score); }
  async function adjust(index, delta) {
    await until(() => host.state?.players.some(p => p.id === seats[index].id));
    const expected = scores()[index] + delta;
    host.emit('host:adjustScore', { code, socketId: seats[index].id, delta });
    await until(() => scores()[index] === expected);
  }
  async function grant(index, itemId) {
    const seat = seats[index];
    const response = await request(host, 'host:grantItem', { code, mode: 'target', targetSocketId: seat.id, itemId });
    assert.equal(response.ok, true, JSON.stringify(response));
    await until(() => seat.inventory?.held[itemId] > 0);
  }
  async function use(index, itemId) {
    const { client } = seats[index];
    let response;
    client.once('itemUseResult', value => { response = value; });
    client.emit('useItem', { itemId });
    await until(() => response);
    return response;
  }
  async function start(index = 0) {
    const next = host.state.qNumber + 1;
    const res = await request(host, 'host:startQuestionAt', { code, index, itemsEnabled: true, enabledIds });
    assert.equal(res.ok, true);
    await until(() => host.state.qNumber === next);
  }
  async function settle() {
    assert.equal((await request(host, 'host:showExplanation', { code })).ok, true);
    await until(() => host.state.questionSettled);
  }
  async function win(index) {
    await until(() => host.state.buzzOpen);
    seats[index].client.emit('buzz');
    await until(() => host.state.answeringId === seats[index].id);
    host.emit('host:correct', { code });
    await until(() => host.state.questionSettled);
  }
  return { code, host, seats, scores, adjust, grant, use, start, settle, win };
}

for (const scenario of [
  { item: 'steal_stealth', initial: [10, 6, 4], owner: 2, expected: [9, 6, 5] },
  { item: 'steal_loud', initial: [10, 6, 4], owner: 1, expected: [9, 7, 4] },
  { item: 'snipe', initial: [10, 6, 4], owner: 2, expected: [10, 4, 6] },
  { item: 'swap_leader', initial: [10, 5, 3], owner: 1, expected: [5, 10, 3] },
  { item: 'tax_leader', initial: [8, 3], owner: 1, expected: [7, 4] },
  { item: 'tax_leader', initial: [10, 6, 6], owner: 2, expected: [8, 7, 7] },
  { item: 'tax_leader', initial: [1, 0, -1], owner: 2, expected: [0, 1, -1] }
]) {
  test(scenario.item + ' conserves points at scores ' + scenario.initial.join('/'), async t => {
    const m = await match(t, scenario.initial);
    await m.grant(scenario.owner, scenario.item);
    assert.equal((await m.use(scenario.owner, scenario.item)).ok, true);
    await m.start();
    assert.deepEqual(m.scores(), scenario.expected);
    assert.equal(m.scores().reduce((a, b) => a + b), scenario.initial.reduce((a, b) => a + b));
  });
}

test('tied leaders, a tied target and an ambiguous tax recipient cannot be chosen by entry order', async t => {
  const m = await match(t, [6, 6, 3, 1]);
  for (const [index, item, error] of [
    [1, 'snipe', 'already_first'], [2, 'snipe', 'ambiguous_rank'],
    [2, 'swap_leader', 'ambiguous_rank'], [3, 'steal_stealth', 'ambiguous_rank'],
    [3, 'steal_loud', 'ambiguous_rank'], [2, 'tax_leader', 'ambiguous_rank']
  ]) {
    await m.grant(index, item);
    assert.equal((await m.use(index, item)).error, error);
    assert.equal(m.seats[index].inventory.held[item], 1);
  }
  await m.adjust(0, 4);
  await m.adjust(3, 2);
  assert.equal((await m.use(2, 'tax_leader')).error, 'ambiguous_rank');
  assert.deepEqual(m.scores(), [10, 6, 3, 3]);
});

test('an invalid reservation returns its item and use allowance, including delayed steals', async t => {
  const m = await match(t, [8, 5, 2]);
  for (const [index, item] of [[1, 'swap_leader'], [2, 'steal_loud']]) {
    await m.grant(index, item);
    assert.equal((await m.use(index, item)).ok, true);
  }
  await m.adjust(1, 3); // two leaders before activation
  await m.start();
  assert.deepEqual(m.scores(), [8, 8, 2]);
  for (const [i, item] of [[1, 'swap_leader'], [2, 'steal_loud']]) {
    await until(() => m.seats[i].inventory?.held[item] === 1 && !m.seats[i].inventory.queued);
    assert.ok(m.seats[i].feed.some(e => e.scope === 'private' && e.text.includes('手持ちに戻しました')));
  }
  await m.settle();
  await m.adjust(1, -3);
  assert.equal((await m.use(1, 'swap_leader')).ok, true);
  assert.equal((await m.use(2, 'steal_loud')).ok, true);
  await m.start(1);
  assert.deepEqual(m.scores(), [5, 7, 3]); // swap, then steal from the new leader
});

test('fourth-or-lower eligibility is decided when reserving, including ties and later score changes', async t => {
  const m = await match(t, [0, 0, 0, 0]);
  await m.grant(3, 'underdog2x');
  assert.equal((await m.use(3, 'underdog2x')).error, 'rank_too_high');
  await m.adjust(0, 8); await m.adjust(1, 5); await m.adjust(2, 5);
  assert.equal((await m.use(3, 'underdog2x')).ok, true); // ranks 1,2,2,4
  await m.adjust(3, 9);
  await m.start();
  await m.win(3);
  assert.deepEqual(m.scores(), [8, 5, 5, 13]);
});

test('top-three exclusion requires an online player with competition rank four or lower', async t => {
  const m = await match(t, [1, 1, 1, 1]);
  const exclude = () => request(m.host, 'host:grantItem', { code: m.code, mode: 'exclude_top3', itemId: 'lucky3' });
  assert.equal((await exclude()).ok, false);
  await m.adjust(3, -1);
  assert.equal((await exclude()).socketId, m.seats[3].id);
  m.seats[3].client.close();
  await until(() => m.host.state.players.some(p => p.id === m.seats[3].id && !p.connected));
  assert.equal((await exclude()).ok, false);
});

for (const [item, points] of [['bonusQ', 4], ['lucky3', 5], ['jackpot', 4]]) {
  test(item + ' awards the expected second-question points to its owner', async t => {
    const m = await match(t, [0, 0]);
    await m.start(); await m.settle();
    await m.grant(1, item);
    assert.equal((await m.use(1, item)).ok, true);
    await m.start(1);
    await m.win(1);
    assert.deepEqual(m.scores(), [0, points]);
  });
}
