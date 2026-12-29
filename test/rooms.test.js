import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from '../server/index.js';
import { CLOCK, rooms } from '../server/rooms.js';
import { decide } from '../shared/bots.js';
const { io } = createRequire(import.meta.url)('socket.io-client');

test('two people and a bot play a whole online game, with a drop and a rejoin', async () => {
  CLOCK.bot = 1; CLOCK.away = 5;
  const srv = await startServer({ port: 0, quiet: true });
  const url = `http://localhost:${srv.port}`;
  const say = (s, ev, d) => new Promise((r) => s.emit(ev, ...(d === undefined ? [r] : [d, r])));
  const mk = () => { const s = io(url, { forceNew: true, transports: ['websocket'] }); s.on('state', ({ view }) => { s.view = view; if (s.auto) play(s); }); return s; };
  const play = (s) => { const v = s.view; if (v.phase !== 'over' && (v.you.offer || (v.phase === 'play' && v.turn === v.you.seat))) s.emit('act', decide(v), (r) => { s.errs ||= []; if (!r.ok) s.errs.push(r.error); }); };
  const a = mk(); const A = await say(a, 'create', { key: 'a'.repeat(20), name: 'Ann' }); assert.ok(A.ok);
  let b = mk(); assert.equal((await say(b, 'join', { code: 'ZZZZZ', key: 'b'.repeat(20) })).ok, false);
  const B = await say(b, 'join', { code: A.code.toLowerCase(), key: 'b'.repeat(20), name: '<b>Bo</b>' }); assert.ok(B.ok);
  assert.match((await say(b, 'start')).error, /host/);
  assert.ok((await say(a, 'addBot', { level: 'hard' })).ok);
  a.auto = b.auto = true; assert.ok((await say(a, 'start')).ok);
  await new Promise((r) => setTimeout(r, 60));
  b.disconnect(); await new Promise((r) => setTimeout(r, 60));
  b = mk(); b.auto = true; const B2 = await say(b, 'join', { code: A.code, key: 'b'.repeat(20) }); assert.equal(B2.pid, B.pid);
  for (let i = 0; i < 400 && a.view?.phase !== 'over'; i++) await new Promise((r) => setTimeout(r, 25));
  assert.equal(a.view.phase, 'over'); assert.equal(a.view.results.length, 3);
  assert.equal(a.view.players.find((p) => p.id === B.pid).name, 'bBo/b');
  a.close(); b.close(); await srv.close(); for (const r of rooms.values()) r.destroy();
});

