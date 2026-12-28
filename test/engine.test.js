import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, guardCost, SHIP, DRAW, longestLine as longest0, connected as connected0 } from '../shared/engine.js';
import { decide } from '../shared/bots.js';
import { MAPS } from '../shared/maps.js';
const { ROUTES, cables: CABLES } = MAPS.atlantic, longestLine = (o, s) => longest0(o, s, ROUTES);

const mk = (n, seed = 1) => new Game(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), seed);
const begin = (g) => { for (const p of g.s.players) assert.equal(g.act(p.id, { type: 'keep', ids: p.offer.slice(0, 2) }), null); return g; };
const total = (g) => g.s.deck.length + g.s.discard.length + g.s.market.length + g.s.players.reduce((t, p) => t + Object.values(p.hand).reduce((a, b) => a + b, 0), 0);

for (const M of Object.values(MAPS)) {
  test(`${M.name}: every port reachable, contracts real`, () => {
    const all = M.ROUTES.map(() => 0);
    for (const c of M.CITIES) assert.ok(connected0(all, 0, M.CITIES[0].id, c.id, M.ROUTES), c.name);
    for (const c of M.CONTRACTS) assert.ok(c.a !== c.b && c.pts >= 3 && c.pts < 40);
  });
  test(`${M.name}: no cable or ship ever crosses land`, () => {
    const inside = (x, z) => M.LAND.some((p) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; });
    const W = M.wrap, { x0, x1 } = M.BOUNDS, home = (x) => (W ? (x < x0 ? x + W : x > x1 ? x - W : x) : x);
    assert.ok(inside(M.CITY.nyc.x - .6, M.CITY.nyc.z) && inside(M.CITY.dak.x + .6, M.CITY.dak.z), 'the land is really there');
    for (const r of M.ROUTES) for (let i = 0; i + 3 < r.path.length; i += 2) for (let t = 0; t < 1; t += .2) {
      const x = home(r.path[i] + (r.path[i + 2] - r.path[i]) * t), z = r.path[i + 1] + (r.path[i + 3] - r.path[i + 1]) * t;
      if ([r.a, r.b].some((c) => (M.CITY[c].gate || M.CITY[c].isle) && Math.hypot(M.CITY[c].x - x, M.CITY[c].z - z) < .18)) continue; // under the marker of a canal or strait
      assert.ok(!inside(x, z), `${M.CITY[r.a].name} to ${M.CITY[r.b].name} crosses land`);
    }
  });
}
test('setup needs two contracts, then play begins', () => {
  const g = mk(3); const p = g.s.players[0];
  assert.match(g.act('p0', { type: 'keep', ids: p.offer.slice(0, 1) }), /at least 2/);
  begin(g); assert.equal(g.s.phase, 'play');
});
test('a room can play with two cards a turn', () => {
  const g = begin(new Game([{ id: 'p0', name: 'a' }, { id: 'p1', name: 'b' }], 5, { draw: 2 })); const id = g.current.id; assert.equal(g.view(id).draw, 2);
  for (let i = 0; i < 2; i++) { assert.equal(g.current.id, id); assert.equal(g.act(id, { type: 'draw', slot: 'deck' }), null); } assert.notEqual(g.current.id, id);
});
test('turn order, three draws, and repair ships never lie face up', () => {
  const g = begin(mk(2)); const id = g.current.id, other = g.s.players.find((p) => p.id !== id).id;
  assert.equal(DRAW, 3); assert.equal(g.act(other, { type: 'draw', slot: 'deck' }), 'Not your turn');
  assert.equal(g.act(id, { type: 'draw', slot: 'deck' }), null); assert.equal(g.act(id, { type: 'draw', slot: 0 }), null); assert.equal(g.current.id, id);
  assert.match(g.act(id, { type: 'claim', route: 0, color: 'R' }), /Finish taking/);
  assert.equal(g.act(id, { type: 'draw', slot: 4 }), null); assert.equal(g.current.id, other);
  for (let i = 0; i < 60; i++) { const p = g.current.id; assert.equal(g.act(p, { type: 'draw', slot: i % 5 }), null); assert.ok(!g.s.market.includes(SHIP)); assert.equal(g.s.market.length, 5); }
  assert.equal(total(g), 108); assert.equal(g.s.deck.concat(g.s.discard, ...g.s.players.map((p) => Array(p.hand[SHIP] || 0).fill(SHIP))).filter((c) => c === SHIP).length, 12);
});
test('claiming spends cards, cable and scores; twins close with few players', () => {
  const g = begin(mk(2)); const r = ROUTES.find((x) => x.twin !== null && x.color !== '*'); const p = g.current;
  p.hand = { [r.color]: r.len };
  assert.equal(g.act(p.id, { type: 'claim', route: r.id, color: r.color }), null);
  assert.equal(p.cables, CABLES - r.len); assert.equal(p.hand[r.color], 0); assert.ok(p.score > 0);
  const q = g.current; q.hand = { [SHIP]: 9 };
  assert.match(g.act(q.id, { type: 'claim', route: r.id, color: SHIP }), /taken/);
  assert.match(g.act(q.id, { type: 'claim', route: r.twin, color: SHIP }), /twin/);
});
test('payments spend the fewest ships', () => {
  assert.deepEqual(Game.payments({ color: 'R', len: 3 }, { R: 2, [SHIP]: 3 }), [{ color: 'R', cards: 2, ships: 1 }, { color: SHIP, cards: 0, ships: 3 }]);
  assert.deepEqual(Game.payments({ color: 'R', len: 3 }, { G: 5 }), []);
});
test('longest line walks a loop without reusing cable', () => {
  const o = ROUTES.map(() => -1); let sum = 0;
  for (const [a, b] of [['azo', 'can'], ['azo', 'lis'], ['lis', 'cas'], ['cas', 'can']]) { const r = ROUTES.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)); o[r.id] = 0; sum += r.len; }
  assert.equal(longestLine(o, 0), sum);
});
test('a view never leaks other hands or contracts', () => {
  const g = begin(mk(3)); g.act(g.current.id, { type: 'draw', slot: 'deck' });
  const v = g.view('p0'); const s = JSON.stringify({ ...v, you: null });
  assert.ok(!s.includes('"hand"')); assert.ok(!s.includes('"offer":[')); assert.equal(typeof v.players[1].contracts, 'number');
  assert.ok(!('color' in v.events.at(-1)));
});
test('later players start with extra cards', () => { const g = mk(5, 9), n = g.s.players.map((p) => Object.values(p.hand).reduce((a, b) => a + b, 0)); assert.deepEqual([0, 1, 2, 3, 4].map((i) => n[(g.s.turn + i) % 5]), [6, 7, 7, 8, 8]); });
test('the game ends when nobody can move, even with contracts left', () => {
  const g = begin(mk(3)); g.s.deck = []; g.s.discard = []; g.s.market = []; for (const p of g.s.players) p.hand = {}; assert.ok(g.s.contracts.length);
  for (let i = 0; i < 3; i++) { assert.equal(g.view(g.current.id).you.mustPass, true); assert.equal(g.act(g.current.id, { type: 'pass' }), null); }
  assert.equal(g.s.phase, 'over');
});
test('last place aims the trouble; it warns for a full round, then cuts; defending and repairing are free', () => {
  const two = (g) => { const id = g.current.id; for (let i = 0; i < DRAW && g.current.id === id && g.s.phase === 'play'; i++) g.act(id, { type: 'draw', slot: 'deck' }); if (g.s.held) g.act(id, { type: 'done' }); };
  for (let seed = 1; seed < 7; seed++) {
    const g = begin(new Game([0, 1, 2].map((i) => ({ id: 'p' + i, name: 'P' })), seed, { map: 'world', trouble: true })), R = MAPS.world.ROUTES;
    // seats 0 and 1 each own a cable and have points; seat 2 has neither, so seat 2 is last
    const [r0, r1, r2] = R.filter((r) => r.twin === null); g.s.owner[r0.id] = 0; g.s.owner[r1.id] = 1; g.s.players[0].score = 4; g.s.players[1].score = 2;
    while (!g.s.aim) { assert.equal(g.s.trouble, null); two(g); }
    assert.ok(g.s.turnNo > 9, 'three quiet rounds first'); assert.equal(g.s.aim.seat, 2); assert.equal(g.view('p2').aim.seat, 2);
    while (g.s.turn !== 2) { assert.equal(g.view(g.current.id).you.targets, null); assert.match(g.act(g.current.id, { type: 'aim', route: r0.id }), /not yours/); two(g); }
    assert.deepEqual(g.view('p2').you.targets.sort(), [r0.id, r1.id].sort());
    assert.match(g.act('p2', { type: 'aim', route: r2.id }), /working cable of a rival/);
    const copy = Game.load(JSON.parse(JSON.stringify(g.s))), auto = Game.load(JSON.parse(JSON.stringify(g.s)));
    assert.equal(g.act('p2', { type: 'aim', route: r0.id }), null); assert.equal(g.s.turn, 2, 'aiming is free'); assert.equal(g.s.aim, null);
    assert.deepEqual({ route: g.s.trouble.route, by: g.s.trouble.by }, { route: r0.id, by: 2 }); assert.equal(g.s.events.at(-1).type, 'trouble'); assert.equal(g.s.events.at(-1).p, 0);
    two(auto); assert.ok(auto.s.trouble && auto.s.owner[auto.s.trouble.route] !== 2, 'no choice made: the sea picks a rival cable');
    // the owner may protect it on their turn, for 2 matching cards, without using the turn
    while (copy.s.turn !== 2) two(copy); copy.act('p2', { type: 'aim', route: r0.id }); two(copy); assert.equal(copy.s.turn, 0);
    copy.s.players[0].hand = { G: guardCost(r0) }; assert.equal(copy.act('p0', { type: 'defend', color: 'G' }), null); assert.equal(copy.s.trouble, null); assert.equal(copy.s.turn, 0);
    // left alone, it strikes after the owner has had a turn
    let had = false; while (g.s.trouble) { if (g.s.turn === 0) had = true; two(g); }
    assert.ok(had, 'the owner got a turn first'); assert.equal(g.s.cut[r0.id], true); assert.equal(g.live[r0.id], -1); assert.equal(g.s.lastHit, 0);
    while (g.s.turn !== 0) two(g);
    g.current.hand.G = 3; assert.equal(g.act('p0', { type: 'repair', route: r0.id, color: 'G' }), null); assert.equal(g.s.cut[r0.id], false); assert.equal(g.s.turn, 0, 'repairing is free');
    // with three players the same company is not hit twice running
    g.s.aim = { seat: 2 }; g.s.trouble = null; assert.deepEqual(g.targets(2), [r1.id]);
  }
});
test('a shared last place goes to whoever plays later, and bots aim at the leader', () => {
  const g = begin(new Game([0, 1].map((i) => ({ id: 'p' + i, name: 'P' })), 5, { map: 'world', trouble: true })), R = MAPS.world.ROUTES, first = g.s.turn;
  const two = () => { const id = g.current.id; for (let i = 0; i < DRAW && g.current.id === id; i++) g.act(id, { type: 'draw', slot: 'deck' }); if (g.s.held) g.act(id, { type: 'done' }); };
  g.s.owner[R[0].id] = 0; g.s.owner[R[1].id] = 1; while (!g.s.aim) two();
  assert.equal(g.s.aim.seat, 1 - first);
  const a = decide(g.view('p' + (1 - first)), 'hard'); assert.equal(a.type, 'aim'); assert.equal(a.route, R[first].id); assert.notEqual(decide(g.view('p' + first), 'hard').type, 'aim');
});
test('hundreds of bot games finish, legally, with no cards lost', () => {
  for (const [map, trouble, cards] of [['atlantic', false, 108], ['atlantic', true, 108], ['world', false, 144], ['world', true, 144]]) for (let i = 0; i < 100; i++) {
    const n = 2 + i % 4, g = new Game(Array.from({ length: n }, (_, k) => ({ id: 'p' + k, name: '' })), i * 7919 + 3, { map, trouble }); let steps = 0;
    while (g.s.phase !== 'over') {
      const p = g.s.players.find((q) => q.offer) || g.current, a = decide(g.view(p.id), ['easy', 'medium', 'hard'][p.seat % 3], () => g.rand()), err = g.act(p.id, a);
      assert.equal(err, null, `${err} ${JSON.stringify(a)} ${map} game ${i}`); assert.equal(total(g), cards); assert.ok(++steps < 2500, 'endless game ' + i);
      if (steps % 40 === 0) g.s = JSON.parse(JSON.stringify(g.s)); // survives a save
    }
  }
});

