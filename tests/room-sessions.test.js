'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

// Exercise the same Socket.IO browser client the application serves. Node 18 needs
// the server's existing WebSocket dependency in place of a browser WebSocket.
globalThis.WebSocket ??= require('ws');
const { io } = require(path.resolve(path.dirname(require.resolve('socket.io')), '../client-dist/socket.io.js'));
const root = path.resolve(__dirname, '..');

async function startRoomServer(t) {
  const server = spawn(process.execPath, ['server.js'], {
    cwd: root, env: { ...process.env, PORT: '0' }, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit']
  });
  const clients = [];
  t.after(() => {
    for (const client of clients) client.close();
    server.kill();
  });
  const url = await new Promise((resolve, reject) => {
    let output = '';
    server.once('error', reject);
    server.once('exit', code => reject(new Error('Server exited: ' + code)));
    server.stdout.on('data', data => {
      output += data;
      const match = /http:\/\/localhost:(\d+)/.exec(output);
      if (match) resolve('http://127.0.0.1:' + match[1]);
    });
  });
  return async function connect() {
    const client = io(url, { transports:['websocket'], forceNew:true, reconnection:false });
    clients.push(client);
    client.on('state', state => { client.state = state; });
    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return client;
  };
}

function request(client, event, data = {}) {
  return new Promise((resolve, reject) => {
    client.timeout(4000).emit(event, data, (error, response) => error ? reject(error) : resolve(response));
  });
}

async function until(predicate) {
  for (let i = 0; i < 220; i++) {
    if (predicate()) return;
    await delay(20);
  }
  assert.fail('Timed out waiting for a room state');
}

test('host and contestants resume the same question, scores and queue', { timeout:20000 }, async t => {
  const connect = await startRoomServer(t);
  const originalHost = await connect();
  const { code, hostToken } = await request(originalHost, 'createRoom');
  assert.match(code,/^\d{4}$/);
  const question = { text:'日本の首都は？', answer:'東京', explanation:'都庁は新宿区にある。', points:3 };
  await request(originalHost,'host:setQuestions',{code, questions:[question]});
  const observer = await connect();
  assert.ok((await request(observer,'watchRoom',{code})).ok);
  const first = await connect(), second = await connect();
  const a = await request(first,'joinRoom',{code,nickname:'たろう'});
  const b = await request(second,'joinRoom',{code,nickname:'たろう'});
  assert.notEqual(a.playerId,b.playerId);
  assert.notEqual(a.playerToken,b.playerToken);
  await until(() => observer.state?.players.length === 2);
  assert.equal(observer.state.buzzOpen,false);
  const publicPayload = JSON.stringify(observer.state);
  for (const privateValue of [hostToken,a.playerToken,question.text,question.answer,question.explanation]) {
    assert.ok(!publicPayload.includes(privateValue));
  }
  originalHost.close();
  await until(() => observer.state.hostConnected === false);
  const host = await connect();
  const resumedHost = await request(host,'reattachHost',{code,hostToken});
  assert.equal(resumedHost.questions[0].answer,question.answer);
  await request(host,'host:startQuestionAt',{code,index:0});
  await request(host,'host:setQuestions',{code,questions:[{...question,answer:'変更後'}]});
  const activeHost = await request(host,'reattachHost',{code,hostToken});
  assert.equal(activeHost.questions[0].answer,'変更後');
  assert.equal(activeHost.activeQuestion.answer,question.answer);
  host.emit('host:correct',{code});
  await until(() => observer.state.buzzOpen);
  assert.equal(observer.state.explanation,null);
  first.emit('buzz');
  await until(() => observer.state.answeringId === a.playerId);
  second.emit('buzz');
  await until(() => observer.state.buzzes.length === 2);
  const deadline = observer.state.answerDeadline;
  first.close();
  const returned = await connect();
  const resumed = await request(returned,'joinRoom',{code,nickname:'たろう',playerToken:a.playerToken});
  assert.equal(resumed.playerId,a.playerId);
  await until(() => returned.state?.answeringId === a.playerId);
  assert.equal(returned.state.answerDeadline,deadline);
  host.emit('host:wrong',{code});
  await until(() => observer.state.answeringId === b.playerId);
  assert.equal(observer.state.explanation,null);
  host.emit('host:correct',{code});
  await until(() => observer.state.questionSettled);
  assert.equal(observer.state.buzzOpen,false);
  assert.equal(observer.state.explanation.answer,question.answer);
  assert.equal(observer.state.players.find(p=>p.id === b.playerId).score,3);
  host.emit('host:setShowScore',{code,enabled:false});
  await until(() => observer.state.showScoreToPlayers === false);
  assert.ok(!Object.hasOwn(observer.state.players[0],'score'));
  assert.equal(host.state.players.find(p=>p.id === b.playerId).score,3);
  host.emit('host:showResults',{code});
  const newObserver = await connect();
  await request(newObserver,'watchRoom',{code});
  await until(() => newObserver.state?.results);
  assert.equal(newObserver.state.results[0].id,b.playerId);
  await request(host,'host:replayQuiz',{code});
  await until(() => newObserver.state.qNumber === 0);
  assert.equal(newObserver.state.explanation,null);
  assert.equal(newObserver.state.results,null);
  await request(second,'leaveRoom',{code});
  await until(() => observer.state.players.length === 1);
  assert.ok((await request(host,'host:closeRoom',{code})).ok);
  assert.equal((await request(observer,'checkRoom',{code})).error,'room_not_found');
});

