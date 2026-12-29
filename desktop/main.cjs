// Sharks & Cables for Windows and Mac. The game runs from local files, so solo play needs no internet; online rooms go through the website's server.
const { app, BrowserWindow, protocol, net, ipcMain, session, shell, Menu, screen } = require('electron');
const path = require('node:path'), fs = require('node:fs'), { pathToFileURL } = require('node:url');
const GAME = path.join(__dirname, 'game'), HOME = 'deepline://game/';
protocol.registerSchemesAsPrivileged([{ scheme: 'deepline', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
let win = null; const file = () => path.join(app.getPath('userData'), 'window.json');
const saved = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; } };
const save = () => { if (!win) return; try { fs.writeFileSync(file(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized(), full: win.isFullScreen() })); } catch { /* not worth stopping for */ } };

// The game used to be called Deep Line: bring that copy's saves and settings along.
try { const now = app.getPath('userData'), was = path.join(app.getPath('appData'), 'Deep Line'); if (now !== was && !fs.existsSync(now) && fs.existsSync(was)) fs.renameSync(was, now); } catch { /* start fresh */ }
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.setAppUserModelId('com.sharksandcables.game'); // Windows needs no menu bar. A Mac does: without one, Cmd+Q and copy and paste don't work.
Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }, { role: 'windowMenu' }]) : null);

app.whenReady().then(() => {
  protocol.handle('deepline', (req) => {
    const u = new URL(req.url), p = path.normalize(path.join(GAME, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)));
    if (u.host !== 'game' || !p.startsWith(GAME + path.sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(p).toString()).catch(() => new Response('Not found', { status: 404 }));
  });
  // The game may use the camera and mic (players switch them on themselves), choose speakers, go full screen and copy an invite. Nothing else.
  const ours = (url) => String(url || '').startsWith('deepline://game'), OK = new Set(['media', 'speaker-selection', 'fullscreen', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((wc, what, cb, d) => cb(OK.has(what) && ours(d?.requestingUrl || wc?.getURL())));
  session.defaultSession.setPermissionCheckHandler((_wc, what, origin) => OK.has(what) && ours(origin));

  const s = saved(), area = screen.getPrimaryDisplay().workAreaSize, seen = s.x === undefined || screen.getAllDisplays().some(({ bounds: b }) => s.x < b.x + b.width - 80 && s.x + s.width > b.x + 80 && s.y >= b.y - 20 && s.y < b.y + b.height - 80);
  win = new BrowserWindow({ width: s.width || Math.min(1600, area.width), height: s.height || Math.min(900, area.height), ...(seen && s.x !== undefined ? { x: s.x, y: s.y } : {}), minWidth: 960, minHeight: 600, show: false, backgroundColor: '#0a1626', title: 'Sharks & Cables', fullscreen: !!s.full, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false, devTools: !app.isPackaged } });
  if (s.max && !s.full) win.maximize(); win.once('ready-to-show', () => win.show());
  const full = () => win.webContents.send('full', win.isFullScreen()); win.on('enter-full-screen', full); win.on('leave-full-screen', full); win.on('close', save); win.on('closed', () => { win = null; });
  win.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && (k.key === 'F11' || (k.alt && k.key === 'Enter'))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) e.preventDefault(); });
  win.webContents.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && win) win.reload(); }); // a solo game is saved after every move, so nothing is lost
  win.loadURL(HOME);
});
ipcMain.handle('full', (_e, on) => { win?.setFullScreen(!!on); }); ipcMain.on('is-full', (e) => { e.returnValue = !!win?.isFullScreen(); }); ipcMain.on('quit', () => app.quit());
app.on('window-all-closed', () => app.quit());
