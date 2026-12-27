// The 3D board: the map on its table, routes, cable laying, trouble and the camera.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { mapOf } from '../../shared/maps.js';
import { PLAYER, CARD, TROUBLE } from './look.js';
import { pictureURL } from './landmarks.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TILT = .07, SLOT_Y = .15, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = (t) => t * t * (3 - 2 * t);

// Routes come from the map as points over open water. Everything drawn on a route (slots, cable, ship, sparks) follows them.
// WRAP is the width of a map whose left and right edges join up, or 0. "over" routes run past an edge; `pos` brings a point back onto the board.
let BOUNDS, CITIES, CITY, ROUTES, LAND, PLACES, LINES, WRAP, COMPASS, BLOBS, RANGES, INK, RIVERS, BORDERS, LAKES, SIGHTS, W, H, CX, CZ;
const home1 = (p) => { if (WRAP) { if (p.x < BOUNDS.x0) p.x += WRAP; else if (p.x > BOUNDS.x1) p.x -= WRAP; } return p; };
function useMap(m) {
  ({ BOUNDS, CITIES, CITY, ROUTES, LAND, PLACES, wrap: WRAP, compass: COMPASS, BLOBS, RANGES, INK, RIVERS, BORDERS, LAKES, SIGHTS } = m); W = BOUNDS.x1 - BOUNDS.x0; H = BOUNDS.z1 - BOUNDS.z0; CX = (BOUNDS.x0 + BOUNDS.x1) / 2; CZ = (BOUNDS.z0 + BOUNDS.z1) / 2;
  LINES = ROUTES.map((r) => {
  const c = new THREE.CatmullRomCurve3([], false, 'centripetal'); for (let i = 0; i < r.path.length; i += 2) c.points.push(V(r.path[i], 0, r.path[i + 1]));
  c.arcLengthDivisions = 200; const L = c.getLength(), trim = .18 / L, n = Math.ceil(L / .06);
  return { L: L * (1 - 2 * trim), at: (t) => c.getPointAt(Math.min(1, trim + (1 - 2 * trim) * Math.max(0, t))), dir: (t) => c.getTangentAt(Math.min(1, trim + (1 - 2 * trim) * t)).setY(0).normalize(), pts: Array.from({ length: n + 1 }, (_, i) => home1(c.getPointAt(i / n))), pos(t) { return home1(this.at(t)); } };
  });
}
// Flat strip along part of a route. parts: [[from, to], ...]
function strip(L, parts, half, y, step = 6) {
  const pos = [], uv = [], idx = [];
  for (const [t0, t1] of parts) for (let i = 0; i <= step; i++) { const u = i / step, t = t0 + (t1 - t0) * u, p = L.at(t), d = L.dir(t); for (const s of [-1, 1]) { pos.push(p.x - d.z * s * half, y, p.z + d.x * s * half); uv.push(u, s < 0 ? 1 : 0); } if (i < step) { const a = pos.length / 3 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c; }
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

// Coastlines with the corners taken off, as [x, z] points.
const smoothCoast = (p) => { const o = [], n = p.length / 2, edge = (x, z) => Math.abs(x - BOUNDS.x0) < .02 || Math.abs(x - BOUNDS.x1) < .02 || Math.abs(z - BOUNDS.z0) < .02 || Math.abs(z - BOUNDS.z1) < .02;
  for (let i = 0; i < n; i++) { const x = p[i * 2], z = p[i * 2 + 1], a = p[((i + 1) % n) * 2], b = p[((i + 1) % n) * 2 + 1]; if (edge(x, z)) o.push([x, z]); else { const q = p[((i + n - 1) % n) * 2], w = p[((i + n - 1) % n) * 2 + 1]; o.push([x + (q - x) * .22, z + (w - z) * .22], [x + (a - x) * .22, z + (b - z) * .22]); } } return o; };
const landPath = (S) => { const l = new Path2D(); for (const p of LAND) { smoothCoast(p).forEach(([x, z], i) => l[i ? 'lineTo' : 'moveTo']((x - BOUNDS.x0) * S, (z - BOUNDS.z0) * S)); l.closePath(); } return l; };
let seedN = 11; const rand = () => (seedN = (seedN * 16807) % 2147483647) / 2147483647;

// The land as a painted relief map: climate colors, deserts, snow, forests and mountain chains.
function landTexture() {
  const w = WRAP ? 3072 : 2048, S = w / W, h = Math.round(H * S), k = WRAP ? 1 : 1.35; seedN = 11;
  return tex(canvas(w, h, (g) => {
    const X = (x) => (x - BOUNDS.x0) * S, Z = (z) => (z - BOUNDS.z0) * S, base = g.createLinearGradient(0, 0, 0, h);
    [[0, '#b9c9a4'], [.14, '#84b56a'], [.32, '#8cc55c'], [.5, '#97c858'], [.62, '#74b94e'], [.8, '#8cc55c'], [1, '#94bd76']].forEach(([t, c]) => base.addColorStop(t, c)); g.fillStyle = base; g.fillRect(0, 0, w, h);
    const blob = (x, z, rx, rz, c, a) => { g.save(); g.translate(X(x), Z(z)); g.scale(rx * S, rz * S); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, c); q.addColorStop(.6, c); q.addColorStop(1, c + '00'); g.globalAlpha = a; g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
    for (const [kind, x, z, rx, rz] of BLOBS) { const c = { desert: '#e8c67c', snow: '#f4f7f4', forest: '#4b8a45' }[kind]; blob(x, z, rx * 1.15, rz * 1.15, c, kind === 'forest' ? .55 : .9); for (let i = 0; i < 6; i++) blob(x + (rand() - .5) * rx * 1.7, z + (rand() - .5) * rz * 1.7, rx * .4, rz * .4, c, .4); }
    for (let i = 0; i < 900; i++) blob(BOUNDS.x0 + rand() * W, BOUNDS.z0 + rand() * H, .1 + rand() * .35, .07 + rand() * .2, rand() < .5 ? '#ffffff' : '#2f5a26', .05);
    // farmland: a loose patchwork away from forests and sand
    for (let i = 0; i < (WRAP ? 420 : 260); i++) { const x = BOUNDS.x0 + rand() * W, z = BOUNDS.z0 + H * (.2 + rand() * .7); if (BLOBS.some(([, a, b, c, d]) => ((x - a) / c) ** 2 + ((z - b) / d) ** 2 < 1.3)) continue;
      g.save(); g.translate(X(x), Z(z)); g.rotate((rand() - .5) * .8); for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { if (rand() < .25) continue; const u = S * .062 * k; g.fillStyle = ['rgba(214,214,110,.5)', 'rgba(120,176,74,.55)', 'rgba(233,202,112,.45)', 'rgba(96,152,66,.5)'][Math.floor(rand() * 4)]; g.fillRect(a * u, b * u * .8, u * .92, u * .72); } g.restore(); }
    // borders: a faint dashed ink line
    g.save(); g.strokeStyle = 'rgba(70,46,20,.42)'; g.lineWidth = S * .013 * k; g.setLineDash([S * .05 * k, S * .035 * k]); for (const l of BORDERS) { g.beginPath(); for (let i = 0; i < l.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(l[i]), Z(l[i + 1])); g.stroke(); } g.restore();
    // rivers and lakes
    g.lineCap = g.lineJoin = 'round'; const river = () => { for (const c of RIVERS) { g.beginPath(); g.moveTo(X(c[0]), Z(c[1])); for (let i = 2; i < c.length - 2; i += 2) g.quadraticCurveTo(X(c[i]), Z(c[i + 1]), X((c[i] + c[i + 2]) / 2), Z((c[i + 1] + c[i + 3]) / 2)); g.lineTo(X(c.at(-2)), Z(c.at(-1))); g.stroke(); } };
    g.strokeStyle = 'rgba(40,84,40,.35)'; g.lineWidth = S * .05 * k; river(); g.strokeStyle = '#4aa3dc'; g.lineWidth = S * .027 * k; river();
    for (const [x, z, a, b] of LAKES) { // uneven shorelines, a thin sandy rim
      const j = Array.from({ length: 11 }, () => .78 + rand() * .4), rx = Math.max(a * S, 5), rz = Math.max(b * S, 5), pt = (i, m) => { const t = (i % 11) / 11 * Math.PI * 2, q = j[i % 11] * m; return [X(x) + Math.cos(t) * rx * q, Z(z) + Math.sin(t) * rz * q]; };
      for (const [m, c, pad] of [[1, '#e6d9a2', S * .022], [1, '#4aa3dc', 0]]) { g.beginPath(); for (let i = 0; i <= 11; i++) { const p = pt(i, m), n = pt(i + 1, m), mid = [(p[0] + n[0]) / 2, (p[1] + n[1]) / 2]; i ? g.quadraticCurveTo(...p, ...mid) : g.moveTo(...mid); } g.closePath(); if (pad) { g.strokeStyle = c; g.lineWidth = pad * 2; g.stroke(); } g.fillStyle = c; g.fill(); }
    }
    // dunes, trees
    for (const [kind, x, z, rx, rz] of BLOBS) for (let i = 0, n = Math.round(rx * rz * (kind === 'forest' ? 26 : 9) * k); i < n; i++) {
      const a = rand() * 7, d = Math.sqrt(rand()) * .92; if (SIGHTS.some(([, sx, sz, q]) => Math.hypot(x + Math.cos(a) * rx * d - sx, z + Math.sin(a) * rz * d - sz) < q * .42)) continue; const px = X(x + Math.cos(a) * rx * d), pz = Z(z + Math.sin(a) * rz * d), u = S * .034 * k;
      if (kind === 'forest') { g.fillStyle = 'rgba(28,62,26,.35)'; g.beginPath(); g.ellipse(px + u * .4, pz + u * .5, u, u * .45, 0, 0, 7); g.fill(); g.fillStyle = rand() < .5 ? '#3f7d3b' : '#356f38'; g.beginPath(); g.moveTo(px, pz - u * 1.9); g.lineTo(px + u, pz + u * .5); g.lineTo(px - u, pz + u * .5); g.fill(); }
      if (kind === 'desert') { g.strokeStyle = 'rgba(166,118,48,.5)'; g.lineWidth = S * .009; g.beginPath(); g.arc(px, pz + u, u * 1.5, 3.7, 5.7); g.stroke(); }
    }
    // mountains, back to front
    const peaks = []; for (const c of RANGES) for (let i = 0; i + 3 < c.length; i += 2) { const L = Math.hypot(c[i + 2] - c[i], c[i + 3] - c[i + 1]), n = Math.max(2, Math.round(L / (.15 * k))); for (let j = 0; j < n; j++) for (const o of [0, 1]) { if (o && rand() < .45) continue; const mx = c[i] + (c[i + 2] - c[i]) * j / n, mz = c[i + 1] + (c[i + 3] - c[i + 1]) * j / n; if (SIGHTS.some(([, sx, sz, q]) => Math.hypot(mx - sx, mz - sz) < q * .5)) continue; peaks.push([c[i] + (c[i + 2] - c[i]) * j / n + (rand() - .5) * .14 + o * .1, c[i + 1] + (c[i + 3] - c[i + 1]) * j / n + (rand() - .5) * .1 + o * .06, (.085 + rand() * .06) * k]); } }
    for (const [x, z, u] of peaks.sort((a, b) => a[1] - b[1])) { const px = X(x), pz = Z(z), q = u * S;
      g.fillStyle = 'rgba(40,40,20,.28)'; g.beginPath(); g.ellipse(px + q * .45, pz + q * .12, q * 1.1, q * .3, 0, 0, 7); g.fill();
      g.fillStyle = '#b79b74'; g.beginPath(); g.moveTo(px, pz - q * 1.5); g.lineTo(px + q * .15, pz + q * .2); g.lineTo(px - q, pz + q * .1); g.fill(); g.fillStyle = '#7d6248'; g.beginPath(); g.moveTo(px, pz - q * 1.5); g.lineTo(px + q, pz + q * .1); g.lineTo(px + q * .15, pz + q * .2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(px, pz - q * 1.5); g.lineTo(px + q * .38, pz - q * .9); g.lineTo(px + q * .12, pz - q * 1.02); g.lineTo(px - q * .08, pz - q * .82); g.lineTo(px - q * .38, pz - q * .92); g.fill(); }
    // beaches: a sandy rim just inside every coast
    const l = landPath(S); g.save(); g.clip(l); g.lineJoin = 'round'; g.strokeStyle = 'rgba(240,222,170,.55)'; g.lineWidth = S * .11 * k; g.stroke(l); g.strokeStyle = '#f3e3b4'; g.lineWidth = S * .05 * k; g.stroke(l); g.restore();
  }));
}
// White ink drawings for the emptier stretches of ocean.
const INKS = {
  whale: 'M-46 8C-44-14-20-24 6-20C24-17 34-8 42-10C48-12 48-22 58-26C58-18 56-12 52-8C58-8 64-10 70-8C66 0 56 2 48 0C38 14 14 20-10 20C-30 20-44 18-46 8zM-34 4a2 2 0 1 0 .1 0zM-46 10q14 6 30 2M-14 16q4 12-6 18q-4-8-4-16M-18-26q-2-10-12-10M-18-26q0-12 10-14',
  serpent: 'M-70 14q-2-26 14-30q14-2 14 10l-10-2q-2 2-4 8q4 8 2 14M-46 14q4-34 22-34t22 34M-34 14q2-20 10-20t10 20M8 14q3-26 17-26t17 26M18 14q2-14 7-14t7 14M50 14q2-18 14-18q8 0 8 8l-6-3q-4 4-4 13M-80 18q8-5 16 0t16 0t16 0t16 0t16 0t16 0t16 0t16 0t16 0t16 0M-58-10a1.6 1.6 0 1 0 .1 0z',
  ship: 'M-36 12h72q-6 18-16 20h-42q-10-4-14-20zM-14 12v-50M14 12v-58M-14-36q18 8 0 18q20 8 0 24M14-44q22 10 0 24q24 10 0 28M14 -46l14-4l-14-4M-36 12l-12-14M-52 34q8-5 16 0t16 0t16 0t16 0t16 0t16 0t10-2',
};

function seaTexture() {
  const w = WRAP ? 2600 : 1400, S = w / W, h = Math.round(H * S);
  return tex(canvas(w, h, (g) => {
    const deep = g.createRadialGradient(w * .5, h * .5, w * .1, w * .5, h * .5, w * .75); deep.addColorStop(0, '#0b4fa0'); deep.addColorStop(1, '#0d5cb2'); g.fillStyle = deep; g.fillRect(0, 0, w, h);
    const land = landPath(S); seedN = 5;
    // slow, dappled variation in the deep water
    for (let i = 0; i < 260; i++) { const x = rand() * w, y = rand() * h, q = (.5 + rand() * 1.8) * S, a = g.createRadialGradient(x, y, 0, x, y, q), c = rand() < .5 ? '10,40,96' : '40,130,205'; a.addColorStop(0, `rgba(${c},.12)`); a.addColorStop(1, `rgba(${c},0)`); g.fillStyle = a; g.fillRect(x - q, y - q, q * 2, q * 2); }
    // chart lines
    g.strokeStyle = 'rgba(255,255,255,.075)'; g.lineWidth = 2; const step = S * (WRAP ? 1.92 : 1.72); g.beginPath(); for (let x = step / 2; x < w; x += step) { g.moveTo(x, 0); g.lineTo(x, h); } for (let y = step / 2; y < h; y += step) { g.moveTo(0, y); g.lineTo(w, y); } g.stroke();
    g.save(); g.strokeStyle = 'rgba(255,255,255,.36)'; g.lineCap = g.lineJoin = 'round'; for (const [k, x, z, m] of INK) { g.save(); g.translate((x - BOUNDS.x0) * S, (z - BOUNDS.z0) * S); const q = S * .0105 * m; g.scale(q, q); g.lineWidth = 2.4; g.stroke(new Path2D(INKS[k])); g.restore(); } g.restore();
    g.lineJoin = 'round';
    // shallows: one soft fade to bright water, then a thin line of surf (no hard rings, they read as hills)
    for (let i = 14; i > 0; i--) { g.strokeStyle = 'rgba(64,178,226,.085)'; g.lineWidth = i * (WRAP ? .035 : .055) * S; g.stroke(land); }
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = .075 * S; g.stroke(land);
    // compass rose
    g.save(); g.translate(w * COMPASS[0], h * COMPASS[1]); if (WRAP) g.scale(1.15, 1.15); g.fillStyle = 'rgba(255,255,255,.7)'; g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 46, 0, 7); g.stroke();
    for (let i = 0; i < 8; i++) { g.beginPath(); const r = i % 2 ? 34 : 66; g.moveTo(0, -r); g.lineTo(8, -10); g.lineTo(-8, -10); g.fill(); g.rotate(Math.PI / 4); } g.restore();
  }));
}
const glowTex = () => tex(canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }));
const ribbonTex = () => tex(canvas(4, 64, (g) => { const r = g.createLinearGradient(0, 0, 0, 64); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(.5, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 4, 64); }));

