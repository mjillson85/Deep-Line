// Sharks & Cables rules engine. Pure data in, pure data out: the server and the browser run this same file.
import { MAPS, mapOf } from './maps.js';
import { RACE, RACE_POINTS, reach } from './continents.js';

export const COLORS = ['R', 'O', 'Y', 'G', 'B', 'V', 'K', 'W'];
export const SHIP = '*';                       // the repair ship card stands in for any colour
export const ROUTE_POINTS = [0, 1, 2, 4, 6, 8, 10, 13, 16]; // by length. Only the World has an 8: Auckland to Cape Horn
export const LAST_CALL = 2;                    // this many or fewer left triggers the final round
export const HEAD_START = [0, 1, 1, 2, 2];     // extra opening cards by turn order, so going later is no handicap
export const LONGEST_BONUS = 5;
export const penalty = (pts) => Math.floor(pts / 2); // what an unfinished contract costs
export const MIN_PLAYERS = 2, MAX_PLAYERS = 5;
export const guardCost = (route) => Math.min(3, Math.ceil(route.len / 2)); // matching cards to protect a cable, if you have no repair ship: 1, 2 or 3 by length
export const LEASES = 2, LEASE = 3, TRADE = 3; // leases each, matching cards a lease costs, matching cards a trade costs
export const MEND = 3;                         // matching cards to mend a cut cable, if you have no repair ship
export const TROUBLE = ['shark', 'storm', 'anchor'];
export const gapFor = (players) => (players === 2 ? 5 : 3); // rounds from one piece of trouble to the next
export const QUIET_ROUNDS = 8;                        // no trouble until everyone has had this many turns
const SIZE = { atlantic: [12, 12], world: [16, 16] }; // cards of each color, repair ships
const MARKET = 5, HAND = 6;
export const FLUSH = 3;                        // this many face-up cards of one color and the whole row is swapped
export const TUNE = { flush: true, leases: true, once: true, guard: true, trade: true, share: true, turns: true }; // switches for tools/simulate.mjs only
export const DRAW = 3;                         // cards taken on a drawing turn, unless the room picks 2

export const cableFor = (map, players) => MAPS[map].cables - (map === 'world' && players === 5 ? 5 : 0); // five companies on one map: a little less each, so it ends on time

export class Game {
  // players: [{ id, name, bot }]; seed makes a game repeatable for tests.
  // opts.map: 'world' or 'atlantic'. opts.trouble: sharks, storms and anchors that cut cables.
  constructor(players, seed = Math.floor(Math.random() * 2 ** 31), { map = 'atlantic', trouble = false, draw = DRAW } = {}) {
    if (!MAPS[map]) throw new Error('No such map'); const { ROUTES, CONTRACTS } = MAPS[map], [PER_COLOR, SHIPS] = SIZE[map];
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error('2 to 5 players');
    const s = this.s = {
      map, draw: draw === 2 ? 2 : 3, troubleOn: !!trouble, trouble: null, aim: null, lastHit: -1, cut: ROUTES.map(() => false), rng: seed >>> 0, phase: 'setup', turn: 0, drawn: 0, turnsLeft: null, finalBy: null, seq: 0, turnNo: 1,
      players: players.map((p, i) => ({ id: p.id, name: p.name, bot: !!p.bot, face: p.face ?? i, seat: i, score: 0, cables: cableFor(map, players.length), hand: {}, contracts: [], offer: null, leases: [] })),
      owner: ROUTES.map(() => -1), deck: [], discard: [], market: [], contracts: CONTRACTS.map((c) => c.id), events: [], results: null, race: [], struck: [], held: false,
    };
    for (const c of COLORS) for (let i = 0; i < PER_COLOR; i++) s.deck.push(c);
    for (let i = 0; i < SHIPS; i++) s.deck.push(SHIP);
    this.shuffle(s.deck); this.shuffle(s.contracts);
    s.turn = Math.floor(this.rand() * s.players.length);
    for (const p of s.players) { const extra = HEAD_START[(p.seat - s.turn + s.players.length) % s.players.length]; for (let i = 0; i < HAND + extra; i++) this.give(p, s.deck.pop()); p.offer = s.contracts.splice(0, 3); }
    this.fillMarket();
  }
  get map() { return mapOf(this.s.map); }
  // Cable that is working right now: cut lines still belong to their owner but carry nothing.
  get live() { return this.s.owner.map((o, i) => (this.s.cut[i] ? -1 : o)); }
  // The same, as one company's contracts see it: rival cables it has leased count as its own.
  linked(seat) { const p = this.s.players[seat], live = this.live; for (const id of p.leases || []) if (live[id] >= 0) live[id] = seat; return live; }
  static load(state) { const g = Object.create(Game.prototype); g.s = state; return g; }

