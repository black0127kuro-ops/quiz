'use strict';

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
  return async function connect({ live = false } = {}) {
    const opts = { transports:['websocket'], forceNew:true, reconnection:false };
    const stream = live ? require('../public/room-sync') : null;
    const client = io(url, stream ? stream.options(opts) : opts);
    clients.push(client);
    const update = state => { client.state = state; };
    if (stream) stream.listen(client, update);
    else client.on('state', update);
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

module.exports = { startRoomServer, request, until };
