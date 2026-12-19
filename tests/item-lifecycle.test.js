'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');

async function createGame(t, enabledIds) {
  const connect = await startRoomServer(t);
  const host = await connect();
  const { code } = await request(host, 'createRoom');
  const hostRequest = (event, payload = {}) => request(host, event, { code, ...payload });
  await hostRequest('host:setQuestions', { questions: [{ text: '春の次は？', answer: '夏' }] });
  await hostRequest('host:setItemsConfig', { enabled: true, enabledIds });

  async function join(nickname, playerToken) {
    const client = await connect();
    client.feed = [];
    client.history = [];
    client.on('itemInventory', inv => { client.inventory = inv; });
    client.on('itemFeed', msg => client.feed.push(msg));
    client.on('itemFeedHistory', messages => { client.history = messages; });
    client.on('questionStart', q => { client.question = q; });
    const ack = await request(client, 'joinRoom', { code, nickname, playerToken });
    assert.ok(ack.ok);
    client.seat = ack;
    await until(() => client.inventory);
    return client;
  }
  const grant = (target, itemId) => hostRequest('host:grantItem', {
    mode: 'target', itemId, targetSocketId: target.seat.playerId
  });
  return { host, code, connect, hostRequest, join, grant };
}

function use(client, itemId) {
  const reply = new Promise(resolve => client.once('itemUseResult', resolve));
  client.emit('useItem', { itemId });
  return reply;
}

test('score hiding also covers bonus announcements in the room, in history and after reconnect', async t => {
  const game = await createGame(t, ['jackpot']);
  const player = await game.join('出場者');
  const spectator = await game.connect();
  const floor = [], privateFeed = [];
  spectator.on('itemFeed', message => floor.push(message));
  game.host.on('itemFeed', message => privateFeed.push(message));
  await request(spectator, 'watchRoom', { code: game.code });
  await game.hostRequest('host:setQuestions', { questions: [{ text: '倍になる問題', points: 37 }] });
  const display = enabled => game.host.emit('host:setShowScore', { code: game.code, enabled });
  display(false);
  assert.ok((await game.grant(player, 'jackpot')).ok);
  assert.ok((await use(player, 'jackpot')).ok);
  await game.hostRequest('host:startQuestionAt', { index: 0 });
  await until(() => player.state.buzzOpen);
  player.emit('buzz');
  await until(() => game.host.state.answeringId);
  game.host.emit('host:correct', { code: game.code });
  await until(() => spectator.state.questionSettled && player.state.questionSettled && game.host.state.questionSettled);
  const includesScore = list => list.some(m => /37点|74点/.test(JSON.stringify(m)));
  assert.equal(includesScore(floor), false);
  assert.equal(includesScore(player.feed), false);
  assert.ok(includesScore(privateFeed));
  display(true);
  await until(() => includesScore(player.history));
  display(false);
  await until(() => !includesScore(player.history));
  const back = await game.join('出場者', player.seat.playerToken);
  await until(() => back.history.length >= 3);
  assert.equal(includesScore(back.history), false);
});

test('grant records carry the same item and recipient for live grouping and restored history', async t => {
  const game = await createGame(t, ['shield', 'steal_stealth']);
  const owner = await game.join('アオ');
  const observer = await game.join('ユイ');
  for (const id of ['shield', 'shield', 'steal_stealth']) {
    assert.ok((await game.grant(owner, id)).ok);
  }
  await until(() => owner.feed.length === 3 && observer.feed.length >= 2);
  const { playerId, playerToken } = owner.seat;
  const record = { itemId: 'shield', playerId, nickname: 'アオ', question: 0 };
  assert.deepEqual(observer.feed.map(entry => entry.grant), [record, record]);
  const late = await game.join('あとから参加');
  await until(() => late.history.length);
  assert.deepEqual(late.history.map(entry => entry.grant), [record, record]);
  owner.close();
  const resumed = await game.join('アオ', playerToken);
  await until(() => resumed.history.length === 3);
  assert.deepEqual(resumed.history.map(entry => entry.grant), [
    record, record, { ...record, itemId: 'steal_stealth' }
  ]);
  assert.equal(resumed.history[2].scope, 'private');
});