function slotTexture(c) {
  const k = CARD[c];
  return tex(canvas(160, 48, (g) => {
    g.beginPath(); g.roundRect(2, 2, 156, 44, 12); g.fillStyle = c === 'K' || c === 'B' ? '#ffffff' : '#07203f'; g.fill();
    g.beginPath(); g.roundRect(7, 7, 146, 34, 8); g.fillStyle = c === '*' ? '#a9bfc0' : k.hex; g.fill();
    if (c !== '*') { g.translate(80 - 20, 24 - 13); g.scale(1.65, 1.08); g.fillStyle = k.ink; g.globalAlpha = .9; g.fill(new Path2D(k.path), 'evenodd'); }
  }));
}

function shipModel(hex) {
  const g = new THREE.Group(), m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .6 });
  const s = new THREE.Shape(); s.moveTo(-.3, -.1); s.lineTo(.14, -.1); s.quadraticCurveTo(.27, -.07, .36, 0); s.quadraticCurveTo(.27, .07, .14, .1); s.lineTo(-.3, .1); s.closePath();
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .11, bevelEnabled: false }), m('#20323a')); hull.rotation.x = -Math.PI / 2; g.add(hull);
  const add = (w, h, d, x, y, c) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m(c)); b.position.set(x, y, 0); g.add(b); return b; };
  add(.6, .025, .2, -.02, .115, hex); add(.17, .13, .14, .08, .19, '#fff6df'); add(.12, .06, .12, .09, .28, '#fff6df');
  const f = new THREE.Mesh(new THREE.CylinderGeometry(.03, .035, .14, 10), m(hex)); f.position.set(0, .31, 0); g.add(f);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .13, 16), m('#ffb648')); reel.rotation.x = Math.PI / 2; reel.position.set(-.17, .2, 0); g.add(reel);
  g.traverse((o) => { o.castShadow = o.isMesh; }); return g;
}

