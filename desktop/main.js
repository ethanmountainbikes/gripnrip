// Grip 'N Rip desktop shell. Serves the repo (or the packaged game folder) on a
// privileged app:// origin so ES modules, local models, and localStorage work offline.
const { app, BrowserWindow, Menu, protocol, net, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const GAME_ROOT = path.resolve(app.isPackaged ? path.join(process.resourcesPath, 'game') : path.join(__dirname, '..'));
const SHOT = process.env.GNR_SHOT || '';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (SHOT || process.env.GNR_SWIFTSHADER === '1') {
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}
if (typeof process.getuid === 'function' && process.getuid() === 0) {
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

function fileFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== 'app:' || (url.hostname && url.hostname !== 'gripnrip')) return null;
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if (rel === '') rel = 'index.html';
  const resolved = path.resolve(GAME_ROOT, rel);
  const root = GAME_ROOT.endsWith(path.sep) ? GAME_ROOT : GAME_ROOT + path.sep;
  if (resolved !== GAME_ROOT && !resolved.startsWith(root)) return null;
  return resolved;
}

function installProtocol() {
  protocol.handle('app', async (request) => {
    const file = fileFor(request.url);
    if (!file) return new Response('Forbidden', { status: 403 });
    try {
      const st = await fs.promises.stat(file);
      const target = st.isDirectory() ? path.join(file, 'index.html') : file;
      await fs.promises.access(target);
      return net.fetch(pathToFileURL(target).href);
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

function toggleFullScreen(win) {
  const target = win || BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  if (target) target.setFullScreen(!target.isFullScreen());
}

function createWindow() {
  const win = new BrowserWindow({
    width: SHOT ? 1400 : 1280,
    height: SHOT ? 900 : 720,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#1f3d27',
    title: "Grip 'N Rip",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.once('ready-to-show', () => {
    if (!SHOT) win.maximize();
    win.show();
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.alt && !input.control && !input.meta && !input.shift) {
      toggleFullScreen(win);
      event.preventDefault();
    }
  });
  if (SHOT) {
    win.webContents.on('console-message', (...args) => {
      const text = args.map(a => (a && typeof a === 'object' && a.message) ? a.message : a).find(a => typeof a === 'string');
      if (text) console.log('[page]', text);
    });
    win.webContents.on('did-finish-load', () => console.log('did-finish-load'));
    win.webContents.on('did-fail-load', (_event, code, desc, url) => {
      console.error('fail-load', code, desc, url);
    });
    win.webContents.on('render-process-gone', (_event, details) => {
      console.error('render-process-gone', JSON.stringify(details));
    });
  }
  if (SHOT) win._loaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  win.loadURL('app://gripnrip/index.html');
  return win;
}

async function shoot(win) {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code);
  await win._loaded;
  const waitFor = async (expr, tries = 120) => {
    for (let i = 0; i < tries; i++) {
      try { if (await js(expr)) return true; } catch (err) { console.log('js', err.message); }
      await sleep(250);
    }
    return false;
  };
  // SwiftShader can present a frame from a few seconds earlier than the DOM, so wait out the paint.
  const frames = () => js(`new Promise(r => { let n = 0; const f = () => { if (++n > 40) r(true); else requestAnimationFrame(f); }; requestAnimationFrame(f); })`);
  await waitFor(`!!(window.__lobby && window.__game && document.querySelector('#menuPanel li') && document.getElementById('loading')?.classList.contains('done'))`);
  await js(`document.getElementById('loading')?.remove(); document.getElementById('mpAsk')?.remove(); true`).catch(() => {});
  await frames().catch(err => console.log('frames', err.message));
  await sleep(1500);
  const menuPath = SHOT.replace(/\.png$/i, '') + '-menu.png';
  fs.writeFileSync(menuPath, (await win.webContents.capturePage()).toPNG());
  await js(`document.querySelector('#menuPanel li[data-k="0"]')?.click(); true`).catch(() => {});
  await waitFor(`window.__game.state === 'riding' && window.__lobby.menu && !window.__lobby.menu().open && document.getElementById('menu').classList.contains('hidden')`);
  await frames().catch(err => console.log('frames', err.message));
  await sleep(2000);
  fs.writeFileSync(SHOT, (await win.webContents.capturePage()).toPNG());
  const where = await js(`(() => { const L = window.__lobby && window.__lobby.LOBBY; const S = window.__game; if (!L || !S) return {state:'missing'}; const [lx, lz] = L.local(S.x, S.z); return { state: S.state, menu: !!(window.__lobby.menu && window.__lobby.menu().open), inLobby: Math.abs(lx) <= L.half && Math.abs(lz) <= L.half }; })()`).catch(e => ({ error: String(e) }));
  console.log('shot', JSON.stringify(where));
  app.quit();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    installProtocol();
    // Screenshot runs block the worker so a cloud-save merge cannot reload the page mid-capture.
    if (SHOT || process.env.GNR_NO_NET === '1') session.defaultSession.webRequest.onBeforeRequest({ urls: ['*://gripnrip-rooms.gripnrip.workers.dev/*'] }, (_details, callback) => callback({ cancel: true }));
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      {
        label: "Grip 'N Rip",
        submenu: [
          { label: 'Fullscreen', click: () => toggleFullScreen() },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
    ]));
    const win = createWindow();
    if (SHOT) shoot(win).catch(err => { console.error(err); app.exit(1); });
  });
}
