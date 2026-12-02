import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { randomInt, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createRun, tickRun, perform, viewRun, ROLES, NAMES } from './route.js';

const root = dirname(fileURLToPath(import.meta.url));
const pub = resolve(root, 'public');
const vendor = new Map(['three.module.js', 'three.core.js'].map(name => [`/vendor/${name}`, resolve(root, 'node_modules/three/build', name)]));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const duration = 200;
const resumeWindow = 60;
const poseBounds = {
  'driver-front': [0.81, -8.68, -7.38], 'driver-rear': [0.81, 7.38, 8.68],
  'conductor-front': [0.488, -6.85, -0.38], 'conductor-rear': [0.488, 0.38, 6.85],
};
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function playerPose(role, { x, z, yaw }) {
  if (![x, z, yaw].every(Number.isFinite)) return null;
  const [side, front, rear] = poseBounds[role];
  return { x: clamp(x, -side, side), z: clamp(z, front, rear), yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) };
}

async function staticFiles(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (pathname === '/') pathname = '/index.html';
  const file = vendor.get(pathname) || resolve(pub, `.${pathname}`);
  const type = types[extname(file)];
  if (!type || (!vendor.has(pathname) && !file.startsWith(pub + sep))) { res.writeHead(404).end(); return; }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch { res.writeHead(404).end(); }
}