test('first and second company to link enough continents are paid once each', async () => {
  const { RACE, CONTINENT, reach } = await import('../shared/continents.js');
  for (const map of ['world', 'atlantic']) {
    const { CITIES, ROUTES: R } = MAPS[map]; for (const c of CITIES) assert.ok(CONTINENT[map][c.id], c.name);
    const g = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], 5, { map }); const [a, b, c] = g.s.players;
    g.s.owner = R.map(() => a.seat); g.checkRace(a); g.checkRace(a); assert.equal(a.score, 10);
    g.s.cut = R.map(() => true); g.s.owner = R.map(() => b.seat); g.checkRace(b); assert.equal(b.score, 0); // cut cable links nothing
    g.s.cut = R.map(() => false); g.checkRace(b); assert.equal(b.score, 5); g.s.owner = R.map(() => c.seat); g.checkRace(c); assert.equal(c.score, 0);
    assert.ok(reach(g.s.owner, c.seat, map, R).names.size >= RACE[map]);
    g.s.owner = R.map(() => -1); g.finish(); const ra = g.s.results.find((r) => r.seat === a.seat); assert.equal(ra.race, 10); assert.equal(ra.routes, 0);
  }
});

test('three face-up cards of a color are swept away and none are lost', () => {
  const g = begin(mk(3)), n = total(g); g.s.discard.push(...g.s.market); g.s.market = ['R', 'R', 'R', 'B']; g.s.deck.push('G'); g.fillMarket();
  assert.equal(g.s.market.length, 5); for (const c of g.s.market) assert.ok(g.s.market.filter((x) => x === c).length < 3); assert.equal(total(g), n + 5); assert.equal(g.s.events.at(-1).type, 'flush');
});
test('a lease lets a rival cable count for contracts only', () => {
  const g = begin(new Game([0, 1, 2].map((i) => ({ id: 'p' + i, name: 'P' })), 4, { map: 'world' })), R = MAPS.world.ROUTES, C = MAPS.world.CONTRACTS, me = g.current, other = (me.seat + 1) % 3, r = R[0];
  g.s.owner[r.id] = other; me.hand = { G: 7 }; assert.match(g.act(me.id, { type: 'lease', route: R[5].id, color: 'G' }), /rival/); assert.match(g.act(me.id, { type: 'lease', route: r.id, color: 'B' }), /matching/);
  assert.equal(g.act(me.id, { type: 'lease', route: r.id, color: 'G' }), null); assert.equal(me.hand.G, 4); assert.equal(g.current, me, 'leasing is free'); assert.match(g.act(me.id, { type: 'lease', route: r.id, color: 'G' }), /already/);
  assert.equal(g.linked(me.seat)[r.id], me.seat); assert.equal(g.live[r.id], other); assert.equal(g.linked(other)[r.id], other); assert.equal(g.lines[me.seat], 0);
  g.s.cut[r.id] = true; assert.equal(g.linked(me.seat)[r.id], -1); g.s.cut[r.id] = false;
  const c = { ...C[0], a: r.a, b: r.b }, was = C[0]; C[0] = c; me.contracts = [0]; g.finish(); C[0] = was; const x = g.s.results.find((q) => q.seat === me.seat); assert.equal(x.won, c.pts); assert.equal(x.spare, 3); assert.equal(g.s.results.find((q) => q.seat === other).spare, 6);
});
test('cards drawn this turn can still save a cable, and no cable is attacked twice', () => {
  const g = begin(new Game([0, 1, 2].map((i) => ({ id: 'p' + i, name: 'P' })), 4, { map: 'world', trouble: true })), R = MAPS.world.ROUTES, me = g.current, r = R.find((q) => q.len === 6);
  g.s.owner[r.id] = me.seat; g.s.trouble = { route: r.id, kind: 'shark', due: g.s.turnNo + 1, by: 1 }; g.s.struck = [r.id]; me.hand = { G: 2 }; g.s.deck.push('G', 'G', 'G');
  for (let i = 0; i < 3; i++) assert.equal(g.act(me.id, { type: 'draw', slot: 'deck' }), null);
  assert.equal(g.current, me); assert.equal(g.view(me.id).you.held, true); assert.match(g.act(me.id, { type: 'draw', slot: 'deck' }), /let it go/);
  const h = Game.load(JSON.parse(JSON.stringify(g.s))); assert.equal(h.act(me.id, { type: 'done' }), null); assert.equal(h.s.cut[r.id], true); assert.notEqual(h.current.id, me.id);
  assert.equal(g.act(me.id, { type: 'defend', color: 'G' }), null); assert.equal(me.hand.G, 2); assert.equal(g.s.cut[r.id], false); assert.notEqual(g.current, me); assert.ok(!g.targets((me.seat + 1) % 3).includes(r.id));
});
test('a tenant can mend a leased cable, trades are once a turn, and nobody sends trouble twice running', () => {
  const g = begin(new Game([0, 1, 2].map((i) => ({ id: 'p' + i, name: 'P' })), 4, { map: 'world', trouble: true })), R = MAPS.world.ROUTES, me = g.current, other = (me.seat + 1) % 3, third = (me.seat + 2) % 3;
  g.s.owner[R[0].id] = other; g.s.cut[R[0].id] = true; me.hand = { G: 9 }; assert.match(g.act(me.id, { type: 'repair', route: 0, color: 'G' }), /not yours/);
  me.leases = [0]; assert.equal(g.act(me.id, { type: 'repair', route: 0, color: 'G' }), null); assert.equal(g.s.cut[0], false); assert.equal(me.hand.G, 6);
  const n = total(g); assert.match(g.act(me.id, { type: 'trade', color: 'G', want: 'G' }), /different/); assert.equal(g.act(me.id, { type: 'trade', color: 'G', want: 'B' }), null); assert.equal(me.hand.B, 1); assert.equal(me.hand.G, 3); assert.equal(total(g), n); assert.match(g.act(me.id, { type: 'trade', color: 'G', want: 'B' }), /already/);
  g.s.owner[R[5].id] = me.seat; g.s.players.forEach((p) => { p.score = 5; }); g.s.players[third].score = 0; g.s.players[other].score = 2; g.s.turnNo = 100; g.s.lastBy = third; g.s.aim = null; g.s.calm = 0; g.brew(); assert.equal(g.s.aim.seat, other);
});
