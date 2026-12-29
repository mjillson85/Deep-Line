// The modelled ships: one shape per player, painted in that player's color. Until the models arrive (or if they can't), the board draws its own simple ships.
import * as THREE from 'three';
import { PLAYER } from './look.js';

const FLEET = ['tug', 'tug', 'tug', 'tug', 'tug'], CUT = '#6a747d'; // which ship each seat sails
const models = {}, paints = {}, mats = {}, rims = {}; let loading = null;
export const sails = (seat) => models[FLEET[seat]];
export function loadShips() {
  return loading ||= (async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), at = (f) => new URL(`../models/${f}`, import.meta.url).href;
    await Promise.all([...new Set(FLEET)].map(async (name) => {
      const im = new Image(); im.src = at(name + '.webp'); const [g] = await Promise.all([new GLTFLoader().loadAsync(at(name + '.glb')), im.decode()]);
      const geo = g.scene.getObjectByProperty('isMesh', true).geometry, p = geo.attributes.position, n = geo.attributes.normal; geo.computeBoundingBox(); const b = geo.boundingBox, L = b.max.x - b.min.x, B = b.max.z - b.min.z;
      const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - b.min.x) / L; uv[i * 2 + 1] = 1 - (p.getZ(i) - b.min.z) / B; } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const edge = geo.clone(), q = edge.attributes.position; for (let i = 0; i < q.count; i++) { const x = n.getX(i), z = n.getZ(i), k = .045 / Math.max(.35, Math.hypot(x, z)); q.setXYZ(i, p.getX(i) + x * k, Math.min(p.getY(i), .3) - .02, p.getZ(i) + z * k); } // a dark outline, just outside the hull
      const w = im.naturalWidth, h = im.naturalHeight / 3, cv = document.createElement('canvas'); cv.width = w; cv.height = h * 3; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
      models[name] = { geo, edge, wide: B / L, w, h, px: [0, 1, 2].map((i) => c.getImageData(0, h * i, w, h)) };
    }));
    return true;
  })().catch((e) => { console.warn('ships', e); return false; });
}
const texture = (w, h, fill) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), d = g.createImageData(w, h); fill(d.data); g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; return t; };
function paint(name, hex, rim, key) {
  return paints[key] ||= (() => {
    const m = models[name], [a, f, n] = m.px.map((p) => p.data), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), P = rgb(hex), R = rgb(rim);
    const map = texture(m.w, m.h, (d) => { for (let i = 0; i < d.length; i += 4) { const s = (a[i] / 255) ** .65, p = a[i + 1] / 255, r = a[i + 2] / 255; for (let k = 0; k < 3; k++) d[i + k] = s * (R[k] * r + (1 - r) * Math.min(255, P[k] * p + f[i + k])); d[i + 3] = 255; } }); map.colorSpace = THREE.SRGBColorSpace;
    return { map, normal: m.normal ||= texture(m.w, m.h, (d) => { d.set(n); for (let i = 3; i < d.length; i += 4) d[i] = 255; }) };
  })();
}
const mix = (h, to, k) => '#' + new THREE.Color(h).lerp(new THREE.Color(to), k).getHexString();
// Dresses one ship: right shape, right paint. `key` keeps apart the ships that are trimmed at the board's edge.
export function dress(b, seat, { mine, cut, clip }) {
  const name = FLEET[seat], m = models[name], hex = cut ? CUT : PLAYER[seat], key = `${seat}${cut ? 'x' : mine ? 'm' : ''}${clip ? 'o' : ''}`;
  if (!mats[key]) {
    const t = paint(name, hex, cut ? mix(CUT, '#000000', .25) : mine ? (seat === 4 ? '#ffc21a' : '#ffffff') : seat === 4 ? '#ffffff' : mix(hex, '#ffffff', .22), key.replace('o', ''));
    mats[key] = new THREE.MeshLambertMaterial({ map: t.map, normalMap: t.normal, normalMapType: THREE.ObjectSpaceNormalMap, emissive: '#ffffff', emissiveMap: t.map, emissiveIntensity: .42, toneMapped: false, clippingPlanes: clip || null });
    rims[key] = new THREE.MeshBasicMaterial({ color: mix(hex, '#04101c', .82), side: THREE.BackSide, toneMapped: false, clippingPlanes: clip || null });
  }
  b.geometry = m.geo; b.material = mats[key]; let e = b.children.find((c) => c.name === 'edge'); if (!e) { e = new THREE.Mesh(m.edge, rims[key]); e.name = 'edge'; b.add(e); } e.geometry = m.edge; e.material = rims[key];
}
// How big a ship sits in a space `room` long, on a lane `lane` wide: true to its shape, stretched only a little.
export function fit(seat, room, lane) { const w = sails(seat).wide, z = lane / w, x = Math.min(room, z * 1.18); return { x, y: Math.min(x, z) * .72, z: Math.min(z, x * 1.12) }; }
export function light(k) { for (const id in mats) { const on = k(parseInt(id)) ? 1 : .32; mats[id].color.setScalar(on); mats[id].emissiveIntensity = .42 * on; } }
