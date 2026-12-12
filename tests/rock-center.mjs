// Rock Garden from a stop on the centerline must get moving and finish.
import { spawn } from 'node:child_process';
const PORT = 8919;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' });
const chrome = spawn('google-chrome', ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--remote-debugging-port=9519',`--user-data-dir=/tmp/gnr-rc-${Date.now()}`,'--window-size=1280,720','about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = [];
const check = (n, ok, d = '') => { if (!ok) fail.push(n + (d ? ': ' + d : '')); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + d : '')); };
let n = 0, wait = new Map();
async function list(){ for (let i = 0; i < 40; i++){ try { const r = await fetch('http://127.0.0.1:9519/json/list'); if (r.ok) return await r.json(); } catch {} await sleep(200); } throw new Error('no chrome'); }
try {
  const page = (await list()).find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && wait.has(m.id)){ wait.get(m.id)(m); wait.delete(m.id); } });
  const send = (method, params = {}, ms = 180000) => new Promise((res, rej) => { const id = ++n; const t = setTimeout(() => rej(new Error('timeout ' + method)), ms); wait.set(id, m => { clearTimeout(t); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('trailDescent.codeShown','true')}catch(e){}` });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description || 'eval').slice(0, 900)); return r.result.value; };
  for (let i = 0; i < 450; i++){ if (await ev(`!!window.__sim && !!window.__world && !!window.__world.trails`)) break; await sleep(200); }
  await ev(`document.querySelector('#menuPanel li[data-k="0"]')?.click()`);
  await sleep(800);
  for (let i = 0; i < 100; i++){ if (await ev(`!!window.__sim && window.__world && window.__world.trails`)) break; await sleep(200); }
  const out = await ev(`(() => {
    const S = window.__game, W = window.__world;
    const tr = W.trails.find(t => t.name === 'Rock Garden');
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    const i0 = 3;
    const [x, z] = tr.pts[i0];
    window.__place(x, z, tr.yaw[i0]);
    S.state = 'riding'; S.paused = true; S.speed = 0; S.air = false; S.crashT = 0; S.lastCrash = null; S.run = null; S.lives = 3; S.wheelie = false;
    const h = 1/120;
    let maxS = i0 * 2, stall = null, low = 0, moved = false, crash = null;
    for (let t = 0; t < 80 && !crash; t += h){
      let best = 1e9, s = 0, nearI = i0;
      for (let i = 0; i < tr.pts.length; i += 2){ const d = (tr.pts[i][0] - S.x) ** 2 + (tr.pts[i][1] - S.z) ** 2; if (d < best){ best = d; s = i * 2; nearI = i; } }
      maxS = Math.max(maxS, s);
      if (Math.sqrt(best) > 14){ crash = 'off trail @' + s.toFixed(0); break; }
      if (s > tr.len - 16) break;
      const look = tr.pts[Math.min(tr.pts.length - 1, nearI + 6)];
      const aim = Math.atan2(-(look[0] - S.x), -(look[1] - S.z));
      const ly = tr.yaw[nearI], lx = Math.cos(ly), lz = -Math.sin(ly);
      const lat = (S.x - tr.pts[nearI][0]) * lx + (S.z - tr.pts[nearI][1]) * lz;
      let steer = Math.max(-1, Math.min(1, -wrap(aim - S.yaw) * 1.4 - lat * 0.9));
      if (S.air) steer *= 0.25;
      const pedal = S.speed < 8 ? 1 : 0;
      window.__sim(h, { steer, pedal, brake: 0, lean: 0, pumpHold: false, pop: false });
      if (S.lastCrash){ crash = S.lastCrash + ' @' + s.toFixed(0); break; }
      if (S.speed > 2) moved = true;
      if (!S.air && S.speed < 0.6 && pedal > 0 && s > 8) low += h; else low = 0;
      if (!stall && low > 1.2){
        const yaw = S.yaw || 0;
        const ahead = window.__groundH(S.x - Math.sin(yaw) * 0.5, S.z - Math.cos(yaw) * 0.5);
        stall = { s: +s.toFixed(1), t: +t.toFixed(2), kmh: +(S.speed * 3.6).toFixed(1), x: +S.x.toFixed(1), z: +S.z.toFixed(1), off: +Math.sqrt(best).toFixed(2), fh: +W.featH(S.x, S.z).toFixed(2), slope: +((ahead - window.__groundH(S.x, S.z)) / 0.5).toFixed(2) };
      }
      if (stall) break;
    }
    return { maxS: +maxS.toFixed(0), len: +tr.len.toFixed(0), moved, stall, crash, done: maxS > tr.len - 20 && !stall && !crash };
  })()`);
  console.log(JSON.stringify(out));
  check('gets above 2 m/s', out.moved, JSON.stringify(out));
  check('does not stick', !out.stall, JSON.stringify(out.stall));
  check('finishes Rock Garden', out.done, JSON.stringify(out));
  if (fail.length) process.exitCode = 1;
  ws.close();
} finally { chrome.kill(); server.kill(); }
