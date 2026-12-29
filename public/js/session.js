// Two ways to play the same rules: a local game against bots, or a room on the server.
import { Game } from '../../shared/engine.js';
import { BUILD } from '../../shared/version.js';
import { decide, BOT_NAMES } from '../../shared/bots.js';
import { MediaManager } from './media.js';

const SAVE = 'deepline.save';
export const SERVER = window.DEEPLINE_SERVER || ''; // the Windows app plays online through the website's server
export const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } } };

// How long a rival waits before each move, in ms: [start of turn, second card, after laying cable]
export const PACE = { slow: [2600, 1900, 2200], normal: [1500, 1150, 1300], fast: [600, 350, 300] };
export const pace = () => PACE[store.get('deepline.pace')] || PACE.normal;

export class LocalSession {
  // demo: bots only, runs behind the title screen
  constructor({ rivals = 2, level = 'medium', demo = false, resume = null, map = 'world', trouble = true, face = 0 }, hooks) {
    Object.assign(this, { level, demo, hooks });
    if (resume) { this.game = Game.load(resume.state); this.level = resume.level; }
    else { const rest = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => f !== face).sort(() => Math.random() - .5); this.game = new Game([{ id: 'me', name: demo ? BOT_NAMES[5] : 'You', bot: demo, face }, ...BOT_NAMES.slice(0, rivals).map((name, i) => ({ id: 'bot' + i, name, bot: true, face: rest[i] }))], undefined, { map, trouble }); }
  }
  static saved() { try { const s = JSON.parse(store.get(SAVE)); return (s?.v === 11 || (s?.v === 10 && s.state.map === 'world')) && s.state.phase !== 'over' ? s : null; } catch { return null; } }
  begin() { this.push(); }
  async send(a) { const err = this.game.act('me', a); if (!err) this.push(); return err; }
  push() {
    if (this.dead) return;
    const s = this.game.s;
    if (!this.demo) store.set(SAVE, s.phase === 'over' ? null : JSON.stringify({ v: 11, level: this.level, state: s }));
    this.hooks.view(this.game.view('me')); clearTimeout(this.timer);
    if (s.phase !== 'over') { const [turn, second, laid] = pace(), last = s.events.at(-1)?.type; this.timer = setTimeout(() => this.bot(), this.demo ? 700 : s.phase === 'setup' ? 250 : s.drawn ? second : turn + (last === 'claim' ? laid : 0)); }
  }
  bot() {
    if (this.dead) return;
    if (this.hooks.busy()) { this.timer = setTimeout(() => this.bot(), 150); return; }
    const s = this.game.s, p = s.phase === 'setup' ? s.players.find((q) => q.bot && q.offer) : this.game.current;
    if (!p?.bot) return;
    let err; try { err = this.game.act(p.id, decide(this.game.view(p.id), this.level)); } catch (e) { err = e; }
    if (err) { // never freeze the game on one bad bot move: make the plainest legal one instead
      console.error('bot move refused:', err); const plain = p.offer ? [{ type: 'keep', ids: p.offer }] : [{ type: 'done' }, { type: 'draw', slot: 'deck' }, { type: 'draw', slot: 0 }, { type: 'pass' }]; if (!plain.some((a) => !this.game.act(p.id, a))) return;
    }
    this.push();
  }
  close() { this.dead = true; clearTimeout(this.timer); }
}

export class OnlineSession {
  constructor(hooks) {
    this.hooks = hooks; this.online = true; this.key = store.get('deepline.key');
    if (!this.key) { this.key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); store.set('deepline.key', this.key); }
    const s = this.io = SERVER ? window.io(SERVER) : window.io();
    this.media = new MediaManager(s, { iceUrl: `${SERVER}/api/ice`, videoDevice: store.get('deepline.video'), audioDevice: store.get('deepline.audio'), outputDevice: store.get('deepline.output'), onRemoteVideo: () => hooks.faces(), onRemoteGone: () => hooks.faces(), onLocalStream: (st) => { this.self = st; hooks.faces(); }, onLevel: (pid, l) => hooks.level(pid, l), onFail: (pid) => hooks.noVideo(pid) });
    s.on('state', ({ view, left }) => { this.deadline = left ? Date.now() + left : 0; hooks.view(view); });
    s.on('room', (r) => { this.room = r; if (this.pid) this.media.syncMembers(r.open ? [] : r.members); hooks.room(r); });
    s.on('chatHistory', (l) => hooks.chat(l, true)); s.on('chat', (m) => hooks.chat([m]));
    s.on('kicked', () => hooks.gone('The host removed you from the room.'));
    s.on('disconnect', (why) => { if (this.dead) return; if (why === 'io server disconnect') { this.code = null; hooks.gone('This room is open in another tab or window.', true); } else hooks.lost(); });
    s.on('connect', () => { if (this.code) this.ask('join', { code: this.code, key: this.key, name: this.name, build: BUILD }).then((r) => (r.ok ? (this.pid = r.pid, this.media.setMyPid(r.pid), this.media.announce(), this.room && hooks.room(this.room), hooks.back()) : hooks.gone('That room has closed.'))); });
  }
  ask(ev, d) { return new Promise((r) => (d === undefined ? this.io.emit(ev, r) : this.io.emit(ev, d, r))); }
  async enter(name, code, face, extra = {}) { this.name = name; const r = await this.ask(code ? 'join' : 'create', { code, name, key: this.key, face, build: BUILD, ...extra }); if (r.ok) { this.code = r.code; this.pid = r.pid; this.media.setMyPid(r.pid); if (this.room) { this.media.syncMembers(this.room.open ? [] : this.room.members); this.hooks.room(this.room); } } return r.ok ? null : r.error; }
  async send(a) { const r = await this.ask('act', a); return r.ok ? null : r.error; }
  close() { this.dead = true; this.media.closeAll(); clearInterval(this.media.levelTimer); this.media.videoHost.remove(); if (this.code) this.io.emit('leave'); setTimeout(() => this.io.close(), 100); }
}