  rand() { // mulberry32
    let t = (this.s.rng = (this.s.rng + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }
  give(p, c) { p.hand[c] = (p.hand[c] || 0) + 1; }
  log(type, data) { this.s.events.push({ seq: ++this.s.seq, type, ...data }); if (this.s.events.length > 60) this.s.events.shift(); }

  drawDeck() {
    const s = this.s;
    if (!s.deck.length && s.discard.length) { s.deck = s.discard; s.discard = []; this.shuffle(s.deck); }
    return s.deck.pop();
  }
  fillMarket(tries = 0) {
    // Repair ships are never dealt face up: any that turn up are shuffled back into the mystery pile.
    const s = this.s, held = [];
    while (s.market.length < MARKET) { const c = this.drawDeck(); if (!c) break; if (c === SHIP) held.push(c); else s.market.push(c); }
    for (const c of held) s.deck.splice(Math.floor(this.rand() * (s.deck.length + 1)), 0, c);
    // Three or more of a color clog the row: sweep it away and deal five new ones.
    if (TUNE.flush && tries < 4 && s.market.length === MARKET && s.deck.length + s.discard.length >= 2 * MARKET && COLORS.some((c) => s.market.filter((m) => m === c).length >= FLUSH)) { s.discard.push(...s.market); s.market = []; this.fillMarket(tries + 1); if (!tries) this.log('flush', { p: s.turn }); }
  }

  get current() { return this.s.players[this.s.turn]; }
  player(id) { return this.s.players.find((p) => p.id === id); }

  // Every way this hand can pay for a route. Always spends as few ships as possible.
  static payments(route, hand) {
    const ships = hand[SHIP] || 0, out = [];
    for (const c of route.color === '*' ? COLORS : [route.color]) {
      const n = Math.min(hand[c] || 0, route.len);
      if (n > 0 && n + ships >= route.len) out.push({ color: c, cards: n, ships: route.len - n });
    }
    if (ships >= route.len) out.push({ color: SHIP, cards: 0, ships: route.len });
    return out.sort((a, b) => a.ships - b.ships);
  }
  static closed(route, owner, seat, count) {
    if (owner[route.id] >= 0) return 'That route is taken';
    if (route.twin !== null && owner[route.twin] === seat) return 'You already own the line beside it';
    if (route.twin !== null && count < 4 && owner[route.twin] >= 0) return 'Only one of these twin lines can be used with 2 or 3 players';
    return null;
  }

  canDraw() { const s = this.s; return s.deck.length + s.discard.length + s.market.length > 0; }
  mustPass() {
    const s = this.s, p = this.current;
    return !this.canDraw() && !this.map.ROUTES.some((r) => !Game.closed(r, s.owner, p.seat, s.players.length) && r.len <= p.cables && Game.payments(r, p.hand).length);
  }

  // Returns an error string, or null when the move was made.
  act(id, a) { const passes = this.s.passes, err = this.move(id, a); if (err) this.s.passes = passes; return err; } // a refused move changes nothing
  move(id, a) {
    if (!a || typeof a !== 'object' || (a.route !== undefined && !Number.isInteger(a.route))) return 'That move makes no sense';
    const s = this.s, p = this.player(id);
    if (!p || !a) return 'Not in this game';
    if (s.phase === 'over') return 'The game is over';
    if (a.type === 'keep') {
      if (!p.offer) return 'No contracts to choose from';
      const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])].filter((i) => p.offer.includes(i));
      const min = s.phase === 'setup' ? 2 : 1;
      if (ids.length < min) return `Keep at least ${min}`;
      p.contracts.push(...ids);
      s.contracts.push(...p.offer.filter((i) => !ids.includes(i)));
      p.offer = null;
      this.log('keep', { p: p.seat, n: ids.length });
      if (s.phase === 'setup') { if (s.players.every((q) => !q.offer)) { s.phase = 'play'; this.log('start', { p: s.turn }); } } else this.endTurn();
      return null;
    }
    if (s.phase !== 'play') return 'Waiting for everyone to choose contracts';
    if (p !== this.current) return 'Not your turn';
    if (p.offer) return 'Choose your contracts first';
    if (s.held && !['defend', 'done'].includes(a.type)) return 'Protect your cable or let it go';
    if (a.type === 'done') { if (!s.held) return 'Take your turn first'; this.endTurn(); return null; }
    if (a.type !== 'pass') s.passes = 0;
    if (a.type === 'draw') {
      if (a.slot === 'deck') {
        const c = this.drawDeck();
        if (!c) return 'The deck is empty';
        this.give(p, c); s.drawn++;
        this.log('draw', { p: p.seat, slot: 'deck' });
      } else {
        const c = Number.isInteger(a.slot) ? s.market[a.slot] : null;
        if (!c) return 'No card there';
        s.market.splice(a.slot, 1); this.fillMarket();
        if (s.market.length === MARKET) s.market.splice(a.slot, 0, s.market.pop()); // the new card goes where the old one was
        this.give(p, c); s.drawn++;
        this.log('draw', { p: p.seat, slot: a.slot, color: c });
      }
      if (s.drawn >= (s.draw || 2) || !this.canDraw()) this.endTurn();
      return null;
    }
    if (a.type === 'defend' || a.type === 'repair') { // free: neither one uses up your turn
      const fix = a.type === 'repair', id2 = fix ? a.route : s.trouble?.route;
      const mine = s.owner[id2] === p.seat || (TUNE.share && (p.leases || []).includes(id2)); // a tenant may look after a cable too
      if (!mine || (fix ? !s.cut[id2] : !s.trouble)) return fix ? 'That cable is not yours to repair' : 'Nothing of yours is in danger';
      const cost = a.color === SHIP ? 1 : fix ? MEND : TUNE.guard ? guardCost(this.map.ROUTES[id2]) : 2; if (!COLORS.includes(a.color) && a.color !== SHIP) return 'Choose a card to pay with';
      if ((p.hand[a.color] || 0) < cost) return 'You do not have the cards for that';
      p.hand[a.color] -= cost; for (let i = 0; i < cost; i++) s.discard.push(a.color);
      if (fix) s.cut[id2] = false; this.log(fix ? 'repair' : 'defend', { p: p.seat, route: id2, kind: s.trouble?.kind }); if (fix) this.checkRace(p);
      if (!fix) s.trouble = null; if (s.market.length < MARKET) this.fillMarket(); if (s.held) this.endTurn(); return null;
    }
    if (a.type === 'trade') { // free, once a turn: three of a color for one card of another
      if (!TUNE.trade) return 'No trading'; if (s.traded) return 'You already traded this turn'; if (!COLORS.includes(a.color) || !COLORS.includes(a.want) || a.color === a.want) return 'Choose two different colors';
      if ((p.hand[a.color] || 0) < TRADE) return `You need ${TRADE} matching cards to trade`; const from = s.discard.includes(a.want) ? s.discard : s.deck, at = from.indexOf(a.want); if (at < 0) return 'None of that color left';
      from.splice(at, 1); p.hand[a.color] -= TRADE; for (let i = 0; i < TRADE; i++) s.discard.push(a.color); this.give(p, a.want); s.traded = true; this.log('trade', { p: p.seat, color: a.color, want: a.want }); return null;
    }
    if (a.type === 'lease') { // free: pay to use one rival cable for your contracts, for the rest of the game
      const o = s.owner[a.route]; p.leases ||= []; if (!TUNE.leases || p.leases.length >= LEASES) return 'You have no leases left';
      if (!(o >= 0) || o === p.seat) return 'Only a rival\'s cable can be leased'; if (p.leases.includes(a.route)) return 'You already lease that cable';
      if (!COLORS.includes(a.color) || (p.hand[a.color] || 0) < LEASE) return `You need ${LEASE} matching cards for a lease`;
      p.hand[a.color] -= LEASE; for (let i = 0; i < LEASE; i++) s.discard.push(a.color); p.leases.push(a.route); if (s.market.length < MARKET) this.fillMarket();
      this.log('lease', { p: p.seat, route: a.route, from: o }); return null;
    }
    if (a.type === 'aim') { // free, like protecting: the company in last place picks the cable the trouble goes after
      if (s.aim?.seat !== p.seat) return 'The trouble is not yours to send';
      if (!this.targets(p.seat).includes(a.route)) return 'Choose a working cable of a rival' + (s.players.length > 2 ? ', and not the company that was hit last time' : '');
      this.send(a.route, p.seat); return null;
    }
    if (s.drawn) return 'Finish taking your cards first';
    if (a.type === 'claim') {
      const r = this.map.ROUTES[a.route];
      if (!r) return 'No such route';
      const shut = Game.closed(r, s.owner, p.seat, s.players.length); if (shut) return shut;
      if (r.len > p.cables) return 'Not enough cable left';
      const pay = Game.payments(r, p.hand).find((x) => x.color === a.color);
      if (!pay) return 'You do not have the cards for that';
      if (pay.cards) { p.hand[pay.color] -= pay.cards; for (let i = 0; i < pay.cards; i++) s.discard.push(pay.color); }
      if (pay.ships) { p.hand[SHIP] -= pay.ships; for (let i = 0; i < pay.ships; i++) s.discard.push(SHIP); }
      s.owner[r.id] = p.seat; p.cables -= r.len; p.score += ROUTE_POINTS[r.len];
      if (s.market.length < MARKET) this.fillMarket();
      this.log('claim', { p: p.seat, route: r.id }); this.checkRace(p);
      this.endTurn(); return null;
    }
    if (a.type === 'offer') {
      if (!s.contracts.length) return 'No contracts left';
      p.offer = s.contracts.splice(0, 3);
      this.log('offer', { p: p.seat }); return null;
    }
    if (a.type === 'pass') { if (!this.mustPass()) return 'You still have a move'; this.log('pass', { p: p.seat }); s.passes = (s.passes || 0) + 1; if (s.passes >= s.players.length) this.finish(); else this.endTurn(); return null; }
    return 'Unknown move';
  }

  endTurn() {
    const s = this.s, p = this.current;
    // Last chance: cards you just took can still save a cable that is about to be hit.
    if (s.trouble && !s.held && s.owner[s.trouble.route] === p.seat) { const need = guardCost(this.map.ROUTES[s.trouble.route]); if (p.hand[SHIP] || COLORS.some((c) => (p.hand[c] || 0) >= need)) { s.held = true; return; } }
    s.held = false;
    if (s.aim?.seat === p.seat) { const t = this.targets(p.seat); if (t.length) this.send(t[Math.floor(this.rand() * t.length)], p.seat); else s.aim = null; } // did not choose: the sea chooses
    s.drawn = 0; s.traded = false; s.turnNo++; s.rounds = Math.floor((s.turnNo - 1) / s.players.length);
    if (s.turnsLeft !== null) { if (--s.turnsLeft <= 0) return this.finish(); }
    else if (p.cables <= LAST_CALL) { s.turnsLeft = s.players.length; s.finalBy = p.seat; this.log('final', { p: p.seat }); }
    s.turn = (s.turn + 1) % s.players.length;
    if (s.troubleOn) this.brew();
  }

  // One piece of trouble at a time. Whoever is in last place sends it; if last place is shared, it goes to whichever of them plays latest in the round.
  // It is announced a full round before it strikes, so the owner always gets a turn to deal with it.
  brew() {
    const s = this.s, n = s.players.length;
    if (s.trouble && s.turnNo >= s.trouble.due) { const t = s.trouble; s.trouble = null; s.cut[t.route] = true; this.log('strike', { p: s.owner[t.route], route: t.route, kind: t.kind, by: t.by }); }
    if (s.trouble || s.aim || s.turnsLeft !== null || s.turnNo <= QUIET_ROUNDS * n || s.turnNo < (s.calm || 0) || (s.turnNo - 1) % n) return;
    // Nobody sends twice running (with 3 or more): then it falls to the next lowest, so staying last is not a plan.
    const may = s.players.filter((p) => !(TUNE.turns && n > 2 && p.seat === s.lastBy)), low = Math.min(...may.map((p) => p.score)), behind = may.filter((p) => p.score === low && this.targets(p.seat).length); if (!behind.length) return;
    behind.sort((a, b) => (b.seat - s.turn + n) % n - (a.seat - s.turn + n) % n); // a new round is starting, so s.turn is whoever plays first
    s.aim = { seat: behind[0].seat }; s.lastBy = behind[0].seat; s.calm = s.turnNo + n * (TUNE.guard ? gapFor(n) : 3); this.log('aiming', { p: s.aim.seat });
  }
  // Cables this company may send trouble after: any working cable of a rival, but with 3 or more players not the company hit last time.
  targets(seat) {
    const s = this.s, ok = (r, spare) => s.owner[r.id] >= 0 && s.owner[r.id] !== seat && !s.cut[r.id] && !(TUNE.once && s.struck?.includes(r.id)) && (spare || s.owner[r.id] !== s.lastHit);
    const t = this.map.ROUTES.filter((r) => ok(r, s.players.length < 3)); return (t.length ? t : this.map.ROUTES.filter((r) => ok(r, true))).map((r) => r.id);
  }
  send(route, by) {
    const s = this.s, r = this.map.ROUTES[route], kind = r.len <= 2 ? 'anchor' : TROUBLE[this.rand() < .75 ? 0 : 1];
    s.aim = null; s.lastHit = s.owner[route]; (s.struck ||= []).push(route); s.trouble = { route, kind, due: s.turnNo + s.players.length, by }; this.log('trouble', { p: s.owner[route], route, kind, by });
  }

  // First and second to join enough continents in one working network are paid on the spot, and keep it.
  checkRace(p) {
    const s = this.s, race = s.race ||= []; if (race.length >= RACE_POINTS.length || race.includes(p.seat) || reach(this.live, p.seat, s.map, this.map.ROUTES).names.size < RACE[s.map]) return;
    const pts = RACE_POINTS[race.length]; race.push(p.seat); p.score += pts; this.log('race', { p: p.seat, pts });
  }
  // Rounds until the next piece of trouble can be sent, or null when none is coming.
  get storm() { const s = this.s, n = s.players.length; if (!s.troubleOn || s.phase !== 'play' || s.turnsLeft !== null || s.trouble || s.aim) return null; return Math.max(1, Math.ceil((Math.max(QUIET_ROUNDS * n + 1, s.calm || 0) - s.turnNo) / n)); }

  finish() {
    const s = this.s, { ROUTES, CONTRACTS } = this.map, live = this.live; s.phase = 'over'; s.trouble = null; s.aim = null;
    const longest = s.players.map((p) => longestLine(live, p.seat, ROUTES)); const best = Math.max(...longest);
    s.results = s.players.map((p) => {
      const mine = this.linked(p.seat), contracts = p.contracts.map((id) => ({ id, done: connected(mine, p.seat, CONTRACTS[id].a, CONTRACTS[id].b, ROUTES) }));
      const won = contracts.filter((c) => c.done).reduce((t, c) => t + CONTRACTS[c.id].pts, 0);
      const lost = contracts.filter((c) => !c.done).reduce((t, c) => t + penalty(CONTRACTS[c.id].pts), 0);
      const bonus = best > 0 && longest[p.seat] === best ? LONGEST_BONUS : 0;
      const race = RACE_POINTS[(s.race || []).indexOf(p.seat)] || 0;
      return { seat: p.seat, routes: p.score - race, race, won, lost, longest: longest[p.seat], bonus, total: p.score + won - lost + bonus, contracts };
    }).sort((a, b) => b.total - a.total || b.contracts.filter((c) => c.done).length - a.contracts.filter((c) => c.done).length || b.longest - a.longest);
    for (const r of s.results) r.win = r.total === s.results[0].total; // equal totals share the win
    for (const r of s.results) s.players[r.seat].score = r.total;
    this.log('over', { p: s.results[0].seat });
  }

  // Everyone's longest unbroken line, worked out once per change.
  get lines() { if (this.lineSeq !== this.s.seq) { this.lineSeq = this.s.seq; const live = this.live; this.lineLen = this.s.players.map((p) => longestLine(live, p.seat, this.map.ROUTES)); } return this.lineLen; }
  get lands() { if (this.landSeq !== this.s.seq) { this.landSeq = this.s.seq; const live = this.live; this.landList = this.s.players.map((p) => [...reach(live, p.seat, this.s.map, this.map.ROUTES).names]); } return this.landList; }
  // What one player is allowed to see. Other hands and contracts are only ever counts.
  view(id) {
    const s = this.s, me = this.player(id), { ROUTES, CONTRACTS } = this.map, mine = me ? this.linked(me.seat) : null;
    return {
      map: s.map, draw: s.draw || 2, troubleOn: s.troubleOn, trouble: s.trouble, aim: s.aim || null, cut: s.cut.slice(),
      phase: s.phase, turn: s.turn, turnNo: s.turnNo, drawn: s.drawn, turnsLeft: s.turnsLeft, finalBy: s.finalBy,
      owner: s.owner.slice(), market: s.market.slice(), deck: s.deck.length + s.discard.length, contractsLeft: s.contracts.length,
      players: s.players.map((p) => ({ id: p.id, name: p.name, bot: p.bot, face: p.face, seat: p.seat, score: p.score, cables: p.cables, line: this.lines[p.seat], lands: this.lands[p.seat], cards: Object.values(p.hand).reduce((a, b) => a + b, 0), contracts: p.contracts.length, leases: (p.leases || []).slice(), choosing: !!p.offer })),
      events: s.events.slice(-30), results: s.results, race: (s.race || []).slice(), storm: this.storm,
      you: me ? { seat: me.seat, hand: { ...me.hand }, offer: me.offer && me.offer.slice(), contracts: me.contracts.map((c) => ({ id: c, done: connected(mine, me.seat, CONTRACTS[c].a, CONTRACTS[c].b, ROUTES) })), held: !!s.held && me === this.current, traded: !!s.traded, stock: COLORS.filter((c) => s.discard.includes(c) || s.deck.includes(c)), linked: mine, mustPass: s.phase === 'play' && me === this.current && !me.offer && !s.drawn && this.mustPass(), targets: s.aim?.seat === me.seat ? this.targets(me.seat) : null } : null,
    };
  }
}