export class Board {
  constructor(host) {
    this.host = host; this.onRoute = null; this.anims = new Set(); this.time = 0;
    const R = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.shadowMap.enabled = true; R.shadowMap.autoUpdate = false; R.localClippingEnabled = true; host.prepend(R.domElement);
    // camera
    this.cam = new THREE.PerspectiveCamera(24, 1, .5, 120);
    const k = this.ctl = new MapControls(this.cam, R.domElement);
    Object.assign(k, { enableDamping: true, dampingFactor: .12, minDistance: 7, enableRotate: false, zoomToCursor: true });
    k.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    k.addEventListener('start', () => { this.fly = null; this.touched = true; });
    new ResizeObserver(() => this.resize()).observe(host);
    let down = null; const el = R.domElement;
    el.addEventListener('pointerdown', (e) => { down = down ? { many: true } : { x: e.clientX, y: e.clientY, t: performance.now() }; });
    addEventListener('pointercancel', () => { down = null; });
    el.addEventListener('pointerup', (e) => { const d = down; down = null; if (d && !d.many && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 9 && performance.now() - d.t < 600) this.pick(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons) el.style.cursor = this.hit(e) === null ? 'grab' : 'pointer'; });
    let last = performance.now(); const loop = (now) => { requestAnimationFrame(loop); if (document.hidden || this.paused || !this.scene) { last = now; return; } this.frame(Math.max(0, Math.min(.05, (now - last) / 1000))); last = now; }; requestAnimationFrame(loop);
  }

