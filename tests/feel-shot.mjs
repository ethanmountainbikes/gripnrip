// Screenshots of a squished landing and the hop charge bar. Not a pass/fail physics test.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const ART = process.env.ARTIFACTS || '/tmp/art';
mkdirSync(ART, { recursive: true });
const PORT = 8902;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' });
const chrome = spawn('google-chrome', ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--remote-debugging-port=9502',`--user-data-dir=/tmp/gnr-feel-${Date.now()}`,'--window-size=1280,800','about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let n=0, wait=new Map();
async function list(){ for (let i=0;i<40;i++){ try { const r=await fetch('http://127.0.0.1:9502/json/list'); if (r.ok) return await r.json(); } catch {} await sleep(200);} throw new Error('no chrome'); }
try {
  const page=(await list()).find(t=>t.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ ws.addEventListener('open',res); ws.addEventListener('error',rej); });
  ws.addEventListener('message', ev=>{ const m=JSON.parse(ev.data); if (m.id&&wait.has(m.id)){ wait.get(m.id)(m); wait.delete(m.id);} });
  const send=(method,params={},ms=40000)=>new Promise((res,rej)=>{ const id=++n; const t=setTimeout(()=>rej(new Error('timeout '+method)),ms); wait.set(id,m=>{ clearTimeout(t); m.error?rej(new Error(JSON.stringify(m.error))):res(m.result); }); ws.send(JSON.stringify({id,method,params})); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('trailDescent.codeShown','true')}catch(e){}` });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  const ev=async expr=>{ const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description||'eval').slice(0,700)); return r.result.value; };
  for (let i=0;i<450;i++){ if (await ev(`!!window.__sim && !!window.__place`)) break; await sleep(200); }
  await sleep(400);
  const setup = await ev(`(() => {
    const S=window.__game, menu=document.getElementById('menu'), load=document.getElementById('loading');
    S.state='riding'; S.paused=true; S.run=null; S.lift=null;
    if (menu) menu.classList.add('hidden');
    document.body.classList.remove('inmenu');
    if (load) load.classList.add('done');
    const ask=document.getElementById('mpAsk'); if (ask) ask.remove();
    const P=window.__world.PARK;
    window.__place(P.x, P.z, 0);
    S.paused=true; S.state='riding';
    window.__camSide={ d:2.35, h:0.72, b:0.05 };
    const g=window.__groundH(S.x,S.z);
    S.air=true; S.popped=true; S.y=g+0.15; S.vy=-11; S.speed=8; S.yaw=0; S.travel=0; S.vx=0; S.vz=-8; S.pitch=0; S.spin=0; S.lean=0; S.crashT=0; S.lastCrash=null; S.trick=null; S.tweak=0; S.nose=0; S.airT=0.6; S.preload=0; S.queuedHop=0;
    let n=0; while (S.air && !S.lastCrash && n++<20) window.__sim(1/120,{steer:0,pedal:0,brake:0,lean:0});
    return { susp:+(S.susp||0).toFixed(3), air:!!S.air, crash:S.lastCrash, y:+S.y.toFixed(2) };
  })()`);
  await sleep(500);
  const squat = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(ART + '/landing_squish_wide.png', Buffer.from(squat.data, 'base64'));
  const squatZoom = await send('Page.captureScreenshot', { format: 'png', clip: { x: 400, y: 280, width: 480, height: 300, scale: 2 } });
  writeFileSync(ART + '/landing_squish_close.png', Buffer.from(squatZoom.data, 'base64'));
  const rebound = await ev(`(() => {
    const S=window.__game;
    S.speed=0; S.vx=0; S.vz=0;
    window.__sim(0.45,{steer:0,pedal:0,brake:1,lean:0});
    return { susp:+(S.susp||0).toFixed(3), air:!!S.air, squish:+(S.squishT||0).toFixed(3) };
  })()`);
  await sleep(300);
  const ext = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(ART + '/landing_rebound_wide.png', Buffer.from(ext.data, 'base64'));
  const extZoom = await send('Page.captureScreenshot', { format: 'png', clip: { x: 400, y: 280, width: 480, height: 300, scale: 2 } });
  writeFileSync(ART + '/landing_rebound_close.png', Buffer.from(extZoom.data, 'base64'));
  const charge = await ev(`(() => {
    const S=window.__game, P=window.__world.PARK;
    window.__camSide=null;
    window.__place(P.x, P.z, 0);
    S.state='riding'; S.paused=true; S.speed=6; S.air=false; S.vy=0; S.crashT=0; S.preload=0; S.queuedHop=0;
    window.__sim(0.45,{pumpHold:true,steer:0,pedal:0,brake:0,lean:0,pop:false});
    const bar=document.getElementById('hopCharge');
    const charge=Math.max(S.preload||0, S.queuedHop||0);
    if (bar){ bar.classList.add('on'); bar.classList.toggle('full', charge>=0.98); const fill=bar.firstElementChild; if (fill) fill.style.width=Math.round(charge*100)+'%'; }
    return { preload:+(S.preload||0).toFixed(2), on:!!(bar&&bar.classList.contains('on')), full:!!(bar&&bar.classList.contains('full')), width:bar&&bar.firstElementChild?bar.firstElementChild.style.width:'' };
  })()`);
  await sleep(300);
  const barShot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(ART + '/hop_charge_wide.png', Buffer.from(barShot.data, 'base64'));
  console.log(JSON.stringify({ setup, rebound, charge, art: ART }));
  ws.close();
} finally { chrome.kill(); server.kill(); }
