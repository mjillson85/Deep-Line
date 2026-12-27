// Builds shared/maps/*.js. Real port locations, Mercator projection, and every route is path-found through open water.
// Coastlines: Natural Earth (public domain). Fails loudly if a route touches land.
import fs from 'node:fs';
import { feature, mesh } from 'topojson-client';
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI, r3 = (n) => Math.round(n * 1000) / 1000;

// Ports: id|name|lon|lat|label side|i = island, g = gate (a canal or strait: cables may leave from either side)
const ATLANTIC = { id: 'atlantic', name: 'Atlantic', cables: 28, S: .086, LON0: -41, LAT0: 24, B: [-101, 19, -29, 67.5], seg: .52, relax: 500, compass: [.1, .9], ink: [['ship', -40, 55, 1], ['whale', -20, 6, .8], ['serpent', -8, -18, .9]],
  ports: `nuk|Nuuk|-52|64.1|t
rey|Reykjavik|-22.3|64.1|t
brg|Bergen|4.9|60.4|r
dub|Cork|-8.4|51.3|l
lon|Plymouth|-3.6|49.9|r
lis|Lisbon|-9.5|38.7|r
cas|Casablanca|-7.7|33.7|r
azo|Azores|-27|38.300|t|i
can|Canary Islands|-15.8|28.2|r|i
cav|Cape Verde|-23.6|15.6|t|i
dak|Dakar|-17.6|14.7|r
acc|Accra|-0.2|5.4|t
lua|Luanda|13.1|-8.8|t
stj|St. John's|-52.6|47.5|t
hal|Halifax|-63.4|44.5|t
bos|Boston|-70.6|42.6|l
nyc|New York|-73.8|40.4|l
cha|Charleston|-79.6|32.6|l
bmu|Bermuda|-64.7|32.3|r|i
mia|Miami|-80|25.8|l
hav|Havana|-82.4|23.3|b
nol|New Orleans|-89.4|28.9|t
ver|Veracruz|-95.8|19.3|b
cun|Cancún|-86.6|21.1|b
kin|Kingston|-76.8|17.7|b
sju|San Juan|-66.1|18.7|t
pan|Panama|-79.8|9.5|b
ccs|Caracas|-67|10.8|b
cay|Cayenne|-52.2|5.1|b
for|Fortaleza|-38.4|-3.500|l
rec|Recife|-34.7|-8.1|l
rio|Rio de Janeiro|-43.1|-23.2|l`,
  edges: `bos-nyc*2 hal-bos hal-stj nyc-cha cha-mia mia-hav hav-nol hav-cun cun-kin kin-pan pan-ccs nol-ver ver-cun kin-sju mia-sju sju-ccs lis-cas cas-can can-dak cav-dak lon-dub rey-brg brg-dub lon-lis nyc-azo*2 dub-stj*2 lis-azo*2 rey-dub nuk-rey nuk-stj nyc-bmu mia-bmu  bmu-sju*2 stj-azo hal-azo azo-can azo-dub azo-lon can-cav sju-cay ccs-cay cay-for for-rec rec-rio dak-acc rio-lua*2 acc-lua*2 bmu-can*2 sju-cav cay-cav for-cav rec-dak*2 rec-acc`,
  contracts: `bos-lon bos-lis bos-cas bos-mia nyc-lon nyc-lis nyc-hav nyc-dak nyc-sju hal-lis hal-sju cha-azo mia-lon mia-ccs mia-cas nol-bmu nol-nyc nol-sju ver-bos ver-ccs hav-lis hav-cay kin-nyc kin-for pan-mia pan-can sju-lis sju-dak ver-bmu ccs-cas cay-dak cay-lis for-can for-acc rec-lis rio-dak rio-sju rio-lon lua-cav lua-lis acc-can acc-cay dak-lon rey-nyc rey-lis nuk-lis nuk-bmu brg-azo nuk-sju`,
  places: [['North America', -89, 38, .95], ['South America', -54, -11.5, .95], ['Africa', 4, 20.5, .95], ['Europe', 11, 47.5, .7], ['Greenland', -43, 65.8, .55], ['Atlantic Ocean', -43, 24.5, 1.1]] };