test('a reservation protects both cards, shields have a separate allowance, and a replay restores allowances', { timeout: 15000 }, async t => {
  const game = await createGame(t, ['flip', 'mirror', 'shield']);
  const first = await game.join('使う人');
  const other = await game.join('受ける人');
  for (const id of ['flip', 'mirror', 'shield', 'shield', 'shield']) {
    assert.ok((await game.grant(first, id)).ok);
  }
  assert.equal((await game.grant(first, 'shield')).error, 'use_limit');
  assert.ok((await use(first, 'flip')).ok);
  assert.equal((await use(first, 'mirror')).error, 'queued_item_exists');
  for (let i = 0; i < 3; i++) assert.ok((await use(first, 'shield')).ok);
  assert.equal((await use(first, 'shield')).error, 'use_limit');

  first.close();
  const resumed = await game.join('使う人', first.seat.playerToken);
  assert.equal(resumed.inventory.queued, 'flip');
  assert.deepEqual(resumed.inventory.held, { mirror: 1 });
  assert.deepEqual(resumed.inventory.uses, { flip: 1, shield: 3 });
  assert.equal(resumed.inventory.shieldStacks, 3);
  await game.hostRequest('host:startQuestionAt', { index: 0 });
  await until(() => other.question);
  assert.equal(other.question.itemEffects.flip, true);
  assert.equal(other.question.itemEffects.mirror, false);
  await until(() => resumed.inventory.queued === null);
  assert.deepEqual(resumed.inventory.held, { mirror: 1 });
  assert.deepEqual(resumed.inventory.uses, { flip: 1, shield: 3 });

  await game.hostRequest('host:replayQuiz');
  await until(() => resumed.inventory.shieldStacks === 0);
  assert.deepEqual(resumed.inventory.uses, {});
  assert.deepEqual(resumed.inventory.held, {});
  assert.ok((await game.grant(resumed, 'shield')).ok);
});

test('grant and use follow the same window through title, reading, open buzz, answer, verdict, and results', { timeout: 15000 }, async t => {
  const game = await createGame(t, ['mirror']);
  const player = await game.join('参加者');
  assert.ok((await game.grant(player, 'mirror')).ok);
  game.host.emit('host:setSpeed', { code: game.code, ms: 100 });

  async function verifyClosed() {
    assert.equal(game.host.state.itemWindowOpen, false);
    assert.equal((await game.grant(player, 'mirror')).error, 'busy');
    assert.equal((await use(player, 'mirror')).error, 'busy');
    assert.equal(player.inventory.held.mirror, 1);
  }
  await game.hostRequest('host:startQuestionAt', { index: 0 });
  await until(() => game.host.state?.qNumber === 1 && !game.host.state.itemWindowOpen);
  await verifyClosed();
  await until(() => game.host.state.revealing);
  await verifyClosed();
  await until(() => !game.host.state.revealing && game.host.state.buzzOpen);
  await verifyClosed();
  player.emit('buzz');
  await until(() => game.host.state.answeringId === player.seat.playerId);
  await verifyClosed();
  game.host.emit('host:correct', { code: game.code });
  await until(() => game.host.state.itemWindowOpen);
  game.host.emit('host:showResults', { code: game.code });
  await until(() => game.host.state.results);
  await verifyClosed();
  game.host.emit('host:hideResults', { code: game.code });
  await until(() => game.host.state.itemWindowOpen);
  assert.ok((await use(player, 'mirror')).ok);
});

