// Bot-only games, to check a rule change: node tools/simulate.mjs [games] [map] [switches to turn off, comma separated]
import { Game, TUNE } from '../shared/engine.js';
import { decide } from '../shared/bots.js';
const [N = 60, only = 'world', off = ''] = process.argv.slice(2); for (const k of off.split(',').filter(Boolean)) { const [name, val] = k.split('='); TUNE[name] = val === undefined ? false : val === 'on' ? true : +val; }
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), f = (a, d = 1) => mean(a).toFixed(d);
for (const n of (process.env.N || "2,3,4,5").split(",").map(Number)) {
  const o = { rounds: [], score: [], margin: [], tight: [], done: [], missed: [], sent: [], cuts: [], race: [], when: [], lease: [], flush: [], trade: [], hoard: [], blind: [] }; let bad = 0;
  for (let k = 0; k < +N; k++) {
    const g = new Game(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'p', bot: true })), k + 500, { map: only, trouble: true }), c = {}; let seq = 0, guard = 0, rs = k * 31 + 7, top = 0, when = null; const rnd = () => (rs = rs * 16807 % 2147483647) / 2147483647;
    while (g.s.phase !== 'over' && guard++ < 6000) {
      const p = g.s.phase === 'setup' ? g.s.players.find((q) => q.offer) : g.current; if (g.act(p.id, decide(g.view(p.id), 'hard', rnd))) { bad++; for (const a of [{ type: 'done' }, { type: 'draw', slot: 'deck' }, { type: 'draw', slot: 0 }, { type: 'pass' }]) if (!g.act(p.id, a)) break; }
      for (const e of g.s.events) if (e.seq > seq) { seq = e.seq; c[e.type] = (c[e.type] || 0) + 1; if (e.type === 'draw' && e.slot === 'deck') c.blind = (c.blind || 0) + 1; if (e.type === 'race' && when === null) when = g.s.turnNo / n; }
      top = Math.max(top, ...g.s.players.map((q) => Object.values(q.hand).reduce((a, b) => a + b, 0)));
    }
    if (g.s.phase !== 'over') { bad += 1000; continue; } const r = g.s.results, m = r[0].total - r[1].total;
    o.rounds.push(g.s.turnNo / n); o.score.push(mean(r.map((x) => x.total))); o.margin.push(m); o.tight.push(m <= 10 ? 100 : 0); o.done.push(mean(r.map((x) => x.contracts.filter((q) => q.done).length))); o.missed.push(mean(r.map((x) => x.lost))); o.sent.push(c.trouble || 0); o.cuts.push(c.strike || 0); o.race.push(when === null ? 0 : 100); if (when) o.when.push(when); o.lease.push((c.lease || 0) / n); o.flush.push(c.flush || 0); o.trade.push((c.trade || 0) / n); o.hoard.push(top); o.blind.push(100 * (c.blind || 0) / c.draw);
  }
  console.log(`${n}p rounds ${f(o.rounds)} score ${f(o.score, 0)} margin ${f(o.margin, 0)} within10 ${f(o.tight, 0)}% done ${f(o.done)} lost ${f(o.missed)} sent ${f(o.sent)} cuts ${f(o.cuts)} race ${f(o.race, 0)}% at ${f(o.when, 0)} leases ${f(o.lease, 2)} trades ${f(o.trade, 1)} flushes ${f(o.flush)} biggest hand ${f(o.hoard, 0)} blind ${f(o.blind, 0)}% refused ${bad}`);
}