  // Put a map on the table. Everything from the last one is thrown away.
  load(id) {
    if (this.mapId === id) return; this.mapId = id; useMap(mapOf(id));
    this.scene?.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } });
    this.owner = ROUTES.map(() => -1); this.lines = {}; this.anims.clear(); this.ready = new Set(); this.places = null; this.trouble = null; this.touched = false;
    this.clip = WRAP ? [new THREE.Plane(V(1, 0, 0), -BOUNDS.x0), new THREE.Plane(V(-1, 0, 0), BOUNDS.x1)] : null;
    const S = this.scene = new THREE.Scene(); S.background = new THREE.Color('#120904');
    S.add(new THREE.HemisphereLight('#fff3da', '#1d5361', 1.9));
    const sun = new THREE.DirectionalLight('#ffe9c2', 2.4); sun.position.set(CX - 7, 11, CZ - 6); sun.target.position.set(CX, 0, CZ); sun.castShadow = true;
    const sx = W / 2 + 4, sz = H / 2 + 4; sun.shadow.mapSize.set(WRAP ? 4096 : 2048, 2048); Object.assign(sun.shadow.camera, { left: -sx, right: sx, top: sz, bottom: -sz, near: 1, far: 34 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .01; S.add(sun, sun.target);

    // sea, frame, land
    const flat = (w, h) => new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2);
    const sea = new THREE.Mesh(flat(W, H), new THREE.MeshStandardMaterial({ map: seaTexture(), roughness: .85 })); sea.position.set(CX, 0, CZ); sea.receiveShadow = true; S.add(sea);
    this.table(S, flat);
    const ripple = tex(canvas(256, 256, (g) => { g.strokeStyle = 'rgba(220,242,255,.95)'; g.lineWidth = 2.6; g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const x = (i * 97) % 256, y = (i * 61) % 256, w = 14 + (i * 13) % 26; for (const ox of [0, -256]) { g.beginPath(); g.moveTo(x + ox, y); g.quadraticCurveTo(x + ox + w / 4, y - 8, x + ox + w / 2, y); g.quadraticCurveTo(x + ox + w * .75, y - 8, x + ox + w, y); g.stroke(); } } }));
    ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping; ripple.repeat.set(Math.round(W / 2.1), Math.round(H / 2.1)); this.ripple = ripple;
    const rp = new THREE.Mesh(flat(W, H), new THREE.MeshBasicMaterial({ map: ripple, transparent: true, opacity: .34, depthWrite: false })); rp.position.set(CX, .012, CZ); S.add(rp);
    const landMap = landTexture(), landTop = new THREE.MeshStandardMaterial({ map: landMap, roughness: .95 }), grass = new THREE.MeshStandardMaterial({ color: '#7fae5c', roughness: .95 }), sand = new THREE.MeshStandardMaterial({ color: '#efdcaa', roughness: 1 }), landSide = new THREE.MeshStandardMaterial({ color: '#d9bd84', roughness: 1 });
    landMap.repeat.set(1 / W, 1 / H); landMap.offset.set(-BOUNDS.x0 / W, BOUNDS.z1 / H);
    for (const p of LAND) {
      const s = new THREE.Shape(); smoothCoast(p).forEach(([x, z], i) => s[i ? 'lineTo' : 'moveTo'](x, -z));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .1, bevelEnabled: false }).rotateX(-Math.PI / 2), [landTop, landSide]); m.castShadow = m.receiveShadow = true; S.add(m);
    }

    // route slots: one curved mesh per route
    const mats = {}; for (const c of Object.keys(CARD)) mats[c] = new THREE.MeshBasicMaterial({ map: slotTexture(c), transparent: true, toneMapped: false, side: THREE.DoubleSide });
    this.slot = ROUTES.map((r) => {
      let mat = mats[r.color]; if (r.over) { mat = mat.clone(); mat.clippingPlanes = this.clip; }
      const m = new THREE.Mesh(strip(LINES[r.id], Array.from({ length: r.len }, (_, i) => [(i + .04) / r.len, (i + .96) / r.len]), .08, SLOT_Y), mat); m.renderOrder = 1;
      const g = new THREE.Group(); g.add(...this.copies(r, m)); S.add(g); return g; });
    // landmarks: flat pictures lying just above the land, under the cables
    for (const [k, x, z, q] of [...SIGHTS].sort((a, b) => a[2] - b[2])) {
      const im = new Image(), m = new THREE.Mesh(flat(q * 1.14, q * 1.14), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); m.visible = false; m.position.set(x, .108, z); S.add(m);
      im.onload = () => { if (this.scene !== S) return; m.material.map = tex(canvas(256, 256, (g) => g.drawImage(im, 0, 0, 256, 256))); m.material.needsUpdate = true; m.visible = true; }; im.src = pictureURL(k, 256);
    }
    this.paintPlaces();
    const isle = new THREE.CylinderGeometry(.2, .23, .1, 11);
    for (const c of CITIES) if (c.isle) { for (const [k, y, mat] of [[1.14, .035, sand], [.94, .055, grass]]) { const m = new THREE.Mesh(isle, mat); m.position.set(c.x + .03, y, c.z - .02); m.scale.set(k, 1, k * .8); m.castShadow = m.receiveShadow = true; S.add(m); } }

    // cities
    const gt = this.glow = glowTex(); this.ribbon = ribbonTex(); this.city = {};
    const base = new THREE.CylinderGeometry(.115, .13, .06, 24), cap = new THREE.CylinderGeometry(.075, .085, .06, 24), dark = new THREE.MeshStandardMaterial({ color: '#0c2238' });
    for (const c of CITIES) {
      const a = new THREE.Mesh(base, dark), b = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: '#fff6df', emissive: '#fff6df', emissiveIntensity: .25 }));
      a.position.set(c.x, .16, c.z); b.position.set(c.x, .21, c.z); a.castShadow = true; S.add(a, b); this.city[c.id] = { cap: b, label: this.label(c) };
    }
    this.marks = new THREE.Group(); S.add(this.marks);
    this.badges = new THREE.Group(); S.add(this.badges); this.renderer.shadowMap.needsUpdate = true; this.resize();
  }

  paintPlaces() { // names painted on the chart
    if (this.places) { this.scene.remove(this.places); this.places.children.forEach((m) => m.material.map.dispose()); } const G = this.places = new THREE.Group(); this.scene.add(G);
    for (const p of PLACES) {
      const cv = canvas(900, 110, (g) => { g.font = '400 84px Righteous, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = p.sea ? '#cfe9ff' : '#2c4a1c'; if (!p.sea) { g.strokeStyle = 'rgba(240,246,214,.28)'; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeText(p.t, 450, 58); } g.fillText(p.t, 450, 58); });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6 * p.s, .318 * p.s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex(cv), transparent: true, opacity: p.sea ? .55 : .78, depthWrite: false })); m.position.set(p.x, p.sea ? .02 : .104, p.z); G.add(m);
    }
  }
  // A route that runs off the edge is drawn twice more, one board-width to each side, and trimmed at the frame.
  copies(r, o) { return r.over ? [o, ...[-WRAP, WRAP].map((dx) => { const c = o.clone(); c.position.x += dx; return c; })] : [o]; }
  // A wooden table in a dim room, the board in a brass-trimmed frame, and a few things left lying around.
  table(S, flat) {
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...o }), add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; S.add(m); return m; };
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const wood = tex(canvas(1024, 1024, (g) => {
      for (let k = 0; k < 6; k++) { const y = k * 171; g.fillStyle = ['#7a4524', '#6f3d1f', '#824b28', '#744021', '#7d4826', '#6a3a1d'][k]; g.fillRect(0, y, 1024, 171);
        for (let i = 0; i < 46; i++) { g.strokeStyle = `rgba(${rnd() < .5 ? '40,16,4' : '190,120,70'},${.05 + rnd() * .12})`; g.lineWidth = 1 + rnd() * 2.5; const q = y + rnd() * 171, w = rnd() * 7; g.beginPath(); g.moveTo(0, q); g.bezierCurveTo(340, q + w, 680, q - w, 1024, q); g.stroke(); }
        g.fillStyle = 'rgba(25,8,0,.6)'; g.fillRect(0, y, 1024, 3); g.fillRect((k * 397) % 1024, y, 3, 171); }
    })); wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(5, 5);
    const top = add(flat(60, 60), new THREE.MeshStandardMaterial({ map: wood, roughness: .62 }), CX, -.4, CZ); top.castShadow = false;
    const shade = tex(canvas(256, 256, (g) => { const q = g.createRadialGradient(128, 128, 30, 128, 128, 128); q.addColorStop(0, 'rgba(8,4,2,0)'); q.addColorStop(.5, 'rgba(8,4,2,.45)'); q.addColorStop(1, 'rgba(8,4,2,.93)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); }));
    const dim = new THREE.Mesh(flat(60, 60), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); dim.position.set(CX, -.39, CZ); S.add(dim);
    add(new THREE.BoxGeometry(W + .62, .34, H + .62), std('#3a1d0e', { roughness: .5 }), CX, -.215, CZ);
    add(new THREE.BoxGeometry(W + .2, .05, H + .2), std('#d9a441', { metalness: .35, roughness: .4 }), CX, -.029, CZ);
    const x0 = BOUNDS.x0 - .9, x1 = BOUNDS.x1 + .9, z0 = BOUNDS.z0 - 1.15, z1 = BOUNDS.z1 + 1.1;
    const reel = (x, z, hex, k = 1, turn = 0) => { // a cable drum lying on its side
      const g = new THREE.Group(); for (const [ra, h, y, c] of [[.45, .08, -.32, '#e9cf9a'], [.36, .56, 0, hex], [.45, .08, .32, '#e9cf9a'], [.1, .76, 0, '#3a1d0e']]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(ra, ra, h, 30), std(c)); m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); }
      for (let i = -3; i <= 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(.36, .036, 6, 30), std(hex)); t.rotation.x = Math.PI / 2; t.position.y = i * .078; t.castShadow = true; g.add(t); }
      g.rotation.set(0, turn, Math.PI / 2); g.scale.setScalar(k); g.position.set(x, -.4 + .45 * k, z); S.add(g); };
    reel(x0 + 1.5, z1, '#d2333c'); reel(x0 + 2.75, z1 + .1, '#f2c12e', .85, .5); reel(x1 - 1.6, z0, '#2b78cf', 1, -.35); reel(x0 - .1, z0 + 3, '#2f9550', 1, 1.4); reel(x1 + .2, z1 - 2.6, '#8450c4', .9, 1.1);
    const mx = x0 + 1.7, mz = z0; add(new THREE.CylinderGeometry(.4, .34, .7, 32), std('#f4ead2'), mx, -.05, mz); add(new THREE.CylinderGeometry(.34, .34, .02, 32), std('#2a1206', { roughness: .25 }), mx, .295, mz); const ear = add(new THREE.TorusGeometry(.2, .06, 10, 24), std('#f4ead2'), mx + .45, -.05, mz); ear.rotation.y = .4;
  }

  label(c) {
    const f = 30, cv = canvas(8, 8, () => {}), g = cv.getContext('2d'), font = `600 ${f}px Jost, sans-serif`; g.font = font;
    const w = Math.ceil(g.measureText(c.name).width) + 14; cv.width = w; cv.height = 42; g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = 'rgba(6,20,40,.92)'; g.lineWidth = 8; g.strokeText(c.name, 7, 22); g.fillStyle = '#fff8e6'; g.fillText(c.name, 7, 22);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(cv), sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false })); s.userData = { w, h: 42 }; s.renderOrder = 6;
    const m = { l: [1.09, .5], r: [-.09, .5], t: [.5, -.3], b: [.5, 1.3] }[c.side]; if (c.side === 'l' || c.side === 'r') m[0] = c.side === 'l' ? 1 + 18 / w : -18 / w;
    s.center.set(m[0], m[1]); s.position.set(c.x, .2, c.z); this.scene.add(s); return s;
  }

  // Crowded names wait until you zoom in. Cities in your contracts always win the space.
  tidyLabels() {
    const w = this.host.clientWidth, h = this.host.clientHeight, f = h / (2 * Math.tan(this.cam.fov * Math.PI / 360)), kept = [], rank = (c) => (this.keen?.has(c.id) ? 0 : ['nyc', 'mia', 'rio', 'lis', 'sju', 'bos', 'ccs', 'hav', 'tyo', 'syd', 'cpt', 'sfo', 'hnl', 'sou', 'pan', 'bom'].includes(c.id) ? 1 : 2);
    for (const c of CITIES.slice().sort((a, b) => rank(a) - rank(b))) {
      const s = this.city[c.id].label, q = s.position.clone().project(this.cam), W = s.scale.x * f, H = s.scale.y * f, x = (q.x + 1) / 2 * w - s.center.x * W, y = (1 - q.y) / 2 * h - (1 - s.center.y) * H;
      s.visible = !kept.some((k) => x < k.x + k.W - 3 && x + W - 3 > k.x && y < k.y + k.H * .6 && y + H * .6 > k.y); if (s.visible) kept.push({ x, y, W, H });
    }
  }
  relabel() { if (!this.scene) return; this.paintPlaces(); for (const c of CITIES) { const o = this.city[c.id]; this.scene.remove(o.label); o.label.material.map.dispose(); o.label = this.label(c); } this.resize(); }

  resize() {
    if (!this.scene) return; const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    const px = Math.max(10.5, Math.min(14, w / (WRAP ? 95 : 38))), k = (px / 30) * 2 * Math.tan(this.cam.fov * Math.PI / 360) / h;
    for (const c of CITIES) { const s = this.city[c.id].label; s.scale.set(s.userData.w * k, s.userData.h * k, 1); }
    // The board is fitted to the part of the table that panels don't cover.
    const { l = 0, r = 0, t: it = 0, b = 0 } = this.inset || {}, iw = Math.max(200, w - l - r), ih = Math.max(160, h - it - b); this.inner = { w: iw, h: ih, H: h };
    if (l || r || it || b) this.cam.setViewOffset(w, h, (r - l) / 2, (b - it) / 2, w, h); else this.cam.clearViewOffset();
    const t = Math.tan(this.cam.fov * Math.PI / 360), tall = (H / 2 + .42) / (t * ih / h), across = (W / 2 + .36) / (t * iw / h); this.far = Math.max(tall, across) + .9; this.ctl.maxDistance = this.far;
    this.start = across > tall * 1.7 ? tall + .9 : this.far; // on a phone the world opens zoomed in, ready to slide
    if (!this.touched) this.home(true);
  }
  setInset(l, r, t = 0, b = 0) { const n = { l, r, t, b }; if (JSON.stringify(n) === JSON.stringify(this.inset)) return; this.inset = n; this.resize(); }
  home(now, all) { this.go(V(CX, 0, CZ), all ? this.far : this.start, TILT, now); this.touched = false; }
  go(target, dist, tilt = TILT, now = false) {
    const pos = V(target.x, Math.cos(tilt) * dist, target.z + Math.sin(tilt) * dist);
    if (now || calm) { this.cam.position.copy(pos); this.ctl.target.copy(target); this.fly = null; this.ctl.update(); return; }
    this.fly = { t: 0, p0: this.cam.position.clone(), t0: this.ctl.target.clone(), p1: pos, t1: target };
  }
  // Show these cities, zoomed as close as fits.
  focus(ids, covered = 0) {
    const p = ids.map((i) => CITY[i]), x0 = Math.min(...p.map((c) => c.x)), x1 = Math.max(...p.map((c) => c.x)), z0 = Math.min(...p.map((c) => c.z)), z1 = Math.max(...p.map((c) => c.z)), t = Math.tan(this.cam.fov * Math.PI / 360);
    if (WRAP && x1 - x0 > W * .62) { this.home(false, true); return; }
    const h = this.host.clientHeight, open = Math.max(.35, 1 - covered / h);
    const d = Math.min(this.far, Math.max((z1 - z0 + 2.4) / 2 / (t * this.inner.h / this.inner.H) / open, (x1 - x0 + 2.4) / 2 / (t * this.inner.w / this.inner.H), WRAP ? 13 : 10)); this.touched = true; this.go(V((x0 + x1) / 2, 0, (z0 + z1) / 2 + (1 - open) * d * t), d);
  }

  placeSlots(r, lift = 0) { const m = this.slot[r.id]; m.position.y = lift; m.visible = this.owner[r.id] < 0; }
  setReady(ids) { for (const id of this.ready) if (!ids.includes(id)) this.placeSlots(ROUTES[id]); this.ready = new Set(ids); if (calm) for (const id of ids) this.placeSlots(ROUTES[id], .09); }

  hit(e) {
    const b = this.renderer.domElement.getBoundingClientRect(), n = new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2);
    const rc = new THREE.Raycaster(); rc.setFromCamera(n, this.cam); const p = rc.ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -SLOT_Y), V()); if (!p) return null;
    const unit = 2 * Math.tan(this.cam.fov * Math.PI / 360) * this.cam.position.distanceTo(p) / b.height; let best = null, bd = Math.max(.16, unit * (e.pointerType === 'mouse' ? 10 : 20));
    LINES.forEach((L, id) => { for (let i = 1; i < L.pts.length - 1; i++) { const d = Math.hypot(L.pts[i].x - p.x, L.pts[i].z - p.z); if (d < bd) { bd = d; best = id; } } });
    return best;
  }
  pick(e) { this.onRoute?.(this.hit(e)); }

  // Bring the board in line with a new game state; anything in `animate` gets laid by ship.
  sync(owner, animate = []) {
    ROUTES.forEach((r) => {
      const was = this.owner[r.id], now = owner[r.id]; if (was === now) return;
      this.owner[r.id] = now; if (this.lines[r.id]) { this.scene.remove(this.lines[r.id].g); this.lines[r.id].g.traverse((o) => o.geometry?.dispose()); delete this.lines[r.id]; }
      this.ready.delete(r.id); this.placeSlots(r); if (now >= 0) this.lay(r, now, animate.includes(r.id) && !calm);
    });
  }
  lay(r, seat, animate) {
    const L = LINES[r.id], hex = PLAYER[seat], g = new THREE.Group(), y = .19;
    const path = new THREE.CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => L.at(i / 40).setY(y))), N = 80;
    const tube = new THREE.Mesh(new THREE.TubeGeometry(path, N, .042, 7), new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: .55, roughness: .4 })); tube.castShadow = true;
    const rg = strip(L, [[0, 1]], .2, y - .045, N), idx = rg.index.array;
    const glow = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: this.ribbon, color: hex, transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); glow.renderOrder = 2;
    const beads = Array.from({ length: r.len }, (_, i) => { const b = new THREE.Mesh(new THREE.CapsuleGeometry(.068, .1, 3, 10), new THREE.MeshStandardMaterial({ color: '#fff8e6', emissive: hex, emissiveIntensity: .35 })), t = (i + .5) / r.len, d = L.dir(t); b.position.copy(L.at(t).setY(y)); b.rotation.set(0, -Math.atan2(d.z, d.x), Math.PI / 2); b.castShadow = true; return b; });
    const pulse = this.spark(hex, .3), body = new THREE.Group(); body.add(tube, glow, ...beads); if (r.over) body.traverse((o) => { if (o.material) o.material.clippingPlanes = this.clip; }); const all = this.copies(r, body), show = (f) => all.forEach((c) => c.children.slice(2).forEach((q, i) => { q.visible = f(i); })); g.add(...all, pulse); this.scene.add(g); const line = this.lines[r.id] = { g, L, pulse, off: (r.id * .37) % 1, y, hex, tube, glow, beads }; if (this.cut?.[r.id]) this.dim(line, true);
    if (!animate) { this.renderer.shadowMap.needsUpdate = true; return; }
    const ship = shipModel(hex); this.scene.add(ship); pulse.visible = false; show(() => false); const ti = tube.geometry.index.count, gi = idx.length;
    this.run(.9 + r.len * .22, (t) => {
      const k = smooth(Math.min(1, t / .9)), p = L.pos(k), d = L.dir(k); ship.position.set(p.x, .2 + Math.sin(this.time * 7) * .012, p.z); ship.rotation.y = -Math.atan2(d.z, d.x); ship.scale.setScalar(1.25 * (t < .9 ? Math.min(1, t * 8) : (1 - t) * 10));
      tube.geometry.setDrawRange(0, Math.floor(N * k) * ti / N); rg.setDrawRange(0, Math.floor(N * k) * gi / N); show((i) => k > (i + .5) / r.len);
    }, () => { this.scene.remove(ship); tube.geometry.setDrawRange(0, Infinity); rg.setDrawRange(0, Infinity); show(() => true); if (this.lines[r.id] === line) pulse.visible = !this.cut?.[r.id]; this.renderer.shadowMap.needsUpdate = true; });
  }
  spark(hex, size) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: new THREE.Color(hex).lerp(new THREE.Color('#fff'), .45), transparent: true, depthTest: false, toneMapped: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(size); s.renderOrder = 4; return s; }

  // ---- trouble at sea ----
  badge(path, fill, ring, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(canvas(128, 128, (g) => { g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 9; g.strokeStyle = ring; g.stroke(); g.translate(28, 28); g.scale(3, 3); g.fillStyle = '#fff'; g.fill(new Path2D(path), 'evenodd'); })), depthTest: false, transparent: true, toneMapped: false })); s.scale.setScalar(size); s.renderOrder = 7; return s;
  }
  dim(line, cut) { const m = line.tube.material, h = cut ? '#4a535c' : line.hex; m.color.set(h); m.emissive.set(cut ? '#000' : line.hex); line.glow.material.opacity = cut ? 0 : .55; line.beads.forEach((b) => { b.material.color.set(cut ? '#6d757c' : '#fff8e6'); b.material.emissive.set(cut ? '#000' : line.hex); }); line.pulse.visible = !cut; }
  // t: { route, kind } or null. cut: true for every broken cable. hit: this trouble struck just now.
  setTrouble(t, cut, hit) {
    const was = this.cut || []; this.cut = cut; ROUTES.forEach((r) => { if (!!was[r.id] !== !!cut[r.id] && this.lines[r.id]) this.dim(this.lines[r.id], cut[r.id]); });
    for (const o of this.badges.children) { o.material.map.dispose(); o.material.dispose(); } this.badges.clear(); this.trouble = null; const big = WRAP ? 1 : .9;
    ROUTES.forEach((r) => { if (cut[r.id]) { const b = this.badge('M5 3l7 6 7-6 2 2-6 7 6 7-2 2-7-6-7 6-2-2 6-7-6-7z', '#c3212b', '#fff', .42 * big); b.position.copy(LINES[r.id].pos(.5).setY(.32)); this.badges.add(b); } });
    if (t) { const b = this.badge(TROUBLE[t.kind].path, '#0d1b30', '#ff4d3d', .8 * big), c = LINES[t.route].pos(.5); b.position.copy(c.setY(.5)); this.badges.add(b); this.trouble = { b, c: c.clone(), kind: t.kind }; }
    if (hit && !calm) { const b = this.badge(TROUBLE[hit.kind].path, '#c3212b', '#fff', 1), c = LINES[hit.route].pos(.5).setY(.6); this.scene.add(b); b.position.copy(c);
      this.run(1.3, (k) => { b.scale.setScalar(big * (k < .35 ? 2.6 - k * 4 : 1.2 + Math.sin(k * 60) * .12 * (1 - k))); b.position.x = c.x + (k > .35 ? Math.sin(k * 70) * .09 * (1 - k) : 0); b.material.opacity = k > .8 ? (1 - k) * 5 : 1; }, () => { this.scene.remove(b); b.material.map.dispose(); b.material.dispose(); }); }
  }

  // A contract just went live: a big pulse runs from one city to the other.
  burst(path, hex) {
    if (!path?.length || calm) return; const s = [0, 1, 2, 3, 4].map((i) => { const k = this.spark(hex, .75 - i * .12); this.scene.add(k); return k; }), total = path.length;
    this.run(.55 * total + .5, (t) => s.forEach((k, i) => { const u = Math.max(0, Math.min(total - 1e-4, t * (total + .3) - i * .06)), n = Math.floor(u), { city, route } = path[n], f = ROUTES[route].a === city ? u - n : 1 - (u - n); k.position.copy(LINES[route].pos(f).setY(.24)); k.material.opacity = t > .94 ? (1 - t) * 16 : 1; }), () => s.forEach((k) => this.scene.remove(k)));
  }
  run(sec, step, done) { this.anims.add({ t: 0, sec, step, done }); }
  get busy() { return this.anims.size > 0; }

  // Colour the cities you have business with, and optionally arc between two of them.
  mark(open, done, arcs = []) {
    if (!this.scene) return;
    this.keen = new Set([...open, ...done, ...arcs.flat()]);
    for (const c of CITIES) { const m = this.city[c.id].cap.material, h = open.has(c.id) ? '#ff5a3c' : done.has(c.id) ? '#3fe0a6' : '#fff6df'; m.color.set(h); m.emissive.set(h); m.emissiveIntensity = open.has(c.id) || done.has(c.id) ? .7 : .25; this.city[c.id].cap.scale.setScalar(open.has(c.id) ? 1.35 : 1); }
    this.marks.traverse((o) => o.geometry?.dispose()); this.marks.clear();
    for (const [a, b] of arcs) {
      const p = CITY[a], q = CITY[b], d = Math.hypot(p.x - q.x, p.z - q.z), c = new THREE.QuadraticBezierCurve3(V(p.x, .25, p.z), V((p.x + q.x) / 2, .4 + d * .42, (p.z + q.z) / 2), V(q.x, .25, q.z));
      if (!WRAP || Math.abs(p.x - q.x) < W * .62) this.marks.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, .035, 6), new THREE.MeshBasicMaterial({ color: '#ff5a3c', toneMapped: false })));
      for (const e of [p, q]) { const r = new THREE.Mesh(new THREE.RingGeometry(.2, .27, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a3c', toneMapped: false, depthTest: false, transparent: true })); r.renderOrder = 3; r.position.set(e.x, .25, e.z); r.userData.ring = 1; this.marks.add(r); }
    }
  }

  frame(dt) {
    this.time += dt; const T = this.time;
    for (const a of this.anims) { a.t += dt / a.sec; a.step(Math.min(1, a.t)); if (a.t >= 1) { this.anims.delete(a); a.done?.(); } }
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt / .7); const k = smooth(f.t); this.cam.position.lerpVectors(f.p0, f.p1, k); this.ctl.target.lerpVectors(f.t0, f.t1, k); if (f.t >= 1) this.fly = null; }
    // Zoomed right out the board sits square in the middle; the closer you are, the further you can slide.
    const g = this.ctl.target, k = this.fly ? 1 : Math.max(0, Math.min(1, (1 - this.cam.position.distanceTo(g) / this.far) * 2.2)), hold = (v, m, half) => Math.max(m - half * k, Math.min(m + half * k, v)), d = V(hold(g.x, CX, W / 2) - g.x, -g.y, hold(g.z, CZ, H / 2) - g.z); g.add(d); this.cam.position.add(d); this.ctl.update();
    if (!calm) {
      this.ripple.offset.set(Math.sin(T * .12) * .06 + T * .004, T * .008);
      for (const id of this.ready) this.placeSlots(ROUTES[id], .06 + .05 * Math.sin(T * 4 - ROUTES[id].id));
      for (const id in this.lines) { const l = this.lines[id], t = (T * .45 / Math.max(1, l.L.L) + l.off) % 1; l.pulse.position.copy(l.L.pos(t).setY(l.y + .03)); l.pulse.material.opacity = Math.min(1, Math.min(t, 1 - t) * 8); }
      if (this.trouble) { const { b, c, kind } = this.trouble; if (kind === 'shark') b.position.set(c.x + Math.cos(T * 1.8) * .22, c.y, c.z + Math.sin(T * 1.8) * .16); else b.material.rotation = kind === 'storm' ? -T * 1.4 : Math.sin(T * 2.4) * .3; b.scale.setScalar((WRAP ? .8 : .72) * (1 + .07 * Math.sin(T * 5))); }
      for (const o of this.marks.children) if (o.userData.ring) o.scale.setScalar(1 + .15 * Math.sin(T * 5));
    } else for (const id in this.lines) this.lines[id].pulse.visible = false;
    if ((this.tick = (this.tick || 0) + 1) % 8 === 1) this.tidyLabels();
    this.renderer.render(this.scene, this.cam);
  }
}
