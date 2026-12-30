// Builds shared/maps/*.js. Real port locations, Mercator projection, and every route is path-found through open water.
// Coastlines: Natural Earth (public domain). Fails loudly if a route touches land.
import fs from 'node:fs';
import { feature, mesh } from 'topojson-client';
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI, r3 = (n) => Math.round(n * 1000) / 1000;

// Ports: id|name|lon|lat|label side (! = always there)|i = island, g = gate (a canal or strait: cables may leave from either side)
const ATLANTIC = { id: 'atlantic', name: 'Atlantic', cables: 33, S: .086, LON0: -41, LAT0: 24, B: [-101, 19, -29, 67.5], seg: .52, relax: 500, compass: [.1, .9], ink: [['ship', -40, 55, 1], ['whale', -20, 6, .8]],
  ports: `nuk|Nuuk|-52|64.1|t
rey|Reykjavík|-22.3|64.1|t
brg|Bergen|4.9|60.4|r
dub|Cork|-11.3|52.3|t
lon|Plymouth|-5.9|49.1|r
lis|Lisbon|-9.5|39.7|r
cas|Casablanca|-9.2|32.4|r
azo|Azores|-27|38.300|t|i
can|Canary Islands|-15.8|28.2|r|i
cav|Cape Verde|-28.6|16|t|i
dak|Dakar|-17.6|14.7|r
acc|Accra|-0.2|5.4|t
lua|Luanda|13.1|-8.8|t
stj|St. John's|-52.6|47.5|t
hal|Halifax|-62.6|44.2|tl!
bos|Boston|-69.8|42.4|l!
nyc|New York|-74|38.6|l
bmu|Bermuda|-64.6|30|tr|i
mia|Miami|-80.3|25.3|r|g
nol|New Orleans|-91|28.7|t
ver|Veracruz|-95.8|19.3|b
sju|San Juan|-65.4|20.8|r
pan|Panama|-79.8|9.5|b
ccs|Caracas|-67|10.8|b
cay|Cayenne|-52.2|5.1|b
for|Fortaleza|-38.4|-3.500|l
rec|Recife|-34.7|-8.1|l
rio|Rio de Janeiro|-42.8|-24.5|l`,
  edges: `bos-nyc*2 hal-bos hal-stj nyc-mia mia-nol nol-ver ver-pan pan-ccs mia-sju sju-ccs lis-cas cas-can can-dak cav-dak lon-dub rey-brg brg-dub lon-lis nyc-azo*2 dub-stj*2 lis-azo*2 rey-dub nuk-rey nuk-stj nyc-bmu mia-bmu  bmu-sju*2 stj-azo hal-azo azo-can azo-dub azo-lon can-cav sju-cay ccs-cay cay-for for-rec rec-rio dak-acc rio-lua*2 acc-lua*2 bmu-can*2 sju-cav cay-cav for-cav rec-dak*2 rec-acc`,
  contracts: `bos-lon bos-lis bos-cas bos-mia nyc-lon nyc-lis nyc-ver nyc-dak nyc-sju hal-lis hal-sju mia-azo mia-lon mia-ccs mia-cas nol-bmu nol-nyc nol-sju ver-bos ver-ccs ver-lis nol-cay nyc-pan pan-for pan-mia pan-can sju-lis sju-dak ver-bmu ccs-cas cay-dak cay-lis for-can for-acc rec-lis rio-dak rio-sju rio-lon lua-cav lua-lis acc-can acc-cay dak-lon rey-nyc rey-lis nuk-lis nuk-bmu brg-azo nuk-sju`,
  drawn: { 'sju-cav': { via: [[-50, 17], [-37, 15]], len: 6, count: 6 }, 'stj-azo': { via: [[-44, 44.7], [-32.6, 43]], len: 4, count: 4 }, 'nyc-bmu': { via: [[-71.8, 33.8]], len: 2, count: 2 }, 'rec-acc': { via: [[-25, -6.9], [-13.5, -3.3], [-4.5, 1.2]], len: 6, count: 6 }, 'rio-lua': { via: [[-31, -22.4], [-4, -13.6]], len: 6, count: 6 }, 'nyc-mia': { via: [[-74.7, 34.4], [-78.4, 30]], len: 3, count: 3 }, 'mia-nol': { via: [[-82.6, 24.2], [-87.6, 25.8]], len: 2, count: 2 }, 'nol-ver': { via: [[-94.8, 25.6]], len: 2, count: 2 }, 'ver-pan': { via: [[-91.2, 23], [-85.6, 22.3], [-82, 17], [-80.5, 12.6]], len: 4, count: 4 }, 'mia-sju': { via: [[-75.8, 24], [-69.5, 21.6]], len: 2, count: 2 } },
  places: [['North America', -88.4, 35.6, .62], ['South America', -52, -14.8, .8], ['Africa', 1.5, 21, .85], ['Europe', 12, 52, .7], ['Greenland', -36, 66.6, .45], ['Atlantic Ocean', -43, 24.5, 1.1]] };