test('80 classroom seats may check and join from one network, and a full room permits resumption', { timeout:20000 }, async t => {
  const connect = await startRoomServer(t);
  const host = await connect();
  const {code} = await request(host,'createRoom');
  const members = await Promise.all(Array.from({length:80}, async (_, i) => {
    const client = await connect();
    assert.ok((await request(client,'checkRoom',{code})).ok);
    const seat = await request(client,'joinRoom',{code,nickname:'参加者'+i});
    assert.ok(seat.ok);
    return { client, seat };
  }));
  assert.equal(new Set(members.map(p=>p.seat.playerId)).size,80);
  const arrival = await connect();
  assert.equal((await request(arrival,'checkRoom',{code})).error,'room_full');
  const {client,seat} = members[0];
  client.close();
  assert.ok((await request(arrival,'checkRoom',{code,playerToken:seat.playerToken})).ok);
  const rejoined = await request(arrival,'joinRoom',{code,nickname:'参加者0',playerToken:seat.playerToken});
  assert.equal(rejoined.playerId,seat.playerId);
});

test('queued items survive a reconnect and only their recipients receive private effects', { timeout:10000 }, async t => {
  const connect = await startRoomServer(t);
  const host = await connect(), owner = await connect(), other = await connect(), display = await connect();
  const { code } = await request(host,'createRoom');
  const a = await request(owner,'joinRoom',{code,nickname:'配布先'});
  const b = await request(other,'joinRoom',{code,nickname:'回答者'});
  await request(display,'watchRoom',{code});
  const question = {text:'春の次の季節は？',answer:'夏'};
  await request(host,'host:setQuestions',{code,questions:[question]});
  await request(host,'host:setItemsConfig',{code,enabled:true,enabledIds:['flip']});
  const item = await request(host,'host:grantItem',{code,mode:'target',itemId:'flip',targetSocketId:a.playerId});
  assert.ok(item.ok);
  const used = new Promise(resolve => owner.once('itemUseResult',resolve));
  owner.emit('useItem',{itemId:'flip'});
  assert.ok((await used).ok);
  owner.close();
  const ownerBack = await connect();
  const inventory = new Promise(resolve => ownerBack.once('itemInventory',resolve));
  await request(ownerBack,'joinRoom',{code,playerToken:a.playerToken});
  assert.equal((await inventory).queued,'flip');
  const privateStart = new Promise(resolve => other.once('questionStart',resolve));
  const publicStart = new Promise(resolve => display.once('questionStart',resolve));
  await request(host,'host:startQuestionAt',{code,index:0});
  assert.equal((await privateStart).itemEffects.flip,true);
  assert.equal((await publicStart).itemEffects,undefined);
  other.close();
  const resumed = await connect();
  const ack = await request(resumed,'joinRoom',{code,playerToken:b.playerToken});
  assert.equal(ack.itemEffects.flip,true);
  assert.ok((await request(host,'host:showExplanation',{code})).ok);
  await until(() => display.state?.explanation?.answer === question.answer);
  assert.equal(display.state.buzzOpen,false);
  host.emit('host:nextQuestion',{code});
  await until(() => display.state.explanation === null && display.state.questionLength === 0);
});
