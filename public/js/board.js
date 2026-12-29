// The 3D board: the map on its table, routes, cable laying, trouble and the camera.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { mapOf } from '../../shared/maps.js';
import { loadShark, ready as sharkReady, makeShark, swim, circle, attack, CHOMP, SECONDS } from './shark.js';
import { PLAYER, CARD, TROUBLE } from './look.js';
import { captainURL } from './captains.js';
const CASING = '#0a1a30';
import { pictureURL } from './landmarks.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const MARGIN = .44, TILT = .07, SLOT_Y = .15, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = (t) => t * t * (3 - 2 * t);

// Routes come from the map as points over open water. Everything drawn on a route (slots, cable, ship, sparks) follows them.
// WRAP is the width of a map whose left and right edges join up, or 0. "over" routes run past an edge; `pos` brings a point back onto the board.
let BOUNDS, CITIES, CITY, ROUTES, LAND, PLACES, LINES, WRAP, COMPASS, INK, SIGHTS, mapName, W, H, CX, CZ;
const home1 = (p) => { if (WRAP) { if (p.x < BOUNDS.x0) p.x += WRAP; else if (p.x > BOUNDS.x1) p.x -= WRAP; } return p; };
function useMap(m) {
  ({ BOUNDS, CITIES, CITY, ROUTES, LAND, PLACES, wrap: WRAP, compass: COMPASS, INK, SIGHTS, id: mapName } = m); W = BOUNDS.x1 - BOUNDS.x0; H = BOUNDS.z1 - BOUNDS.z0; CX = (BOUNDS.x0 + BOUNDS.x1) / 2; CZ = (BOUNDS.z0 + BOUNDS.z1) / 2;
  LINES = ROUTES.map((r) => {
  const c = new THREE.CatmullRomCurve3([], false, 'centripetal'); for (let i = 0; i < r.path.length; i += 2) c.points.push(V(r.path[i], 0, r.path[i + 1]));
  c.arcLengthDivisions = 200; const L = c.getLength(), trim = .18 / L, n = Math.ceil(L / .06);
  return { L: L * (1 - 2 * trim), at: (t) => c.getPointAt(Math.min(1, trim + (1 - 2 * trim) * Math.max(0, t))), dir: (t) => c.getTangentAt(Math.min(1, trim + (1 - 2 * trim) * t)).setY(0).normalize(), pts: Array.from({ length: n + 1 }, (_, i) => home1(c.getPointAt(i / n))), pos(t) { return home1(this.at(t)); } };
  });
}
// Flat strip along part of a route. parts: [[from, to], ...]
// Where space n of the score track is, going round and round. side: 1 along the top and bottom, 0 up the left and right.
function spot(n) {
  const w = W + MARGIN, h = H + MARGIN, nx = Math.round(50 * w / (w + h)), ny = 50 - nx, x0 = BOUNDS.x0 - MARGIN / 2, z0 = BOUNDS.z0 - MARGIN / 2, i = ((n % 100) + 100) % 100;
  if (i < ny) return { x: x0, z: z0 + h * (1 - i / ny), side: 0, corner: i === 0 };
  if (i < ny + nx) return { x: x0 + w * (i - ny) / nx, z: z0, side: 1, corner: i === ny };
  if (i < 2 * ny + nx) return { x: x0 + w, z: z0 + h * (i - ny - nx) / ny, side: 0, corner: i === ny + nx };
  return { x: x0 + w * (1 - (i - 2 * ny - nx) / nx), z: z0 + h, side: 1, corner: i === 2 * ny + nx };
}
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

// Real terrain and sea floor, baked onto each map by tools/bake-terrain.py. Flat color stands in until the picture arrives.
const small = Math.min(screen.width, screen.height) < 700; // phones get smaller textures
function painted(kind, w, base, over) {
  const S = w / W, h = Math.round(H * S), im = new Image(), draw = (g) => { if (im.naturalWidth) { g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h); } else { g.fillStyle = base; g.fillRect(0, 0, w, h); } over(g, S, w, h); };
  const cv = canvas(w, h, draw), t = tex(cv); im.onload = () => { const g = cv.getContext('2d'); g.reset?.(); draw(g); t.needsUpdate = true; }; im.src = new URL(`../img/${mapName}-${kind}.webp`, import.meta.url).href; return t;
}
function landTexture() {
  return painted('land', small ? 2560 : WRAP ? 5120 : 3072, '#7fb257', (g, S) => {
    const k = WRAP ? 1 : 1.35;
    const l = landPath(S); g.save(); g.clip(l); g.lineJoin = 'round'; g.strokeStyle = 'rgba(244,228,186,.45)'; g.lineWidth = S * .075 * k; g.stroke(l); g.strokeStyle = 'rgba(248,234,198,.8)'; g.lineWidth = S * .026 * k; g.stroke(l); g.restore();
  });
}
// White ink drawings for the emptier stretches of ocean.
const INKS = {
  whale: 'M-46 8C-44-14-20-24 6-20C24-17 34-8 42-10C48-12 48-22 58-26C58-18 56-12 52-8C58-8 64-10 70-8C66 0 56 2 48 0C38 14 14 20-10 20C-30 20-44 18-46 8zM-34 4a2 2 0 1 0 .1 0zM-46 10q14 6 30 2M-14 16q4 12-6 18q-4-8-4-16M-18-26q-2-10-12-10M-18-26q0-12 10-14',
  ship: 'M-36 12h72q-6 18-16 20h-42q-10-4-14-20zM-14 12v-50M14 12v-58M-14-36q18 8 0 18q20 8 0 24M14-44q22 10 0 24q24 10 0 28M14 -46l14-4l-14-4M-36 12l-12-14M-52 34q8-5 16 0t16 0t16 0t16 0t16 0t16 0t10-2',
};