// The Americas sit in the middle so neither ocean is cut in half. The cut runs through the Bay of Bengal and no cable crosses it, so nothing ever leaves the map.
const WORLD = { id: 'world', name: 'World', cables: 45, S: .064, LON0: -112, LAT0: 10, B: [-259.6, 83.7, -58.5, 69], wrap: true, seg: .6, relax: 26, clear: .085, geo: true, compass: [.46, .88], ink: [['whale', 108, -49, .9], ['ship', 64, -50, .85], ['whale', -165, 45, .8]],
  ports: `bom|Mumbai|71.9|17.6|tr
cmb|Colombo|79.7|6.4|b
jkt|Jakarta|106.6|-6.7|b|g
hkg|Hong Kong|113.6|21.4|l
mnl|Manila|119.2|12.2|r
sha|Shanghai|123.4|31.4|l
tyo|Tokyo|140.6|34.9|r
per|Perth|115.2|-32|l
drw|Darwin|130.4|-11.8|b
syd|Sydney|151.8|-33.9|l
akl|Auckland|175.4|-36.4|b
gum|Guam|144.8|13.4|b|i
fij|Fiji|178.2|-18|t|i
hnl|Honolulu|-157.9|21.1|b|i
tah|Tahiti|-149.5|-17.6|b|i
anc|Anchorage|-150|59|t
sea|Seattle|-125|47.8|r
sfo|San Francisco|-123.2|37.4|r
aca|Acapulco|-100|16.3|t
pan|Panama|-79.6|9.1|b|g
gal|Galápagos|-90.5|-0.8|b|i
lim|Lima|-77.8|-12.2|r!
eas|Easter Island|-109.4|-27.1|b|i
val|Valparaíso|-72.2|-33|l
hor|Cape Horn|-67|-56.6|r
bue|Buenos Aires|-56.4|-35.8|r
rio|Rio de Janeiro|-42.8|-23.4|l!
rec|Recife|-34.3|-8|l
ccs|Caracas|-66.8|11.2|b
sju|San Juan|-64|21.6|r
mia|Miami|-80.4|25.4|r|g
nol|New Orleans|-91.2|28.2|t
nyc|New York|-73.2|40|l
stj|St. John's|-52|47.3|t
rey|Reykjavík|-22.4|62.65|t
sou|Southampton|-3|49.6|tl
brg|Bergen|4.4|60.5|r
lis|Lisbon|-9.9|38.6|r
azo|Azores|-27|38.3|b|i
can|Canary Islands|-16|28|r|i
dak|Dakar|-17.9|14.6|r
lag|Lagos|3.4|5.9|t
lua|Luanda|12.8|-8.8|r
cpt|Cape Town|18|-34.5|t
mom|Mombasa|40.2|-4.2|l
mru|Mauritius|57.5|-20.2|t|i
mus|Muscat|59.4|23.4|l`,
  drawn: { 'mia-nol': { via: [[-85.6, 27.1]], len: 1, count: 1 }, 'gum-hkg': { via: [[133, 17.4], [122.6, 19.9], [117.6, 19.6]], len: 3, count: 3 }, 'sha-hkg': { via: [[121.9, 27.6], [118.6, 23.9]], len: 2, count: 2 }, 'mia-pan': { via: [[-76, 23.3], [-73.6, 20.8], [-74.6, 19.2], [-76, 17], [-79.6, 13.4]], len: 2, count: 2 }, 'rey-brg': { via: [[-9, 62.35]], len: 3, count: 3 }, 'brg-sou': { via: [[4.6, 57.2], [3.7, 54.6], [3.1, 52.2], [.9, 50.1]], len: 3, count: 4 } },
  edges: `nyc-stj mia-nyc sju-nyc sju-mia mia-nol ccs-sju ccs-pan mia-pan nyc-azo stj-sou stj-azo stj-rey rey-brg brg-sou sou-lis lis-azo*2 lis-can azo-can can-dak can-sju sju-dak dak-lag dak-rec*2 rec-lag ccs-rec rec-rio rio-bue bue-hor bue-cpt rio-cpt*2 rio-lua lag-lua lua-cpt hor-cpt val-hor lim-val pan-lim pan-gal gal-lim gal-aca aca-pan aca-sfo sfo-sea sea-anc anc-tyo sea-tyo sfo-hnl*2 sea-hnl hnl-tyo*2 hnl-aca hnl-tah hnl-fij hnl-gum*2 gum-tyo gum-hkg gum-fij tyo-sha sha-hkg hkg-mnl mnl-jkt jkt-drw*2 jkt-per  cmb-bom per-syd*2 syd-akl*2 syd-fij akl-fij akl-tah fij-tah tah-eas tah-gal eas-gal eas-lim eas-val akl-hor^8 cpt-mom cpt-mru mru-mom mom-mus mom-bom mus-bom mru-cmb`,
  contracts: `nyc-sou nyc-tyo nyc-rio nyc-lag sfo-syd sfo-hkg sfo-sju sea-mnl sea-akl anc-gum anc-lim mia-lis mia-cpt mia-hnl mia-sou nol-dak stj-can stj-brg rey-sju rey-dak sou-rec sou-cpt lis-rio lis-pan azo-lag brg-can lua-bue lag-bom rio-mom bue-mru val-syd val-pan hor-lag lim-hnl lim-akl gal-tyo aca-fij aca-hor eas-hnl tah-drw tah-aca hnl-hkg hnl-jkt fij-per akl-hkg syd-tyo lag-cmb drw-sha per-gum jkt-tyo cmb-mus jkt-fij bom-cpt sha-per tyo-aca mus-cpt mru-lag bom-lua can-ccs rio-cmb`,
  places: [['North America', -97, 54, .8], ['South America', -53.6, -17.8, .56], ['Africa', 20, 20, .8], ['Europe', 27, 47.8, .7], ['Asia', 114, 55.5, 1], ['Australia', 133.5, -20.5, .66], ['Greenland', -45.5, 67.1, .6], ['Pacific Ocean', -126, 6, 1.25], ['Atlantic Ocean', -19, -45.5, .9], ['Indian Ocean', 63, -38, .8]] };

