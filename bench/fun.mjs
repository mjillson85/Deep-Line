// Fun diagnostics: node bench/fun.mjs N map trouble(1/0). Bots only; measures pace and interaction, not fun itself.
import { Game, connected } from '../shared/engine.js'; import { decide } from '../shared/bots.js'; import { mapOf } from '../shared/maps.js';
const N = +process.argv[2] || 200, map = process.argv[3] || 'world', trouble = process.argv[4] !== '0', M = mapOf(map), { ROUTES, CONTRACTS } = M;
function dist(g, seat, a, b) { // cable still to lay to join a and b, Infinity if walled off
  const d = { [a]: 0 }, done = new Set(), n = g.s.players.length;
  for (;;) { let c = null; for (const k in d) if (!done.has(k) && (c === null || d[k] < d[c])) c = k; if (c === null) return Infinity; if (c === b) return d[c]; done.add(c);
    for (const r of ROUTES) { if (r.a !== c && r.b !== c) continue; const mine = g.s.owner[r.id] === seat; if (!mine && Game.closed(r, g.s.owner, seat, n)) continue; const o = r.a === c ? r.b : r.a, w = d[c] + (mine ? 0 : r.len); if (!(o in d) || w < d[o]) d[o] = w; } }
}
const needs = (g, q) => q.contracts.map((id) => dist(g, q.seat, CONTRACTS[id].a, CONTRACTS[id].b));
function run(levels, seed) {
  const n = levels.length, g = new Game(levels.map((_, i) => ({ id: 'p' + i, name: '' })), seed, { map, trouble }), first = g.s.turn, st = { draw: 0, claim: 0, offer: 0, pass: 0, hurt: 0, dead: 0, lead: 0, ev: {} };
  let steps = 0, leader = -1, kind = null, who = null, tn = g.s.turnNo;
  const standing = () => { const live = g.live, t = g.s.players.map((p) => p.score + p.contracts.reduce((s, id) => s + (connected(live, p.seat, CONTRACTS[id].a, CONTRACTS[id].b, ROUTES) ? CONTRACTS[id].pts : 0), 0)), b = Math.max(...t), w = t.flatMap((x, i) => (x === b ? [i] : [])); if (w.length === 1 && b > 0) { if (leader >= 0 && leader !== w[0]) st.lead++; leader = w[0]; } };
  while (g.s.phase !== 'over') {
    const p = g.s.players.find((x) => x.offer) || g.current, a = decide(g.view(p.id), levels[p.seat], () => g.rand()), s0 = g.s.seq;
    let before = null; if (a.type === 'claim') before = g.s.players.map((q) => (q === p ? null : needs(g, q)));
    const e = g.act(p.id, a); if (e) throw Error(e + JSON.stringify(a)); if (++steps > 4000) throw Error('stall seed ' + seed);
    if (g.s.phase !== 'setup' && ['draw', 'claim', 'offer', 'pass'].includes(a.type)) { kind = a.type; who = p; }
    if (before) { let h = 0, dd = 0; g.s.players.forEach((q, i) => { if (!before[i]) return; const af = needs(g, q); af.forEach((x, k) => { if (x > before[i][k]) { h = 1; if (x === Infinity) dd = 1; } }); }); st.hurt += h; st.dead += dd; }
    for (const x of g.s.events) if (x.seq > s0) st.ev[x.type] = (st.ev[x.type] || 0) + 1;
    if (g.s.turnNo !== tn || g.s.phase === 'over') { tn = g.s.turnNo; if (kind) st[kind]++; kind = null; standing(); }
  }
  return { g, first, st };
}
for (const n of [2, 3, 4, 5]) {
  const A = { turns: 0, draw: 0, claim: 0, offer: 0, all: 0, hurt: 0, dead: 0, lead: 0, margin: 0, close: 0, top: 0, done: 0, tot: 0, hard: 0, warn: 0, strike: 0, defend: 0, repair: 0, aim: 0, cutLost: 0 }, order = Array(n).fill(0);
  for (let i = 0; i < N; i++) {
    const { g, first, st } = run(Array(n).fill('medium'), i * 17 + n), R = g.s.results;
    A.turns += g.s.turnNo / n; A.draw += st.draw; A.claim += st.claim; A.offer += st.offer; A.all += st.draw + st.claim + st.offer + st.pass; A.hurt += st.hurt; A.dead += st.dead; A.lead += st.lead;
    A.margin += R[0].total - R[1].total; if (R[0].total - R[1].total <= 10) A.close++; A.top += R[0].total;
    for (const r of R) { A.tot += r.contracts.length; A.done += r.contracts.filter((c) => c.done).length; }
    for (const k of ['strike', 'defend', 'repair']) A[k] += st.ev[k] || 0; A.warn += st.ev.trouble || 0; A.aim += st.ev.aim || 0;
    const W = R.filter((r) => r.win); for (const r of W) order[(r.seat - first + n) % n] += 1 / W.length;
    const b = Array(n).fill('medium'); b[i % n] = 'hard'; const H = run(b, i * 31 + n + 5e5).g.s.results.filter((r) => r.win); if (H.some((r) => r.seat === i % n)) A.hard += 1 / H.length;
  }
  const f = (x, d = 1) => (x / N).toFixed(d);
  console.log(`${map} ${n}p turns/pl ${f(A.turns, 0)} draw-turns ${(100 * A.draw / A.all).toFixed(0)}% claims/pl ${(A.claim / N / n).toFixed(1)} contracts ${(100 * A.done / A.tot).toFixed(0)}% top ${f(A.top, 0)} margin ${f(A.margin)} within10 ${(100 * A.close / N).toFixed(0)}% leadchg ${f(A.lead)} hurtful-claims ${(100 * A.hurt / A.claim).toFixed(0)}% walled ${f(A.dead, 2)}/g first ${(100 * order[0] / N).toFixed(0)}% (fair ${(100 / n).toFixed(0)}) hard ${(100 * A.hard / N).toFixed(0)}% | warn ${f(A.warn)} aimed ${f(A.aim)} strike ${f(A.strike)} defend ${f(A.defend)} repair ${f(A.repair)}`);
}
