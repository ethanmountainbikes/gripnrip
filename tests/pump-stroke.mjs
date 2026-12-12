// Pump stroke, lip hop, and landing keep. A charged release at a lip must clear a coast.
// Holding down on the face must not spend the lip's speed. Pump Line must not get more than ~2 s from a scripted pump.
import { spawn } from 'node:child_process';
const PORT = 8894;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' });
const chrome = spawn('google-chrome', ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--remote-debugging-port=9484',`--user-data-dir=/tmp/gnr-pump-${Date.now()}`,'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = [];
const check = (n, ok, d='') => { if (!ok) { fail.push(n + (d ? ': ' + d : '')); console.log('FAIL', n, d); } else console.log('ok', n); };
let n=0, wait=new Map();
async function list(){ for (let i=0;i<40;i++){ try { const r=await fetch('http://127.0.0.1:9484/json/list'); if (r.ok) return await r.json(); } catch {} await sleep(200);} throw new Error('no chrome'); }
try {
  const page=(await list()).find(t=>t.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ ws.addEventListener('open',res); ws.addEventListener('error',rej); });
  ws.addEventListener('message', ev=>{ const m=JSON.parse(ev.data); if (m.id&&wait.has(m.id)){ wait.get(m.id)(m); wait.delete(m.id);} });
  const send=(method,params={},ms=180000)=>new Promise((res,rej)=>{ const id=++n; const t=setTimeout(()=>rej(new Error('timeout '+method)),ms); wait.set(id,m=>{ clearTimeout(t); m.error?rej(new Error(JSON.stringify(m.error))):res(m.result); }); ws.send(JSON.stringify({id,method,params})); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  const ev=async expr=>{ const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description||'eval').slice(0,900)); return r.result.value; };
  for (let i = 0; i < 450; i++){ if (await ev(`!!window.__sim && !!window.__setBike && !!window.__world`)) break; await sleep(200); }

  const out = await ev(`(() => {
    const S=window.__game, W=window.__world, g=window.__groundH;
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    function lipOf(f){
      let peak=0, peakT=0;
      for (let t=0.05;t<=f.L;t+=0.1){ const h=f.p(t,0);
        if (h+0.02>=peak){ if (h>peak){ peak=h; peakT=t; } }
        else if (peak>0.12 && t>peakT+0.6) break; }
      return {h:peak, t:peakT};
    }
    function ride(f, mode){
      const yaw=Math.atan2(-f.dx,-f.dz), lip=lipOf(f);
      window.__place(f.x-f.dx*6, f.z-f.dz*6, yaw);
      S.state='riding'; S.paused=true; S.speed=11; S.air=false; S.crashT=0; S.lastCrash=null;
      S.vy=0; S.preload=0; S.queuedHop=0; S.popped=false; S.wheelie=false; S.fakie=false; S.lipHop=null;
      const h=1/120; let took=null, apex=-1e9, boosts=0, wasPop=false, before=null, maxVy=-99;
      for (let t=0;t<5 && !S.lastCrash; t+=h){
        const a=(S.x-f.x)*f.dx+(S.z-f.z)*f.dz;
        const steer=S.air?0:clamp(-wrap(yaw-S.yaw)*2.2,-1,1);
        const onGround=!S.air;
        let pumpHold=false, pop=false;
        if (mode==='hop'){ pumpHold=onGround && a>lip.t-2.4 && a<lip.t-0.12; pop=!pumpHold && a>=lip.t-0.12 && a<lip.t+0.6; }
        else if (mode==='hold'){ pumpHold=onGround && a>lip.t-3 && a<lip.t+0.3; }
        else if (mode==='late'){ pumpHold=onGround; pop=!!S.air && S.airT<0.1; }
        else if (mode==='again'){ pumpHold=onGround && a<lip.t-0.05; pop=!!S.air; }
        if (!S.air) before=S.speed;
        const was=S.air;
        window.__sim(h,{steer,pedal:0,brake:0,lean:0,pumpHold,pop,counter:!!pop});
        if (S.popped && !wasPop) boosts++;
        wasPop=!!S.popped;
        if (!was && S.air && !took) took={vy:+S.vy.toFixed(2), spd:+S.speed.toFixed(2), before:before==null?null:+before.toFixed(2), y:+S.y.toFixed(2)};
        if (S.air){ apex=Math.max(apex,S.y); maxVy=Math.max(maxVy,S.vy); }
        if (took && !S.air && (S.airT||0)>0.05) break;
      }
      const drop=took&&took.before? (took.before-took.spd)/took.before : null;
      return { took, maxVy:+(maxVy<-90?0:maxVy).toFixed(2), rise:took?+(apex-took.y).toFixed(2):null, boosts, drop:drop==null?null:+drop.toFixed(3), crash:S.lastCrash, susp:+(S.susp||0).toFixed(3) };
    }
    const kinds=['kicker','table','double','gap','stepdown','stepup','drop'];
    const lips={};
    for (const kind of kinds){
      const f=W.features.find(f=>f.kind===kind && f.p && !f.mega && !f.lobby && lipOf(f).h>0.75);
      if (!f){ lips[kind]=null; continue; }
      const coast=ride(f,'coast'), hop=ride(f,'hop');
      lips[kind]={ h:+lipOf(f).h.toFixed(2), coastVy:coast.took&&coast.took.vy, hopVy:hop.took&&hop.took.vy, coastRise:coast.rise, hopRise:hop.rise, boosts:hop.boosts, crash:hop.crash||coast.crash };
    }
    const faceF=W.features.find(f=>f.kind==='kicker' && f.p && !f.mega && lipOf(f).h>0.9);
    const face={ coast:ride(faceF,'coast'), hold:ride(faceF,'hold') };
    const lateF=faceF;
    const late=ride(lateF,'late'), again=ride(lateF,'again'), coastLate=ride(lateF,'coast');
    function drop(vy){
      window.__place(W.PARK.x, W.PARK.z, 0);
      S.state='riding'; S.paused=true; S.speed=12; S.yaw=0; S.travel=0; S.vx=0; S.vz=-12;
      S.air=true; S.popped=true; S.y=g(S.x,S.z)+0.08; S.vy=vy; S.airT=0.5; S.pitch=0; S.spin=0; S.crashT=0; S.lastCrash=null; S.lean=0; S.trick=null; S.tweak=0; S.nose=0; S.wheelie=false;
      let n=0; while (S.air && !S.lastCrash && n++<8) window.__sim(1/120,{steer:0,pedal:0,brake:0,lean:0});
      const susp=S.susp||0, spd=S.speed, crash=S.lastCrash, yLand=S.y;
      S.speed=0; S.vx=0; S.vz=0; S.vy=0;
      window.__sim(0.25,{steer:0,pedal:0,brake:1,lean:0});
      return { spd:+spd.toFixed(2), susp:+susp.toFixed(3), crash, air:!!S.air, yRise:+(S.y-yLand).toFixed(3) };
    }
    const hops=[];
    for (const id of ['hardtail','trail','dj','enduro','dh','bean']){
      const bike=window.__setBike(id);
      window.__place(W.PARK.x, W.PARK.z, 0);
      S.state='riding'; S.paused=true; S.speed=0.3; S.air=false; S.vy=0; S.crashT=0; S.popped=false; S.preload=0; S.queuedHop=0;
      const y0=S.y;
      window.__sim(0.45,{pumpHold:true,steer:0,pedal:0,brake:0,lean:0});
      window.__sim(1/120,{pumpHold:false,pop:true,steer:0,pedal:0,brake:0,lean:0});
      const vy=S.vy; let apex=S.y;
      for (let i=0;i<120 && (S.air||i<8); i++){ window.__sim(1/120,{steer:0,pedal:0,brake:0,lean:0}); apex=Math.max(apex,S.y); }
      hops.push({ id, pop:bike.pop, vy:+vy.toFixed(2), h:+(apex-y0).toFixed(3) });
    }
    window.__setBike('hardtail');
    function pad(ly, ry){
      const buttons=Array.from({length:16},()=>({pressed:false,value:0}));
      navigator.getGamepads=()=>[{index:0,connected:true,mapping:'standard',id:'mock',axes:[0, ly, 0, ry],buttons,timestamp:1}];
      return window.__readInput();
    }
    const gate=()=>{ window.__stickGate.ready=true; window.__stickGate.downAt=0; };
    gate(); const rsDown=pad(0, 1); gate(); pad(0, 1); const rsUp=pad(0, -1);
    navigator.getGamepads=()=>[];
    document.dispatchEvent(new KeyboardEvent('keyup',{code:'Space',bubbles:true}));
    window.__readInput();
    document.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}));
    const kbDown=window.__readInput();
    document.dispatchEvent(new KeyboardEvent('keyup',{code:'Space',bubbles:true}));
    const kbUp=window.__readInput();
    return { lips, face:{ coast:face.coast.took, hold:face.hold.took, coastDrop:face.coast.drop, holdDrop:face.hold.drop, holdCrash:face.hold.crash }, late:{ coast:{ vy:coastLate.took&&coastLate.took.vy, maxVy:coastLate.maxVy }, late:{ maxVy:late.maxVy, boosts:late.boosts }, again:{ maxVy:again.maxVy }, lateBoosts:late.boosts, againBoosts:again.boosts, crash:late.crash||again.crash }, drops:{ gentle:drop(-2), hard:drop(-10) }, hops, input:{ rsDown:{pump:!!rsDown.pumpHold, pop:!!rsDown.pop}, rsUp:{pump:!!rsUp.pumpHold, pop:!!rsUp.pop, counter:!!rsUp.counter}, kbDown:{pump:!!kbDown.pumpHold, pop:!!kbDown.pop}, kbUp:{pump:!!kbUp.pumpHold, pop:!!kbUp.pop} } };
  })()`);

  for (const [kind, row] of Object.entries(out.lips)){
    check(kind + ' found', !!row, '');
    if (!row) continue;
    check(kind + ' charged lip hop higher than coast', row.hopVy > row.coastVy + 0.6 && row.hopRise + 0.05 >= row.coastRise && !row.crash, JSON.stringify(row));
    check(kind + ' one pop', row.boosts === 1, JSON.stringify(row));
  }
  check('held preload on the face keeps speed', out.face.hold && out.face.coast && out.face.holdDrop < 0.08 && out.face.hold.spd > out.face.coast.spd - 0.5 && !out.face.holdCrash, JSON.stringify(out.face));
  check('release just after the lip still hops once', out.late.late.maxVy > out.late.coast.maxVy + 0.8 && out.late.late.boosts === 1 && !out.late.crash, JSON.stringify(out.late));
  check('holding pop does not add a second hop', out.late.againBoosts === 1 && Math.abs(out.late.again.maxVy - out.late.late.maxVy) < 0.45, JSON.stringify(out.late));
  check('hard landing squats and does not bounce the body', out.drops.hard.susp >= out.drops.gentle.susp && out.drops.hard.susp >= 0.27 && out.drops.hard.yRise < 0.2 && out.drops.gentle.yRise < 0.2 && !out.drops.hard.air && !out.drops.hard.crash, JSON.stringify(out.drops));
  check('flat landing keeps less speed than a gentle one', out.drops.hard.spd < out.drops.gentle.spd - 1.5, JSON.stringify(out.drops));
  const byId = Object.fromEntries(out.hops.map(h => [h.id, h]));
  check('full hop is higher the longer you would hold', byId.hardtail.h > 0.45 && byId.hardtail.h < 0.9, JSON.stringify(byId.hardtail));
  check('dirt jumper hops highest', byId.dj.h > byId.hardtail.h && byId.dj.h > byId.dh.h, JSON.stringify(out.hops));
  check('DH hops lowest of the set', out.hops.every(h => h.id === 'dh' || byId.dh.h <= h.h + 0.02), JSON.stringify(out.hops));
  check('gamepad down pumps, down then up hops', out.input.rsDown.pump && !out.input.rsDown.pop && out.input.rsUp.pop && !out.input.rsUp.pump, JSON.stringify(out.input));
  check('keyboard space down pumps, release hops', out.input.kbDown.pump && !out.input.kbDown.pop && out.input.kbUp.pop && !out.input.kbUp.pump, JSON.stringify(out.input));

  const line = await ev(`(() => {
    const S=window.__game, W=window.__world;
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    const tr=W.trails.find(t=>t.name==='Pump Line');
    function run(pump){
      const i0=6, p=tr.pts[i0];
      window.__place(p[0], p[1], tr.yaw[i0]);
      S.state='riding'; S.paused=true; S.crashT=0; S.lastCrash=null; S.speed=12; S.air=false; S.vy=0; S.popped=false; S.preload=0; S.queuedHop=0;
      const t0=S.time; let idx=i0, n=tr.pts.length;
      const h=1/120;
      for (let t=0;t<90 && !S.lastCrash; t+=h){
        const fx=-Math.sin(S.yaw), fz=-Math.cos(S.yaw);
        let bi=idx, bd=1e9;
        for (let i=Math.max(0,idx-2); i<Math.min(tr.pts.length, idx+30); i++){
          const dx=tr.pts[i][0]-S.x, dz=tr.pts[i][1]-S.z, along=dx*fx+dz*fz, d=dx*dx+dz*dz;
          if (along>-1 && along<18 && d<bd){ bd=d; bi=i; }
        }
        idx=Math.max(idx, bi);
        if (idx > n - 6) break;
        const look=tr.pts[Math.min(n-1, bi+6)];
        const want=Math.atan2(-(look[0]-S.x), -(look[1]-S.z));
        const steer=S.air?0:Math.max(-1,Math.min(1,-wrap(want-S.yaw)*2.4));
        const pumpHold=pump && !S.air && (S.slope||0) < -0.04;
        window.__sim(h,{steer,pedal:0.35,brake:0,lean:0,pumpHold,pop:false});
      }
      return { time:+(S.time-t0).toFixed(2), idx, n, done:idx > n-6, crash:S.lastCrash, kmh:+(S.speed*3.6).toFixed(1) };
    }
    const coast=run(false), pumped=run(true);
    return { coast, pumped, gain:+(coast.time-pumped.time).toFixed(2) };
  })()`);

  check('Pump Line coast finishes', line.coast.done && !line.coast.crash, JSON.stringify(line.coast));
  check('Pump Line pump finishes', line.pumped.done && !line.pumped.crash, JSON.stringify(line.pumped));
  check('scripted pump gains at most about 2 s', line.gain < 2.05, JSON.stringify(line));
  console.log(JSON.stringify({ fail, lips: out.lips, face: out.face, late: out.late, drops: out.drops, hops: out.hops, input: out.input, line }, null, 2));
  if (fail.length) process.exitCode = 1;
  ws.close();
} finally { chrome.kill(); server.kill(); }
