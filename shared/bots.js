// Computer companies. They only get the same view a human player gets.
import { mapOf } from './maps.js';
import { RACE, RACE_POINTS, CONTINENT, reach } from './continents.js';
import { Game, COLORS, SHIP, ROUTE_POINTS, guardCost, MEND, LEASES, LEASE, TUNE, TRADE, LONGEST_BONUS, connected, linePath, longestLine } from './engine.js';

export const BOT_NAMES = ['Halcyon Telegraph', 'Blue Marlin Cable', 'Nimbus Wire Co.', 'Fathom & Daughters', 'Pelican Union', 'Longshore Signal'];

// Cheapest way to join two cities: own cable is free, taken routes are walls.
// Hard bots also count what a path earns and how many turns it takes, not just its length.
const EAGER = .06, LIMIT = 20; // LIMIT: at this many cards a bot always lays something if it can
export const SMART = { turn: 1.2, worth: .3, keep: 1.1 };
// lease: also allow this many rival cables along the way, at a price, for contracts only.
function plan(v, a, b, extra = new Set(), hard = false, lease = 0) {
  const { ROUTES } = mapOf(v.map);
  const dist = { [a]: 0 }, prev = {}, done = new Set(), n = v.players.length, seat = v.you.seat;
  const eager = Math.min(.8, Math.max(0, v.players[seat].cards - 10) * EAGER); // the fuller the hand, the more a route it can already pay for is worth
  for (;;) {
    let c = null; for (const k in dist) if (!done.has(k) && (c === null || dist[k] < dist[c])) c = k;
    if (c === null) return null;
    if (c === b) break;
    done.add(c);
    for (const r of ROUTES) {
      if (r.a !== c && r.b !== c) continue;
      const mine = v.owner[r.id] === seat;
      const mineToo = v.players[seat].leases?.includes(r.id), rent = lease && !mine && !mineToo && v.owner[r.id] >= 0 && !v.cut[r.id];
      if (lease && mineToo) { const o = r.a === c ? r.b : r.a; if (!(o in dist) || dist[c] < dist[o]) { dist[o] = dist[c]; prev[o] = [c, r.id]; } continue; }
      if (!mine && !rent && Game.closed(r, v.owner, seat, n)) continue;
      const have = r.color === '*' ? 0 : Math.min(r.len, v.you.hand[r.color] || 0);
      const cost = rent ? 5.5 : mine ? (v.cut[r.id] ? .8 : 0) : extra.has(r.id) ? 0 : Math.max(.1, hard ? r.len + SMART.turn - ROUTE_POINTS[r.len] * SMART.worth - have * (.2 + eager) : r.len + .35 - have * (.12 + eager)), o = r.a === c ? r.b : r.a;
      if (!(o in dist) || dist[c] + cost < dist[o] - 1e-9) { dist[o] = dist[c] + cost; prev[o] = [c, r.id]; }
    }
  }
  const need = []; let rents = 0; for (let c = b; prev[c]; c = prev[c][0]) { const id = prev[c][1]; if (v.owner[id] === seat || (lease && v.players[seat].leases?.includes(id))) continue; if (v.owner[id] >= 0) rents++; need.push(id); }
  return lease && rents > lease ? null : need;
}
const lens = (ids, ROUTES) => [...ids].reduce((t, id) => t + ROUTES[id].len, 0);

