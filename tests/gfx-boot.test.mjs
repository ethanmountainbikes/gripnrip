// Boot the game on Low, Medium, High and Max. First-time setup, then Ride.
// Any console error, page error, or shader compile error fails the setting.
import { spawn } from 'node:child_process';

const PORT = 8927;
const LEVELS = (process.env.GFX_LEVELS || 'low,medium,high,max').split(',');
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];

async function boot(level, port) {
  const chrome = spawn('google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
    '--remote-debugging-port=' + port, '--user-data-dir=/tmp/gnr-gfx-' + level + '-' + Date.now(),
    '--window-size=800,450', 'about:blank',
  ], { stdio: 'ignore' });
  const errors = [];
  let n = 0; const wait = new Map();
  try {
    let page = null;
    for (let i = 0; i < 40 && !page; i++) {
      try { const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); page = list.find(t => t.type === 'page'); } catch {}
      if (!page) await sleep(200);
    }
    if (!page) throw new Error('chrome did not start');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
      if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'assert')) {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails || {};
        errors.push(d.exception?.description || d.text || 'page error');
      }
    });
    const send = (method, params = {}, ms = 60000) => new Promise((res, rej) => {
      const id = ++n; const t = setTimeout(() => rej(new Error('timeout ' + method)), ms);
      wait.set(id, m => { clearTimeout(t); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); });
      ws.send(JSON.stringify({ id, method, params }));
    });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{
      if (!sessionStorage.getItem('gnrGfxBoot')) {
        localStorage.removeItem('trailDescent.setupDone');
        localStorage.setItem('trailDescent.codeShown','true');
        localStorage.setItem('trailDescent.world','"mountain"');
        sessionStorage.setItem('gnrGfxBoot','1');
      }
    }catch(e){}` });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval').slice(0, 400));
      return r.result.value;
    };
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.getElementById('setupScreen') && !document.getElementById('setupScreen').classList.contains('hidden')`)) break;
      await sleep(250);
    }
    const setupOpen = await ev(`!!document.getElementById('setupScreen') && !document.getElementById('setupScreen').classList.contains('hidden')`);
    if (!setupOpen) throw new Error('first-time setup did not open');
    await ev(`document.querySelector('#setupScreen .setupPills[data-key="gfx"] button[data-val="${level}"]')?.click()`);
    await ev(`document.getElementById('setupStart')?.click()`);
    // A graphics change reloads the page. Wait until that load has finished.
    for (let i = 0; i < 160; i++) {
      const ready = await ev(`document.readyState === 'complete' && !!window.__sim && !!window.__world && document.getElementById('setupScreen')?.classList.contains('hidden') && document.getElementById('loading')?.classList.contains('done') && !!document.querySelector('#menuPanel li[data-k="0"]')`).catch(() => false);
      if (ready) break;
      await sleep(250);
    }
    const gfx = await ev(`JSON.parse(localStorage.getItem('trailDescent.settings') || '{}').gfx || 'low'`);
    if (gfx !== level) throw new Error('graphics stayed ' + gfx);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('#menuPanel li[data-k="0"]')`)) break;
      await sleep(200);
    }
    const before = await ev(`window.__presents || 0`);
    let presents = 0, state = '';
    for (let i = 0; i < 80; i++) {
      if (i % 8 === 0) await ev(`document.querySelector('#menuPanel li[data-k="0"]')?.click()`).catch(() => {});
      const snap = await ev(`({ state: window.__game && window.__game.state, presents: window.__presents || 0 })`).catch(() => null);
      if (snap) { presents = snap.presents; state = snap.state; }
      if (state === 'riding' && presents > before + 3) break;
      await sleep(250);
    }
    const shader = errors.filter(e => /shader|undeclared|compile|not defined|ReferenceError/i.test(e));
    const ok = state === 'riding' && presents > 3 && errors.length === 0;
    results.push({ level, ok, state, presents, errors, shader });
    ws.close();
  } catch (e) {
    results.push({ level, ok: false, errors: errors.concat(String(e.message || e)) });
  } finally {
    chrome.kill();
  }
}

try {
  let port = 9427;
  for (const level of LEVELS) await boot(level, port++);
} finally {
  server.kill();
}
for (const r of results) console.log((r.ok ? 'PASS' : 'FAIL') + ' ' + r.level + ' ' + JSON.stringify(r));
if (results.length !== LEVELS.length || results.some(r => !r.ok)) process.exit(1);
