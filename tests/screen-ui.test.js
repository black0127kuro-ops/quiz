'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const QuizRoomSync = require('../public/room-sync');

// Keep the disconnect and acknowledgement independent. In particular, a
// timeout from the previous connection can arrive after the new one opens.
function screen(script) {
  const sockets = [], destinations = [], timers = new Set(), invites = [], renders = [], jumps = [];
  const noop = () => {};
  const socketFactory = options => {
    const socket = Object.assign(new EventEmitter(), {
      connected: false, active: options?.autoConnect !== false, requests: [],
      connect() { this.active = true; return this; },
      ready(id) { this.id = id; this.connected = true; this.emit('connect'); },
      disconnect() { this.connected = this.active = false; this.emit('disconnect', 'io client disconnect'); },
      timeout() { return { emit: (event, data, reply) => this.requests.push({event, data, reply}) }; }
    });
    sockets.push(socket);
    return socket;
  };
  const nodes = new Map();
  const node = id => ({
    id, events: {}, value: '', textContent: '', dataset: {}, firstElementChild: {},
    addEventListener(name, fn) {
      const previous = this.events[name];
      this.events[name] = event => { previous?.(event); return fn(event); };
    },
    append: noop, replaceChildren: noop, focus: noop, select: noop, removeAttribute: noop, setAttribute: noop,
    classList: { add: noop, toggle: noop }, querySelector(selector) { return selector === '.answering' ? null : {}; },
    closest() { return this; }
  });
  function el(id) {
    if (!nodes.has(id)) nodes.set(id, node(id));
    return nodes.get(id);
  }
  const location = new URL('http://localhost/?code=1234');
  location.assign = url => destinations.push(url);
  const window = Object.assign(node('window'), {
    io: socketFactory, QuizRoomSync, QuizAnswerFormats: {}, QuizInvite: { forAudience: code => invites.push(code) },
    QuizAnswerBoard: { mount: () => ({ update: (...args) => renders.push(args) }) },
    scrollTo: (...coords) => jumps.push(coords)
  });
  const document = Object.assign(node('document'), {
    getElementById: el, querySelector: el, createElement: node, body: el('body')
  });
  document.body.dataset.view = 'entry';
  const storage = { getItem: () => null, setItem: noop, removeItem: noop };
  const source = fs.readFileSync(path.resolve(__dirname, '../public', script), 'utf8');
  vm.runInNewContext(source, {
    window, document, location, sessionStorage: storage, localStorage: storage,
    URL, URLSearchParams, DOMException, history: { replaceState: noop },
    clearTimeout: timer => timers.delete(timer), setTimeout: fn => { timers.add(fn); return fn; },
    clearInterval, cancelAnimationFrame: noop, matchMedia: () => ({}),
    bindBuzzerPress: noop, QuizBuzzerArt: { create: noop }, io: socketFactory
  }, { filename: script });
  return { el, lifecycle: window.events, timers, sockets, destinations, invites, renders, jumps };
}

test('navigating away while checking a room cancels the request, including delayed replies after Back', { timeout: 2500 }, async () => {
  const { el, lifecycle, timers, sockets, destinations } = screen('home.js');
  el('nick').value = 'あおい';
  const submit = () => el('join-form').events.submit({ preventDefault() {} });
  const loading = submit();
  const oldTimeout = [...timers][0];
  lifecycle.pagehide();
  await loading;
  assert.equal(timers.size, 0);
  assert.equal(sockets[0].active, false);
  assert.equal(sockets[0].listenerCount('connect'), 0);
  lifecycle.pageshow({ persisted: true });
  const checking = submit();
  oldTimeout();
  sockets[1].ready('second');
  lifecycle.pagehide();
  await checking;
  lifecycle.pageshow({ persisted: true });
  const joining = submit();
  sockets[1].requests[0].reply(null, { ok: true });
  assert.deepEqual(destinations, []);
  sockets[2].ready('third');
  sockets[2].requests[0].reply(null, { ok: true });
  await joining;
  assert.deepEqual(destinations, ['/player?code=1234']);
  assert.equal(el('join-notice').textContent, '');
  assert.equal(sockets.some(socket => socket.connected), false);
});

