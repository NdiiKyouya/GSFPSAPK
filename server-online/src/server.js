'use strict';

const { randomBytes } = require('node:crypto');
const http = require('node:http');
const { WebSocket, WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 8787;
const MAX_PLAYERS = 8;
const MAX_ROOMS = 100;
const MAX_MESSAGE_BYTES = 16 * 1024;
const ALLOWED_MODES = new Set(['ffa', 'tdm']);
const ALLOWED_EVENTS = new Set(['death', 'respawn']);

function cleanText(value, fallback, maxLength) {
  if (typeof value !== 'string') return fallback;
  const result = value.replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength);
  return result || fallback;
}

function createGameServer({ host = '0.0.0.0', port = PORT } = {}) {
  const rooms = new Map();
  const peers = new Map();
  const server = http.createServer((request, response) => {
    if (request.url === '/healthz') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    response.writeHead(404);
    response.end('Not found');
  });
  const wss = new WebSocketServer({
    server,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false
  });

  const packet = type => ({ type });
  const send = (socket, message) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const fail = (socket, message) => send(socket, {
    type: 'error',
    code: 'request_failed',
    message
  });
  const roomView = room => ({
    code: room.code,
    mode: room.mode,
    team: 'vs',
    started: room.started,
    players: [...room.players.values()].map(({ id, name, callsign, host, ready, team }) => ({
      id, name, callsign, host, ready, team
    }))
  });
  const broadcast = (room, message, except = null) => {
    for (const player of room.players.values()) {
      if (player.socket !== except) send(player.socket, message);
    }
  };
  const updateRoom = room => broadcast(room, { type: 'room', room: roomView(room) });

  function detach(socket, removePeer = false) {
    const peer = peers.get(socket);
    if (removePeer) peers.delete(socket);
    if (!peer?.roomCode) return;

    const room = rooms.get(peer.roomCode);
    const playerId = peer.id;
    peer.roomCode = '';
    peer.id = '';
    if (!room) return;
    room.players.delete(playerId);
    broadcast(room, { type: 'player-left', id: playerId });
    if (room.players.size === 0) {
      rooms.delete(room.code);
      return;
    }
    if (room.hostId === playerId) {
      const newHost = room.players.values().next().value;
      newHost.host = true;
      newHost.ready = true;
      room.hostId = newHost.id;
      broadcast(room, { type: 'host-changed', id: newHost.id });
    }
    updateRoom(room);
  }

  function makePlayer(socket, message, isHost, team) {
    const id = randomBytes(5).toString('hex').toUpperCase();
    return {
      id,
      name: cleanText(message.name, isHost ? 'GARUDA' : 'PEMAIN', 16),
      callsign: cleanText(message.callsign, isHost ? 'PHOENIX' : 'PLAYER', 12),
      host: isHost,
      ready: isHost,
      team,
      socket
    };
  }

  function createRoom(socket, message, peer) {
    if (rooms.size >= MAX_ROOMS) {
      fail(socket, 'Server penuh. Coba lagi nanti.');
      return;
    }
    if (peer.roomCode) detach(socket);

    let code;
    do {
      code = `GS-${randomBytes(4).toString('hex').toUpperCase()}`;
    } while (rooms.has(code));

    const room = {
      code,
      mode: ALLOWED_MODES.has(message.mode) ? message.mode : 'ffa',
      hostId: '',
      started: false,
      players: new Map()
    };
    const player = makePlayer(socket, message, true, 'force');
    room.hostId = player.id;
    room.players.set(player.id, player);
    rooms.set(code, room);
    peer.roomCode = code;
    peer.id = player.id;
    send(socket, { type: 'created', id: player.id, code, room: roomView(room) });
    updateRoom(room);
  }

  function joinRoom(socket, message, peer) {
    if (peer.roomCode) detach(socket);
    const code = cleanText(message.code, '', 16).toUpperCase();
    const room = rooms.get(code);
    if (!room) return fail(socket, 'Room tidak ditemukan. Periksa alamat server dan kode room.');
    if (room.started) return fail(socket, 'Pertandingan sudah dimulai.');
    if (room.players.size >= MAX_PLAYERS) return fail(socket, 'Room penuh (maksimal 8 pemain).');

    const teams = [...room.players.values()].reduce((counts, player) => {
      counts[player.team] += 1;
      return counts;
    }, { force: 0, rebel: 0 });
    const player = makePlayer(socket, message, false, teams.force <= teams.rebel ? 'force' : 'rebel');
    room.players.set(player.id, player);
    peer.roomCode = room.code;
    peer.id = player.id;
    send(socket, { type: 'joined', id: player.id, code: room.code, room: roomView(room) });
    updateRoom(room);
  }

  function sanitizeState(state) {
    const finite = (value, min, max, fallback = 0) =>
      Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
    return {
      x: finite(state.x, -100, 100), y: finite(state.y, 0, 60), z: finite(state.z, -100, 100),
      vx: finite(state.vx, -80, 80), vy: finite(state.vy, -80, 80), vz: finite(state.vz, -80, 80),
      h: finite(state.h, 0.5, 2, 1.7), yaw: finite(state.yaw, -20, 20), pitch: finite(state.pitch, -1.5, 1.5),
      hp: finite(state.hp, 0, 200, 100), dead: Boolean(state.dead),
      wp: Math.trunc(finite(state.wp, 0, 4)), gear: ['main', 'knife', 'grenade'].includes(state.gear) ? state.gear : 'main',
      ads: finite(state.ads, 0, 1)
    };
  }

  function handleRoomMessage(socket, message, peer) {
    if (message.type === 'ping') {
      send(socket, packet('pong'));
      return;
    }
    if (message.type === 'create') return createRoom(socket, message, peer);
    if (message.type === 'join') return joinRoom(socket, message, peer);
    if (!peer.roomCode) return fail(socket, 'Buat atau gabung room terlebih dahulu.');

    const room = rooms.get(peer.roomCode);
    const player = room?.players.get(peer.id);
    if (!room || !player) return fail(socket, 'Room sudah tidak tersedia.');
    if (message.type === 'leave') return detach(socket);
    if (message.type === 'profile' && !room.started) {
      player.name = cleanText(message.name, player.name, 16);
      player.callsign = cleanText(message.callsign, player.callsign, 12);
      updateRoom(room);
      return;
    }
    if (message.type === 'ready' && !player.host && !room.started) {
      player.ready = Boolean(message.ready);
      updateRoom(room);
      return;
    }
    if ((message.type === 'mode' || message.type === 'start') && player.host && !room.started) {
      room.mode = ALLOWED_MODES.has(message.mode) ? message.mode : 'ffa';
      if (message.type === 'start') {
        if (room.players.size < 2) return fail(socket, 'Minimal dua pemain diperlukan untuk memulai match.');
        if ([...room.players.values()].some(member => !member.host && !member.ready)) {
          return fail(socket, 'Semua pemain harus siap sebelum match dimulai.');
        }
        room.started = true;
        broadcast(room, { type: 'start', mode: room.mode, team: 'vs' });
      } else {
        broadcast(room, { type: 'mode', mode: room.mode, team: 'vs' });
      }
      updateRoom(room);
      return;
    }
    if (!room.started) return fail(socket, 'Tunggu host memulai pertandingan.');

    if (message.type === 'state') {
      const state = sanitizeState(message.state);
      if (state) broadcast(room, { type: 'player-state', id: player.id, state }, socket);
      return;
    }
    if (message.type === 'shot') {
      const shot = message.shot;
      const validVector = value => Array.isArray(value) && value.length === 3 &&
        value.every(component => Number.isFinite(component) && Math.abs(component) <= 1000);
      if (shot && validVector(shot.from) && validVector(shot.to)) {
        broadcast(room, { type: 'shot', id: player.id, shot: { from: shot.from, to: shot.to } }, socket);
      }
      return;
    }
    if (message.type === 'hit') {
      const target = room.players.get(message.target);
      const damage = Number(message.damage);
      if (!target || target.id === player.id || !Number.isFinite(damage)) return;
      broadcast(room, {
        type: 'hit',
        id: player.id,
        target: target.id,
        damage: Math.max(0, Math.min(200, damage)),
        head: Boolean(message.head)
      });
      return;
    }
    if (message.type === 'game-event' && ALLOWED_EVENTS.has(message.event)) {
      const data = message.event === 'death' ? {
        killer: room.players.has(message.data?.killer) && message.data.killer !== player.id ? message.data.killer : '',
        head: Boolean(message.data?.head)
      } : {};
      broadcast(room, { type: 'game-event', id: player.id, event: message.event, data });
    }
  }

  wss.on('connection', socket => {
    const peer = { roomCode: '', id: '', windowStart: Date.now(), messages: 0 };
    peers.set(socket, peer);
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('message', raw => {
      if (raw.length > MAX_MESSAGE_BYTES) return socket.close(1009, 'Message too large');
      const now = Date.now();
      if (now - peer.windowStart >= 10_000) {
        peer.windowStart = now;
        peer.messages = 0;
      }
      if (++peer.messages > 500) return socket.close(1008, 'Rate limit exceeded');
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        fail(socket, 'Format pesan tidak valid.');
        return;
      }
      if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.type !== 'string') {
        fail(socket, 'Format pesan tidak valid.');
        return;
      }
      try {
        handleRoomMessage(socket, message, peer);
      } catch (error) {
        console.error('Room message failed:', error);
        fail(socket, 'Pesan tidak dapat diproses.');
      }
    });
    socket.on('close', () => detach(socket, true));
    socket.on('error', error => console.error('WebSocket client error:', error.message));
  });

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30_000);
  heartbeat.unref();

  server.on('close', () => {
    clearInterval(heartbeat);
    for (const socket of wss.clients) socket.terminate();
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve({ server, wss, rooms });
    });
  });
}

if (require.main === module) {
  createGameServer().then(({ server }) => {
    console.log(`Garuda Strike online server listening on ${server.address().address}:${server.address().port}`);
  }).catch(error => {
    console.error('Could not start online server:', error);
    process.exitCode = 1;
  });
}

module.exports = { createGameServer };
