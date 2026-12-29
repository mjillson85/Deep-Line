// Recorded sound effects (all CC0, see sounds/CREDITS.txt), decoded once and mixed through one volume.
import { store } from './session.js';
const FILES = ['card1', 'card2', 'card3', 'card4', 'shuffle', 'paper', 'tap', 'lay', 'live', 'turn', 'win', 'storm', 'shark', 'anchor', 'cut', 'mend', 'guard', 'surf'];
let ctx = null, fx = null, bed = null, surf = null, n = 0; const buf = {}, want = {};
const load = (f) => (want[f] ||= fetch(new URL(`../sounds/${f}.mp3`, import.meta.url)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => (buf[f] = b)).catch(() => null));
function wake() { // browsers only allow sound after a click or tap
  if (!ctx) { try { ctx = new AudioContext(); } catch { return; } fx = ctx.createGain(); bed = ctx.createGain(); bed.gain.value = 0; const c = ctx.createDynamicsCompressor(); c.threshold.value = -12; c.ratio.value = 5; fx.connect(c); bed.connect(c); c.connect(ctx.destination); FILES.forEach(load); load('surf').then(ocean); }
  if (ctx.state === 'suspended') ctx.resume();
}
addEventListener('pointerdown', wake, { passive: true }); addEventListener('keydown', wake);
function ocean() { if (!ctx || !buf.surf) return; if (!surf) { surf = ctx.createBufferSource(); surf.buffer = buf.surf; surf.loop = true; surf.loopStart = .5; surf.loopEnd = 26.5; surf.connect(bed); surf.start(0, .5); } bed.gain.linearRampToValueAtTime(bed.gain.value, ctx.currentTime); bed.gain.linearRampToValueAtTime(sound.sea && !document.hidden ? .32 * sound.seaVol : 0, ctx.currentTime + 1.5); }
document.addEventListener('visibilitychange', ocean);
const LEVEL = { card: .55, shuffle: .5, paper: .5, tap: .5, lay: .6, live: .75, turn: .55, win: .8, storm: .8, shark: .8, anchor: .7, cut: .75, mend: .65, guard: .6 };
// far: something another player did, so keep it in the background.
export function sound(k, { far = false } = {}) {
  if (!sound.on || ctx?.state !== 'running') return; const b = buf[k === 'card' ? `card${(n++ % 4) + 1}` : k]; if (!b) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = k === 'card' || k === 'lay' ? .95 + Math.random() * .1 : 1; g.gain.value = LEVEL[k] * (far ? .45 : 1) * sound.vol * 1.25; s.connect(g).connect(fx); s.start();
}
const vol = (k, d) => { const x = parseFloat(store.get(k)); return x >= 0 && x <= 1 ? x : d; };
sound.vol = vol('deepline.vol', .8); sound.seaVol = vol('deepline.seavol', .5);
sound.setVol = (x) => { sound.vol = x; sound.on = x > 0; store.set('deepline.vol', String(x)); store.set('deepline.mute', sound.on ? null : '1'); };
sound.setSea = (x) => { sound.seaVol = x; sound.sea = x > 0; store.set('deepline.seavol', String(x)); store.set('deepline.nosea', sound.sea ? null : '1'); ocean(); };
sound.on = store.get('deepline.mute') !== '1'; sound.sea = store.get('deepline.nosea') !== '1';