// Painted terrain, shared by both maps. blobs: kind, lon, lat, half-width and half-height in degrees. ranges: mountain chains as lon,lat pairs.
// Landmarks and wildlife, by map: picture, lon, lat, size in board units.
const SIGHTS = {
  world: [['liberty', -75.8, 44, .6], ['bridge', -116.5, 42.6, .6], ['bear', -122.5, 61.5, .72], ['igloo', -97, 66, .56], ['ruins', -70.4, -7.8, .56], ['toucan', -56, -1.5, .72], ['llama', -66.3, -33.2, .56], ['eiffel', 3.4, 47.6, .62], ['basil', 38.5, 56, .86], ['pyramids', 30, 28.8, .7], ['lion', 16, 10.5, .74], ['giraffe', 33, 5, .82], ['elephant', 22.5, -11.5, .82], ['baobab', 23.5, -25.5, .66], ['taj', 77.6, 28.8, .6], ['wall', 114.5, 41.6, .7], ['panda', 105.4, 32, .6], ['camel', 63, 43.5, .78], ['tiger', 131, 51.5, .76], ['mammoth', 118, 64.5, .8], ['angkor', 104.7, 14.2, .56], ['kangaroo', 121.5, -27.5, .66], ['rock', 131.3, -26.4, .66], ['harbour', 146.6, -30.2, .62]],
  atlantic: [['liberty', -76.2, 46.2, .7], ['bear', -77, 54, .9], ['igloo', -91, 65, .86], ['ruins', -71.4, -11.8, .8], ['toucan', -60, -2.5, .98], ['llama', -66, -22.8, .92], ['eiffel', 3.6, 46.2, .72], ['lion', 7, 13.8, .92], ['camel', 9.5, 28.5, .92], ['elephant', 13.5, 1.5, .66]] };
