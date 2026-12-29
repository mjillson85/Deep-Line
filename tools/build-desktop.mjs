// Builds the Windows app into release/. Needs: npm run solo's inputs, desktop/icon.ico, and @electron/packager.
// node tools/build-desktop.mjs [win32|linux]
import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { packager } from '@electron/packager';
const platform = process.argv[2] || 'win32', { version } = JSON.parse(fs.readFileSync('package.json')), SERVER = 'https://deep-line.onrender.com', app = 'build/app';
execSync('node tools/build-solo.mjs'); fs.rmSync('build', { recursive: true, force: true }); fs.mkdirSync(app, { recursive: true });
fs.cpSync('dist-solo', app + '/game', { recursive: true }); fs.copyFileSync('node_modules/socket.io/client-dist/socket.io.min.js', app + '/game/socket.io.min.js');
fs.writeFileSync(app + '/game/desktop.js', `window.DEEPLINE_SERVER = '${SERVER}';\n`);
const h = fs.readFileSync(app + '/game/index.html', 'utf8'); fs.writeFileSync(app + '/game/index.html', h.replace('<script type="module" src="./js/main.js">', '<script src="./desktop.js"></script>\n<script src="./socket.io.min.js"></script>\n<script type="module" src="./js/main.js">'));
for (const f of ['main.cjs', 'preload.cjs', 'icon.png']) fs.copyFileSync('desktop/' + f, `${app}/${f}`);
fs.writeFileSync(app + '/package.json', JSON.stringify({ name: 'deep-line', productName: 'Deep Line', version, main: 'main.cjs', author: 'Matt', description: 'Deep Line' }));
const [out] = await packager({ dir: app, out: 'release', overwrite: true, platform, arch: 'x64', electronVersion: '45.8.2', asar: true, prune: false, icon: 'desktop/icon', executableName: 'DeepLine', appCopyright: 'Copyright (c) 2026 Matt', win32metadata: { CompanyName: 'Deep Line', ProductName: 'Deep Line', FileDescription: 'Deep Line', InternalName: 'DeepLine', OriginalFilename: 'DeepLine.exe' } });
for (const f of fs.readdirSync(out + '/locales')) if (!/^en-(US|GB)\.pak$/.test(f)) fs.rmSync(`${out}/locales/${f}`); // the game is English only
// Everyone whose work is inside gets their license shipped with it.
fs.mkdirSync(out + '/licenses'); const lic = { 'deep-line.txt': 'LICENSE', 'vegas-poker.txt': 'LICENSE-vegas-poker', 'three.txt': 'node_modules/three/LICENSE', 'socket.io.txt': 'node_modules/socket.io/LICENSE', 'font-jost.txt': 'node_modules/@fontsource/jost/LICENSE', 'font-righteous.txt': 'node_modules/@fontsource/righteous/LICENSE', 'sounds.txt': 'public/sounds/CREDITS.txt' };
for (const [to, from] of Object.entries(lic)) fs.copyFileSync(from, `${out}/licenses/${to}`);
console.log(out);
