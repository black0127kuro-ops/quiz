'use strict';

// Local-only benchmark. Count incoming Engine.IO application messages across
// every seat, the projector and the host. Excludes HTTP, TLS and handshakes.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { startRoomServer, request, until } = require('../tests/room-helper');

async function measure() {
  const count = Number(process.argv[2] || 40);
  assert.ok(Number.isInteger(count) && count >= 5 && count <= 80);
  const live = !process.argv.includes('--legacy');
  const cleanup = [];
  try {
    const connect = await startRoomServer({ after: fn => cleanup.push(fn) });
    const [host, screen, ...seats] = await Promise.all(Array.from({ length: count + 2 }, () => connect({ live })));
    const clients = [host, screen, ...seats];
    const bytes = {};
    let phase = 'lobby';
    for (const client of clients) {
      client.io.engine.on('packet', ({ type, data }) => {
        if (type === 'message') bytes[phase] = (bytes[phase] || 0) + 1 + Buffer.byteLength(data);
      });
    }
    const { code } = await request(host, 'createRoom');
    assert.ok((await request(screen, 'watchRoom', { code })).ok);
    await Promise.all(seats.map(async (seat, i) => {
      const joined = await request(seat, 'joinRoom', { code, nickname: '生徒' + i, avatar: 'k72b53' });
      assert.ok(joined.ok);
    }));
    await until(() => clients.every(c => c.state?.players.length === count));
    await delay(50);
    phase = 'rounds';
    const questions = Array.from({ length: 3 }, (_, i) => ({
      text: '問題' + i + 'です。日本でいちばん高い山の名前は何でしょうか？',
      answer: '富士山', explanation: '標高は約3776メートルです。'
    }));
    assert.ok((await request(host, 'host:setQuestions', { code, questions, compact: true })).ok);
    const responseMs = [];
    for (let index = 0; index < questions.length; index++) {
      assert.ok((await request(host, 'host:startQuestionAt', { code, index })).ok);
      await until(() => clients.every(c => c.state.currentIndex === index && c.state.buzzOpen));
      await delay(340);
      const before = performance.now();
      const first = new Promise(resolve => host.once('answerStart', () => resolve(performance.now() - before)));
      for (const seat of seats) seat.emit('buzz', {
        qNumber: seat.state.qNumber, questionStartedAt: seat.state.questionStartedAt
      });
      await until(() => clients.every(c => c.state.buzzes.length === 5));
      responseMs.push(Math.round(await first * 10) / 10);
      const { answeringId, answerDeadline } = host.state;
      host.emit('host:correct', { code, answeringId, answerDeadline });
      await until(() => clients.every(c => c.state.questionSettled));
      for (const client of clients) {
        assert.equal(client.state.players.reduce((n, p) => n + p.score, 0), index + 1);
        assert.equal(client.state.questionVisible, questions[index].text);
      }
    }
    phase = 'results';
    host.emit('host:showResults', { code });
    await until(() => clients.every(c => c.state.results?.length === count));
    console.log(JSON.stringify({ count, live, bytes, total: Object.values(bytes).reduce((n, v) => n + v, 0), responseMs }));
  } finally {
    for (const close of cleanup) close();
  }
}
measure().catch(error => { console.error(error); process.exitCode = 1; });
