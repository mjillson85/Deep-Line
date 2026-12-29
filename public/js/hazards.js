// The two quieter kinds of trouble: a squall that throws lightning at a cable, and an anchor that drops, drags across it and tears it up.
import * as THREE from 'three';

export const HIT = .56, LASTS = 2.3; // when the cable goes, as a share of the show; how long it runs
const smooth = (t) => t * t * (3 - 2 * t), part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
let puffMap = null, metal = null;
const puff = () => puffMap ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(54, 46, 4, 64, 64, 62); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.5, 'rgba(225,230,238,.92)'); q.addColorStop(.8, 'rgba(190,200,212,.4)'); q.addColorStop(1, 'rgba(180,190,205,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();

const PUFFS = [[-.95, .05, .1, .95], [-.5, .28, -.15, 1.15], [.05, .4, 0, 1.35], [.55, .26, -.1, 1.15], [.98, .04, .1, .9], [-.62, -.08, .22, 1], [-.08, -.05, .28, 1.2], [.45, -.08, .25, 1.05]];
export function makeStorm() {
  const g = new THREE.Group(), cloud = new THREE.Group(), rain = new THREE.Group(); g.add(cloud, rain);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(1.7, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: puff(), color: '#03101d', transparent: true, depthTest: false, toneMapped: false })); shade.position.set(0, .4, -.45); shade.renderOrder = 4; g.add(shade);
  PUFFS.forEach(([x, y, z, s], i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: i < 5 ? '#7d8a9b' : '#4d596a', transparent: true, depthTest: false, toneMapped: false })); m.position.set(x, 1.3 + y, z - 1.15); m.scale.set(s, s * .8, 1); m.userData = { s, i }; m.renderOrder = 8; cloud.add(m); });
  for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.014, .26), new THREE.MeshBasicMaterial({ color: '#cfe6f5', transparent: true, depthTest: false, toneMapped: false, side: THREE.DoubleSide })); m.userData = { x: -.95 + (i * .618 % 1) * 1.9, z: -1 + (i * .377 % 1) * .4, o: i * .73 % 1 }; m.rotation.z = -.16; m.renderOrder = 7; rain.add(m); }
  const bolt = new THREE.Group(), path = [[.12, 1.25, -1.05], [-.16, .92, -.62], [.12, .84, -.52], [-.13, .52, -.24], [.08, .46, -.18], [0, .22, 0]];
  for (const [w, color, a] of [[.3, '#ffcf3a', .55], [.13, '#fffbe0', 1]]) { const p = [], k = []; path.forEach(([x, y, z], i) => { const t = w * (1 - i / 6.5); p.push(x - t / 2, y, z, x + t / 2, y, z); if (i) k.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i); }); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(k); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a, depthTest: false, toneMapped: false, side: THREE.DoubleSide })); m.renderOrder = 7.5; bolt.add(m); }
  g.add(bolt); g.userData = { cloud, rain, bolt, shade }; return g;
}
export function storm(g, c, t) {
  const { cloud, rain, bolt, shade } = g.userData, come = smooth(part(t, 0, .34)), go = smooth(part(t, .8, 1)), seen = come * (1 - go);
  g.position.set(c.x - 2.2 * (1 - come) + 1.3 * go, 0, c.z);
  const flash = (t > HIT - .02 && t < HIT + .09) || (t > HIT + .13 && t < HIT + .18); bolt.visible = flash; shade.material.opacity = seen * .6;
  for (const m of cloud.children) { const { s, i } = m.userData, b = 1 + .06 * Math.sin(t * 22 + i * 1.7); m.scale.set(s * b, s * .8 * b, 1); m.material.opacity = seen; m.material.color.set(flash ? (i < 5 ? '#c9d8ee' : '#93a4bd') : i < 5 ? '#727f91' : '#434e5f'); }
  for (const m of rain.children) { const u = m.userData, f = (t * 5.5 + u.o) % 1; m.position.set(u.x - f * .16, 1.35 - f * 1.05, u.z); m.material.opacity = seen * .75 * Math.min(1, (1 - f) * 5); }
}

export function makeAnchor() {
  metal ||= [new THREE.MeshStandardMaterial({ color: '#8593a3', roughness: .45, metalness: .25, emissive: '#2b3846', emissiveIntensity: .7 }), new THREE.MeshBasicMaterial({ color: '#04101c', side: THREE.BackSide })];
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body); // hangs from the ring at the top; the hooks are at the bottom
  const add = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => { for (const [m, k] of [[metal[0], 1], [metal[1], 0]]) { let q = geo; if (!k) { q = geo.clone(); const p = q.attributes.position, n = q.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * .022, p.getY(i) + n.getY(i) * .022, p.getZ(i) + n.getZ(i) * .022); } const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); body.add(o); } };
  add(new THREE.CylinderGeometry(.055, .075, .95, 12), 0, .55, 0); add(new THREE.CylinderGeometry(.042, .042, .62, 10), 0, .86, 0, 0, 0, Math.PI / 2); for (const s of [-1, 1]) add(new THREE.SphereGeometry(.07, 12, 8), s * .32, .86, 0);
  add(new THREE.TorusGeometry(.42, .066, 10, 28, Math.PI * .86), 0, .5, 0, 0, 0, Math.PI * 1.07);
  for (const s of [-1, 1]) add(new THREE.ConeGeometry(.15, .3, 4), s * .43, .44, 0, 0, 0, s * -.12);
  add(new THREE.TorusGeometry(.11, .034, 8, 20), 0, 1.13, 0);
  for (let i = 0; i < 16; i++) add(new THREE.TorusGeometry(.07, .024, 6, 12), 0, 1.3 + i * .15, 0, 0, i % 2 ? Math.PI / 2 : 0); // chain
  body.traverse((o) => { o.renderOrder = 4; }); g.userData = { body }; return g;
}
// `across` points from the cable to where the anchor lands.
export function anchor(g, c, t, across) {
  const fall = part(t, 0, .22), drag = smooth(part(t, .3, HIT)), lift = part(t, .74, 1), tug = t > HIT && t < .74 ? Math.sin(t * 150) * .05 : 0, off = 1.25 * (1 - drag);
  g.position.set(c.x + across.x * off + tug, .06 + 4.5 * (1 - fall * fall) + 5 * lift * lift + (t > HIT ? .22 * part(t, HIT, .74) : 0), c.z + across.z * off);
  g.userData.body.rotation.set(-.35, 0, (drag > 0 && drag < 1 ? across.x * .32 : 0) + tug * 1.6); g.userData.body.scale.setScalar(.92);
}
