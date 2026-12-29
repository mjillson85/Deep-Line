// Rooms: join codes, seats, reconnects, bots, turn clock, chat and camera signalling.
// Adapted from rooms.js in vegas-poker by GuinnessStache (MIT, see LICENSE-vegas-poker).
import { randomBytes, randomInt } from 'node:crypto';
import { Game, MIN_PLAYERS, MAX_PLAYERS } from '../shared/engine.js';
import { MAPS } from '../shared/maps.js';
import { decide, BOT_NAMES } from '../shared/bots.js';
import { QUICK } from '../shared/quick.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const CODE_LEN = 5;
const EMPTY_ROOM_TTL_MS = 10 * 60 * 1000;
const LEVELS = ['easy', 'medium', 'hard'];
export const CLOCK = { turn: 120_000, away: 12_000, bot: 1900, ghost: 20_000 };
export const rooms = new Map();

function makeCode() {
  for (let tries = 0; tries < 1000; tries++) {
    let c = '';
    for (let i = 0; i < CODE_LEN; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  throw new Error('Could not allocate room code');
}
export const cleanName = (n) => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 18) || 'Player';

// Open games anyone can join: still in the lobby, a free seat, and a host who is really there.
export function openGames() {
  return [...rooms.values()].filter((r) => r.open && !r.game && r.members.get(r.hostKey)?.connected && r.seated().length < MAX_PLAYERS).slice(-30).reverse()
    .map((r) => ({ code: r.code, host: r.members.get(r.hostKey).name, face: r.members.get(r.hostKey).face, map: r.settings.map, trouble: r.settings.trouble, seats: r.seated().length, max: MAX_PLAYERS }));
}

export class Room {
  // open: listed for strangers. Those rooms never carry cameras, mics or typed chat, and never connect players' computers to each other.
  constructor(io, { open = false, map } = {}) {
    this.io = io; this.open = open; this.banned = new Set(); this.code = makeCode();
    this.members = new Map(); // private key -> member
    this.hostKey = this.founder = null; this.game = null; this.settings = { map: 'world', trouble: true, draw: 3 }; this.timer = null; this.deadline = 0; this.chat = []; this.emptySince = Date.now();
    if (Object.hasOwn(MAPS, map || '')) this.settings.map = map;
    rooms.set(this.code, this);
  }
  list() { return [...this.members.values()]; }
  seated() { return this.list().filter((m) => m.seated); }
  byPid(pid) { return this.list().find((m) => m.pid === pid); }
  humansHere() { return this.list().some((m) => m.connected && !m.bot); }

  // An unused captain, for bots.
  freeFace() { const used = this.list().map((x) => x.face), left = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => !used.includes(f)); return left[randomInt(left.length || 1)] ?? 0; }
  join(socket, key, name, face) {
    let m = this.members.get(key);
    if (m) { // reconnect
      if (m.socketId && m.socketId !== socket.id) this.io.sockets.sockets.get(m.socketId)?.disconnect(true);
      m.socketId = socket.id; m.connected = true; if (key === this.founder && !this.open) this.hostKey = key; // the person who made the room gets it back
    } else if (this.game && (m = this.list().find((x) => x.bot && x.owner === key))) { // back after leaving: take the company over from the bot
      this.members.delete(m.key); Object.assign(m, { key, bot: undefined, owner: undefined, socketId: socket.id, connected: true, media: { cam: false, mic: false } });
      this.members.set(key, m); this.hostKey ||= key; this.game.player(m.pid).bot = false; this.system(`${m.name} is back.`);
    } else {
      m = { key, pid: randomBytes(6).toString('hex'), name: cleanName(name), face: Number.isInteger(face) && face >= 0 && face < 8 && !this.list().some((x) => x.face === face) ? face : this.freeFace(), socketId: socket.id, connected: true, media: { cam: false, mic: false }, seated: !this.game && this.seated().length < MAX_PLAYERS };
      this.members.set(key, m); this.hostKey ||= key; this.founder ||= key; if (key === this.founder && !this.open) this.hostKey = key;
      this.system(`${m.name} ${m.seated ? 'joined' : 'is watching'}.`);
    }
    socket.join(this.code); this.emptySince = 0;
    this.broadcast(); this.sendState(m); socket.emit('chatHistory', this.chat.slice(-50));
    this.tick();
    return m;
  }
  // Why someone can't come into an open room, or null.
  refuse({ key, listed }) {
    if (this.banned.has(key)) return 'The host removed you from that game. Pick another one.';
    if (this.members.has(key) || !listed) return null;
    return this.game ? 'That game just started. Pick another one.' : this.seated().length >= MAX_PLAYERS ? 'That game just filled up. Pick another one.' : null;
  }
  addBot(m, level) {
    if (m.key !== this.hostKey) return 'Only the host can add bots';
    if (this.game && this.game.s.phase !== 'over') return 'The game has started';
    if (this.seated().length >= MAX_PLAYERS) return 'The table is full';
    const taken = this.list().map((x) => x.name), pid = randomBytes(6).toString('hex');
    this.members.set('bot:' + pid, { key: 'bot:' + pid, pid, name: BOT_NAMES.find((n) => !taken.includes(n)) || 'Bot', face: this.freeFace(), connected: true, seated: true, bot: LEVELS.includes(level) ? level : 'medium', media: {} });
    this.broadcast(); return null;
  }
  configure(m, d) {
    if (m.key !== this.hostKey) return 'Only the host can change that';
    if (this.game && this.game.s.phase !== 'over') return 'The game has started';
    if (Object.hasOwn(MAPS, d?.map)) this.settings.map = d.map; if (typeof d?.trouble === 'boolean') this.settings.trouble = d.trouble; if (d?.draw === 2 || d?.draw === 3) this.settings.draw = d.draw;
    this.broadcast(); return null;
  }
  kick(m, pid) {
    if (m.key !== this.hostKey) return 'Only the host can do that';
    const t = this.byPid(pid); if (!t || t === m) return 'No such player';
    if (t.bot && this.game && this.game.s.phase !== 'over') return 'Bots stay until the game is over';
    if (t.socketId) { this.io.to(t.socketId).emit('kicked'); this.io.sockets.sockets.get(t.socketId)?.leave(this.code); }
    if (this.open && !t.bot) this.banned.add(t.key);
    this.leave(t, true); return null;
  }
  start(m) {
    if (m.key !== this.hostKey) return 'Only the host can start';
    if (this.game && this.game.s.phase !== 'over') return 'Already playing';
    for (const x of this.list()) if (!x.connected) this.members.delete(x.key);
    for (const x of this.list()) x.owner = undefined; // stand-ins still here are ordinary bots from now on
    for (const x of this.list()) if (!x.seated && this.seated().length < MAX_PLAYERS) x.seated = true;
    const who = this.seated();
    if (who.length < MIN_PLAYERS) return 'You need at least 2 companies. Invite a friend or add a bot.';
    this.game = new Game(who.map((x) => ({ id: x.pid, name: x.name, bot: !!x.bot, face: x.face })), undefined, this.settings);
    this.system('A new race for the seafloor begins.');
    this.broadcast(); this.push(); return null;
  }
  act(m, a) {
    if (!this.game) return 'The game has not started';
    m.idle = false;
    const err = this.game.act(m.pid, a);
    if (!err) this.push();
    return err;
  }
  leave(m, kicked = false) {
    this.io.to(this.code).emit('peerLeft', { pid: m.pid });
    const p = this.game?.s.phase !== 'over' && this.game?.player(m.pid);
    this.members.delete(m.key);
    if (p && !m.bot) { // a bot takes over their company so the others can finish
      p.bot = true; this.members.set('bot:' + m.pid, { ...m, key: 'bot:' + m.pid, owner: kicked ? undefined : m.key, bot: 'medium', socketId: null, connected: true, media: {} });
      this.system(`${m.name} left. A bot is running their company.`);
    } else this.system(`${m.name} left.`);
    if (this.hostKey === m.key) this.newHost();
    if (!this.list().some((x) => !x.bot) && !this.game) return this.destroy(); // nobody left and nothing to come back to
    if (!this.humansHere()) this.emptySince ||= Date.now();
    this.broadcast(); this.push();
  }
  disconnect(m) {
    m.connected = false; m.socketId = null; m.media = { cam: false, mic: false };
    this.io.to(this.code).emit('peerLeft', { pid: m.pid });
    if (!this.humansHere()) this.emptySince = Date.now();
    this.broadcast(); this.tick();
    setTimeout(() => {
      if (m.connected || this.members.get(m.key) !== m) return;
      if (this.open && !this.game) this.leave(m); // strangers shouldn't wait on an empty chair
      else if (this.hostKey === m.key && this.humansHere()) { this.newHost(); this.system(`${this.members.get(this.hostKey).name} is the host now.`); this.broadcast(); }
    }, CLOCK.ghost).unref();
  }
  newHost() { const h = this.list().filter((x) => !x.bot); this.hostKey = (h.find((x) => x.connected) || h[0])?.key || null; }

  // Whoever must move next gets a clock. Bots, and players who run out of time, are played by the bot brain.
  tick() {
    clearTimeout(this.timer); this.timer = null; this.deadline = 0;
    const g = this.game;
    if (!g || g.s.phase === 'over' || !this.humansHere()) return;
    const waiting = g.s.phase === 'setup' ? g.s.players.filter((p) => p.offer) : [g.current];
    const wait = (p) => { const m = this.byPid(p.id); return m?.bot ? CLOCK.bot : m?.connected && !m.idle ? CLOCK.turn : CLOCK.away; };
    const p = waiting.sort((a, b) => wait(a) - wait(b))[0], ms = wait(p);
    if (ms === CLOCK.turn) { const now = `${g.s.phase}:${g.s.turnNo}`; if (this.clockTurn !== now) { this.clockTurn = now; this.clockEnd = Date.now() + ms; } this.deadline = this.clockEnd; }
    this.timer = setTimeout(() => {
      const m = this.byPid(p.id); if (this.open && m && !m.bot) m.idle = true; // in an open game, someone who stops playing gets short turns until they move again
      let err; try { err = g.act(p.id, decide(g.view(p.id), m?.bot || 'medium')); } catch (e) { err = e; }
      if (err) { // never let one bad bot move stall or crash a room: make the plainest legal move instead
        console.error('bot move refused:', err); const offer = g.view(p.id).you?.offer;
        const plain = offer ? [{ type: 'keep', ids: offer }] : [{ type: 'done' }, { type: 'draw', slot: 'deck' }, ...g.s.market.map((_, slot) => ({ type: 'draw', slot })), { type: 'pass' }];
        if (!plain.some((a) => { try { return !g.act(p.id, a); } catch { return false; } })) { this.timer = setTimeout(() => this.push(), 5000); return; }
      }
      if (!m?.bot && m?.connected && this.late !== this.clockTurn) this.late = this.clockTurn, this.system(`${p.name} ran out of time, so the first mate moved for them.`);
      this.push();
    }, ms === CLOCK.turn ? Math.max(0, this.deadline - Date.now()) : ms);
  }
  push() { this.tick(); for (const m of this.members.values()) this.sendState(m); }

  system(text) { this.pushChat({ system: true, text }); }
  pushChat(msg) { msg.ts = Date.now(); this.chat.push(msg); if (this.chat.length > 200) this.chat.shift(); this.io.to(this.code).emit('chat', msg); }
  userChat(m, text) {
    text = String(text || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 240);
    if (this.open && !QUICK.includes(text)) return 'Open games only have the ready-made messages';
    if (!text || Date.now() - (m.lastChat || 0) < (this.open ? 2500 : 400)) return null;
    m.lastChat = Date.now(); this.pushChat({ pid: m.pid, name: m.name, text }); return null;
  }
  setMedia(m, media) { if (this.open) return 'Open games have no cameras or mics'; m.media = { cam: !!media?.cam, mic: !!media?.mic }; this.broadcast(); return null; }
  relaySignal(m, to, data) { if (this.open) return null; const t = this.byPid(to); if (t?.socketId) this.io.to(t.socketId).emit('rtc', { from: m.pid, data }); return null; }

  info() {
    return { code: this.code, open: this.open, hostPid: this.members.get(this.hostKey)?.pid || null, settings: this.settings, playing: !!this.game && this.game.s.phase !== 'over',
      members: this.list().map((m) => ({ pid: m.pid, name: m.name, face: m.face, seated: m.seated, connected: m.connected, bot: m.bot || null, media: m.media })) };
  }
  broadcast() { this.io.to(this.code).emit('room', this.info()); }
  sendState(m) { if (m.socketId && this.game) this.io.to(m.socketId).emit('state', { view: this.game.view(m.pid), left: this.deadline ? Math.max(0, this.deadline - Date.now()) : 0 }); }
  destroy() { clearTimeout(this.timer); rooms.delete(this.code); }
}

setInterval(() => { for (const r of rooms.values()) if (r.emptySince && Date.now() - r.emptySince > EMPTY_ROOM_TTL_MS) r.destroy(); }, 60_000).unref();