test('stealth grant details remain private in live messages, conflicts and history', { timeout: 15000 }, async t => {
  const game = await createGame(t, ['steal_stealth', 'steal_loud']);
  const holder = await game.join('受取人');
  const second = await game.join('もうひとり');
  const leader = await game.join('首位');
  const watcher = await game.connect();
  const spectatorFeed = [];
  const hostFeed = [];
  watcher.on('itemFeed', msg => spectatorFeed.push(msg));
  game.host.on('itemFeed', msg => hostFeed.push(msg));
  await request(watcher, 'watchRoom', { code: game.code });
  game.host.emit('host:adjustScore', { code: game.code, socketId: leader.seat.playerId, delta: 4 });
  await until(() => game.host.state.players.some(p => p.score === 4));
  const mentionsSecret = messages => messages.some(msg => msg.text.includes('こっそり'));
  assert.ok((await game.grant(holder, 'steal_stealth')).ok);
  await until(() => mentionsSecret(hostFeed) && mentionsSecret(holder.feed));
  assert.ok((await use(holder, 'steal_stealth')).ok);
  assert.ok((await game.grant(second, 'steal_loud')).ok);
  assert.equal((await use(second, 'steal_loud')).error, 'blocked_exclusive');
  await until(() => second.feed.some(msg => msg.scope === 'private'));
  assert.ok(!second.feed.some(msg => msg.scope === 'private' && msg.text.includes('受取人')));
  assert.equal(second.inventory.held.steal_loud, 1);
  assert.deepEqual(second.inventory.uses, {});
  assert.ok(!mentionsSecret(second.feed));
  assert.ok(!mentionsSecret(spectatorFeed));
  const newcomer = await game.join('あとから入室');
  await until(() => newcomer.history.length);
  assert.ok(!mentionsSecret(newcomer.history));
  holder.close();
  const returning = await game.join('受取人', holder.seat.playerToken);
  await until(() => mentionsSecret(returning.history));
});

test('random grants draw from the remaining valid player and item pairs', { timeout: 10000 }, async t => {
  const game = await createGame(t, ['bonusQ', 'lucky3']);
  const a = await game.join('甲');
  const b = await game.join('乙');
  assert.ok((await game.grant(a, 'bonusQ')).ok);
  assert.ok((await game.grant(a, 'lucky3')).ok);
  assert.ok((await game.grant(b, 'bonusQ')).ok);
  assert.equal((await game.grant(a, 'bonusQ')).error, 'use_limit');
  const grantAny = () => game.hostRequest('host:grantItem', { mode: 'random', itemId: 'random' });
  const last = await grantAny();
  assert.equal(last.socketId, b.seat.playerId);
  assert.equal(last.itemId, 'lucky3');
  assert.equal((await grantAny()).error, 'no_eligible_grant');
});

test('a score transfer that no longer qualifies restores the card and its allowance', { timeout: 10000 }, async t => {
  const game = await createGame(t, ['swap_leader']);
  const user = await game.join('挑戦者');
  const leader = await game.join('首位');
  const adjust = delta => game.host.emit('host:adjustScore', { code: game.code, socketId: leader.seat.playerId, delta });
  adjust(2);
  await until(() => game.host.state.players.some(p => p.score === 2));
  assert.ok((await game.grant(user, 'swap_leader')).ok);
  assert.ok((await use(user, 'swap_leader')).ok);
  user.close();
  adjust(5);
  await until(() => game.host.state.players.some(p => p.score === 7));
  await game.hostRequest('host:startQuestionAt', { index: 0 });
  const returning = await game.join('挑戦者', user.seat.playerToken);
  await until(() => returning.history.some(msg => msg.scope === 'private' && msg.text.includes('手持ちに戻しました')));
  assert.equal(returning.inventory.queued, null);
  assert.equal(returning.inventory.held.swap_leader, 1);
  assert.deepEqual(returning.inventory.uses, {});
  assert.ok(!leader.feed.some(msg => msg.text.includes('手持ちに戻しました')));
  assert.equal(game.host.state.players.find(p => p.id === leader.seat.playerId).score, 7);
});