// The Americas sit in the middle so neither ocean is cut in half. The edges join up: cables run off one side and back on the other.
const WORLD = { id: 'world', name: 'World', cables: 32, S: .064, LON0: -112, LAT0: 10, B: [-292, 68, -58.5, 69], wrap: true, seg: .6, relax: 26, clear: .085, geo: true, compass: [.46, .88], ink: [['serpent', -103, -44, 1.15], ['whale', 92, -36, 1.1], ['ship', -14, -45, 1], ['whale', -165, 45, .8]],
  ports: `bom|Mumbai|72.6|18.8|t
cmb|Colombo|79.7|6.4|b
jkt|Jakarta|106.6|-6.7|b|g
hkg|Hong Kong|114.4|21.9|l
mnl|Manila|120|14.6|r
sha|Shanghai|122.8|31|l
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
lim|Lima|-77.8|-12.2|r
eas|Easter Island|-109.4|-27.1|b|i
val|Valparaíso|-72.2|-33|l
hor|Cape Horn|-67|-56.6|r
bue|Buenos Aires|-56.4|-35.8|r
rio|Rio de Janeiro|-42.8|-23.4|l
rec|Recife|-34.3|-8|l
ccs|Caracas|-66.8|11.2|b
sju|San Juan|-66|19|r
mia|Miami|-79.6|25.8|l
nol|New Orleans|-89.4|28.6|t
nyc|New York|-73.2|40|l
stj|St. John's|-52|47.3|t
rey|Reykjavik|-22.8|63.6|t
sou|Southampton|-3|49.6|r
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
  edges: `nyc-stj mia-nyc sju-nyc sju-mia mia-nol ccs-sju ccs-pan mia-pan nyc-azo stj-sou stj-azo stj-rey rey-brg brg-sou sou-lis lis-azo*2 lis-can azo-can can-dak can-sju sju-dak dak-lag dak-rec*2 rec-lag ccs-rec rec-rio rio-bue bue-hor bue-cpt rio-cpt*2 rio-lua lag-lua lua-cpt hor-cpt val-hor lim-val pan-lim pan-gal gal-lim gal-aca aca-pan aca-sfo sfo-sea sea-anc anc-tyo sea-tyo sfo-hnl*2 sea-hnl hnl-tyo*2 hnl-aca hnl-tah hnl-fij hnl-gum*2 gum-tyo gum-hkg gum-fij tyo-sha sha-hkg hkg-mnl mnl-jkt jkt-drw jkt-per jkt-cmb cmb-per cmb-bom per-syd*2 syd-akl*2 syd-fij akl-fij akl-tah fij-tah tah-eas tah-gal eas-gal eas-lim eas-val akl-hor cpt-mom cpt-mru mru-mom mom-mus mom-bom mus-bom mru-cmb mru-per`,
  contracts: `nyc-sou nyc-tyo nyc-rio nyc-lag sfo-syd sfo-hkg sfo-sju sea-mnl sea-akl anc-gum anc-lim mia-lis mia-cpt mia-hnl nol-sou nol-dak stj-can stj-brg rey-sju rey-dak sou-rec sou-cpt lis-rio lis-pan azo-lag brg-can lua-bue lag-bom rio-mom bue-mru val-syd val-pan hor-lag lim-hnl lim-akl gal-tyo aca-fij aca-hor eas-hnl tah-drw tah-aca hnl-hkg hnl-jkt fij-per akl-hkg syd-tyo syd-cmb drw-sha per-cpt jkt-tyo cmb-mus cmb-hkg mnl-bom sha-per tyo-aca mus-cpt mru-jkt bom-gum can-ccs cpt-syd`,
  places: [['North America', -96, 53, .95], ['South America', -55, -12.5, .7], ['Africa', 14, 9, .9], ['Europe', 22, 52, .6], ['Asia', 108, 54.5, 1], ['Australia', 134, -19.5, .7], ['Greenland', -42, 66.8, .4], ['Pacific Ocean', -130, 6, 1.3], ['Atlantic Ocean', -19, -13, .8], ['Indian Ocean', 89, -46, .8]] };

// Painted terrain, shared by both maps. blobs: kind, lon, lat, half-width and half-height in degrees. ranges: mountain chains as lon,lat pairs.
const BLOBS = [['desert', 8, 23, 25, 8], ['desert', 46, 23, 9, 8], ['desert', 21, -24, 7, 6], ['desert', 131, -25, 14, 8], ['desert', 98, 42, 20, 5], ['desert', 60, 32, 8, 6], ['desert', 63, 42, 9, 5], ['desert', -110, 34, 8, 6], ['desert', -69, -46, 4, 8], ['desert', -69, -23, 2.5, 6], ['desert', 46, 6, 5, 6],
  ['snow', -42, 74, 26, 14], ['snow', -80, 73, 40, 8], ['snow', 95, 74, 75, 8], ['snow', -19, 65, 3, 1], ['snow', 88, 33, 13, 3], ['snow', -160, 71, 18, 5],
  ['forest', -62, -5, 12, 9], ['forest', 21, 0, 11, 6], ['forest', 102, 14, 7, 8], ['forest', 114, 0, 5, 4], ['forest', 141, -5, 7, 3], ['forest', -95, 53, 28, 6], ['forest', 95, 60, 60, 6], ['forest', 30, 60, 16, 5], ['forest', -82, 36, 6, 6], ['forest', -125, 48, 5, 7], ['forest', 14, 50, 12, 4], ['forest', 135, 48, 8, 6], ['forest', 147, -36, 4, 3], ['forest', -89, 16, 5, 3], ['forest', 172, -43, 3, 3]];
const chains = (list, px, pz, wrap, B, r3) => list.flatMap((c) => { const e = c.some((v, i) => i % 2 === 0 && v > B[1]), w = c.some((v, i) => i % 2 === 0 && v <= B[1]); return (wrap && e && w ? [0, -360] : [wrap && e ? -360 : 0]).map((o) => c.map((v, i) => r3(i % 2 ? pz(v) : px(v + o)))); });
const RANGES = [[-129, 56, -120, 51, -114, 46, -107, 39, -105, 31, -103, 23], [-152, 62, -142, 61, -135, 59], [-84, 35, -78, 39, -72, 44], [-76, 5, -78, -5, -74, -13, -68, -19, -70, -31, -72, -44], [6, 45, 14, 47], [7, 61, 14, 65, 18, 68], [59, 52, 60, 58, 61, 65], [73, 36, 80, 31, 88, 28, 96, 29], [72, 42, 82, 43, 89, 46], [-7, 32, 8, 35], [38, 7, 39, 13], [28, -31, 31, -25], [149, -35, 151, -29, 146, -20], [135, 58, 145, 63, 158, 66], [46, 36, 54, 30], [-8, 41, 0, 42.5], [103, 53, 114, 56], [138, -5, 145, -6.5], [168.5, -44.5, 171, -43], [137.5, 35.7, 140, 38], [30, 2, 30, -3]];
const RIVERS = [[-73, -4, -65, -3, -58, -3, -51, -.5], [-50, -18, -55, -25, -58.5, -33.5], [-95, 46, -91, 40, -90, 35, -91, 30], [-111, 46, -101, 47, -96, 41, -90.5, 38.7], [32, 0, 32, 10, 33, 17, 31, 24, 31, 31], [27, -8, 25, 1, 18, 0, 13, -6], [-9, 10, -3, 17, 5, 12, 6, 5], [33, 57, 45, 56, 48, 52, 47, 47], [9, 48, 19, 47, 28, 45], [83, 52, 75, 60, 68, 66], [92, 52, 90, 60, 84, 69], [107, 54, 125, 61, 126, 71], [118, 50, 130, 48, 140, 53], [97, 35, 107, 40, 111, 35, 118, 37.5], [95, 32, 102, 27, 111, 30, 121, 31.5], [78, 30, 84, 25, 89, 23], [99, 28, 102, 18, 106, 10.5], [147, -36, 142, -34, 139, -35], [23, -13, 27, -18, 36, -18.5], [-115, 61, -125, 66, -134, 69], [-135, 61, -145, 66, -160, 62], [-106, 35, -103, 29, -97.5, 26], [-76, 44, -70, 47], [-109, 38, -114, 36, -114.5, 32], [42, 37, 48, 31]];
const LAKES = [[-87.5, 47.6, 4, 1], [-87, 44, .9, 2], [-82.3, 45, 1.6, 1.3], [-81, 42.2, 2, .5], [-121, 66, 3, 1], [-114, 61.7, 3, .8], [-97.5, 52.5, .8, 2], [33, -1, 1.7, 1.5], [29.7, -6, .5, 2.5], [108, 53.5, 1.2, 1.8], [50.8, 41.8, 2.4, 5]];
// Landmarks and wildlife, by map: picture, lon, lat, size in board units.
const SIGHTS = {
  world: [['liberty', -84, 47, .84], ['bridge', -114, 44, .9], ['cactus', -106.5, 32.5, .68], ['bison', -99, 44.5, .88], ['moose', -113, 58.5, .82], ['igloo', -97, 66, .64], ['temple', -101.5, 23.5, .54], ['ruins', -69.5, -6.5, .84], ['toucan', -58.5, -3, .74], ['llama', -63.5, -21.5, .72], ['eiffel', 7.5, 48, .8], ['bigben', -1.2, 54, .46], ['basil', 42, 55.5, .94], ['palm', 44.5, 28, .66], ['pyramids', 27, 25.5, .94], ['lion', 4, 17, .84], ['giraffe', 31, 5.5, .86], ['elephant', 23, -13, .92], ['baobab', 23.5, -24.5, .72], ['taj', 80, 24.5, .78], ['wall', 110, 40.5, 1], ['panda', 103.5, 31, .68], ['camel', 94, 44.5, .84], ['tiger', 131, 51, .8], ['bear', 128, 63, .9], ['mammoth', 101, 67, .84], ['train', 84, 57.5, 1], ['angkor', 102.8, 16.5, .56], ['kangaroo', 122.5, -24.5, .8], ['rock', 133.5, -26, .72], ['harbour', 144.5, -29.5, .76]],
  atlantic: [['liberty', -83, 46, 1.05], ['bison', -95, 44, 1.1], ['moose', -76, 51.5, 1.08], ['igloo', -91, 65, .86], ['cactus', -98.5, 29.5, .6], ['ruins', -70.5, -8, 1.1], ['toucan', -60, -2.5, .98], ['llama', -62, -20.5, 1], ['eiffel', 8, 47.5, .98], ['bigben', -1.3, 53, .54], ['lion', 4, 15, 1.1], ['camel', 8, 27, 1.1], ['elephant', 13.5, 1.5, .66]] };
// Ink drawings in empty water: kind, lon, lat, size.
function build(cfg) {
const { S, LON0, LAT0, B, wrap } = cfg, lonOf = (lon) => (wrap && lon > B[1] ? lon - 360 : lon);
const px = (lon) => (lon - LON0) * S, pz = (lat) => -(merc(lat) - merc(LAT0)) * S, latAt = (z) => Math.atan(Math.exp((merc(LAT0) - z / S) * Math.PI / 180)) * 360 / Math.PI - 90;
const X0 = px(B[0]), X1 = px(B[1]), Z0 = pz(B[3]), Z1 = pz(B[2]), WW = X1 - X0;
const C = cfg.ports.split('\n').map((l) => { const [id, name, lon, lat, side, kind] = l.split('|'); return { id, name, x: px(lonOf(+lon)), z: pz(+lat), side, isle: kind === 'i', gate: kind === 'g' }; });
const by = Object.fromEntries(C.map((c) => [c.id, c]));
const E = cfg.edges.split(/\s+/).map((s) => { const [ab, n] = s.split('*'); const [a, b] = ab.split('-'); if (!by[a] || !by[b]) throw new Error(s); return { a, b, twin: !!n, over: wrap && Math.abs(by[a].x - by[b].x) > WW * .62 }; });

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
const BORDERS = mesh(ct, ct.objects.countries, (a, b) => a !== b).coordinates.flatMap((l) => (wrap && l.some((q) => q[0] > B[1]) && l.some((q) => q[0] <= B[1]) ? [0, -360] : [wrap && l[0][0] > B[1] ? -360 : 0]).map((o) => simp(l.filter((q) => q[0] + o > B[0] && q[0] + o < B[1] && q[1] > B[2] && q[1] < B[3]).map(([x, y]) => [px(x + o), pz(y)]), .03))).filter((l) => l.length > 1 && lenAll(l) > .12).map((l) => l.flat().map((n) => Math.round(n * 100) / 100));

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
const lenOf = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
const shift = (p, o) => p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]); const e = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]), g = Math.hypot(q[0] - p.at(-1)[0], q[1] - p.at(-1)[1]), k = o * Math.min(1, .5 + Math.min(e, g) * 1.7); return [q[0] - (b[1] - a[1]) / d * k, q[1] + (b[0] - a[0]) / d * k]; });
const COL = 'ROYGBVKW'.split(''), load = Object.fromEntries(COL.map((c) => [c, 0])), R = []; let anyN = 0;
for (const e of E) {
  const half = e.twin ? .19 : .085, mid = route(by[e.a], by[e.b], half, e.over), len = Math.max(1, Math.min(6, Math.round((lenOf(mid) - .25) / cfg.seg)));
  for (const q of resample(mid, .04)) { const [ci, cj] = cell(...q), rad = half + .1, n = Math.ceil(rad / G); for (let y = Math.max(0, cj - n); y <= Math.min(NZ - 1, cj + n); y++) for (let x = wrap ? ci - n : Math.max(0, ci - n); x <= (wrap ? ci + n : Math.min(NX - 1, ci + n)); x++) { const d = Math.hypot(x - ci, y - cj) * G; if (d < rad) used[id(mod(x), y)] = Math.max(used[id(mod(x), y)], 4 * (1 - d / rad) + .6); } }
  for (const side of e.twin ? [-1, 1] : [0]) {
    const near = new Set(R.filter((r) => [r.a, r.b].some((x) => x === e.a || x === e.b)).map((r) => r.color)); let color = '*';
    if (!(anyN / (R.length + 1) < .3 && (len <= 2 || R.length % 5 === 0))) { color = COL.slice().sort((p, q) => load[p] + (near.has(p) ? 4 : 0) - load[q] - (near.has(q) ? 4 : 0))[0]; load[color] += len; } else anyN++;
    R.push({ id: R.length, a: e.a, b: e.b, len, color, twin: null, over: e.over || undefined, path: (side ? shift(mid, side * .1) : mid).flat().map(r3) });
  }
  if (e.twin) { const n = R.length; R[n - 1].twin = n - 2; R[n - 2].twin = n - 1; }
}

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
console.log(C.length, 'ports', R.length, 'routes', R.reduce((s, r) => s + r.len, 0), 'segments', load, 'any', anyN, 'lens', [1, 2, 3, 4, 5, 6].map((n) => R.filter((r) => r.len === n).length).join(), 'contracts', T.map((t) => t.pts).sort((a, b) => a - b).join(' '));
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
  BLOBS: ${list(BLOBS.flatMap(([k, lo, la, w, h]) => (wrap && lo + w > B[1] && lo - w < B[1] ? [lo, lo - 360] : [lonOf(lo)]).map((l) => [k, r3(px(l)), r3((pz(Math.min(80, la + h)) + pz(la - h)) / 2), r3(w * S), r3((pz(la - h) - pz(Math.min(80, la + h))) / 2)])))},
  RANGES: ${list(RANGES.flatMap((c) => (wrap && c.some((v, i) => i % 2 === 0 && v > B[1]) && c.some((v, i) => i % 2 === 0 && v <= B[1]) ? [0, -360] : [wrap && c[0] > B[1] ? -360 : 0]).map((o) => c.map((v, i) => r3(i % 2 ? pz(v) : px(v + o))))))},
  BORDERS: ${list(BORDERS)},
  RIVERS: ${list(chains(RIVERS, px, pz, wrap, B, r3))},
  LAKES: ${list(LAKES.map(([lo, la, w, h]) => [r3(px(lonOf(lo))), r3(pz(la)), r3(w * S), r3((pz(la - h) - pz(la + h)) / 2)]))},
  SIGHTS: ${list(SIGHTS[cfg.id].map(([k, lo, la, z]) => [k, r3(px(lonOf(lo))), r3(pz(la)), z]))},
  INK: ${list(cfg.ink.map(([k, lo, la, s]) => [k, r3(px(lonOf(lo))), r3(pz(la)), s]))},
  PLACES: ${list(cfg.places.map(([t, lo, la, s]) => ({ t, x: r3(px(lonOf(lo))), z: r3(pz(la)), s, sea: t.includes('Ocean') })))},
};
`);
}
const only = process.argv[2]; for (const m of [ATLANTIC, WORLD]) if (!only || only === m.id) { console.log('==', m.name); build(m); }