// Ink drawings in empty water: kind, lon, lat, size.
function build(cfg) {
const { S, LON0, LAT0, B, wrap } = cfg, lonOf = (lon) => (wrap && lon > B[1] ? lon - 360 : lon);
const px = (lon) => (lon - LON0) * S, pz = (lat) => -(merc(lat) - merc(LAT0)) * S, latAt = (z) => Math.atan(Math.exp((merc(LAT0) - z / S) * Math.PI / 180)) * 360 / Math.PI - 90;
const X0 = px(B[0]), X1 = px(B[1]), Z0 = pz(B[3]), Z1 = pz(B[2]), WW = X1 - X0;
const C = cfg.ports.split('\n').map((l) => { const [id, name, lon, lat, side, kind] = l.split('|'); return { id, name, x: px(lonOf(+lon)), z: pz(+lat), side: side.replace('!', ''), firm: side.endsWith('!') || undefined, isle: kind === 'i', gate: kind === 'g' }; });
const by = Object.fromEntries(C.map((c) => [c.id, c]));
const E = cfg.edges.split(/\s+/).map((s) => { const [full, big] = s.split('^'), [ab, n] = full.split('*'); const [a, b] = ab.split('-'); if (!by[a] || !by[b]) throw new Error(s); return { a, b, big: +big || 0, twin: !!n, over: wrap && Math.abs(by[a].x - by[b].x) > WW * .62 }; });

// ---- coastline ----
const clip = (pts, ins, cut) => { const o = []; pts.forEach((p, i) => { const q = pts[(i + pts.length - 1) % pts.length]; if (ins(p)) { if (!ins(q)) o.push(cut(q, p)); o.push(p); } else if (ins(q)) o.push(cut(q, p)); }); return o; };
const at = (k, v) => (p, q) => { const t = (v - p[k]) / (q[k] - p[k]); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
const lenAll = (l) => l.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - l[i][0], q[1] - l[i][1]), 0);
const simp = (pts, tol) => { if (pts.length < 3) return pts; const [a, b] = [pts[0], pts.at(-1)]; let m = 0, mi = 0; const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  pts.forEach((p, i) => { const d = L < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L; if (d > m) { m = d; mi = i; } });
  return m > tol ? [...simp(pts.slice(0, mi + 1), tol).slice(0, -1), ...simp(pts.slice(mi), tol)] : [a, b]; };
const topo = JSON.parse(fs.readFileSync(new URL('../node_modules/world-atlas/land-50m.json', import.meta.url)));
const f = feature(topo, topo.objects.land), LAND = [];
for (const g of (f.features || [f])) for (const poly of g.geometry.type === 'Polygon' ? [g.geometry.coordinates] : g.geometry.coordinates) for (const turn of [-360, 0, 360]) {
  let p = poly[0].slice(0, -1), wrap = turn; p = p.map(([x, y], i, p) => { if (i && Math.abs(x - p[i - 1][0]) > 180) wrap += x < p[i - 1][0] ? 360 : -360; return [x + wrap, y]; }); // keep Siberia from wrapping round the map
  p = clip(p, (q) => q[0] >= B[0], at(0, B[0])); p = clip(p, (q) => q[0] <= B[1], at(0, B[1])); p = clip(p, (q) => q[1] >= B[2], at(1, B[2])); p = clip(p, (q) => q[1] <= B[3], at(1, B[3]));
  if (p.length < 3) continue; p = p.map(([x, y]) => [px(x), pz(y)]);
  let A = 0; p.forEach((q, i) => { const n = p[(i + 1) % p.length]; A += q[0] * n[1] - n[0] * q[1]; }); if (Math.abs(A / 2) < (wrap ? .0025 : .004)) continue;
  p = simp([...p, p[0]], .012).slice(0, -1); if (p.length > 2) LAND.push(p.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
}

// ---- country borders, drawn faintly on the land ----
const ct = JSON.parse(fs.readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url)));

// ---- water grid with distance to shore ----
const G = .025, NX = Math.ceil((X1 - X0) / G), NZ = Math.ceil((Z1 - Z0) / G), id = (i, j) => j * NX + i, land = new Uint8Array(NX * NZ);
for (const p of LAND) for (let j = 0; j < NZ; j++) { const z = Z0 + (j + .5) * G, xs = []; p.forEach((a, k) => { const b = p[(k + 1) % p.length]; if ((a[1] > z) !== (b[1] > z)) xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }); xs.sort((a, b) => a - b);
  for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - X0) / G - .5)); i < NX && X0 + (i + .5) * G < xs[k + 1]; i++) land[id(i, j)] = 1; }
// thin islands can slip between grid cells, so trace their outlines too
if (wrap) for (const p of LAND) p.forEach((a, k) => { const b = p[(k + 1) % p.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (G / 3)); for (let i = 0; i <= n; i++) land[id(Math.max(0, Math.min(NX - 1, Math.floor((a[0] + (b[0] - a[0]) * i / n - X0) / G))), Math.max(0, Math.min(NZ - 1, Math.floor((a[1] + (b[1] - a[1]) * i / n - Z0) / G))))] = 1; });
const shore = new Float32Array(NX * NZ).fill(9), RR = 16;
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (land[id(i, j)] && (!land[id(Math.max(0, i - 1), j)] || !land[id(Math.min(NX - 1, i + 1), j)] || !land[id(i, Math.max(0, j - 1))] || !land[id(i, Math.min(NZ - 1, j + 1))]))
  for (let y = Math.max(0, j - RR); y <= Math.min(NZ - 1, j + RR); y++) for (let x = Math.max(0, i - RR); x <= Math.min(NX - 1, i + RR); x++) shore[id(x, y)] = Math.min(shore[id(x, y)], Math.hypot(x - i, y - j) * G);
