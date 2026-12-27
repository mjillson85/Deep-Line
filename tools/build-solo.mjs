// Copies the game into dist-solo/: plain files, no server, bots only.
import fs from 'node:fs';
const out = 'dist-solo'; fs.rmSync(out, { recursive: true, force: true }); fs.cpSync('public', out, { recursive: true }); fs.cpSync('shared', out + '/shared', { recursive: true }); fs.mkdirSync(out + '/three');
for (const f of ['build/three.module.js', 'build/three.core.js', 'examples/jsm/controls/MapControls.js', 'examples/jsm/controls/OrbitControls.js']) fs.copyFileSync('node_modules/three/' + f, `${out}/three/` + f.split('/').pop());
let h = fs.readFileSync(out + '/index.html', 'utf8').replace('/vendor/three/build/three.module.js', './three/three.module.js').replace('"three/addons/":"/vendor/three/examples/jsm/"', '"three/addons/controls/":"./three/"').replace('<script src="/socket.io/socket.io.js"></script>\n', '');
fs.writeFileSync(out + '/index.html', h);
for (const f of fs.readdirSync(out + '/js')) { const p = `${out}/js/${f}`; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('../../shared/', '../shared/')); }
console.log('dist-solo ready');
