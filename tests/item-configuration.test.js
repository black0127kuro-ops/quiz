'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');

test('clearing the selection persists across host reconnect and the first question', async t => {
  const connect = await startRoomServer(t);
  const host = await connect();
  const { code, hostToken } = await request(host, 'createRoom');
  const guest = await connect();
  await request(guest, 'joinRoom', { code, nickname: '参加者' });
  await request(host, 'host:setItemsConfig', { code, enabled: true, enabledIds: ['shield'] });
  await request(host, 'host:setItemsConfig', { code, enabled: true, enabledIds: [] });
  host.close();

  const returningHost = await connect();
  let config;
  returningHost.on('itemHostState', state => { config = state; });
  await request(returningHost, 'reattachHost', { code, hostToken });
  await until(() => config?.enabled);
  assert.deepEqual(config.enabledIds, []);
  const grant = await request(returningHost, 'host:grantItem', { code, mode: 'random', itemId: 'random' });
  assert.equal(grant.ok, false);
  await request(returningHost, 'host:setQuestions', { code, questions: [{ text: '第1問', answer: 'A' }] });
  await request(returningHost, 'host:startQuestionAt', { code, index: 0, itemsEnabled: true, enabledIds: [] });
  await until(() => config.configLocked);
  assert.deepEqual(config.enabledIds, []);
});

test('disabling a type returns its reservation and any active shields before play', async t => {
  const connect = await startRoomServer(t);
  const host = await connect(), player = await connect(), other = await connect();
  const { code } = await request(host, 'createRoom');
  let inventory;
  player.on('itemInventory', value => { inventory = value; });
  const { playerId } = await request(player, 'joinRoom', { code, nickname: '参加者' });
  await request(other, 'joinRoom', { code, nickname: '相手' });
  const configure = enabledIds => request(host, 'host:setItemsConfig', { code, enabled: true, enabledIds });
  await configure(['flip', 'shield']);
  for (const itemId of ['flip', 'shield']) {
    const grant = await request(host, 'host:grantItem', { code, mode: 'target', itemId, targetSocketId: playerId });
    assert.ok(grant.ok);
    const used = new Promise(resolve => player.once('itemUseResult', resolve));
    player.emit('useItem', { itemId });
    assert.ok((await used).ok);
  }
  await until(() => inventory?.queued === 'flip' && inventory.shieldStacks === 1);
  await configure([]);
  await until(() => inventory?.held.flip === 1 && inventory?.held.shield === 1);
  assert.equal(inventory.queued, null);
  assert.equal(inventory.shieldStacks, 0);
  assert.equal(inventory.uses.flip || 0, 0);
  assert.equal(inventory.uses.shield || 0, 0);
  await request(host, 'host:setQuestions', { code, questions: [{ text: '第1問', answer: 'A' }] });
  const nextQuestion = new Promise(resolve => other.once('questionStart', resolve));
  await request(host, 'host:startQuestionAt', { code, index: 0 });
  assert.equal((await nextQuestion).itemEffects.flip, false);
});