for (let k = 0; k < land.length; k++) if (land[k]) shore[k] = 0;
const mod = (i) => (wrap ? ((i % NX) + NX) % NX : Math.max(0, Math.min(NX - 1, i)));
const cell = (x, z) => [mod(Math.floor((x - X0) / G)), Math.max(0, Math.min(NZ - 1, Math.floor((z - Z0) / G)))];
const sea = (x, z) => shore[id(...cell(x, z))];
for (const c of C) { if (c.gate) { c.moved = 0; continue; } // a port sits in the water right at its own coast
  let best = null; const [ci, cj] = cell(c.x, c.z);
  for (let j = Math.max(0, cj - 14); j < Math.min(NZ, cj + 15); j++) for (let i = Math.max(0, ci - 14); i < Math.min(NX, ci + 15); i++) { const s = shore[id(i, j)]; if (s < .07) continue; const d = Math.hypot(i - ci, j - cj); if (!best || d < best.d) best = { d, i, j }; }
  if (!best) throw new Error('no water near ' + c.name); if (best.d > 0 && !c.isle) { c.x = X0 + (best.i + .5) * G; c.z = Z0 + (best.j + .5) * G; } c.moved = best.d * G;
}

// ---- routes: A* through water, away from shores, other cities and earlier routes ----
const used = new Float32Array(NX * NZ);
function route(a, b0, half, over) {
  const b = over ? { ...b0, x: b0.x + (b0.x < a.x ? WW : -WW) } : b0; // off one edge, back on the other
  const free = (X, Z) => [a, b].some((c) => (c.gate || (wrap && c.isle)) && Math.hypot(X - c.x, Z - c.z) < .17);
  const s = cell(a.x, a.z), t = cell(b.x, b.z), g = new Float64Array(NX * NZ).fill(1e9), shut = new Uint8Array(NX * NZ), from = new Int32Array(NX * NZ).fill(-1), heap = [];
  const push = (k, v) => { heap.push([v, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return r[1]; };
  g[id(...s)] = 0; push(id(...s), 0); const T = id(...t), N = []; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if ((x || y) && (Math.abs(x) + Math.abs(y) !== 4 && !(x % 2 === 0 && y % 2 === 0))) N.push([x, y, Math.hypot(x, y)]);
  const need = half + (cfg.clear || .06);
  while (heap.length) {
    const k = pop(); if (k === T) break; if (shut[k]) continue; shut[k] = 1; const i = k % NX, j = (k / NX) | 0;
    for (const [dx, dy, d] of N) { const raw = i + dx, x = over ? mod(raw) : raw, y = j + dy; if (x < (over ? 0 : 4) || y < 4 || x >= NX - (over ? 0 : 4) || y >= NZ - 4) continue; const n = id(x, y); if (shut[n]) continue; const X1c = X0 + (x + .5) * G; if ((land[n] || land[id(mod(i + Math.sign(dx)), j + Math.sign(dy))]) && !free(X1c, Z0 + (y + .5) * G)) continue;
      const X = X1c, Z = Z0 + (y + .5) * G, da = Math.hypot(X - a.x, Z - a.z), db = Math.hypot(X - b0.x, Z - b.z); let w = 1;
      if (Math.min(da, db) > .1) { if (shore[n] < need) w += 14 * (need - shore[n]) / need + 3; w += used[n] * Math.min(1, Math.max(0, Math.min(da, db) - .12) * 4); for (const c of C) if (c !== a && c !== b0) { const e = Math.hypot(X - c.x, Z - c.z); if (e < .3) w += 25 * (.3 - e) / .3 + 2; } }
      if (cfg.geo) w *= Math.cos(latAt(Z) * Math.PI / 180); const v = g[k] + d * w; if (v < g[n]) { g[n] = v; from[n] = k; push(n, v + (cfg.geo ? 0 : Math.hypot(x - t[0], y - t[1]))); } }
  }
  if (from[T] < 0) throw new Error(`no sea route ${a.name} ${b.name}`);
  let p = []; for (let k = T; k >= 0; k = from[k]) p.unshift([X0 + (k % NX + .5) * G, Z0 + (((k / NX) | 0) + .5) * G]); if (over) for (let i = 1; i < p.length; i++) { while (p[i][0] - p[i - 1][0] > WW / 2) p[i][0] -= WW; while (p[i][0] - p[i - 1][0] < -WW / 2) p[i][0] += WW; } p[0] = [a.x, a.z]; p[p.length - 1] = [b.x, b.z];
  // relax the staircase into a smooth curve, but only where that keeps the clearance
  const rough = p, dry = (q) => resample(q, .015).every((c) => !land[id(...cell(...c))] || free(...c)); let tidy = null;
  for (const N of [cfg.relax, cfg.relax / 3, cfg.relax / 8, 2, 0]) { p = resample(rough.map((q) => q.slice()), .06);
  for (let n = 0; n < N; n++) for (let i = 1; i < p.length - 1; i++) { const q = [(p[i - 1][0] + p[i + 1][0]) / 2, (p[i - 1][1] + p[i + 1][1]) / 2], end = Math.min(Math.hypot(q[0] - a.x, q[1] - a.z), Math.hypot(q[0] - b.x, q[1] - b.z)) < .32, k = id(...cell(...q)), o = id(...cell(...p[i])); if ((shore[k] >= need || shore[k] >= shore[o]) && (!land[k] || free(...q)) && (end || used[k] <= Math.max(.6, used[o] + .01)) && C.every((c) => c === a || c === b0 || Math.hypot(q[0] - c.x, q[1] - c.z) > .27)) p[i] = q; }
  tidy = resample(p, .12); if (dry(tidy) || !N) break; }
  return tidy;
}
function resample(p, step) { let L = 0; const d = [0]; for (let i = 1; i < p.length; i++) d.push(L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const n = Math.max(4, Math.round(L / step)), o = []; let k = 1; for (let i = 0; i <= n; i++) { const t = L * i / n; while (k < p.length - 1 && d[k] < t) k++; const u = (t - d[k - 1]) / ((d[k] - d[k - 1]) || 1); o.push([p[k - 1][0] + (p[k][0] - p[k - 1][0]) * u, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * u]); } return o; }
// a few lines are drawn by hand (lon, lat stops), where the finder would take an ugly way round
function drawn(a, b, via) { let p = [[a.x, a.z], ...via.map(([lo, la]) => [px(lonOf(lo)), pz(la)]), [b.x, b.z]]; for (let n = 0; n < 4; n++) p = p.flatMap((q, i) => i === p.length - 1 ? [q] : i === 0 ? [q, mid2(q, p[1], .75)] : i === p.length - 2 ? [mid2(q, p[i + 1], .25)] : [mid2(q, p[i + 1], .25), mid2(q, p[i + 1], .75)]); return resample(p, .12); }
const mid2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const lenOf = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
const shift = (p, o) => p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]); const e = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]), g = Math.hypot(q[0] - p.at(-1)[0], q[1] - p.at(-1)[1]), k = o * Math.min(1, .5 + Math.min(e, g) * 1.7); return [q[0] - (b[1] - a[1]) / d * k, q[1] + (b[0] - a[0]) / d * k]; });
const COL = 'ROYGBVKW'.split(''), load = Object.fromEntries(COL.map((c) => [c, 0])), R = []; let anyN = 0;
for (const e of E) {
  const half = e.twin ? .19 : .085, own = cfg.drawn?.[e.a + '-' + e.b], mid = own ? drawn(by[e.a], by[e.b], own.via) : route(by[e.a], by[e.b], half, e.over), len = own?.len || e.big || Math.max(1, Math.min(6, Math.round((lenOf(mid) - .25) / cfg.seg)));
  for (const q of resample(mid, .04)) { const [ci, cj] = cell(...q), rad = half + .1, n = Math.ceil(rad / G); for (let y = Math.max(0, cj - n); y <= Math.min(NZ - 1, cj + n); y++) for (let x = wrap ? ci - n : Math.max(0, ci - n); x <= (wrap ? ci + n : Math.min(NX - 1, ci + n)); x++) { const d = Math.hypot(x - ci, y - cj) * G; if (d < rad) used[id(mod(x), y)] = Math.max(used[id(mod(x), y)], 4 * (1 - d / rad) + .6); } }
  for (const side of e.twin ? [-1, 1] : [0]) {
    const near = new Set(R.filter((r) => [r.a, r.b].some((x) => x === e.a || x === e.b)).map((r) => r.color)); let color = '*';
    if (e.big) {} else if (!(anyN / (R.length + 1) < .3 && (len <= 2 || R.length % 5 === 0))) { color = COL.slice().sort((p, q) => load[p] + (near.has(p) ? 4 : 0) - load[q] - (near.has(q) ? 4 : 0))[0]; load[color] += own?.count || len; } else anyN++;
    R.push({ id: R.length, a: e.a, b: e.b, len, color, twin: null, over: e.over || undefined, path: (side ? shift(mid, side * .1) : mid).flat().map(r3) });
  }
  if (e.twin) { const n = R.length; R[n - 1].twin = n - 2; R[n - 2].twin = n - 1; }
}