test('open games: listed for strangers, no cameras or typed chat, and empty chairs are cleared', async () => {
  CLOCK.ghost = 40; const srv = await startServer({ port: 0, quiet: true }), url = `http://localhost:${srv.port}`;
  const say = (s, ev, d) => new Promise((r) => s.emit(ev, ...(d === undefined ? [r] : [d, r]))), mk = () => io(url, { forceNew: true, transports: ['websocket'] });
  const games = async () => (await (await fetch(url + '/api/games')).json()).games, key = (c) => c.repeat(20);
  const f = mk(); assert.ok((await say(f, 'create', { key: key('f'), name: 'Friend' })).ok); assert.deepEqual(await games(), [], 'private rooms are never listed');
  assert.ok((await say(f, 'media', { cam: true })).ok, 'private rooms keep their cameras');
  const a = mk(), A = await say(a, 'create', { key: key('a'), name: 'Ann', open: true, map: 'atlantic' });
  assert.deepEqual((await games()).map((g) => [g.code, g.host, g.map, g.seats]), [[A.code, 'Ann', 'atlantic', 1]]); assert.ok(!JSON.stringify(await games()).includes(key('a')), 'private keys never leave the server');
  const b = mk(), B = await say(b, 'join', { code: A.code, key: key('b'), name: 'Bo', listed: true }); assert.ok(B.ok);
  let signals = 0; a.on('rtc', () => signals++); await say(b, 'rtc', { to: A.pid, data: { candidate: 1 } }); await say(b, 'media', { cam: true, mic: true });
  const heard = []; a.on('chat', (m) => heard.push(m.text)); assert.match((await say(b, 'chat', { text: 'where do you live' })).error, /ready-made/); assert.ok((await say(b, 'chat', { text: 'Good game' })).ok);
  await new Promise((r) => setTimeout(r, 30)); assert.equal(signals, 0); assert.deepEqual(heard, ['Good game']); assert.equal(rooms.get(A.code).list().some((m) => m.media.cam), false);
  await say(a, 'kick', { pid: B.pid }); assert.match((await say(b, 'join', { code: A.code, key: key('b'), listed: true })).error, /removed/);
  const c = mk(); assert.ok((await say(c, 'join', { code: A.code, key: key('c'), name: 'Cy', listed: true })).ok);
  a.close(); await new Promise((r) => setTimeout(r, 120)); assert.deepEqual((await games()).map((g) => g.host), ['Cy'], 'when the host vanishes the next player hosts');
  for (let i = 0; i < 4; i++) await say(c, 'addBot', {}); assert.deepEqual(await games(), [], 'full tables drop off the list');
  const d = mk(); assert.match((await say(d, 'join', { code: A.code, key: key('d'), listed: true })).error, /filled up/);
  assert.ok((await say(c, 'start')).ok); assert.match((await say(d, 'join', { code: A.code, key: key('d'), listed: true })).error, /started/);
  for (const s of [b, c, d, f]) s.close(); await srv.close(); for (const r of rooms.values()) r.destroy();
});

test('nobody can take a seat that is not theirs, and a room never gets stuck without a host', async () => {
  CLOCK.ghost = 40; CLOCK.bot = 100000; const srv = await startServer({ port: 0, quiet: true }), url = `http://localhost:${srv.port}`, nap = (ms) => new Promise((r) => setTimeout(r, ms)), key = (c) => c.repeat(20);
  const say = (s, ev, d) => new Promise((r) => s.emit(ev, ...(d === undefined ? [r] : [d, r]))), mk = () => { const s = io(url, { forceNew: true, transports: ['websocket'] }); s.on('state', (x) => { s.view = x.view; }); return s; };
  let a = mk(); const A = await say(a, 'create', { key: key('a'), name: 'Ann' }), b = mk(), B = await say(b, 'join', { code: A.code, key: key('b'), name: 'Bo' }), room = rooms.get(A.code);
  await say(a, 'start'); await say(b, 'leave'); const x = mk();
  assert.match((await say(x, 'join', { code: A.code, key: 'bot:' + B.pid })).error, /Bad client key/); assert.equal(x.view, undefined, 'a stranger never sees the hand of someone who left');
  assert.equal((await say(b, 'join', { code: A.code, key: key('b') })).pid, B.pid, 'the real owner still gets it back');
  for (const route of ['length', '__proto__', 1.5, {}]) assert.match((await say(a, 'act', { type: 'lease', route, color: 'R' })).error, /no sense/);
  a.close(); await nap(120); assert.equal(room.members.get(room.hostKey).name, 'Bo'); room.game.finish(); await say(b, 'addBot', {}); assert.ok((await say(b, 'start')).ok, 'the next player can start another game');
  a = mk(); await say(a, 'join', { code: A.code, key: key('a'), name: 'Ann' }); assert.equal(room.members.get(room.hostKey).name, 'Ann', 'whoever made a private room gets it back');
  const n = rooms.size; for (let i = 0; i < 50; i++) x.emit('create', null); for (let i = 0; i < 20; i++) await say(x, 'create', { key: key('c') }); assert.equal(rooms.size, n + 1, 'one connection, one room');
  const code = [...rooms.keys()].at(-1); assert.equal((await say(x, 'join', { code, key: key('d') })).ok, false); assert.equal(rooms.size, n);
  for (const s of [a, b, x]) s.close(); await srv.close(); for (const r of rooms.values()) r.destroy();
});
