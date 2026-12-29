// Copies the game into dist-solo/: plain files, no server, bots only.
import fs from 'node:fs';
const out = 'dist-solo'; fs.rmSync(out, { recursive: true, force: true }); fs.cpSync('public', out, { recursive: true }); fs.cpSync('shared', out + '/shared', { recursive: true }); for (const d of ['controls', 'loaders', 'utils']) fs.mkdirSync(`${out}/three/${d}`, { recursive: true });
for (const f of ['build/three.module.js', 'build/three.core.js', 'examples/jsm/controls/MapControls.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/loaders/GLTFLoader.js', 'examples/jsm/utils/BufferGeometryUtils.js', 'examples/jsm/utils/SkeletonUtils.js']) fs.copyFileSync('node_modules/three/' + f, `${out}/three/` + f.replace(/^build\/|^examples\/jsm\//, ''));
let h = fs.readFileSync(out + '/index.html', 'utf8').replace('/vendor/three/build/three.module.js', './three/three.module.js').replace('"three/addons/":"/vendor/three/examples/jsm/"', '"three/addons/":"./three/"').replace('<script src="/socket.io/socket.io.js"></script>\n', '');
fs.writeFileSync(out + '/index.html', h);
for (const f of fs.readdirSync(out + '/js')) { const p = `${out}/js/${f}`; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('../../shared/', '../shared/')); }
console.log('dist-solo ready');