// Lengths and colors are settled (they were balanced by playing thousands of games), so moving a port for looks must not change them.
const settled = JSON.parse(fs.readFileSync(new URL('./route-lengths.json', import.meta.url)))[cfg.id]; R.forEach((r, i) => { const [k, v] = settled[i].split(' '); if (k !== r.a + '-' + r.b) throw new Error('route list changed: ' + k); r.len = +v[0]; r.color = v[1]; });

// ---- aim the ends: a line should point at its port, not slide in past it ----
const pairs = (r) => { const p = []; for (let i = 0; i < r.path.length; i += 2) p.push([r.path[i], r.path[i + 1]]); return p; };
const strip = (p) => { const L = lenOf(p), q = resample(p, .03), o = []; let s = 0; for (let i = 1; i < q.length; i++) { const dx = q[i][0] - q[i - 1][0], dz = q[i][1] - q[i - 1][1], d = Math.hypot(dx, dz) || 1; s += d; if (s < .15 || s > L - .15) continue; for (const w of [-.09, 0, .09]) o.push([q[i][0] - dz / d * w, q[i][1] + dx / d * w]); } return o; };
const cost = (o, others) => { let wet = 0, hit = 0; for (const q of o) { if (land[id(...cell(...q))]) wet++; for (const k of others) if (k.some((b) => Math.hypot(q[0] - b[0], q[1] - b[1]) < .045)) hit++; } return [wet, hit]; };
const strips = R.map((r) => strip(pairs(r))); let aimed = 0;
for (const r of R) { if (r.twin !== null || r.over) continue;
  for (const end of [0, 1]) {
    let p = resample(pairs(r), .04); if (end) p.reverse(); const at = (d) => p[Math.min(p.length - 1, Math.round(d / lenOf(p) * (p.length - 1)))], P = p[0], a = at(.2), b = at(.45), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (Math.abs((b[0] - a[0]) * (a[1] - P[1]) - (b[1] - a[1]) * (a[0] - P[0])) / L < .075) continue;
    const near = strips.filter((_, i) => i !== r.id && R[i] && [R[i].a, R[i].b].some((c) => c === r.a || c === r.b)), was = cost(strips[r.id], near); let best = null;
    for (const reach of [.95, .75, .55]) for (const k of [1, .7, .45]) { if (best || reach > lenOf(p) * .5) continue;
      const Q = at(reach), T = at(Math.min(lenOf(p), reach + .12)), tx = T[0] - Q[0], tz = T[1] - Q[1], tl = Math.hypot(tx, tz) || 1, M = [Q[0] - tx / tl * reach * .42, Q[1] - tz / tl * reach * .42]; let run = 0;
      const q = p.map((c, i) => { if (i) run += Math.hypot(c[0] - p[i - 1][0], c[1] - p[i - 1][1]); if (run >= reach) return c; const t = run / reach, B = [0, 1].map((d) => (1 - t) ** 2 * P[d] + 2 * t * (1 - t) * M[d] + t * t * Q[d]); return [c[0] + (B[0] - c[0]) * k, c[1] + (B[1] - c[1]) * k]; });
      const now = cost(strip(q), near); const fine = resample(q, .01), Lq = lenOf(q), clear = fine.every((c, i) => { const d = i / (fine.length - 1) * Lq; return [[r.a, d], [r.b, Lq - d]].some(([k, e], j) => (by[k].gate || by[k].isle) && (end ? [Lq - d, d][j] : e) < .17) || !LAND.some((poly) => { let t = false; for (let u = 0, v = poly.length - 1; u < poly.length; v = u++) { const [x1, z1] = poly[u], [x2, z2] = poly[v]; if (z1 > c[1] !== z2 > c[1] && c[0] < (x2 - x1) * (c[1] - z1) / (z2 - z1) + x1) t = !t; } return t; }); });
      if (now[0] <= was[0] && now[1] <= was[1] && clear) best = q; }
    if (best) { if (end) best.reverse(); r.path = resample(best, .08).flat().map(r3); strips[r.id] = strip(pairs(r)); aimed++; }
  } }