function choose(v, min, hard) {
  const { ROUTES, CONTRACTS } = mapOf(v.map);
  const me = v.players[v.you.seat], base = new Set();
  for (const c of v.you.contracts) if (!c.done) (plan(v, CONTRACTS[c.id].a, CONTRACTS[c.id].b, base, hard) || []).forEach((r) => base.add(r));
  let best = null; const o = v.you.offer;
  if (hard && v.phase !== 'setup') { // mid-game: whatever is already joined, plus the best value for cable that clearly fits; else the cheapest one
    const cost = (id) => { const p = plan(v, CONTRACTS[id].a, CONTRACTS[id].b, base, hard); return p ? lens(p.filter((x) => !base.has(x)), ROUTES) : 99; }, free = o.filter((id) => cost(id) === 0), room = me.cables - lens(base, ROUTES);
    const fit = o.filter((id) => cost(id) > 0 && cost(id) <= room / 2).sort((a, b) => CONTRACTS[b].pts / cost(b) - CONTRACTS[a].pts / cost(a))[0]; const ids = [...free, ...(fit === undefined ? [] : [fit])];
    return { type: 'keep', ids: ids.length ? ids : [o.slice().sort((a, b) => CONTRACTS[a].pts - CONTRACTS[b].pts)[0]] };
  }
  for (let m = 1; m < 1 << o.length; m++) {
    const ids = o.filter((_, i) => m >> i & 1); if (ids.length < Math.min(min, o.length)) continue;
    const set = new Set(base); let pts = 0;
    for (const id of ids) { const c = CONTRACTS[id], p = plan(v, c.a, c.b, set, hard); if (!p) { pts -= c.pts; continue; } p.forEach((r) => set.add(r)); pts += c.pts; }
    const room = me.cables - 3 - lens(set, ROUTES);
    const val = pts - lens(set, ROUTES) * (hard ? SMART.keep : .55) + (room < 0 ? room * 4 : 0);
    if (!best || val > best.val) best = { val, ids };
  }
  return { type: 'keep', ids: best.ids };
}

