// Screenshots and checks for lean, night, biomes, landings, and the level editor.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = Number(process.env.PORT || 8966);
const DBG = Number(process.env.DBG || 9566);
const ART = process.env.ARTIFACTS || '/opt/cursor/artifacts';
const TAG = process.env.TAG || 'after';
mkdirSync(ART, { recursive: true });
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' });
const chrome = spawn('google-chrome', ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--remote-debugging-port=' + DBG, `--user-data-dir=/tmp/gnr-batch-${TAG}-${Date.now()}`, '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = [];
const check = (n, ok, d='') => { if (!ok) fail.push(n + (d ? ': ' + d : '')); };
let n = 0, wait = new Map();
async function list(){ for (let i = 0; i < 50; i++){ try { const r = await fetch(`http://127.0.0.1:${DBG}/json/list`); if (r.ok) return await r.json(); } catch {} await sleep(200); } throw new Error('no chrome'); }
try {
  const page = (await list()).find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && wait.has(m.id)){ wait.get(m.id)(m); wait.delete(m.id); } });
  const send = (method, params = {}, ms = 180000) => new Promise((res, rej) => { const id = ++n; const t = setTimeout(() => rej(new Error('timeout ' + method)), ms); wait.set(id, m => { clearTimeout(t); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('trailDescent.codeShown','true'); localStorage.setItem('trailDescent.settings', JSON.stringify({gfx:'low', tod:'noon'}));}catch(e){} window.__errs=[]; addEventListener('error', e => window.__errs.push(String(e.message)));` });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description || 'eval').slice(0, 900)); return r.result.value; };
  for (let i = 0; i < 600; i++){ if (await ev(`!!window.__sim && !!window.__place && !!window.__world`)) break; await sleep(250); }
  const shot = async name => { console.error('shot', name); const { data } = await send('Page.captureScreenshot', { format: 'png' }, 120000); writeFileSync(`${ART}/${TAG}-${name}.png`, Buffer.from(data, 'base64')); };
  const hideHud = () => ev(`(() => { const h=document.getElementById('hud'); if(h) h.style.display='none'; const m=document.getElementById('menu'); if(m) m.classList.add('hidden'); document.body.classList.remove('inmenu'); const l=document.getElementById('loading'); if(l) l.classList.add('done'); const a=document.getElementById('mpAsk'); if(a) a.remove(); })()`);
  const draw = () => ev(`(() => { for (let i=0;i<3;i++) window.__frame(); return { lean: window.__game.lean, leanVis: window.__game.leanVis, riderLean: window.__game.riderLean, fps: window.__fps||null }; })()`);

  const boot = await ev(`({ errs: window.__errs, gfx: window.__gfxLevel, half: window.__world.HALF || null, trails: window.__world.trails.map(t => t.name) })`);
  check('game boots without page errors', !boot.errs.length, JSON.stringify(boot.errs));
  check('Low graphics stays on', boot.gfx === 'low', boot.gfx);
  check('biome trails exist', ['Meadow Loop','Pine Needle','Canyon Run'].every(n => boot.trails.includes(n)), boot.trails.slice(-5).join(','));

  await hideHud();
  if (await ev(`!!window.__setTod`)) await ev(`window.__setTod(0.5)`);
  // leaning
  const lean = await ev(`(() => {
    const S = window.__game, P = window.__world.PARK;
    S.state='riding'; S.paused=false; S.run=null; S.crashT=0; S.lastCrash=null;
    window.__place(P.x + 8, P.z - 8, 0.4);
    window.__setCam(5);
    window.__camSide = { d: 3.4, h: 1.25, b: 0.4 };
    window.__holdSpeed = 11; S.speed = 11;
    window.__sim(0.7, { steer: 0.7, bank: 0.85, pedal: 0.2, brake: 0 });
    S.paused = true;
    return { lean: +S.lean.toFixed(3), leanVis: +(S.leanVis||0).toFixed(3), crash: S.lastCrash };
  })()`);
  const leaned = await draw();
  lean.riderLean = +(leaned.riderLean || 0).toFixed(3);
  lean.leanVis = +(leaned.leanVis || lean.leanVis || 0).toFixed(3);
  check('physics lean still turns', Math.abs(lean.lean) > 0.15, JSON.stringify(lean));
  if (TAG === 'after'){
    check('visual lean is stronger than physics lean', Math.abs(lean.leanVis) > Math.abs(lean.lean) + 0.04, JSON.stringify(lean));
    check('rider counter-leans about 55-70% of bike visual', Math.abs(lean.riderLean) > Math.abs(lean.leanVis) * 1.22 * 0.5 && Math.abs(lean.riderLean) < Math.abs(lean.leanVis) * 1.22 * 0.75, JSON.stringify(lean));
  }
  await shot('lean');

  // day then night
  if (await ev(`!!window.__setTod`)){
    await ev(`window.__setTod(0.5); window.__camSide=null; window.__setCam(0); window.__place(-150, 380, Math.PI); window.__game.paused=false; window.__sim(0.2,{});`);
    await sleep(200); await shot('day');
    const night = await ev(`(() => { window.__setTod(0.0); window.__sim(0.05,{}); return window.__day; })()`);
    check('night cycle reports night', night && night.night > 0.6, JSON.stringify(night));
    check('headlight comes on at night', night && night.lamp, JSON.stringify(night));
    await sleep(200); await shot('night');
    await ev(`window.__place(-1640, 1248, 0); window.__camSide={d:14,h:6,b:8}; window.__setCam(1); window.__game.paused=true;`);
    await draw(); await shot('night-water');
    await ev(`window.__setTod(0.5)`);
  } else {
    await shot('day');
  }

  // biomes
  const spots = [
    ['meadow', -1360, 1420, 18],
    ['pine', -1180, -1580, 22],
    ['desert', 1360, 1500, 22],
  ];
  for (const [name, x, z, back] of spots){
    await ev(`window.__camSide={d:8,h:3.2,b:${back}}; window.__setCam(1); window.__place(${x}, ${z}, Math.PI); window.__game.paused=true;`);
    await draw(); await shot(name);
  }

  // speed-matched landing on a built-in jump
  const land = await ev(`(() => {
    const S = window.__game, W = window.__world, g = window.__groundH;
    const f = W.features.find(f => f.trail >= 0 && ['kicker','table','gap','double'].includes(f.kind) && f.L > 8);
    if (!f) return { ok:false, why:'no jump' };
    const back = 10, x = f.x - f.dx * back, z = f.z - f.dz * back;
    window.__place(x, z, Math.atan2(-f.dx, -f.dz));
    S.state='riding'; S.paused=false; S.crashT=0; S.lastCrash=null; S.lives=3;
    window.__holdSpeed = 13; S.speed = 13;
    window.__setCam(5); window.__camSide = { d: 5.5, h: 1.8, b: -1 };
    let air=false, landSlope=null, airT=0;
    window.__sim(4.5, () => {
      if (!air && S.air) air = true;
      if (air && !S.air && landSlope == null){
        const ahead = g(S.x - Math.sin(S.yaw)*2, S.z - Math.cos(S.yaw)*2);
        landSlope = (ahead - g(S.x,S.z))/2; airT = S.airT;
      }
      return { steer: 0, pedal: 0, brake: 0 };
    });
    window.__holdSpeed = undefined;
    return { kind: f.kind, L: +f.L.toFixed(1), landed: !!f.landed, airT: +airT.toFixed(2), slope: landSlope == null ? null : +landSlope.toFixed(2), crash: S.lastCrash, x:+S.x.toFixed(1), z:+S.z.toFixed(1) };
  })()`);
  check('built-in jump lands on a downslope or deck', land && (land.slope == null || land.slope < -0.12 || !land.crash), JSON.stringify(land));
  await sleep(200); await shot('landing');

  // Low graphics fps sample
  const fps = await ev(`(() => { const a = window.__presents||0, t0 = performance.now(); for (let i=0;i<8;i++) window.__frame(); const ms = performance.now()-t0; return { frames: 8, ms: +ms.toFixed(0), fps: +(8000/Math.max(1,ms)).toFixed(1), presents: (window.__presents||0)-a, gfx: window.__gfxLevel }; })()`);
  check('Low graphics still draws frames', fps && fps.presents >= 1 && fps.gfx === 'low', JSON.stringify(fps));

  // editor
  const ed = await ev(`(() => {
    const li = [...document.querySelectorAll('#menuPanel li')].find(el => el.textContent.includes('Level Editor'));
    if (window.__editor && window.__editor.open) window.__editor.open();
    else if (li) li.click();
    return { open: !!(window.__editor && window.__editor.isOpen && window.__editor.isOpen()) };
  })()`);
  await sleep(700);
  const spawn = await ev(`(() => {
    const S = window.__game, g = window.__groundH(S.x, S.z);
    return { x:+S.x.toFixed(1), z:+S.z.toFixed(1), y:+S.y.toFixed(1), g:+g.toFixed(1), openAir: g < 80 && Math.abs(S.y-g) < 3 };
  })()`);
  check('editor spawn is on the open pad', spawn.openAir, JSON.stringify(spawn));
  if (await ev(`!!window.__setTod`)) await ev(`window.__setTod(0.5)`);
  await hideHud();
  await draw(); await shot('editor-spawn');
  console.error('place editor jumps');
  await ev(`(() => { const ed=window.__editor; ed.place('jump', 8, 0); ed.place('table', 18, 4); return true; })()`);
  await sleep(800);
  const rideable = await ev(`(() => {
    const g = window.__groundH, o = window.__world;
    return { jump: +g(8, 2680-4).toFixed(2), pad: +g(0, 2680).toFixed(2) };
  })()`);
  if (TAG === 'after') check('placed editor jump is a real shape', rideable.jump > rideable.pad + 0.25, JSON.stringify(rideable));
  await ev(`window.__camSide={d:7,h:2.4,b:2}; window.__place(8, 2674, 0); window.__game.paused=true;`);
  await draw();
  await shot('editor-terrain');

  console.log(JSON.stringify({ tag: TAG, fail, boot, lean, land, fps, spawn, rideable }, null, 2));
  if (fail.length) process.exitCode = 1;
  ws.close();
} finally { chrome.kill(); server.kill(); }