console.log('ends aimed', aimed);

// ---- checks ----
const boxes = R.map((r) => { const p = []; for (let i = 0; i < r.path.length; i += 2) p.push([r.path[i], r.path[i + 1]]); const L = lenOf(p), t = .15 / L, q = resample(p, .01), at = (u) => q[Math.round((t + (1 - 2 * t) * u) * (q.length - 1))], o = [];
  for (let s = 0; s < r.len; s++) for (let u = .04; u <= .97; u += .06) { const a = at((s + u) / r.len), b = at((s + u + .02) / r.len), dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1; for (const w of [-.075, 0, .075]) o.push([a[0] - dz / d * w, a[1] + dx / d * w]); }
  return { r, o, seg: L / r.len }; });
let bad = 0;
for (const { r, o } of boxes) { const hit = o.filter((q) => land[id(...cell(...q))]).length; if (hit) { bad++; console.log('LAND', r.a, r.b, hit, 'of', o.length); } }
for (const p of boxes) for (const q of boxes) if (p.r.id < q.r.id) { let n = 0; for (const a of p.o) if (q.o.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .035)) n++; if (n > 8) console.log('overlap', p.r.a, p.r.b, 'x', q.r.a, q.r.b, n); }
console.log('segment size', Math.min(...boxes.map((b) => b.seg)).toFixed(2), Math.max(...boxes.map((b) => b.seg)).toFixed(2), '| ports moved', C.filter((c) => c.moved > .1).map((c) => c.name + ' ' + c.moved.toFixed(2)).join(', '));