function seaTexture() {
  return painted('sea', small ? 2048 : WRAP ? 3072 : 2048, '#1259ab', (g, S, w, h) => {
    const land = landPath(S);
    // chart lines
    g.strokeStyle = 'rgba(255,255,255,.075)'; g.lineWidth = 2; const step = S * (WRAP ? 1.92 : 1.72); g.beginPath(); for (let x = step / 2; x < w; x += step) { g.moveTo(x, 0); g.lineTo(x, h); } for (let y = step / 2; y < h; y += step) { g.moveTo(0, y); g.lineTo(w, y); } g.stroke();
    g.save(); g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineCap = g.lineJoin = 'round'; for (const [k, x, z, m] of INK) { g.save(); g.translate((x - BOUNDS.x0) * S, (z - BOUNDS.z0) * S); const q = S * .0105 * m; g.scale(q, q); g.lineWidth = 2.4; g.stroke(new Path2D(INKS[k])); g.restore(); } g.restore();
    g.lineJoin = 'round';
    // a pale wash of shallows, then an inked shoreline
    for (let i = 10; i > 0; i--) { g.strokeStyle = 'rgba(190,228,226,.075)'; g.lineWidth = i * (WRAP ? .03 : .046) * S; g.stroke(land); }
    g.strokeStyle = '#22384a'; g.lineWidth = (WRAP ? .032 : .042) * S; g.stroke(land);
  });
}
// Landmarks look like die-cut pieces: the picture with a cream edge and a soft shadow.
function sticker(im) {
  const edge = 4; // fine painted detail drowns under a wide one
  const cut = canvas(512, 512, (g) => { for (let i = 0; i < 20; i++) g.drawImage(im, 16 + Math.cos(i * Math.PI / 10) * edge, 16 + Math.sin(i * Math.PI / 10) * edge, 480, 480); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff8e4'; g.fillRect(0, 0, 512, 512); });
  return tex(canvas(512, 512, (g) => { g.shadowColor = 'rgba(20,14,4,.55)'; g.shadowBlur = 12; g.shadowOffsetX = 5; g.shadowOffsetY = 7; g.drawImage(cut, 0, 0); g.shadowColor = 'transparent'; g.filter = 'contrast(1.15) saturate(1.2)'; for (const _ of [1, 2]) g.drawImage(im, 16, 16, 480, 480); }));
}
const glowTex = () => tex(canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }));

// Empty routes: bold sections of the card's color on one dark line. Not payable yet = same hue, a little deeper.
const ROUTE_INK = { R: '#ff3b30', O: '#ff9500', Y: '#ffd60a', G: '#34d058', B: '#3da5ff', V: '#b36bff', K: '#1c1f26', W: '#ffffff', '*': '#9fabb9' };
function slotTexture(c, bright) {
  const ink = new THREE.Color(ROUTE_INK[c]), dark = '#08101e'; if (!bright) ink.lerp(new THREE.Color(dark), c === 'K' ? 0 : .1);
  return tex(canvas(192, 72, (g) => {
    g.beginPath(); g.roundRect(1, 1, 190, 70, 14); g.fillStyle = c === 'K' ? '#ffffff' : dark; g.fill();
    g.beginPath(); g.roundRect(7, 7, 178, 58, 9); g.fillStyle = '#' + ink.getHexString(); g.fill();
    if (c !== '*') { g.translate(96 - 27, 36 - 24); g.scale(2.25, 2); g.fillStyle = 'YWO'.includes(c) ? dark : '#fff'; g.fill(new Path2D(CARD[c].path), 'evenodd'); }
  }));
}
const plain = (hex) => tex(canvas(4, 4, (g) => { g.fillStyle = hex; g.fillRect(0, 0, 4, 4); }));

