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
