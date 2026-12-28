import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, CLOCK, rooms } from '../server/rooms.js';
import { decide } from '../shared/bots.js';
const io = { to: () => ({ emit() {} }), sockets: { sockets: new Map() } }, sock = (id) => ({ id, join() {}, leave() {}, emit() {} });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const table = () => { const r = new Room(io), a = r.join(sock('1'), 'a'.repeat(20), 'Ann', 0), b = r.join(sock('2'), 'b'.repeat(20), 'Bo', 1); r.start(a); return { r, a, b }; };
const finish = (r) => { const g = r.game; for (let i = 0; i < 5000 && g.s.phase !== 'over'; i++) { const p = g.s.phase === 'setup' ? g.s.players.find((x) => x.offer) : g.current; assert.equal(g.act(p.id, decide(g.view(p.id), 'medium')), null); } assert.equal(g.s.phase, 'over'); };

test('someone who left gets their own seat back even after the game ends, with no twin in the rematch', () => {
  const { r, a, b } = table(); r.leave(b); finish(r);
  const back = r.join(sock('3'), 'b'.repeat(20), 'Bo', 1); assert.equal(back.pid, b.pid); assert.equal(r.seated().length, 2);
  assert.equal(r.start(a), null); assert.equal(r.game.s.players.length, 2); assert.ok(r.game.s.players.every((p) => !p.bot)); r.destroy();
});
test('a stand-in that plays the rematch is an ordinary bot, so a late return watches', () => {
  const { r, a, b } = table(); r.leave(b); finish(r); assert.equal(r.start(a), null);
  const back = r.join(sock('3'), 'b'.repeat(20), 'Bo', 1); assert.notEqual(back.pid, b.pid); assert.ok(!back.seated); r.destroy();
});
test('a bot cannot be removed in the middle of a game', () => {
  const { r, a, b } = table(); r.leave(b); assert.match(r.kick(a, b.pid), /Bots stay/); assert.ok(r.byPid(b.pid)); finish(r); assert.equal(r.kick(a, b.pid), null); r.destroy();
});
test('a refused or crashing bot move never stalls the table', async () => {
  const was = CLOCK.bot, log = console.error; CLOCK.bot = 1; console.error = () => {};
  const { r, a, b } = table(), g = r.game, act = g.act.bind(g); r.leave(b); g.act(a.pid, { type: 'keep', ids: g.player(a.pid).offer });
  let n = 0; g.act = (id, m) => { if (id === b.pid && n++ % 2 === 0) { if (n % 4 === 1) throw new Error('boom'); return 'no'; } return act(id, m); };
  for (let i = 0; i < 60; i++) { if (g.s.phase === 'play' && g.current.id === a.pid) { act(a.pid, decide(g.view(a.pid), 'medium')); r.push(); } await wait(4); }
  assert.ok(g.s.turnNo > 6, 'turns kept moving: ' + g.s.turnNo); r.destroy(); CLOCK.bot = was; console.error = log;
});
test.after(() => { for (const r of rooms.values()) r.destroy(); });