export function decide(v, level = 'medium', rnd = Math.random) {
  const you = v.you, me = v.players[you.seat], { ROUTES, CONTRACTS } = mapOf(v.map);
  if (you.offer) return choose(v, v.phase === 'setup' ? 2 : 1, level === 'hard');
  if (you.mustPass && !you.held) return { type: 'pass' };
  const want = new Set(), rent = new Map(); let open = 0, left = level === 'easy' || !TUNE.leases ? 0 : LEASES - (me.leases?.length || 0);
  for (const c of you.contracts.filter((x) => !x.done).sort((a, b) => CONTRACTS[b.id].pts - CONTRACTS[a.id].pts)) {
    const k = CONTRACTS[c.id]; let p = plan(v, k.a, k.b, want, level === 'hard'); const fits = (q) => q && lens(new Set([...want, ...q.filter((id) => v.owner[id] < 0 || v.owner[id] === you.seat)]), ROUTES) <= me.cables;
    // Leasing: when the way is shut, or when it saves a long detour.
    if (left && k.pts >= 8) { const q = plan(v, k.a, k.b, want, level === 'hard', left); if (fits(q)) { const hired = q.filter((id) => v.owner[id] >= 0), own = q.filter((id) => v.owner[id] < 0); if (hired.length && (!fits(p) || lens(p, ROUTES) - lens(own, ROUTES) >= 5 * hired.length)) { hired.forEach((id) => rent.set(id, k.pts)); left -= hired.length; p = own; } } }
    if (fits(p)) { p.forEach((r) => want.add(r)); open++; }
  }
  // The race to link continents: once within reach, plan the cheapest cable to the next one, if a prize is left and there is cable to spare.
  if (level !== 'easy' && (v.race || []).length < RACE_POINTS.length && !v.race.includes(you.seat)) {
    const mine = v.owner.map((o, i) => (o === you.seat || want.has(i) ? you.seat : -1)), net = reach(mine, you.seat, v.map, ROUTES), goal = RACE[v.map], of = CONTINENT[v.map];
    if (net.names.size && net.names.size < goal && goal - net.names.size <= (level === 'hard' ? 2 : 1)) for (let left = goal - net.names.size; left > 0; left--) {
      let best = null;
      const [a] = net.cities; for (const b in of) if (!net.names.has(of[b])) { const p = plan(v, a, b, want, level === 'hard'); if (p) { const n = lens(p.filter((id) => !want.has(id)), ROUTES); if (!best || n < best.n) best = { n, p, b }; } }
      if (!best || lens(new Set([...want, ...best.p]), ROUTES) > me.cables - (left - 1) * 3) break;
      best.p.forEach((r) => want.add(r)); net.names.add(of[best.b]); open++;
    }
  }
  // In last place with trouble to send: go for the leader, and for the cable whose loss shortens their longest line the most.
  // Easy bots leave it to the sea.
  if (v.aim?.seat === you.seat && you.targets?.length && level !== 'easy') {
    const live = v.owner.map((o, i) => (v.cut[i] ? -1 : o)), top = Math.max(...v.players.map((p) => p.line));
    const worth = (id) => { const o = v.owner[id], q = v.players[o], w = live.slice(); w[id] = -1; const drop = q.line - longestLine(w, o, ROUTES); return q.score + drop * 1.5 + (q.line === top && drop ? LONGEST_BONUS : 0) + ROUTES[id].len * .1; };
    return { type: 'aim', route: you.targets.slice().sort((a, b) => worth(b) - worth(a))[0] };
  }
  // Trouble: guard or mend a cable only when a contract hangs on it, and only with a card the plan can spare.
  if (v.troubleOn && level !== 'easy') {
    const mineToo = new Set(TUNE.share ? me.leases || [] : []), live = v.you.linked, joins = (ow) => you.contracts.filter((c) => connected(ow, you.seat, CONTRACTS[c.id].a, CONTRACTS[c.id].b, ROUTES)).reduce((t, c) => t + CONTRACTS[c.id].pts, 0);
    const wants = {}; for (const id of want) if (ROUTES[id].color !== '*') wants[ROUTES[id].color] = (wants[ROUTES[id].color] || 0) + ROUTES[id].len;
    const spare = (n) => COLORS.filter((c) => (you.hand[c] || 0) >= n).sort((a, b) => ((wants[a] || 0) - (you.hand[a] || 0)) - ((wants[b] || 0) - (you.hand[b] || 0)))[0];
    const rival = Math.max(...v.players.filter((p) => p.seat !== you.seat).map((p) => p.line));
    // A cable matters if a contract hangs on it, or if it is what keeps the longest line ahead of the best rival.
    const matters = (id) => { const a = live.slice(), b = live.slice(); a[id] = you.seat; b[id] = -1; return joins(a) > joins(b) || (longestLine(a, you.seat, ROUTES) >= rival && longestLine(b, you.seat, ROUTES) < rival); }, t = v.trouble;
    if (t && (v.owner[t.route] === you.seat || mineToo.has(t.route)) && matters(t.route)) { const n = TUNE.guard ? guardCost(ROUTES[t.route]) : 2; if (spare(n)) return { type: 'defend', color: spare(n) }; if (you.hand[SHIP]) return { type: 'defend', color: SHIP }; }
    if (you.held) return { type: 'done' };
    const hole = level === 'hard' && ROUTES.find((r) => v.cut[r.id] && v.owner[r.id] === you.seat && matters(r.id));
    const lost = you.contracts.map((c) => CONTRACTS[c.id]).filter((c) => !connected(live, you.seat, c.a, c.b, ROUTES)).map((c) => linePath(v.owner.map((o, i) => (mineToo.has(i) ? you.seat : o)), you.seat, c.a, c.b, ROUTES)).find(Boolean), broke = lost?.find((h) => v.cut[h.route])?.route ?? (hole ? hole.id : undefined);
    if (broke !== undefined) { const c = spare(MEND); if (c) return { type: 'repair', route: broke, color: c }; if (you.hand[SHIP]) return { type: 'repair', route: broke, color: SHIP }; }
  }
  if (you.held) return { type: 'done' };
  // Sign the lease once nothing else stands between it and the contract, or before the end gets close.
  if (rent.size && !v.drawn) for (const [id] of rent) { const need = {}; for (const w of want) if (ROUTES[w].color !== '*') need[ROUTES[w].color] = (need[ROUTES[w].color] || 0) + ROUTES[w].len; const c = COLORS.filter((x) => (you.hand[x] || 0) >= LEASE).sort((a, b) => (need[a] || 0) - (you.hand[a] || 0) - ((need[b] || 0) - (you.hand[b] || 0)))[0]; if (c && !v.cut[id] && ((you.hand[c] || 0) - LEASE >= (need[c] || 0) || v.turnsLeft !== null || Math.min(...v.players.map((p) => p.cables)) < 14 || !want.size)) return { type: 'lease', route: id, color: c }; }
  // Trade when it completes a planned route right now, with cards the plan can spare.
  if (TUNE.trade && level !== 'easy' && !you.traded && !v.drawn) for (const id of want) {
    const r = ROUTES[id]; if (r.color === '*' || !you.stock.includes(r.color) || r.len < 3 || r.len > me.cables || Game.closed(r, v.owner, you.seat, v.players.length) || r.len - (you.hand[r.color] || 0) - (you.hand[SHIP] || 0) !== 1) continue;
    const need = {}; for (const w of want) if (ROUTES[w].color !== '*') need[ROUTES[w].color] = (need[ROUTES[w].color] || 0) + ROUTES[w].len;
    const c = COLORS.find((x) => x !== r.color && (you.hand[x] || 0) - TRADE >= (need[x] || 0)); if (c) return { type: 'trade', color: c, want: r.color };
  }
  const free = (r) => !Game.closed(r, v.owner, you.seat, v.players.length) && r.len <= me.cables;
  if (!v.drawn) {
    const can = [...want].map((id) => ROUTES[id]).filter((r) => free(r) && Game.payments(r, you.hand).length);
    // Bottlenecks first: long, single, coloured routes are the ones worth grabbing early.
    can.sort((a, b) => urgency(b) - urgency(a));
    const pick = can[0], sloppy = level === 'easy' && rnd() < .35;
    if (pick && !sloppy) return pay(pick, you.hand, want, ROUTES);
    const cards = me.cards, last = v.turnsLeft !== null;
    if (cards >= 15 && !pick) { const room = me.cables - lens(want, ROUTES), lay = ROUTES.filter((r) => (r.len <= room || cards >= LIMIT) && free(r) && Game.payments(r, you.hand).length).sort((a, b) => ROUTE_POINTS[b.len] - ROUTE_POINTS[a.len])[0]; if (lay) return pay(lay, you.hand, want, ROUTES); } // never sit on a mountain of cards
    if (!open || last) {
      const any = ROUTES.filter((r) => free(r) && Game.payments(r, you.hand).length).sort((a, b) => ROUTE_POINTS[b.len] - ROUTE_POINTS[a.len]);
      const leader = Math.min(...v.players.map((p) => p.cables));
      const rival = Math.max(...v.players.filter((p) => p.seat !== you.seat).map((p) => p.score)), floor = (v.map === 'world' ? 12 : 8) - (level === 'hard' && rival - me.score >= 15 ? (v.map === 'world' ? 4 : 2) : 0);
      if (!last && level !== 'easy' && v.contractsLeft && me.cables >= floor && leader > 9 && you.contracts.length < (level === 'hard' ? 7 : 5) && !you.contracts.some((c) => !c.done)) return { type: 'offer' };
      if (any[0] && (last || level === 'hard' || any[0].len >= 4 || cards > 9 || me.cables < 6)) return pay(any[0], you.hand, want, ROUTES);
    }
  }
  // Which colours are still missing for the plan?
  const need = Object.fromEntries(COLORS.map((c) => [c, 0]));
  for (const id of want) { const r = ROUTES[id]; if (r.color !== '*') need[r.color] += r.len; }
  for (const c of COLORS) need[c] = Math.max(0, need[c] - (you.hand[c] || 0));
  const grey = [...want].some((id) => ROUTES[id].color === '*');
  const top = COLORS.slice().sort((a, b) => (you.hand[b] || 0) - (you.hand[a] || 0))[0];
  let slot = 'deck', best = v.deck ? .9 : -1;
  v.market.forEach((c, i) => {
    let s = c === SHIP ? (level === 'easy' ? .5 : 1.6 + (Object.values(need).some((n) => n === 1) ? 1.5 : 0)) : need[c] ? 2 + Math.min(need[c], 4) * .2 : c === top && (grey || !open) ? 1.5 : .2;
    if (level === 'easy') s += rnd();
    if (s > best) { best = s; slot = i; }
  });
  if (best < 0) { // nothing worth taking: lay anything, else take any card, else pass or take contracts
    const lay = !v.drawn && ROUTES.filter((r) => free(r) && Game.payments(r, you.hand).length).sort((a, b) => b.len - a.len)[0]; if (lay) return pay(lay, you.hand, want, ROUTES);
    const i = v.market.length ? 0 : -1; return i >= 0 ? { type: 'draw', slot: i } : { type: 'offer' };
  }
  return { type: 'draw', slot };
}
const urgency = (r) => r.len + (r.twin === null ? 2 : 0) + (r.color === '*' ? 0 : .5);
function pay(r, hand, want, ROUTES) {
  // On any-colour routes, spend the colour the rest of the plan needs least.
  const need = {}; for (const id of want) if (id !== r.id && ROUTES[id].color !== '*') need[ROUTES[id].color] = (need[ROUTES[id].color] || 0) + ROUTES[id].len;
  const o = Game.payments(r, hand).sort((a, b) => a.ships - b.ships || (need[a.color] || 0) - (need[b.color] || 0));
  return { type: 'claim', route: r.id, color: o[0].color };
}