export function linePath(owner, seat, a, b, ROUTES) { // city ids along this player's own cable, or null
  const from = { [a]: null }, q = [a];
  while (q.length) {
    const c = q.shift(); if (c === b) { const path = []; for (let k = b; from[k]; k = from[k].city) path.unshift(from[k]); return path; }
    for (const r of ROUTES) if (owner[r.id] === seat && (r.a === c || r.b === c)) { const n = r.a === c ? r.b : r.a; if (!(n in from)) { from[n] = { city: c, route: r.id }; q.push(n); } }
  }
  return null;
}
export const connected = (owner, seat, a, b, ROUTES) => !!linePath(owner, seat, a, b, ROUTES);

export function longestLine(owner, seat, ROUTES) {
  const mine = ROUTES.filter((r) => owner[r.id] === seat), at = {}, used = new Set(); let best = 0;
  for (const r of mine) { (at[r.a] ||= []).push(r); (at[r.b] ||= []).push(r); }
  const walk = (c, len) => { if (len > best) best = len; for (const r of at[c]) if (!used.has(r.id)) { used.add(r.id); walk(r.a === c ? r.b : r.a, len + r.len); used.delete(r.id); } };
  for (const c in at) walk(c, 0);
  return best;
}
// The same line, as [route, walked from its far end?] steps in order, for the camera to follow.
export function longestPath(owner, seat, ROUTES) {
  const mine = ROUTES.filter((r) => owner[r.id] === seat), at = {}, used = new Set(), path = []; let best = 0, out = [];
  for (const r of mine) { (at[r.a] ||= []).push(r); (at[r.b] ||= []).push(r); }
  const walk = (c, len) => { if (len > best) { best = len; out = path.slice(); } for (const r of at[c]) if (!used.has(r.id)) { used.add(r.id); path.push([r.id, r.a !== c]); walk(r.a === c ? r.b : r.a, len + r.len); path.pop(); used.delete(r.id); } };
  for (const c in at) walk(c, 0);
  return out;
}