const dist = {}; for (const c of C) dist[c.id] = Object.fromEntries(C.map((k) => [k.id, k === c ? 0 : 1e9]));
for (const r of R) { dist[r.a][r.b] = Math.min(dist[r.a][r.b], r.len); dist[r.b][r.a] = dist[r.a][r.b]; }
for (const k of C) for (const i of C) for (const j of C) dist[i.id][j.id] = Math.min(dist[i.id][j.id], dist[i.id][k.id] + dist[k.id][j.id]);
const T = cfg.contracts.split(/\s+/).map((s, i) => { const [a, b] = s.split('-'); return { id: i, a, b, pts: Math.round(dist[a][b] * 1.5) }; });
console.log(C.length, 'ports', R.length, 'routes', R.reduce((s, r) => s + r.len, 0), 'segments', load, 'any', anyN, 'lens', [1, 2, 3, 4, 5, 6, 8].map((n) => R.filter((r) => r.len === n).length).join(), 'contracts', T.map((t) => t.pts).sort((a, b) => a - b).join(' '));
if (bad) { console.error(bad + ' routes touch land'); process.exitCode = 1; }
const list = (a) => '[\n' + a.map((x) => '    ' + JSON.stringify(x)).join(',\n') + ',\n  ]';
fs.writeFileSync(new URL(`../shared/maps/${cfg.id}.js`, import.meta.url), `// Generated by tools/build-map.mjs. Coastlines: Natural Earth (public domain).
// ROUTES: color is R O Y G B V K W, or * for any one color. twin is the parallel route. path is x,z pairs over water; "over" routes run off one edge and back on the other.
export default {
  id: '${cfg.id}', name: '${cfg.name}', cables: ${cfg.cables}, wrap: ${wrap ? r3(WW) : 0}, compass: ${JSON.stringify(cfg.compass)},
  BOUNDS: ${JSON.stringify({ x0: r3(X0), x1: r3(X1), z0: r3(Z0), z1: r3(Z1) })},
  CITIES: ${list(C.map(({ moved, ...c }) => ({ ...c, x: r3(c.x), z: r3(c.z) })))},
  ROUTES: ${list(R)},
  CONTRACTS: ${list(T)},
  LAND: ${list(LAND.map((p) => p.flat()))},
  SIGHTS: ${list(SIGHTS[cfg.id].map(([k, lo, la, z]) => [k, r3(px(lonOf(lo))), r3(pz(la)), z]))},
  INK: ${list(cfg.ink.map(([k, lo, la, s]) => [k, r3(px(lonOf(lo))), r3(pz(la)), s]))},
  PLACES: ${list(cfg.places.map(([t, lo, la, s]) => ({ t, x: r3(px(lonOf(lo))), z: r3(pz(la)), s, sea: t.includes('Ocean') })))},
};
`);
}
const only = process.argv[2]; for (const m of [ATLANTIC, WORLD]) if (!only || only === m.id) { console.log('==', m.name); build(m); }