export function createGameServer({ now: clock = () => performance.now() / 1000 } = {}) {
  const server = createServer(staticFiles);
  const ws = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const rooms = new Map();
  const send = (client, data) => {
    if (client.socket.readyState === WebSocket.OPEN && client.socket.bufferedAmount < 256 * 1024) client.socket.send(JSON.stringify(data));
  };
  const notify = (room, text) => {
    room.notices.push(text);
    if (room.notices.length > 6) room.notices.shift();
  };
  const broadcast = (room) => {
    const { run, code, solo, host } = room;
    const status = run.phase === 'lobby' ? 'lobby' : run.ending ? 'ending' : 'playing';
    const crew = [...room.players.values()].map(({ id, role, pose }) => ({ id, role, pose }));
    for (const member of room.players.values()) send(member, {
      type: 'state', state: { status, code, solo, host, crew, notices: room.notices, ...viewRun(run, member.role, clock()) },
    });
  };
  const detach = (client, disconnected = false) => {
    const room = client.room;
    if (!room) return;
    client.room = null;
    room.players.delete(client.id);
    if (disconnected) room.returning.set(client.resume, { id: client.id, role: client.role, until: clock() + resumeWindow });
    if (!room.players.size && !room.returning.size) { rooms.delete(room.code); return; }
    if (room.host === client.id) room.host = room.players.keys().next().value ?? null;
    notify(room, `Пост освобождён: ${NAMES[client.role].toLowerCase()}.`);
    broadcast(room);
  };
  const attach = (client, room, role) => {
    detach(client);
    client.room = room;
    client.role = role;
    client.pose = null;
    room.players.set(client.id, client);
    room.host ??= client.id;
    send(client, { type: 'joined', id: client.id, code: room.code, solo: room.solo, resume: client.resume });
    broadcast(room);
  };
  const freePost = (room, preferred) => {
    const occupied = new Set([...room.players.values()].map(member => member.role));
    return preferred && !occupied.has(preferred) ? preferred : ROLES.find(role => !occupied.has(role));
  };
  const codeFor = () => {
    let code;
    do { code = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join(''); } while (rooms.has(code));
    return code;
  };
  server.on('upgrade', (req, socket, head) => {
    let accepted = req.url === '/play';
    if (accepted && req.headers.origin) {
      try { accepted = new URL(req.headers.origin).host === req.headers.host; } catch { accepted = false; }
    }
    if (!accepted) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    ws.handleUpgrade(req, socket, head, peer => ws.emit('connection', peer));
  });
  ws.on('connection', socket => {
    const client = { socket, id: randomUUID(), resume: randomUUID(), role: null, room: null, tokens: 18, last: clock(), alive: true };
    const error = message => send(client, { type: 'error', message });
    socket.on('error', () => {});
    socket.on('close', () => detach(client, true));
    socket.on('pong', () => { client.alive = true; });
    socket.on('message', data => {
      const now = clock();
      client.tokens = Math.min(18, client.tokens + (now - client.last) * 9);
      client.last = now;
      if (client.tokens < 1) return;
      client.tokens--;
      let message;
      try { message = JSON.parse(data.toString()); } catch { return; }
      if (!message || typeof message.type !== 'string') return;
      const room = client.room;
      switch (message.type) {
        case 'create': {
          const code = codeFor();
          const solo = message.solo === true;
          const created = { code, solo, host: client.id, players: new Map(), returning: new Map(), notices: [], run: createRun(now, solo) };
          rooms.set(code, created);
          attach(client, created, ROLES[0]);
          return;
        }
        case 'join': {
          const code = typeof message.code === 'string' ? message.code.trim().toUpperCase() : '';
          const found = rooms.get(code);
          if (!found || found.solo || found.run.ending) { error('Комната недоступна. Проверьте код.'); return; }
          if (found === room) return;
          const free = freePost(found);
          if (!free) { error('Все четыре поста уже заняты.'); return; }
          notify(found, `На посту: ${NAMES[free].toLowerCase()}.`);
          attach(client, found, free);
          return;
        }
        case 'resume': {
          const found = rooms.get(message.code);
          const token = message.resume;
          if (!found || typeof token !== 'string' || room) { error('Рейс больше недоступен.'); return; }
          const previous = [...found.players.values()].find(member => member.resume === token);
          const returning = found.returning.get(token);
          const saved = previous || (returning?.until > now ? returning : null);
          const post = previous?.role || (saved && freePost(found, saved.role));
          if (!saved || !post) { error(saved ? 'Свободных постов нет. Попробуйте подключиться позже.' : 'Срок восстановления рейса истёк.'); return; }
          if (previous) {
            previous.room = null;
            found.players.delete(previous.id);
            previous.socket.close();
          }
          found.returning.delete(token);
          client.id = saved.id;
          attach(client, found, post);
          return;
        }
        case 'leave': detach(client); return;
        case 'role': {
          if (!room || room.run.ending || !ROLES.includes(message.role) || message.role === client.role) return;
          if ([...room.players.values()].some(member => member.role === message.role)) { error('На этом посту уже есть игрок.'); return; }
          client.role = message.role;
          client.pose = null;
          broadcast(room);
          return;
        }
        case 'pose':
          if (room && !room.solo && !room.run.ending && room.run.phase !== 'lobby') {
            const pose = playerPose(client.role, message);
            if (pose) client.pose = pose;
          }
          return;
        case 'start': case 'restart':
          if (!room || room.host !== client.id) return;
          if (message.type === 'start' ? room.run.phase !== 'lobby' : !room.run.ending) return;
          room.run = createRun(now, true);
          for (const member of room.players.values()) member.pose = null;
          room.notices = [];
          broadcast(room);
          return;
        case 'act':
          if (!room || typeof message.id !== 'string' || room.run.ending || room.run.phase === 'lobby') return;
          tickRun(room.run, now);
          if (perform(room.run, client.role, message.id)) broadcast(room);
      }
    });
    const check = setInterval(() => {
      if (!client.alive) { socket.terminate(); return; }
      client.alive = false;
      if (socket.readyState === WebSocket.OPEN) socket.ping();
    }, 30000);
    check.unref();
    socket.once('close', () => clearInterval(check));
  });
  const ticker = setInterval(() => {
    const now = clock();
    for (const room of rooms.values()) {
      for (const [token, entry] of room.returning) if (entry.until <= now) room.returning.delete(token);
      if (!room.players.size) {
        if (!room.returning.size) rooms.delete(room.code);
        continue;
      }
      if (room.run.phase !== 'lobby' && !room.run.ending) {
        tickRun(room.run, now);
        broadcast(room);
      }
    }
  }, duration);
  ticker.unref();
  server.once('close', () => { clearInterval(ticker); ws.close(); });
  return { server, ws, close: () => new Promise(done => {
    for (const client of ws.clients) client.terminate();
    server.close(done);
  }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST || '0.0.0.0';
  const { server } = createGameServer();
  server.listen(port, host, () => {
    const actualPort = server.address().port;
    console.log(`По требованию: http://127.0.0.1:${actualPort}/`);
    if (host === '0.0.0.0') for (const entry of Object.values(networkInterfaces()).flat()) {
      if (entry?.family === 'IPv4' && !entry.internal) console.log(`Для игроков в вашей сети: http://${entry.address}:${actualPort}/`);
    }
  });
}
