// Builds the Windows or Mac app into release/. Needs: npm run solo's inputs, desktop/icon.ico, and @electron/packager.
// node tools/build-desktop.mjs [win32|linux|darwin] [x64|arm64|universal]   (universal has to be built on a Mac)
import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { packager } from '@electron/packager';
const platform = process.argv[2] || 'win32', mac = platform === 'darwin', arch = process.argv[3] || 'x64', { version } = JSON.parse(fs.readFileSync('package.json')), SERVER = 'https://deep-line.onrender.com', app = 'build/app';
execSync('node tools/build-solo.mjs'); fs.rmSync('build', { recursive: true, force: true }); fs.mkdirSync(app, { recursive: true });
fs.cpSync('dist-solo', app + '/game', { recursive: true }); fs.copyFileSync('node_modules/socket.io/client-dist/socket.io.min.js', app + '/game/socket.io.min.js');
fs.writeFileSync(app + '/game/desktop.js', `window.DEEPLINE_SERVER = '${SERVER}';\n`);
const h = fs.readFileSync(app + '/game/index.html', 'utf8'); fs.writeFileSync(app + '/game/index.html', h.replace('<script type="module" src="./js/main.js">', '<script src="./desktop.js"></script>\n<script src="./socket.io.min.js"></script>\n<script type="module" src="./js/main.js">'));
for (const f of ['main.cjs', 'preload.cjs', 'icon.png']) fs.copyFileSync('desktop/' + f, `${app}/${f}`);
fs.writeFileSync(app + '/package.json', JSON.stringify({ name: 'sharks-and-cables', productName: 'Sharks and Cables', version, main: 'main.cjs', author: 'Matt', description: 'Sharks & Cables' }));
const [out] = await packager({ dir: app, out: 'release', overwrite: true, platform, arch, electronVersion: '45.8.2', asar: true, prune: false, icon: 'desktop/icon', ...(mac && { appBundleId: 'com.sharksandcables.game', appCategoryType: 'public.app-category.board-games', extendInfo: { NSCameraUsageDescription: 'So friends in your room can see you while you play.', NSMicrophoneUsageDescription: 'So friends in your room can hear you while you play.' } }), executableName: 'SharksAndCables', appCopyright: 'Copyright (c) 2026 Matt', win32metadata: { CompanyName: 'Sharks & Cables', ProductName: 'Sharks & Cables', FileDescription: 'Sharks & Cables', InternalName: 'SharksAndCables', OriginalFilename: 'SharksAndCables.exe' } });
const inside = mac ? `${out}/Sharks and Cables.app/Contents/Resources` : out;
if (!mac) for (const f of fs.readdirSync(out + '/locales')) if (!/^en-(US|GB)\.pak$/.test(f)) fs.rmSync(`${out}/locales/${f}`); // the game is English only
// Everyone whose work is inside gets their license shipped with it.
fs.mkdirSync(inside + '/licenses'); const lic = { 'sharks-and-cables.txt': 'LICENSE', 'vegas-poker.txt': 'LICENSE-vegas-poker', 'three.txt': 'node_modules/three/LICENSE', 'socket.io.txt': 'node_modules/socket.io/LICENSE', 'font-jost.txt': 'node_modules/@fontsource/jost/LICENSE', 'font-righteous.txt': 'node_modules/@fontsource/righteous/LICENSE', 'sounds.txt': 'public/sounds/CREDITS.txt' };
for (const [to, from] of Object.entries(lic)) fs.copyFileSync(from, `${inside}/licenses/${to}`);
console.log(out);
