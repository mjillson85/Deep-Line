// Deep Line rules engine. Pure data in, pure data out: the server and the browser run this same file.
import { MAPS, mapOf } from './maps.js';

export const COLORS = ['R', 'O', 'Y', 'G', 'B', 'V', 'K', 'W'];
export const SHIP = '*';                       // the repair ship card stands in for any colour
export const ROUTE_POINTS = [0, 1, 2, 4, 6, 8, 10];
export const LAST_CALL = 2;                    // this many or fewer left triggers the final round
export const HEAD_START = [0, 1, 1, 2, 2];     // extra opening cards by turn order, so going later is no handicap
export const LONGEST_BONUS = 10;
export const MIN_PLAYERS = 2, MAX_PLAYERS = 5;
export const GUARD = 2;                        // matching cards to protect a cable, if you have no repair ship
export const MEND = 3;                         // matching cards to mend a cut cable, if you have no repair ship
export const TROUBLE = ['shark', 'storm', 'anchor'];
const GAP = [0, 0, 4, 3, 3, 3];                 // rounds between warnings, by number of players
const QUIET_ROUNDS = 3;                        // no trouble until everyone has had this many turns
const SIZE = { atlantic: [12, 12], world: [16, 16] }; // cards of each color, repair ships
const MARKET = 5, HAND = 6;

