'use strict';

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');
const { createGameServer } = require('../src/server');

let server;
let wss;
let sockets;
const messages = new WeakMap();
const waiters = new WeakMap();

function connect(port) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  sockets.push(socket);
  messages.set(socket, []);
  waiters.set(socket, []);
  socket.on('message', raw => {
    const message = JSON.parse(raw.toString());
    const pending = waiters.get(socket);
    const index = pending.findIndex(waiter => waiter.type === message.type);
    if (index >= 0) pending.splice(index, 1)[0].resolve(message);
    else messages.get(socket).push(message);
  });
  return new Promise((resolve, reject) => {
    socket.once('open', () => resolve(socket));
    socket.once('error', reject);
  });
}

function nextMessage(socket, type) {
  const queue = messages.get(socket);
  const index = queue.findIndex(message => message.type === type);
  if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      const pending = waiters.get(socket);
      const index = pending.findIndex(waiter => waiter.resolve === wrappedResolve);
      if (index >= 0) pending.splice(index, 1);
      reject(new Error(`Timed out waiting for ${type}`));
    }, 2000);
    const wrappedResolve = message => {
      clearTimeout(timeout);
      resolve(message);
    };
    waiters.get(socket).push({ type, resolve: wrappedResolve });
  });
}

async function send(socket, message, responseType) {
  const response = nextMessage(socket, responseType);
  socket.send(JSON.stringify(message));
  return response;
}

before(async () => {
  ({ server, wss } = await createGameServer({ host: '127.0.0.1', port: 0 }));
});

after(async () => {
  for (const socket of sockets) socket.terminate();
  await new Promise(resolve => server.close(resolve));
});

test('rooms gate match start and relay sanitized player state and hits', async () => {
  sockets = [];
  const port = server.address().port;
  const host = await connect(port);
  const created = await send(host, { type: 'create', name: 'HOST', mode: 'tdm' }, 'created');
  assert.equal(created.room.mode, 'tdm');
  assert.equal(created.room.players[0].team, 'force');

  const guest = await connect(port);
  const joined = await send(guest, { type: 'join', code: created.code, name: 'GUEST' }, 'joined');
  assert.equal(joined.room.players.length, 2);
  assert.equal(joined.room.players[1].team, 'rebel');

  const notReady = await send(host, { type: 'start', mode: 'tdm' }, 'error');
  assert.match(notReady.message, /siap/i);
  await send(guest, { type: 'ready', ready: true }, 'room');
  const started = await send(host, { type: 'start', mode: 'tdm' }, 'start');
  assert.equal(started.mode, 'tdm');

  const stateReceived = nextMessage(host, 'player-state');
  guest.send(JSON.stringify({
    type: 'state',
    state: { x: 500, y: 1.7, z: -3, vx: 4, vy: 0, vz: 0, yaw: 0, pitch: 0, wp: 1 }
  }));
  const state = await stateReceived;
  assert.equal(state.id, joined.id);
  assert.equal(state.state.x, 100);

  const hitReceived = nextMessage(host, 'hit');
  guest.send(JSON.stringify({ type: 'hit', target: created.id, damage: 35, head: true }));
  const hit = await hitReceived;
  assert.equal(hit.id, joined.id);
  assert.equal(hit.target, created.id);
  assert.equal(hit.damage, 35);

  const deathReceived = nextMessage(guest, 'game-event');
  host.send(JSON.stringify({
    type: 'game-event',
    event: 'death',
    data: { killer: joined.id, head: true }
  }));
  const death = await deathReceived;
  assert.equal(death.id, created.id);
  assert.equal(death.data.killer, joined.id);
});

test('health endpoint responds for hosting checks', async () => {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/healthz`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});