test('entry stops background reconnects when a room request times out and permits a fresh attempt', { timeout: 2500 }, async () => {
  const { el, timers, sockets, destinations } = screen('home.js');
  el('agree-terms').checked = true;
  const submit = () => el('host-form').events.submit({ preventDefault() {} });
  const waiting = submit();
  [...timers][0]();
  await waiting;
  assert.equal(timers.size, 0);
  assert.equal(sockets[0].active, false);
  assert.equal(sockets[0].listenerCount('connect'), 0);
  assert.equal(el('btn-create').disabled, false);
  assert.match(el('create-notice').textContent, /接続できません/);
  const creating = submit();
  sockets[1].ready('host');
  sockets[1].requests[0].reply(null, { ok: true, hostToken: 'demo', code: '1234' });
  await creating;
  assert.deepEqual(destinations, ['/host?code=1234']);
});

test('projection ignores an earlier timeout, retries a slow rejoin, and restores the lobby without reloading its invitation', () => {
  const { el, sockets: [socket], invites } = screen('audience.js');
  const lobby = { code: '1234', hostConnected: true, players: [], buzzes: [], qNumber: 0 };
  socket.ready('initial');
  const stale = socket.requests[0];
  socket.disconnect();
  socket.ready('return');
  socket.requests[1].reply(null, { ok: true });
  socket.emit('state', lobby, 1);
  stale.reply(new Error('delayed timeout'));
  assert.equal(el('body').dataset.view, 'waiting');
  assert.deepEqual(invites, ['1234']);
  socket.disconnect();
  socket.ready('after-wifi-outage');
  socket.requests[2].reply(new Error('timeout'));
  assert.equal(socket.requests[3].event, 'watchRoom');
  assert.equal(socket.requests[3].data.code, '1234');
  assert.equal(el('watch-form').hidden, true);
  socket.requests[3].reply(null, { ok: true });
  socket.emit('state', lobby, 2);
  assert.equal(el('live-notice').hidden, true);
  assert.deepEqual(invites, ['1234']);
  socket.emit('roomClosed');
  assert.equal(el('watch-form').hidden, false);
  assert.equal(el('broadcast').hidden, true);
  assert.equal(socket.connected, false);
});

test('the projection follows a new question once and skips unrelated board redraws', () => {
  const { el, sockets: [socket], invites, renders, jumps } = screen('audience.js');
  socket.ready('mid-game');
  socket.requests[0].reply(null, { ok: true });
  const format = { type: 'boolean' };
  socket.emit('state', {
    code: '1234', hostConnected: true, players: [], buzzes: [], qNumber: 1,
    questionActive: true, questionStartedAt: 10, answerFormat: format, showScoreToPlayers: true
  }, 1);
  assert.deepEqual(invites, []);
  assert.deepEqual(renders, [[format, 1, null, null]]);
  socket.emit('state:patch', 2, { showScoreToPlayers: false });
  assert.equal(el('scores').hidden, true);
  socket.emit('state:patch', 3, { showScoreToPlayers: true });
  assert.equal(el('scores').hidden, false);
  assert.equal(renders.length, 1);
  const answer = { answer: '○' };
  socket.emit('state:patch', 4, { questionSettled: true, explanation: answer });
  assert.deepEqual(renders[1], [format, 1, null, answer]);
  assert.equal(jumps.length, 0);
  socket.emit('state:patch', 5, { qNumber: 2, questionSettled: false, explanation: null });
  assert.deepEqual(renders[2], [format, 2, null, null]);
  assert.deepEqual(jumps, [[0, 0]]);
});

test('the projection keeps showing questions and corrections without decorative scripts', () => {
  const { el, sockets: [socket] } = screen('audience.js');
  socket.ready('without-art');
  socket.requests[0].reply(null, { ok: true });
  socket.emit('state', {
    code: '1234', hostConnected: true, players: [], buzzes: [], qNumber: 1, teams: [],
    questionActive: true, questionStartedAt: 100, answerFormat: { type: 'oral' }, itemsEnabled: true
  }, 1);
  socket.emit('itemAnimation', { itemId: 'shield', phase: 'use' });
  socket.emit('reaction', { emoji: '👏', nickname: 'テスト', count: 4 });
  socket.emit('reveal', { index: 2, char: '問題' });
  assert.equal(el('question').textContent, '問題');
  socket.emit('state:patch', 2, { questionSettled: true, questionVisible: '問題の全文', explanation: {answer: '夏'} });
  assert.equal(el('question').textContent, '問題の全文');
  assert.equal(el('exp-answer').textContent, '夏');
  assert.equal(el('broadcast').hidden, false);
});