export class Game {
  // players: [{ id, name, bot }]; seed makes a game repeatable for tests.
  // opts.map: 'world' or 'atlantic'. opts.trouble: sharks, storms and anchors that cut cables.
  constructor(players, seed = Math.floor(Math.random() * 2 ** 31), { map = 'atlantic', trouble = false } = {}) {
    if (!MAPS[map]) throw new Error('No such map'); const { ROUTES, CONTRACTS, cables: CABLES } = MAPS[map], [PER_COLOR, SHIPS] = SIZE[map];
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error('2 to 5 players');
    const s = this.s = {
      map, troubleOn: !!trouble, trouble: null, bag: [], cut: ROUTES.map(() => false), rng: seed >>> 0, phase: 'setup', turn: 0, drawn: 0, turnsLeft: null, finalBy: null, seq: 0, turnNo: 1,
      players: players.map((p, i) => ({ id: p.id, name: p.name, bot: !!p.bot, face: p.face ?? i, seat: i, score: 0, cables: CABLES, hand: {}, contracts: [], offer: null })),
      owner: ROUTES.map(() => -1), deck: [], discard: [], market: [], contracts: CONTRACTS.map((c) => c.id), events: [], results: null,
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
  fillMarket() {
    const s = this.s;
    for (let tries = 0; ; tries++) {
      while (s.market.length < MARKET) { const c = this.drawDeck(); if (!c) break; s.market.push(c); }
      // Three ships showing: sweep the market and deal it again.
      if (s.market.filter((c) => c === SHIP).length < 3 || tries >= 3) return;
      s.discard.push(...s.market); s.market = [];
    }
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

  canDraw(second = false) { const s = this.s; return s.deck.length + s.discard.length > 0 || s.market.some((c) => !second || c !== SHIP); }
  mustPass() {
    const s = this.s, p = this.current;
    return !this.canDraw() && !this.map.ROUTES.some((r) => !Game.closed(r, s.owner, p.seat, s.players.length) && r.len <= p.cables && Game.payments(r, p.hand).length);
  }

  // Returns an error string, or null when the move was made.
  act(id, a) {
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
        if (c === SHIP && s.drawn) return 'A face-up ship costs your whole draw';
        s.market.splice(a.slot, 1);
        const next = this.drawDeck(); if (next) s.market.splice(a.slot, 0, next);
        this.give(p, c); s.drawn += c === SHIP ? 2 : 1;
        this.log('draw', { p: p.seat, slot: a.slot, color: c });
        this.fillMarket();
      }
      if (s.drawn >= 2 || !this.canDraw(true)) this.endTurn();
      return null;
    }
    if (a.type === 'defend' || a.type === 'repair') { // free: neither one uses up your turn
      const fix = a.type === 'repair', id2 = fix ? a.route : s.trouble?.route;
      if (fix ? !(s.cut[id2] && s.owner[id2] === p.seat) : !(s.trouble && s.owner[id2] === p.seat)) return fix ? 'That cable is not yours to repair' : 'Nothing of yours is in danger';
      const cost = a.color === SHIP ? 1 : fix ? MEND : GUARD; if (!COLORS.includes(a.color) && a.color !== SHIP) return 'Choose a card to pay with';
      if ((p.hand[a.color] || 0) < cost) return 'You do not have the cards for that';
      p.hand[a.color] -= cost; for (let i = 0; i < cost; i++) s.discard.push(a.color);
      if (fix) s.cut[id2] = false; this.log(fix ? 'repair' : 'defend', { p: p.seat, route: id2, kind: s.trouble?.kind });
      if (!fix) s.trouble = null; if (s.market.length < MARKET) this.fillMarket(); return null;
    }
    if (s.drawn) return 'Take your second card first';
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
      this.log('claim', { p: p.seat, route: r.id });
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
    s.drawn = 0; s.turnNo++; s.rounds = Math.floor((s.turnNo - 1) / s.players.length);
    if (s.turnsLeft !== null) { if (--s.turnsLeft <= 0) return this.finish(); }
    else if (p.cables <= LAST_CALL) { s.turnsLeft = s.players.length; s.finalBy = p.seat; this.log('final', { p: p.seat }); }
    s.turn = (s.turn + 1) % s.players.length;
    if (s.troubleOn) this.brew();
  }

  // One piece of trouble at a time. It is announced a full round before it strikes, so its owner always gets a turn to deal with it.
  // Targets come out of a bag with every player in it once, so nobody is picked on.
  brew() {
    const s = this.s, n = s.players.length;
    if (s.trouble && s.turnNo >= s.trouble.due) { const t = s.trouble; s.trouble = null; s.cut[t.route] = true; this.log('strike', { p: s.owner[t.route], route: t.route, kind: t.kind }); }
    if (s.trouble || s.turnsLeft !== null || s.turnNo <= QUIET_ROUNDS * n || s.turnNo < (s.calm || 0) || (s.turnNo - 1) % n) return;
    if (!s.bag.length) { s.bag = s.players.map((p) => p.seat); this.shuffle(s.bag); }
    // Whoever is alone in last place is left in peace.
    const low = Math.min(...s.players.map((p) => p.score)), behind = s.players.filter((p) => p.score === low); if (behind.length === 1 && s.bag.at(-1) === behind[0].seat) { s.bag.pop(); if (!s.bag.length) return; }
    const seat = s.bag.pop(), mine = this.map.ROUTES.filter((r) => s.owner[r.id] === seat && !s.cut[r.id]); if (!mine.length) return;
    const r = mine[Math.floor(this.rand() * mine.length)], kind = r.len <= 2 ? 'anchor' : TROUBLE[Math.floor(this.rand() * 2)];
    s.trouble = { route: r.id, kind, due: s.turnNo + n }; s.calm = s.turnNo + n * GAP[n]; this.log('trouble', { p: seat, route: r.id, kind });
  }

  finish() {
    const s = this.s, { ROUTES, CONTRACTS } = this.map, live = this.live; s.phase = 'over'; s.trouble = null;
    const longest = s.players.map((p) => longestLine(live, p.seat, ROUTES)); const best = Math.max(...longest);
    s.results = s.players.map((p) => {
      const contracts = p.contracts.map((id) => ({ id, done: connected(live, p.seat, CONTRACTS[id].a, CONTRACTS[id].b, ROUTES) }));
      const won = contracts.filter((c) => c.done).reduce((t, c) => t + CONTRACTS[c.id].pts, 0);
      const lost = contracts.filter((c) => !c.done).reduce((t, c) => t + CONTRACTS[c.id].pts, 0);
      const bonus = best > 0 && longest[p.seat] === best ? LONGEST_BONUS : 0;
      return { seat: p.seat, routes: p.score, won, lost, longest: longest[p.seat], bonus, total: p.score + won - lost + bonus, contracts };
    }).sort((a, b) => b.total - a.total || b.contracts.filter((c) => c.done).length - a.contracts.filter((c) => c.done).length || b.longest - a.longest);
    for (const r of s.results) r.win = r.total === s.results[0].total; // equal totals share the win
    for (const r of s.results) s.players[r.seat].score = r.total;
    this.log('over', { p: s.results[0].seat });
  }

  // Everyone's longest unbroken line, worked out once per change.
  get lines() { if (this.lineSeq !== this.s.seq) { this.lineSeq = this.s.seq; const live = this.live; this.lineLen = this.s.players.map((p) => longestLine(live, p.seat, this.map.ROUTES)); } return this.lineLen; }
  // What one player is allowed to see. Other hands and contracts are only ever counts.
  view(id) {
    const s = this.s, me = this.player(id), { ROUTES, CONTRACTS } = this.map, live = this.live;
    return {
      map: s.map, troubleOn: s.troubleOn, trouble: s.trouble, cut: s.cut.slice(),
      phase: s.phase, turn: s.turn, turnNo: s.turnNo, drawn: s.drawn, turnsLeft: s.turnsLeft, finalBy: s.finalBy,
      owner: s.owner.slice(), market: s.market.slice(), deck: s.deck.length + s.discard.length, contractsLeft: s.contracts.length,
      players: s.players.map((p) => ({ id: p.id, name: p.name, bot: p.bot, face: p.face, seat: p.seat, score: p.score, cables: p.cables, line: this.lines[p.seat], cards: Object.values(p.hand).reduce((a, b) => a + b, 0), contracts: p.contracts.length, choosing: !!p.offer })),
      events: s.events.slice(-30), results: s.results,
      you: me ? { seat: me.seat, hand: { ...me.hand }, offer: me.offer && me.offer.slice(), contracts: me.contracts.map((c) => ({ id: c, done: connected(live, me.seat, CONTRACTS[c].a, CONTRACTS[c].b, ROUTES) })), mustPass: s.phase === 'play' && me === this.current && !me.offer && !s.drawn && this.mustPass() } : null,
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