// One cable ship stands on every section you own, the way a train car would. Shades are baked in, so the owner's color stays pure.
const fleets = {}, afloat = {};
function fleetGeo(seat, mine) {
  const key = seat + (mine ? 'm' : ''); if (fleets[key]) return fleets[key];
  const hex = seat === 'cut' ? '#5b646d' : PLAYER[seat], pale = seat === 4, pos = [], col = [], c = new THREE.Color();
  const layer = (x0, x1, half, y0, y1, top, bow = 0) => { // pointed at x1 when it has a bow
    const q = new THREE.Shape(); q.moveTo(x0, -half); q.lineTo(x1 - bow, -half); if (bow) { q.quadraticCurveTo(x1 - bow * .3, -half * .8, x1, 0); q.quadraticCurveTo(x1 - bow * .3, half * .8, x1 - bow, half); } else q.lineTo(x1, half); q.lineTo(x0, half); q.closePath();
    const g = new THREE.ExtrudeGeometry(q, { depth: y1 - y0, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2).translate(0, y0, 0), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); c.set(top); if (n.getY(i) < .5) c.multiplyScalar(.5); col.push(c.r, c.g, c.b); } g.dispose();
  };
  layer(-.5, .55, .13, 0, .04, CASING, .38); layer(-.48, .52, .115, .03, .07, mine ? (pale ? '#ffc21a' : '#ffffff') : CASING, .36); layer(-.45, .475, .092, .06, .2, hex, .33);
  layer(-.34, -.2, .062, .19, .25, CASING); if (pale) layer(.2, .25, .07, .19, .21, CASING); layer(-.06, .12, .055, .19, .3, pale ? '#7e95aa' : '#fff8e6');
  const g = fleets[key] = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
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
    el.addEventListener('pointerdown', (e) => { if (this.show) { this.show.t = 1; down = null; return; } down = down ? { many: true } : { x: e.clientX, y: e.clientY, t: performance.now() }; });
    addEventListener('pointercancel', () => { down = null; });
    el.addEventListener('pointerup', (e) => { const d = down; down = null; if (d && !d.many && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 9 && performance.now() - d.t < 600) this.pick(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons) el.style.cursor = this.hit(e) === null ? 'grab' : 'pointer'; });
    let last = performance.now(); const loop = (now) => { requestAnimationFrame(loop); if (document.hidden || this.paused || !this.scene) { last = now; return; } this.frame(Math.max(0, Math.min(.05, (now - last) / 1000))); last = now; }; requestAnimationFrame(loop);
  }

  // Put a map on the table. Everything from the last one is thrown away.
  load(id) {
    if (this.mapId === id) return; this.mapId = id; useMap(mapOf(id)); this.racers = []; this.prowler = this.show = null; this.bitten = null; if (!calm) loadShark();
    this.scene?.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } });
    this.owner = ROUTES.map(() => -1); this.lines = {}; this.anims.clear(); this.ready = new Set(); this.places = null; this.trouble = null; this.aims = null; this.aimKey = ''; this.touched = false;
    this.clip = WRAP ? [new THREE.Plane(V(1, 0, 0), -BOUNDS.x0), new THREE.Plane(V(-1, 0, 0), BOUNDS.x1)] : null;
    const S = this.scene = new THREE.Scene(); S.background = new THREE.Color('#0c0704');
    S.add(new THREE.HemisphereLight('#fff3da', '#1d5361', 1.9));
    const sun = new THREE.DirectionalLight('#ffe9c2', 2.4); sun.position.set(CX - 7, 11, CZ - 6); sun.target.position.set(CX, 0, CZ); sun.castShadow = true;
    const sx = W / 2 + 4, sz = H / 2 + 4; sun.shadow.mapSize.set(WRAP ? 4096 : 2048, 2048); Object.assign(sun.shadow.camera, { left: -sx, right: sx, top: sz, bottom: -sz, near: 1, far: 34 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .01; S.add(sun, sun.target);

    // sea, frame, land
    const flat = (w, h) => new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2);
    const sea = new THREE.Mesh(flat(W, H), new THREE.MeshStandardMaterial({ map: seaTexture(), roughness: .85 })); sea.position.set(CX, 0, CZ); sea.receiveShadow = true; S.add(sea);
    this.table(S, flat);
    const ripple = tex(canvas(256, 256, (g) => { g.strokeStyle = 'rgba(220,242,255,.95)'; g.lineWidth = 2.6; g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const x = (i * 97) % 256, y = (i * 61) % 256, w = 14 + (i * 13) % 26; for (const ox of [0, -256]) { g.beginPath(); g.moveTo(x + ox, y); g.quadraticCurveTo(x + ox + w / 4, y - 8, x + ox + w / 2, y); g.quadraticCurveTo(x + ox + w * .75, y - 8, x + ox + w, y); g.stroke(); } } }));
    ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping; ripple.repeat.set(Math.round(W / 2.1), Math.round(H / 2.1)); this.ripple = ripple;
    const rp = new THREE.Mesh(flat(W, H), new THREE.MeshBasicMaterial({ map: ripple, transparent: true, opacity: .055, depthWrite: false })); rp.position.set(CX, .012, CZ); S.add(rp);
    const landMap = landTexture(), landTop = new THREE.MeshStandardMaterial({ map: landMap, roughness: .95 }), grass = new THREE.MeshStandardMaterial({ color: '#7fae5c', roughness: .95 }), sand = new THREE.MeshStandardMaterial({ color: '#efdcaa', roughness: 1 }), landSide = new THREE.MeshStandardMaterial({ color: '#d9bd84', roughness: 1 });
    landMap.repeat.set(1 / W, 1 / H); landMap.offset.set(-BOUNDS.x0 / W, BOUNDS.z1 / H);
    for (const p of LAND) {
      const s = new THREE.Shape(); smoothCoast(p).forEach(([x, z], i) => s[i ? 'lineTo' : 'moveTo'](x, -z));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .06, bevelEnabled: false }).rotateX(-Math.PI / 2), [landTop, landSide]); m.receiveShadow = true; S.add(m);
    }

    // route slots: one curved mesh per route
    const mats = { dull: {}, bright: {} }; this.slotMats = []; for (const k in mats) for (const c of Object.keys(CARD)) this.slotMats.push(mats[k][c] = new THREE.MeshBasicMaterial({ map: slotTexture(c, k === 'bright'), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    const bed = (hex, clip) => { const m = new THREE.MeshBasicMaterial({ map: plain(hex), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, clippingPlanes: clip ? this.clip : null }); this.slotMats.push(m); return m; };
    const beds = [false, true].map((clip) => ({ rim: [bed('#8fa6bb', clip), bed('#ffffff', clip)], line: bed('#08101e', clip) }));
    this.slot = ROUTES.map((r) => {
      const pair = [mats.dull[r.color], mats.bright[r.color]].map((q) => { if (!r.over) return q; q = q.clone(); q.clippingPlanes = this.clip; this.slotMats.push(q); return q; }), mat = pair[0];
      const m = new THREE.Mesh(strip(LINES[r.id], Array.from({ length: r.len }, (_, i) => [(i + .04) / r.len, (i + .96) / r.len]), .098, SLOT_Y), mat); m.renderOrder = 3; m.userData.kind = 'slot';
      const under = beds[r.over ? 1 : 0], full = Array.from({ length: r.len }, (_, i) => [i / r.len, (i + 1) / r.len]), rim = new THREE.Mesh(strip(LINES[r.id], full, .143, SLOT_Y - .008), under.rim[0]), line = new THREE.Mesh(strip(LINES[r.id], full, .125, SLOT_Y - .004), under.line); rim.renderOrder = 1; line.renderOrder = 2; rim.userData.kind = 'rim';
      const g = new THREE.Group(); g.add(...this.copies(r, m), ...this.copies(r, rim), ...this.copies(r, line)); g.userData = { slot: pair, rim: under.rim }; S.add(g); return g; });
    // landmarks: flat pictures lying just above the land, under the cables
    for (const [k, x, z, q] of [...SIGHTS].sort((a, b) => a[2] - b[2])) {
      const im = new Image(), m = new THREE.Mesh(flat(q * 1.06, q * 1.06), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); m.visible = false; m.position.set(x, .07, z); S.add(m);
      im.onload = () => { if (this.scene !== S) return; m.material.map = sticker(im); m.material.needsUpdate = true; m.visible = true; }; im.src = pictureURL(k);
    }
    this.paintPlaces();
    const isle = new THREE.CylinderGeometry(.2, .23, .1, 11);
    for (const c of CITIES) if (c.isle) { for (const [k, y, mat] of [[1.14, .035, sand], [.94, .055, grass]]) { const m = new THREE.Mesh(isle, mat); m.position.set(c.x + .03, y, c.z - .02); m.scale.set(k, 1, k * .8); m.castShadow = m.receiveShadow = true; S.add(m); } }

    // cities
    const gt = this.glow = glowTex(); this.city = {};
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
      const cv = canvas(1200, 120, (g) => { g.font = p.sea ? 'italic 400 74px Jost, sans-serif' : '600 66px Jost, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; if ('letterSpacing' in g) g.letterSpacing = p.sea ? '8px' : '10px'; const t = p.sea ? p.t : p.t.toUpperCase(); if (!p.sea) { g.strokeStyle = 'rgba(250,240,210,.8)'; g.lineWidth = 9; g.strokeText(t, 600, 62); } g.fillStyle = p.sea ? '#e6f3fa' : '#33260f'; g.fillText(t, 600, 62); }), q = p.sea ? (WRAP ? 1.7 : 1.35) * Math.max(p.s, .9) : (WRAP ? 1.95 : 1.5) * Math.max(p.s, .7);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2 * q, .32 * q).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex(cv), transparent: true, opacity: p.sea ? .7 : .95, depthWrite: false })); m.position.set(p.x, p.sea ? .02 : .066, p.z); G.add(m);
    }
  }
  // A route that runs off the edge is drawn twice more, one board-width to each side, and trimmed at the frame.
  copies(r, o) { return r.over ? [o, ...[-WRAP, WRAP].map((dx) => { const c = o.clone(); c.position.x += dx; return c; })] : [o]; }
  // A chart on dark baize under one warm lamp: cream margin with a degree scale, a brass rule, a soft shadow. No props.
  table(S, flat) {
    const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); S.add(m); return m; }, paint = (map, o = {}) => new THREE.MeshBasicMaterial({ map, toneMapped: false, ...o });
    const lamp = tex(canvas(1024, 1024, (g) => { const at = (x, z) => [(x / 60 + .5) * 1024, (z / 60 + .5) * 1024], [x, y] = at(-W * .34, -H * .42), q = g.createRadialGradient(x, y, 10, x, y, 430); q.addColorStop(0, '#4a3120'); q.addColorStop(.3, '#33211a'); q.addColorStop(.62, '#1f140e'); q.addColorStop(1, '#0c0704'); g.fillStyle = q; g.fillRect(0, 0, 1024, 1024); }));
    put(flat(60, 60), paint(lamp), CX, -.4, CZ);
    // The painted walnut table and compass: shown once their pictures have loaded.
    const picture = (name, geo, x, y, z, o) => { const m = put(geo, paint(null, o), x, y, z); m.visible = false; new THREE.TextureLoader().load(new URL(`../img/${name}.webp`, import.meta.url).href, (t) => { if (this.scene !== S) return t.dispose(); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; m.material.map = t; m.material.needsUpdate = true; m.visible = true; }); };
    const tw = Math.max(W * 1.6, H * 2.9); picture('table', flat(tw, tw * 9 / 16), CX, -.397, CZ); const cs = WRAP ? 1.15 : .95; picture('compass', flat(cs, cs), BOUNDS.x0 + W * COMPASS[0], .022, BOUNDS.z0 + H * COMPASS[1], { transparent: true, opacity: .92, depthWrite: false });
    const fall = tex(canvas(512, 256, (g) => { g.filter = 'blur(15px)'; g.fillStyle = 'rgba(0,0,0,.85)'; g.fillRect(40, 34, 432, 188); })); put(flat((W + .7) * 512 / 432, (H + .7) * 256 / 188), paint(fall, { transparent: true, depthWrite: false }), CX + .2, -.39, CZ + .26);
    const M = MARGIN, rule = .045, solid = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .6 });
    put(new THREE.BoxGeometry(W + 2 * (M + rule), .3, H + 2 * (M + rule)), solid('#b88a3e'), CX, -.17, CZ);
    // The border is the score track: 100 spaces, clockwise from 0 in the bottom left corner.
    const px = small ? 70 : 100, w = Math.round((W + 2 * M) * px), h = Math.round((H + 2 * M) * px), track = (g) => {
      const m = M * px, X = (x) => (x - BOUNDS.x0 + M) * px, Z = (z) => (z - BOUNDS.z0 + M) * px; g.fillStyle = '#f1e6cc'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 100; i++) {
        const a = spot(i), b = spot(i + 1), q = spot(i - 1), side = a.side, cx = X(a.x), cy = Z(a.z), ten = i % 10 === 0, five = i % 5 === 0, len = (Math.hypot(b.x - a.x, b.z - a.z) + Math.hypot(a.x - q.x, a.z - q.z)) / 2 * px, bw = a.corner ? m : side ? len : m, bh = a.corner ? m : side ? m : len;
        if (ten) { g.fillStyle = '#17324d'; g.fillRect(cx - bw / 2, cy - bh / 2, bw, bh); } else if (five) { g.fillStyle = '#dfcd9f'; g.fillRect(cx - bw / 2, cy - bh / 2, bw, bh); }
        g.strokeStyle = 'rgba(23,50,77,.55)'; g.lineWidth = 1.5; g.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
        if (five) { g.fillStyle = ten ? '#fff3d2' : '#17324d'; g.font = `600 ${Math.round(m * (ten ? .56 : .48))}px Jost, sans-serif`; g.fillText(i, cx, cy + 1); } else { g.fillStyle = 'rgba(23,50,77,.5)'; g.beginPath(); g.arc(cx, cy, m * .07, 0, 7); g.fill(); }
      }
      g.strokeStyle = '#0e1b2e'; g.lineWidth = 3; g.strokeRect(m - 2, m - 2, w - 2 * m + 4, h - 2 * m + 4);
    }, sheet = canvas(w, h, track), margin = tex(sheet); this.redrawTrack = () => { track(sheet.getContext('2d')); margin.needsUpdate = true; }; put(flat(W + 2 * M, H + 2 * M), paint(margin), CX, -.012, CZ);
  }

  label(c) {
    const f = 32, cv = canvas(8, 8, () => {}), g = cv.getContext('2d'), font = `600 ${f}px Jost, sans-serif`; g.font = font;
    const w = Math.ceil(g.measureText(c.name).width) + 14; cv.width = w; cv.height = 46; g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = '#04101f'; g.lineWidth = 11; g.strokeText(c.name, 7, 24); g.lineWidth = 1.2; g.strokeStyle = g.fillStyle = '#ffffff'; g.fillText(c.name, 7, 24); g.strokeText(c.name, 7, 24);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(cv), sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false })); s.userData = { w, h: 46 }; s.renderOrder = 6;
    s.position.set(c.x, .2, c.z); this.scene.add(s); return s;
  }

  // Crowded names wait until you zoom in. Cities in your contracts always win the space.
  tidyLabels() {
    const w = this.host.clientWidth, h = this.host.clientHeight, f = h / (2 * Math.tan(this.cam.fov * Math.PI / 360)), kept = [], rank = (c) => (this.keen?.has(c.id) ? 0 : ['nyc', 'mia', 'rio', 'lis', 'sju', 'bos', 'ccs', 'hav', 'tyo', 'syd', 'cpt', 'sfo', 'hnl', 'sou', 'pan', 'bom'].includes(c.id) ? 1 : 2);
    for (const c of CITIES.slice().sort((a, b) => rank(a) - rank(b))) {
      const s = this.city[c.id].label, q = s.position.clone().project(this.cam), W = s.scale.x * f, H = s.scale.y * f, x = (q.x + 1) / 2 * w - s.center.x * W, y = (1 - q.y) / 2 * h - (1 - s.center.y) * H;
      s.visible = !kept.some((k) => x < k.x + k.W - 3 && x + W - 3 > k.x && y < k.y + k.H * .6 && y + H * .6 > k.y); if (s.visible) kept.push({ x, y, W, H });
    }
  }
  relabel() { if (!this.scene) return; this.redrawTrack?.(); this.paintPlaces(); for (const c of CITIES) { const o = this.city[c.id]; this.scene.remove(o.label); o.label.material.map.dispose(); o.label = this.label(c); } this.resize(); }

  // Every label tries eight spots around its city and takes the one that covers the least: other labels, cities, routes, pictures.
  placeLabels(unit) { // unit: board units per pixel when the whole map is in view
    const px = this.labelPx / 30, done = [], cars = LINES.flatMap((L) => L.pts.filter((_, i) => i % 3 === 0)), near = { r: [1, 0], l: [-1, 0], t: [0, 1], b: [0, -1] };
    for (const c of [...CITIES].sort((a, b) => a.x - b.x)) {
      const s = this.city[c.id].label, w = s.userData.w * px, h = s.userData.h * px * .8; let best = null, low = 1e9;
      for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const dx = ux * (w / 2 + (uy ? -4 : 8)), dy = uy * (h / 2 + (ux ? 5 : 9)), X = c.x + dx * unit, Z = c.z - dy * unit, hw = w / 2 * unit, hh = h / 2 * unit, over = (x, z, m = 0) => Math.max(0, hw + m - Math.abs(x - X)) * Math.max(0, hh + m - Math.abs(z - Z));
        let k = near[c.side][0] === ux && near[c.side][1] === uy ? 0 : ux && uy ? .8 : .5;
        for (const p of cars) if (Math.abs(p.x - X) < hw && Math.abs(p.z - Z) < hh * .9) k += .5;
        for (const o of CITIES) if (o !== c && over(o.x, o.z, .1)) k += 9;
        for (const [, x, z, q] of SIGHTS) if (Math.abs(x - X) < hw + q * .4 && Math.abs(z - Z) < hh + q * .4) k += 2.5;
        for (const o of done) if (Math.abs(o.X - X) < o.hw + hw && Math.abs(o.Z - Z) < o.hh + hh) k += 14;
        if (X - hw < BOUNDS.x0 - .15 || X + hw > BOUNDS.x1 + .15 || Z - hh < BOUNDS.z0 || Z + hh > BOUNDS.z1) k += 6;
        if (k < low) { low = k; best = { X, Z, hw, hh, dx, dy }; }
      }
      done.push(best); s.center.set(.5 - best.dx / w, .5 - best.dy / (s.userData.h * px));
    }
  }
  resize() {
    if (!this.scene) return; const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    const px = Math.max(11.5, Math.min(17.5, w / (WRAP ? 86 : 34))), k = (px / 30) * 2 * Math.tan(this.cam.fov * Math.PI / 360) / h;
    for (const c of CITIES) { const s = this.city[c.id].label; s.scale.set(s.userData.w * k, s.userData.h * k, 1); }
    // The board is fitted to the part of the table that panels don't cover.
    const { l = 0, r = 0, t: it = 0, b = 0 } = this.inset || {}, iw = Math.max(200, w - l - r), ih = Math.max(160, h - it - b); this.inner = { w: iw, h: ih, H: h };
    if (l || r || it || b) this.cam.setViewOffset(w, h, (r - l) / 2, (b - it) / 2, w, h); else this.cam.clearViewOffset();
    const t = Math.tan(this.cam.fov * Math.PI / 360), tall = (H / 2 + MARGIN + .14) / (t * ih / h), across = (W / 2 + MARGIN + .1) / (t * iw / h); this.far = Math.max(tall, across) + .9; this.ctl.maxDistance = this.far;
    this.start = across > tall * 1.7 ? tall + .9 : this.far; // on a phone the world opens zoomed in, ready to slide
    this.labelPx = px; this.placeLabels(2 * t * this.far / h);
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

  placeSlots(r, lift = 0) { const m = this.slot[r.id], on = this.ready.has(r.id) ? 1 : 0; for (const q of m.children) { const p = m.userData[q.userData.kind]; if (p) q.material = p[on]; } m.position.y = lift; m.visible = this.owner[r.id] < 0; }
  setReady(ids) { const was = this.ready; this.ready = new Set(ids); for (const id of was) if (!this.ready.has(id)) this.placeSlots(ROUTES[id]); if (calm) for (const id of ids) this.placeSlots(ROUTES[id], .09); }

  hit(e) {
    const b = this.renderer.domElement.getBoundingClientRect(), n = new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2);
    const rc = new THREE.Raycaster(); rc.setFromCamera(n, this.cam); const p = rc.ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -SLOT_Y), V()); if (!p) return null;
    const unit = 2 * Math.tan(this.cam.fov * Math.PI / 360) * this.cam.position.distanceTo(p) / b.height; let best = null, bd = Math.max(.16, unit * (e.pointerType === 'mouse' ? 10 : 20));
    LINES.forEach((L, id) => { for (let i = 1; i < L.pts.length - 1; i++) { const d = Math.hypot(L.pts[i].x - p.x, L.pts[i].z - p.z); if (d < bd) { bd = d; best = id; } } });
    return best;
  }
  pick(e) { this.onRoute?.(this.hit(e)); }

  // Bring the board in line with a new game state; anything in `animate` gets laid by ship.
  sync(owner, animate = [], faces, me = -1) {
    if (faces) this.faces = faces; this.me = me;
    ROUTES.forEach((r) => {
      const was = this.owner[r.id], now = owner[r.id]; if (was === now) return;
      this.owner[r.id] = now; if (this.lines[r.id]) { this.scene.remove(this.lines[r.id].g); this.lines[r.id].g.traverse((o) => o.geometry?.dispose()); delete this.lines[r.id]; }
      this.ready.delete(r.id); this.placeSlots(r); if (now >= 0) this.lay(r, now, animate.includes(r.id) && !calm);
    });
  }
  lay(r, seat, animate) {
    const L = LINES[r.id], hex = PLAYER[seat], g = new THREE.Group(), y = .19;
    const path = new THREE.CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => L.at(i / 40).setY(y))), N = 80;
    const flat = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }), tube = new THREE.Mesh(new THREE.TubeGeometry(path, N, .046, 6), flat(hex));
    const rg = strip(L, [[0, 1]], .072, y - .02, N), idx = rg.index.array, glow = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: CASING, side: THREE.DoubleSide, toneMapped: false }));
    // where two routes run side by side, each fleet keeps to its own outer lane
    const key = `${seat}${r.over ? 'o' : ''}`, mat = afloat[key] ||= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); if (r.over) mat.clippingPlanes = this.clip;
    const other = r.twin === null ? null : LINES[r.twin], long = Math.min(.66, Math.max(.36, L.L / r.len * .72));
    const beads = Array.from({ length: r.len }, (_, i) => { const t = (i + .5) / r.len, p = L.at(t).clone(), d = L.dir(t), b = new THREE.Mesh(fleetGeo(seat, seat === this.me), mat); if (other) { const q = other.at(t), dx = p.x - q.x, dz = p.z - q.z, k = .055 / (Math.hypot(dx, dz) || 1); p.x += dx * k; p.z += dz * k; } b.position.copy(p.setY(y - .03)); b.rotation.y = -Math.atan2(d.z, d.x); b.scale.set(long, 1, 1); b.castShadow = true; return b; });
    const pulse = this.spark(hex, .3), body = new THREE.Group(); body.add(tube, glow, ...beads); if (r.over) for (const o of [tube, glow]) o.material.clippingPlanes = this.clip; const all = this.copies(r, body), show = (f) => all.forEach((c) => c.children.slice(2).forEach((q, i) => { q.visible = f(i); })); g.add(...all, pulse); this.scene.add(g); const face = r.len > 1 ? this.token(seat) : null; if (face) { face.position.copy(L.pos(Math.floor(r.len / 2) / r.len).setY(.5)); g.add(face); } const line = this.lines[r.id] = { g, L, pulse, face, off: (r.id * .37) % 1, y, hex, seat, tube, glow, beads, fresh: 0 }; pulse.visible = false; this.dim(line, !!this.cut?.[r.id]);
    if (!animate) { this.renderer.shadowMap.needsUpdate = true; return; }
    const ship = shipModel(hex); this.scene.add(ship); pulse.visible = false; if (face) face.visible = false; show(() => false); const ti = tube.geometry.index.count, gi = idx.length;
    this.run(.9 + r.len * .22, (t) => {
      const k = smooth(Math.min(1, t / .9)), p = L.pos(k), d = L.dir(k); ship.position.set(p.x, .2 + Math.sin(this.time * 7) * .012, p.z); ship.rotation.y = -Math.atan2(d.z, d.x); ship.scale.setScalar(1.25 * (t < .9 ? Math.min(1, t * 8) : (1 - t) * 10));
      tube.geometry.setDrawRange(0, Math.floor(N * k) * ti / N); rg.setDrawRange(0, Math.floor(N * k) * gi / N); show((i) => k > (i + .5) / r.len);
    }, () => { this.scene.remove(ship); tube.geometry.setDrawRange(0, Infinity); rg.setDrawRange(0, Infinity); show(() => true); if (this.lines[r.id] === line) { line.fresh = this.time + 3.2; if (face) face.visible = !this.cut?.[r.id]; } this.renderer.shadowMap.needsUpdate = true; });
  }
  spark(hex, size) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: new THREE.Color(hex).lerp(new THREE.Color('#fff'), .3), transparent: true, depthTest: false, toneMapped: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(size); s.renderOrder = 4; return s; }

  // ---- trouble at sea ----
  badge(path, fill, ring, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(canvas(128, 128, (g) => { g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 9; g.strokeStyle = ring; g.stroke(); g.translate(28, 28); g.scale(3, 3); g.fillStyle = '#fff'; g.fill(new Path2D(path), 'evenodd'); })), depthTest: false, transparent: true, toneMapped: false })); s.scale.setScalar(size); s.renderOrder = 7; return s;
  }
  dim(line, cut) {
    const lit = this.lamp == null || this.lamp === line.seat; line.cutNow = cut; line.tube.material.color.set(cut ? '#5b646d' : line.hex).multiplyScalar(lit ? 1 : .32);
    const geo = cut ? fleetGeo('cut') : fleetGeo(line.seat, line.seat === this.me); line.g.traverse((o) => { if (o.geometry?.attributes.color) o.geometry = geo; }); if (line.face) line.face.visible = !cut && lit;
  }
  // Light up one company's network and turn the rest down. null puts everything back.
  // A leased cable carries the tenant's captain near its end.
  setLeases(list) {
    const key = JSON.stringify([list, this.faces]); if (!this.scene || (key === this.leaseKey && this.leaseOn === this.scene)) return; this.leaseKey = key; this.leaseOn = this.scene; if (this.leases) this.scene.remove(this.leases); const G = this.leases = new THREE.Group();
    list.forEach(([id, seat], i) => { const o = this.token(seat), n = list.slice(0, i).filter(([k]) => k === id).length; o.scale.multiplyScalar(.85); o.position.copy(LINES[id].pos(n ? .8 : .22)).setY(.42); G.add(o); }); this.scene.add(G);
  }
  // Captains on the score track. They walk to a new score a space at a time and fan out when they share a space.
  setScores(scores, now = false) {
    if (!this.scene) return; const S = this.racers ||= [];
    while (S.length > scores.length) { const o = S.pop(); this.scene.remove(o.g); }
    scores.forEach((n, seat) => {
      let o = S[seat]; const face = this.faces?.[seat] ?? seat;
      if (!o || o.face !== face) { if (o) this.scene.remove(o.g); const g = new THREE.Group(), t = this.token(seat); t.scale.setScalar(MARGIN * 1.32); t.material.depthWrite = false; g.add(t); o = S[seat] = { g, face, at: o ? o.at : n, to: n, stamp: 0 }; this.scene.add(g); }
      if (o.to !== n) { o.stamp = this.scoreTick = (this.scoreTick || 0) + 1; o.to = n; } if (now || calm) o.at = n;
      const lap = Math.floor(n / 100); if (o.lap !== lap) { o.lap = lap; if (o.flag) { o.g.remove(o.flag); o.flag.material.map.dispose(); o.flag = null; } if (lap) { const text = lap > 0 ? `+${lap * 100}` : '−'; o.flag = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, transparent: true, toneMapped: false, map: tex(canvas(120, 52, (g) => { g.beginPath(); g.roundRect(2, 2, 116, 48, 16); g.fillStyle = lap > 0 ? '#0e1b2e' : '#c3212b'; g.fill(); g.font = '600 36px Jost, sans-serif'; g.fillStyle = '#fff3d2'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 60, 28); })) })); o.flag.scale.set(.62, .27, 1); o.flag.center.set(.5, -.6); o.flag.renderOrder = 9; o.g.add(o.flag); } }
    });
    this.walk(0);
  }
  walk(dt) {
    const S = this.racers; if (!S?.length) return;
    for (const o of S) if (o.at !== o.to) { const d = o.to - o.at, v = Math.max(7, Math.abs(d) * 1.6) * dt; o.at = Math.abs(d) <= v ? o.to : o.at + Math.sign(d) * v; }
    const same = {}; for (const o of S) (same[Math.round(Math.max(0, o.at))] ||= []).push(o);
    for (const k in same) same[k].sort((a, b) => a.stamp - b.stamp).forEach((o, i, all) => {
      const at = Math.max(0, o.at), n = Math.floor(at), f = at - n, a = spot(n), b = spot(n + 1), gap = (n % 100 ? i - (all.length - 1) / 2 : i) * MARGIN * .5;
      o.g.position.set(a.x + (b.x - a.x) * f + (a.side || a.corner ? gap : 0), .05, a.z + (b.z - a.z) * f + (a.side || a.corner ? 0 : gap)); for (const q of o.g.children) if (q !== o.flag) q.renderOrder = 7 + i * .1;
    });
  }
  spotlight(seat) {
    if ((this.lamp ?? null) === seat || !this.scene) return; this.lamp = seat; for (const m of this.slotMats) m.color.setScalar(seat === null ? 1 : .42);
    for (const k in afloat) afloat[k].color.setScalar(seat === null || parseInt(k) === seat ? 1 : .32); for (const id in this.lines) this.dim(this.lines[id], this.lines[id].cutNow);
  }
  // The owner's captain on a small token, one shared picture per seat.
  token(seat) {
    const f = this.faces?.[seat] ?? seat, key = `${seat}:${f}`; this.tokens ||= {};
    if (!this.tokens[key]) {
      const m = this.tokens[key] = new THREE.SpriteMaterial({ depthTest: false, transparent: true, toneMapped: false }), im = new Image();
      const draw = (g) => { g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fillStyle = CASING; g.fill(); g.beginPath(); g.arc(64, 64, 57, 0, 7); g.fillStyle = PLAYER[seat]; g.fill(); if (!im.naturalWidth) return; g.save(); g.beginPath(); g.arc(64, 64, 46, 0, 7); g.clip(); const q = im.naturalWidth * .84; g.imageSmoothingQuality = 'high'; g.drawImage(im, im.naturalWidth * .08, im.naturalHeight * .07, q, q, 18, 18, 92, 92); g.restore(); };
      const cv = canvas(128, 128, draw); m.map = tex(cv); im.onload = () => { draw(cv.getContext('2d')); m.map.needsUpdate = true; }; im.src = captainURL(f);
    }
    const o = new THREE.Sprite(this.tokens[key]); o.scale.setScalar(WRAP ? .36 : .33); o.renderOrder = 5; return o;
  }
  // t: { route, kind } or null. cut: true for every broken cable. hit: this trouble struck just now.
  // Small targets on the cables you may send trouble after.
  aimAt(ids) {
    const key = ids.join(); if (this.aimKey === key) return; this.aimKey = key; if (this.aims) { this.scene.remove(this.aims); const m = this.aims.children[0]?.material; m?.map.dispose(); m?.dispose(); } this.aims = null; if (!ids.length) return;
    const G = this.aims = new THREE.Group(), one = this.badge('M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20zM12 5a7 7 0 1 1 0 14a7 7 0 0 1 0-14zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z', '#c3212b', '#fff', WRAP ? .4 : .36);
    for (const id of ids) { const b = one.clone(); b.position.copy(LINES[id].pos(.5).setY(.42)); G.add(b); } this.scene.add(G);
  }
  setTrouble(t, cut, hit, mine = false) {
    if (hit?.kind === 'shark' && !calm && sharkReady() && this.lines[hit.route]) this.bitten = hit.route; // the cable stays whole until the jaws close
    this.cutAll = cut; this.showCuts(); const big = WRAP ? 1 : .9; if (this.prowler) { this.scene.remove(this.prowler); this.prowler = null; }
    for (const o of this.badges.children) { o.material.map?.dispose(); o.material.dispose(); } this.badges.clear(); this.trouble = null;
    ROUTES.forEach((r) => { if (this.cut[r.id]) this.cross(r.id); });
    if (t) {
      const c = LINES[t.route].pos(.5).setY(.5);
      if (t.kind === 'shark' && !calm && sharkReady()) { const b = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4d3d', transparent: true, opacity: .85, depthTest: false, toneMapped: false })); b.position.copy(c).setY(.3); b.renderOrder = 3; this.badges.add(b); this.prowler = makeShark(WRAP ? 1.75 : 1.5, true); this.scene.add(this.prowler); this.trouble = { b, c: c.clone(), kind: 'shark', swims: true }; }
      else { const b = this.badge(TROUBLE[t.kind].path, '#0d1b30', '#ff4d3d', .8 * big); b.position.copy(c); this.badges.add(b); this.trouble = { b, c: c.clone(), kind: t.kind }; if (t.kind === 'shark') loadShark().then((m) => { if (m && this.trouble?.b === b) this.setTrouble(t, cut); }); }
    }
    if (!hit || calm) return; if (this.bitten === hit.route) { this.bite(hit.route, mine); return; }
    { const b = this.badge(TROUBLE[hit.kind].path, '#c3212b', '#fff', 1), c = LINES[hit.route].pos(.5).setY(.6); this.scene.add(b); b.position.copy(c);
      this.run(1.3, (k) => { b.scale.setScalar(big * (k < .35 ? 2.6 - k * 4 : 1.2 + Math.sin(k * 60) * .12 * (1 - k))); b.position.x = c.x + (k > .35 ? Math.sin(k * 70) * .09 * (1 - k) : 0); b.material.opacity = k > .8 ? (1 - k) * 5 : 1; }, () => { this.scene.remove(b); b.material.map.dispose(); b.material.dispose(); }); }
  }
  showCuts() { const was = this.cut || []; this.cut = this.cutAll.map((x, i) => x && i !== this.bitten); ROUTES.forEach((r) => { if (!!was[r.id] !== !!this.cut[r.id] && this.lines[r.id]) this.dim(this.lines[r.id], this.cut[r.id]); }); }
  cross(id) { const b = this.badge('M5 3l7 6 7-6 2 2-6 7 6 7-2 2-7-6-7 6-2-2 6-7-6-7z', '#c3212b', '#fff', .42 * (WRAP ? 1 : .9)); b.position.copy(LINES[id].pos(.5).setY(.32)); this.badges.add(b); }
  // The bite. Whoever sent it and whoever owns the cable get a closer look; a click skips it.
  bite(id, close) {
    const S = this.scene, c = LINES[id].pos(.5), fish = makeShark(WRAP ? 1.5 : 1.35), view = close && this.cam.position.distanceTo(this.ctl.target) > 9 ? { p: this.cam.position.clone(), t: this.ctl.target.clone() } : null; S.add(fish); if (this.lines[id]?.face) this.lines[id].face.visible = false; let bit = false, wet = false;
    if (view) this.go(V(c.x, 0, c.z - .55), WRAP ? 9.5 : 8.5);
    const chomp = () => { if (bit) return; bit = true; if (this.bitten === id) this.bitten = null; if (this.scene !== S) return; this.showCuts(); this.splash(c.x, c.z, 1.1, '#ffd9c9'); };
    const a = { t: 0, sec: SECONDS, step: (t) => { attack(fish, c, t); if (t > .1 && !wet) { wet = true; this.splash(c.x, c.z - 1.1, 1); } if (t >= CHOMP) chomp(); if (t > .76 && wet !== 2) { wet = 2; this.splash(c.x, c.z - 1, .8); } }, done: () => { chomp(); if (this.scene === S && this.cut[id]) this.cross(id); S.remove(fish); this.show = null; if (view && this.scene === S) { this.fly = { t: 0, p0: this.cam.position.clone(), t0: this.ctl.target.clone(), p1: view.p, t1: view.t }; } } };
    this.show = a; this.anims.add(a);
  }
  splash(x, z, size, tint = '#ffffff') {
    const S = this.scene, drops = Array.from({ length: 16 }, (_, i) => { const k = this.spark(i % 3 ? '#ffffff' : tint, .3 * size), a = i * 2.4; k.userData = { x: Math.cos(a) * (.5 + (i % 5) * .22), z: Math.sin(a) * (.5 + (i % 4) * .22), up: 1.3 + (i % 6) * .3 }; S.add(k); return k; });
    const ring = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, toneMapped: false })); ring.position.set(x, .26, z); ring.renderOrder = 3; S.add(ring);
    this.run(.75, (t) => { drops.forEach((k) => { const u = k.userData; k.position.set(x + u.x * t * size, .3 + (u.up * t - 1.9 * t * t) * size, z + u.z * t * size); k.material.opacity = 1 - t; }); ring.scale.setScalar(size * (.25 + t * .95)); ring.material.opacity = .8 * (1 - t); }, () => { drops.forEach((k) => { S.remove(k); k.material.dispose(); }); S.remove(ring); ring.geometry.dispose(); ring.material.dispose(); });
  }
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
    for (const [a, b, color = '#ff5a3c'] of arcs) {
      const p = CITY[a], q = CITY[b], d = Math.hypot(p.x - q.x, p.z - q.z), c = new THREE.QuadraticBezierCurve3(V(p.x, .25, p.z), V((p.x + q.x) / 2, .4 + d * .42, (p.z + q.z) / 2), V(q.x, .25, q.z));
      if (!WRAP || Math.abs(p.x - q.x) < W * .62) this.marks.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, .035, 6), new THREE.MeshBasicMaterial({ color, toneMapped: false })));
      for (const e of [p, q]) { const r = new THREE.Mesh(new THREE.RingGeometry(.2, .27, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, toneMapped: false, depthTest: false, transparent: true })); r.renderOrder = 3; r.position.set(e.x, .25, e.z); r.userData.ring = 1; this.marks.add(r); }
    }
  }

  frame(dt) {
    this.time += dt; const T = this.time; this.walk(dt);
    for (const a of this.anims) { a.t += dt / a.sec; a.step(Math.min(1, a.t)); if (a.t >= 1) { this.anims.delete(a); a.done?.(); } }
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt / .7); const k = smooth(f.t); this.cam.position.lerpVectors(f.p0, f.p1, k); this.ctl.target.lerpVectors(f.t0, f.t1, k); if (f.t >= 1) this.fly = null; }
    // Zoomed right out the board sits square in the middle; the closer you are, the further you can slide.
    const g = this.ctl.target, k = this.fly ? 1 : Math.max(0, Math.min(1, (1 - this.cam.position.distanceTo(g) / this.far) * 2.2)), hold = (v, m, half) => Math.max(m - half * k, Math.min(m + half * k, v)), d = V(hold(g.x, CX, W / 2) - g.x, -g.y, hold(g.z, CZ, H / 2) - g.z); g.add(d); this.cam.position.add(d); this.ctl.update();
    if (!calm) {
      this.ripple.offset.set(Math.sin(T * .12) * .06 + T * .004, T * .008);
      for (const id of this.ready) this.placeSlots(ROUTES[id], .06 + .05 * Math.sin(T * 4 - ROUTES[id].id));
      for (const id in this.lines) { const l = this.lines[id], t = (T * .45 / Math.max(1, l.L.L) + l.off) % 1; const on = T < l.fresh && !l.cutNow; l.pulse.visible = on; if (l.fresh) { l.beads.forEach((b, i) => { b.position.y = l.y - .03 + (on ? .1 * Math.max(0, Math.sin(T * 6 - i * .8)) : 0); }); if (!on) l.fresh = 0; } if (!on) continue; l.pulse.position.copy(l.L.pos(t).setY(l.y + .3)); l.pulse.material.opacity = Math.min(1, Math.min(t, 1 - t) * 8); }
      swim(dt); if (this.trouble?.swims) { circle(this.prowler, this.trouble.c, T); this.trouble.b.scale.setScalar(1.3 + .07 * Math.sin(T * 5)); }
      else if (this.trouble) { const { b, c, kind } = this.trouble; if (kind === 'shark') b.position.set(c.x + Math.cos(T * 1.8) * .22, c.y, c.z + Math.sin(T * 1.8) * .16); else b.material.rotation = kind === 'storm' ? -T * 1.4 : Math.sin(T * 2.4) * .3; b.scale.setScalar((WRAP ? .8 : .72) * (1 + .07 * Math.sin(T * 5))); }
      for (const o of this.marks.children) if (o.userData.ring) o.scale.setScalar(1 + .15 * Math.sin(T * 5));
    } else for (const id in this.lines) this.lines[id].pulse.visible = false;
    if ((this.tick = (this.tick || 0) + 1) % 8 === 1) this.tidyLabels();
    this.renderer.render(this.scene, this.cam);
  }
}
