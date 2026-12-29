// Web and game server. Structure follows vegas-poker's server/index.js (MIT, GuinnessStache).
import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Server } from 'socket.io';
import { Room, rooms, openGames } from './rooms.js';
import { BUILD } from '../shared/version.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const MAX_ROOMS = 2000;

export function createGameServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/img', express.static(path.join(root, 'public/img')) /* always checked, so nobody sees an old map picture under a new map */);
  app.use(express.static(path.join(root, 'public')));
  app.use('/shared', express.static(path.join(root, 'shared')));
  app.use('/vendor/three', express.static(path.join(root, 'node_modules/three'), { maxAge: '7d' }));
  app.get('/healthz', (_q, res) => res.json({ ok: true, rooms: rooms.size }));
  app.get('/api/games', (_q, res) => { res.set('Access-Control-Allow-Origin', '*'); res.set('Cache-Control', 'no-store'); res.json({ games: openGames() }); });
  // Ready for the camera round: STUN by default, TURN if configured.
  app.get('/api/ice', (_q, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    const iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
    if (process.env.TURN_URL) iceServers.push({ urls: process.env.TURN_URL.split(',').map((s) => s.trim()), username: process.env.TURN_USERNAME || '', credential: process.env.TURN_CREDENTIAL || '' });
    res.json({ iceServers });
  });
  const server = createServer(app);
  const io = new Server(server, { cors: { origin: 'deepline://game' }, maxHttpBufferSize: 1e5, pingInterval: 10000, pingTimeout: 20000 });

  io.on('connection', (socket) => {
    let room = null, member = null;
    const reply = (cb, err, extra = {}) => typeof cb === 'function' && cb(err ? { ok: false, error: err } : { ok: true, ...extra });
    const guard = (fn) => (...args) => {
      const cb = typeof args.at(-1) === 'function' ? args.pop() : null;
      if (!room || !member || room.members.get(member.key) !== member) return reply(cb, 'Not in a room');
      try { reply(cb, fn(...args)); } catch (e) { console.error(e); reply(cb, 'Server error'); }
    };
    const old = (d, cb) => d?.build !== undefined && d.build !== BUILD && (reply(cb, 'Your copy of Sharks & Cables doesn\'t match the server. Update the game (or reload the page), then try again.'), true);
    const enter = (r, d, cb) => {
      if (room && member && (room !== r || member.key !== d.key) && room.members.get(member.key) === member) { socket.leave(room.code); room.leave(member); room = member = null; } // one connection, one seat
      if (!rooms.has(r.code)) return reply(cb, 'That room has closed.');
      room = r; member = r.join(socket, d.key, d.name, d.face);
      reply(cb, null, { code: r.code, pid: member.pid });
    };
    // Keys are random hex made by the client. Anything else is refused: bots sit under "bot:..." and nobody may claim one of those.
    const bad = (d, cb) => (typeof d?.key !== 'string' || !/^[0-9a-f]{16,64}$/.test(d.key)) && (reply(cb, 'Bad client key'), true);
    const busy = (cb) => rooms.size >= MAX_ROOMS && (reply(cb, 'The server is full right now. Try again in a few minutes.'), true);
    socket.on('create', (d, cb) => old(d, cb) || bad(d, cb) || busy(cb) || enter(new Room(io, { open: d?.open === true, map: d?.map }), d || {}, cb));
    socket.on('join', (d, cb) => {
      d ||= {}; if (old(d, cb) || bad(d, cb)) return; const r = rooms.get(String(d.code || '').toUpperCase().trim());
      if (!r) return reply(cb, 'No room with that code. Check it and try again.');
      if (r.members.size >= 12 && !r.members.has(d.key)) return reply(cb, 'That room is full.');
      const no = r.open && r.refuse(d); if (no) return reply(cb, no);
      enter(r, d, cb);
    });
    socket.on('start', guard(() => room.start(member)));
    socket.on('act', guard((a) => room.act(member, a)));
    socket.on('addBot', guard((d) => room.addBot(member, d?.level)));
    socket.on('settings', guard((d) => room.configure(member, d)));
    socket.on('kick', guard((d) => room.kick(member, String(d?.pid || ''))));
    socket.on('chat', guard((d) => room.userChat(member, d?.text)));
    socket.on('media', guard((d) => room.setMedia(member, d)));
    socket.on('rtc', guard((d) => room.relaySignal(member, d?.to, d?.data)));
    socket.on('leave', guard(() => { const r = room; socket.leave(r.code); r.leave(member); room = member = null; return null; }));
    socket.on('disconnect', () => { if (room && member?.socketId === socket.id) room.disconnect(member); });
  });
  return { server, io };
}

export function startServer({ port = Number(process.env.PORT) || 3000, quiet = false } = {}) {
  const { server, io } = createGameServer();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      const actual = server.address().port;
      if (!quiet) {
        console.log(`\n  Sharks & Cables is running on http://localhost:${actual}`);
        for (const l of Object.values(networkInterfaces())) for (const n of l || []) if (n.family === 'IPv4' && !n.internal) console.log(`    Same Wi-Fi: http://${n.address}:${actual}`);
      }
      resolve({ port: actual, close: () => new Promise((r) => { io.close(); server.close(() => r()); }) });
    });
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startServer().catch((e) => { console.error(e); process.exit(1); });
