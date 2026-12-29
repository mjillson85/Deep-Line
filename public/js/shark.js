// The shark: circles a cable it has been sent after, and when nobody stops it, leaps up, grins at everyone and bites it in half.
import * as THREE from 'three';

let model = null, rim = null, loading = null; const time = { value: 0 }, smooth = (t) => t * t * (3 - 2 * t), part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
export const CHOMP = .62, SECONDS = 2.5; // when the jaws close, as a share of the show
export function loadShark() {
  return loading ||= import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader().loadAsync(new URL('../models/shark.glb', import.meta.url).href)).then((g) => {
    const m = g.scene.getObjectByProperty('isMesh', true); m.material.side = THREE.FrontSide; m.material.envMapIntensity = 0; m.material.emissive.set('#ffffff'); m.material.emissiveMap = m.material.map; m.material.emissiveIntensity = .28;
    // The tail does the swimming: the further back along the body, the wider the sway.
    m.material.onBeforeCompile = (s) => { s.uniforms.uSwim = time; s.vertexShader = 'uniform float uSwim;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat back = smoothstep(.25, -.5, position.x); transformed.z += sin(uSwim * 9. + position.x * 5.) * .13 * back;'); };
    rim = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.BackSide, toneMapped: false }); // a white edge, so it stands out over water and routes
    rim.onBeforeCompile = (s) => { s.uniforms.uSwim = time; s.vertexShader = 'uniform float uSwim;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * .022; float back = smoothstep(.25, -.5, position.x); transformed.z += sin(uSwim * 9. + position.x * 5.) * .13 * back;'); };
    model = m; return m;
  }).catch((e) => { console.warn('shark', e); return null; });
}
export const ready = () => !!model;

// A shark you can place: `at` moves the group, `pitch` lifts the nose, `roll` tips it on its side.
export function makeShark(size, edge = false) {
  const g = new THREE.Group(), lean = new THREE.Group(), body = new THREE.Mesh(model.geometry, model.material); body.scale.setScalar(size); body.renderOrder = 4; if (edge) body.add(new THREE.Mesh(model.geometry, rim)); lean.add(body); g.add(lean); g.userData = { lean, body, size }; return g;
}
export function swim(dt) { time.value += dt; }

// Swim a tight oval round the cable's middle.
export function circle(shark, c, T) {
  const a = T * 1.15, rx = .95, rz = .62; shark.position.set(c.x + Math.cos(a) * rx, .36, c.z + Math.sin(a) * rz); shark.rotation.y = Math.atan2(-Math.cos(a) * rz, -Math.sin(a) * rx); shark.userData.lean.rotation.set(-.22, 0, .04 * Math.sin(T * 3));
}

// One moment of the attack, t from 0 to 1. It always comes from the top of the screen, so the grin is the right way up.
export function attack(shark, c, t) {
  const { lean, body, size } = shark.userData, up = smooth(part(t, .12, .34)), hang = part(t, .34, .52), down = part(t, .52, CHOMP), away = part(t, .74, 1), d = down * down;
  const back = .8 * size * (1 - part(t, 0, .34) * .3) * (1 - d * .06), high = up * 1.5 * (1 - d) + .3;
  shark.rotation.y = -Math.PI / 2; shark.position.set(c.x + (t > CHOMP && t < .74 ? Math.sin(t * 190) * .05 : 0), high - away * 1.1, c.z - back - away * .5);
  lean.rotation.z = up * (1.42 - (shark.userData.aim || 0)) * (1 - d) - d * .16 * (1 - away) + away * -.5; lean.rotation.x = t > CHOMP && t < .74 ? 1.15 + Math.sin(t * 150) * .3 * (1 - part(t, CHOMP, .74)) : t >= .74 ? 1.15 * (1 - away) : Math.sin(hang * Math.PI * 2) * .13 + d * 1.15; // rolls on its side, so you see the teeth close
  body.scale.setScalar(size * (.8 + up * .7 + Math.sin(hang * Math.PI) * .15 - away * .45));
}
