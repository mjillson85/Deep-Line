// The modelled ships: one shape per player, painted in that player's color. Until the models arrive (or if they can't), the board draws its own simple ships.
import * as THREE from 'three';
import { PLAYER } from './look.js';

const FLEET = ['tug', 'tug', 'tug', 'tug', 'tug'], CUT = '#6a747d'; // which ship each seat sails
const WINDOWS = { tug: { x: [-.03, .035, .055, .14], y: [.365, .445], z: [.012, .1], front: .15 } }; // side panes (two pairs of x), their height, and the front panes
const models = {}, paints = {}, mats = {}, rims = {}; let loading = null;
export const sails = (seat) => models[FLEET[seat]];
export function loadShips() {
  return loading ||= (async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), at = (f) => new URL(`../models/${f}`, import.meta.url).href;
    await Promise.all([...new Set(FLEET)].map(async (name) => {
      const im = new Image(); im.src = at(name + '.webp'); const [g] = await Promise.all([new GLTFLoader().loadAsync(at(name + '.glb')), im.decode()]);
      const geo = g.scene.getObjectByProperty('isMesh', true).geometry, p = geo.attributes.position, n = geo.attributes.normal; geo.computeBoundingBox(); const b = geo.boundingBox, L = b.max.x - b.min.x, B = b.max.z - b.min.z;
      const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - b.min.x) / L; uv[i * 2 + 1] = 1 - (p.getZ(i) - b.min.z) / B; } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      { const a = document.createElement('canvas'); a.width = im.naturalWidth; a.height = im.naturalHeight / 3; const c = a.getContext('2d'); c.drawImage(im, 0, 0); const d = c.getImageData(0, 0, a.width, a.height).data, rim = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { const x = Math.min(a.width - 1, Math.floor(uv[i * 2] * a.width)), y = Math.min(a.height - 1, Math.floor((1 - uv[i * 2 + 1]) * a.height)); rim[i] = d[(y * a.width + x) * 4 + 2] / 255; } geo.setAttribute('rim', new THREE.BufferAttribute(rim, 1)); } // which corners belong to the hull's edge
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
    const side = new THREE.Color(hex).multiplyScalar(cut ? .8 : .86), g = WINDOWS[name]; // the paint only covers what you see from above, so the hull's sides and the windows are colored here
    mats[key].onBeforeCompile = (s) => {
      s.uniforms.uSide = { value: side }; s.vertexShader = 'attribute float rim; varying float vRim; varying vec3 vUp, vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = rim; vUp = normal; vAt = position;');
      s.fragmentShader = 'uniform vec3 uSide; varying float vRim; varying vec3 vUp, vAt; vec3 own; float isSide, glass;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 u = normalize(vUp); isSide = smoothstep(.62, .3, u.y) * smoothstep(.25, .6, vRim); float wall = step(u.y, .5); ${g ? `float up = step(${g.y[0].toFixed(3)}, vAt.y) * step(vAt.y, ${g.y[1].toFixed(3)});
          glass = wall * up * max(step(.6, abs(u.z)) * (step(${g.x[0].toFixed(3)}, vAt.x) * step(vAt.x, ${g.x[1].toFixed(3)}) + step(${g.x[2].toFixed(3)}, vAt.x) * step(vAt.x, ${g.x[3].toFixed(3)})), step(.6, u.x) * step(${g.front.toFixed(3)}, vAt.x) * step(${g.z[0].toFixed(3)}, abs(vAt.z)) * step(abs(vAt.z), ${g.z[1].toFixed(3)}));` : 'glass = 0.;'}
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, uSide * diffuse, isSide), vec3(.02, .055, .1), glass); own = diffuseColor.rgb; }`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize(vNormal), step(normalize(vUp).y, .55)));')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = own * emissive * EMIT;'.replace('EMIT', '1.'));
    };
    mats[key].customProgramCacheKey = () => 'ship' + name;
    rims[key] = new THREE.MeshBasicMaterial({ color: mix(hex, '#04101c', .82), side: THREE.BackSide, toneMapped: false, clippingPlanes: clip || null });
  }
  b.geometry = m.geo; b.material = mats[key]; let e = b.children.find((c) => c.name === 'edge'); if (!e) { e = new THREE.Mesh(m.edge, rims[key]); e.name = 'edge'; b.add(e); } e.geometry = m.edge; e.material = rims[key];
}
// How big a ship sits in a space `room` long, on a lane `lane` wide: true to its shape, stretched only a little.
export function fit(seat, room, lane) { const w = sails(seat).wide, z = lane / w, x = Math.min(room, z * 1.18); return { x, y: Math.min(x, z) * .72, z: Math.min(z, x * 1.12) }; }
export function light(k) { for (const id in mats) { const on = k(parseInt(id)) ? 1 : .32; mats[id].color.setScalar(on); mats[id].emissiveIntensity = .42 * on; } }
