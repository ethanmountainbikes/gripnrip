// Main lobby in the browser: boot spawns you in the lobby and the title menu's Ride drops you there; the warm-up jumps
// ride clean (beginner and pro, landing safely); riding up to a board opens the full Boards menu on that board's
// category; the editor gate opens the level editor and closing it puts you back at the gate; respawn / teleport /
// the pause-menu "Back to lobby" / the lobby key all return you to the lobby. Boards are fed by a fake leaderboard
// server (no real network), then the server is cut off to check they show OFFLINE.
// Screenshots: /workspace/itch-launch/shots/11-lobby-*.png (SHOTS to change), plus ARTIFACTS.
// Usage: node tests/lobby-check.mjs [mountain|rampage]   (default: both, one after the other)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const which = process.argv[2];
if (!which){   // both worlds at once (own ports and Chrome profiles) so the whole check fits well inside a 10 minute cap
  const codes = await Promise.all(['mountain', 'rampage'].map(w => new Promise(res => { const c = spawn(process.execPath, [fileURLToPath(import.meta.url), w], { stdio: 'inherit' }); c.on('exit', code => res(code)); })));
  process.exit(codes.some(c => c !== 0) ? 1 : 0); }
const PORT = which === 'rampage' ? 8962 : 8961, DBG = PORT + 700, ART = process.env.ARTIFACTS || '/tmp/art', SHOTS = process.env.SHOTS || '/workspace/itch-launch/shots';
for (const d of [ART, SHOTS]) try { mkdirSync(d, { recursive: true }); } catch {}
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' });
const chrome = spawn('google-chrome', ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader',`--remote-debugging-port=${DBG}`,`--user-data-dir=/tmp/gnr-lobby-${which}-${Date.now()}`,'--window-size=1400,900','about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = [], passed = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} [${which}] ${name}${info ? ' — ' + info : ''}`); (ok ? passed : fail).push(name); };
let n = 0; const wait = new Map(), handlers = [];
async function list(){ for (let i = 0; i < 60; i++){ try { const r = await fetch(`http://127.0.0.1:${DBG}/json/list`); if (r.ok) return await r.json(); } catch {} await sleep(200); } throw new Error('no chrome'); }
// fake leaderboard server: /lb/get answers with a small board; everything else (saves, names, rooms) gets "not found"
let online = true; const lbCalls = [];
const fakeBoard = cat => ({ ok: true, cat, total: 4, me: null, top: [
  { rank: 1, name: [11, 18], custom: 'LuckyYak', v: cat === 'time' ? 61.25 : cat === 'speed' ? 71.4 : cat === 'air' ? 2.41 : cat === 'dist' ? 23.6 : cat === 'tricks' ? 5 : 4200 },
  { rank: 2, name: [3, 1], v: cat === 'time' ? 64.9 : cat === 'speed' ? 66.0 : cat === 'air' ? 2.02 : cat === 'dist' ? 19.1 : cat === 'tricks' ? 4 : 3100 },
  { rank: 3, name: [19, 5], v: cat === 'time' ? 70.3 : cat === 'speed' ? 58.2 : cat === 'air' ? 1.55 : cat === 'dist' ? 14.8 : cat === 'tricks' ? 3 : 2050 },
  { rank: 4, name: [8, 27], v: cat === 'time' ? 75.0 : cat === 'speed' ? 49.9 : cat === 'air' ? 1.12 : cat === 'dist' ? 9.4 : cat === 'tricks' ? 2 : 900 } ] });
try {
  const page = (await list()).find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const send = (method, params = {}, ms = 60000) => new Promise((res, rej) => { const id = ++n; const t = setTimeout(() => rej(new Error('timeout ' + method)), ms); wait.set(id, m => { clearTimeout(t); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }); ws.send(JSON.stringify({ id, method, params })); });
  const errors = [];
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && wait.has(m.id)){ wait.get(m.id)(m); wait.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text).slice(0, 300));
    if (m.method === 'Fetch.requestPaused'){ const { requestId, request } = m.params, path = new URL(request.url).pathname;
      if (!online){ send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' }).catch(() => {}); return; }
      let body = { error: 'not found' }, code = 404;
      if (path === '/lb/get'){ let cat = 'time'; try { cat = JSON.parse(request.postData || '{}').cat; } catch {} lbCalls.push(cat); body = fakeBoard(cat); code = 200; }
      send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(JSON.stringify(body)).toString('base64') }).catch(() => {}); } });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*gripnrip-rooms*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('trailDescent.codeShown','true');localStorage.setItem('trailDescent.world', ${JSON.stringify(JSON.stringify(which))});localStorage.setItem('trailDescent.cam','0')}catch(e){}` });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description || 'eval').slice(0, 900)); return r.result.value; };
  const shot = async (name, ms = 2200) => { await sleep(ms); await ev(`(() => { window.__game.flashT = 0; for (const el of document.querySelectorAll('#center, #centerMsg')) el.style.opacity = 0; return true; })()`).catch(() => {}); const s = await send('Page.captureScreenshot', { format: 'png' }, 40000); const buf = Buffer.from(s.data, 'base64');
    writeFileSync(`${ART}/11-lobby-${name}-${which}.png`, buf); if (which === 'mountain') writeFileSync(`${SHOTS}/11-lobby-${name}.png`, buf); else writeFileSync(`${SHOTS}/11-lobby-${name}-rampage.png`, buf); };
  const key = async (k, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await sleep(200); };
  for (let i = 0; i < 100; i++){ if (await ev(`!!(window.__lobby && window.__sim)`)) break; await sleep(200); }
  await sleep(800);
  const inLobby = `(() => { const L = window.__lobby.LOBBY, [lx, lz] = L.local(window.__game.x, window.__game.z); return Math.abs(lx) <= L.half && Math.abs(lz) <= L.half; })()`;
  const atSpawn = `(() => { const p = window.__lobby.LOBBY.spawn, S = window.__game; return Math.hypot(S.x - p.x, S.z - p.z) < 0.6; })()`;

  // 1. boot: title menu over the lobby, then Ride drops you on the lobby spawn pad
  const boot = await ev(`({ state: window.__game.state, lobby: ${inLobby}, spawn: ${atSpawn}, ride: document.querySelector('#menuPanel li[data-k="0"] .mLabel')?.textContent })`);
  check('boot puts you in the lobby behind the title menu', boot.state === 'menu' && boot.lobby && boot.spawn, JSON.stringify(boot));
  await ev(`window.__teleport(0)`);   // away first, so Ride has to bring you back
  await ev(`window.__game.state = 'menu'; document.querySelector('#menuPanel li[data-k="0"]').click()`); await sleep(500);
  const ride = await ev(`({ state: window.__game.state, paused: window.__game.paused, lobby: ${inLobby}, spawn: ${atSpawn}, menu: window.__lobby.menu().open })`);
  check('title menu "Ride" drops you on the lobby spawn pad', ride.state === 'riding' && !ride.paused && ride.lobby && ride.spawn && !ride.menu, JSON.stringify(ride));
  await ev(`document.getElementById('mpAsk')?.remove(); true`);
  await shot('spawn', 3500);

  // 2. warm-up jumps: each line from its start at a kid's pedalling speed; the pro line also a bit faster. No bails, some air.
  const runs = await ev(`(() => { const L = window.__lobby.LOBBY, S = window.__game, out = [];
    for (const [ln, kmh] of L.lines.flatMap(l => l.diff === 'green' ? [[l, 20], [l, 32]] : [[l, 22], [l, 32]])){
      window.__place(ln.start.x, ln.start.z, ln.start.yaw); S.state = 'riding'; S.paused = true; S.crashT = 0; S.air = false; S.lastCrash = null;
      const v = kmh/3.6; S.speed = v; S.travel = ln.start.yaw; S.vx = -Math.sin(S.travel)*v; S.vz = -Math.cos(S.travel)*v;
      let air = 0, maxAir = 0, crashed = false, airNow = 0; const z0 = L.local(S.x, S.z)[1];
      for (let i = 0; i < 70; i++){ window.__sim(0.1, { steer: 0, pedal: 0.25, brake: 0 }); if (S.air){ airNow += 0.1; maxAir = Math.max(maxAir, airNow); } else airNow = 0; if (S.air) air += 0.1; if (S.crashT > 0) crashed = true;
        if (L.local(S.x, S.z)[1] < -30) break; }
      out.push({ line: ln.name, kmh, crashed, why: S.lastCrash || null, air: +air.toFixed(1), maxAir: +maxAir.toFixed(1), went: +(z0 - L.local(S.x, S.z)[1]).toFixed(1), lx: +(L.local(S.x, S.z)[0] - ln.lx).toFixed(2) }); }
    S.paused = false; return out; })()`);
  for (const r of runs) check(`${r.line} at ${r.kmh} km/h rides clean`, !r.crashed && r.went > 30 && Math.abs(r.lx) < 1.5, JSON.stringify(r));
  check('the pro line gives real air at every tested speed', runs.filter(r => r.line === 'Mini Pro Line').every(r => r.air >= 0.2), runs.map(r => r.line + '@' + r.kmh + ':' + r.air).join(', '));
  check('the beginner lines stay rollable at a slow pedal (no forced air)', runs.filter(r => r.kmh === 20 && r.line !== 'Mini Pro Line').every(r => r.maxAir < 0.3), runs.map(r => r.line + '@' + r.kmh + ':' + r.maxAir).join(', '));
  // a mid-air screenshot on the pro line
  await ev(`(() => { const L = window.__lobby.LOBBY, S = window.__game, ln = L.lines.find(l => l.diff !== 'green'); window.__place(ln.start.x, ln.start.z, ln.start.yaw);
    S.state = 'riding'; S.paused = true; S.crashT = 0; const v = 26/3.6; S.speed = v; S.travel = ln.start.yaw; S.vx = -Math.sin(S.travel)*v; S.vz = -Math.cos(S.travel)*v;
    for (let i = 0; i < 120 && !(S.air && S.vy < 0.5 && S.vy > -0.5); i++) window.__sim(1/60, { steer: 0, pedal: 0.3, brake: 0 });
    window.__setCam(5); return S.air; })()`);
  await shot('jump', 3000);
  await ev(`window.__setCam(0); window.__game.paused = false; true`);

  // 3. the boards: data from the fake server, cached 60 s; riding onto a board's spot opens the Boards menu on that category
  await ev(`(() => { const L = window.__lobby.LOBBY, S = window.__game, b = L.boards[2]; window.__place(b.fx + (b.fx - b.x)*3.2, b.fz + (b.fz - b.z)*3.2, b.yaw + Math.PI); S.paused = false; return true; })()`);
  const pump = re => `(async () => { for (let i = 0; i < 150; i++){ window.__lobby.view.update(0.1, window.__game); if (window.__lobby.view.boards.every(b => ${re}.test(b.shownKey))) break; await new Promise(r => setTimeout(r, 100)); } return true; })()`;
  // the first fetches go out while the page is still compiling shaders (the 8 s request timeout can hit headless), so drop the cache once and fetch again
  lbCalls.length = 0; await ev(`window.__lobby.view.refreshAll(); true`);
  await ev(pump('/\\|1$/'));   // the real-time frame loop is very slow headless, so tick the boards directly while the fetches come back
  const bstate = await ev(`window.__lobby.view.boards.map(b => ({ cat: b.cat, key: b.shownKey }))`);
  const callsAfterFirst = lbCalls.length;
  check('every board loaded from the leaderboard server', bstate.every(b => /\\|1$/.test(b.key)) && callsAfterFirst >= 6, JSON.stringify({ calls: lbCalls.length, bstate }));
  await ev(`(() => { const L = window.__lobby.LOBBY, b = L.boards[2], [cx, cz] = L.world(4, b.lz); const yaw = Math.atan2(-(b.x - cx), -(b.z - cz)); window.__place(cx, cz, yaw); window.__game.paused = true; return true; })()`);
  await shot('boards', 2500);
  await ev(`window.__game.paused = false; true`);
  await sleep(3000);
  check('boards are cached (no refetch within 60 s)', lbCalls.filter(c => c !== 'time').length <= 6 + 1, JSON.stringify(lbCalls));
  for (const bi of [1, 0]){
    const got = await ev(`(() => { const L = window.__lobby.LOBBY, S = window.__game, b = L.boards[${bi}], v = window.__lobby.view.boards[${bi}];
      const sx = b.fx + (b.fx - b.x) * 2.2, sz = b.fz + (b.fz - b.z) * 2.2, yaw = Math.atan2(-(b.fx - sx), -(b.fz - sz));
      window.__lobby.view.rearm(); window.__place(sx, sz, yaw); S.state = 'riding'; S.paused = false; S.crashT = 0; S.speed = 2.5; S.travel = yaw; S.vx = -Math.sin(yaw)*2.5; S.vz = -Math.cos(yaw)*2.5;
      let steps = 0; for (; steps < 200 && !window.__lobby.menu().open; steps++){ window.__sim(0.05, { steer: 0, pedal: 0.15, brake: 0 }); window.__lobby.tick(0.05); }
      return { want: v.cat, wantTrail: v.trail, steps, ...window.__lobby.menu(), html: document.querySelector('#menuPanel h2')?.textContent }; })()`);
    check(`riding up to the ${got.want} board opens Boards on ${got.want}`, got.open && got.page === 'boards' && got.cat === got.want && (got.want !== 'time' || got.trail === got.wantTrail), JSON.stringify(got));
    if (bi === 1) await shot('board-menu', 1500);
    await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27);
    const after = await ev(`({ open: window.__lobby.menu().open, paused: window.__game.paused })`);
    if (after.open) await ev(`document.querySelector('#menuPanel li[data-k="0"]').click()`);
  }
  // offline: cut the server, drop the cache; the boards say OFFLINE
  online = false; await ev(`window.__lobby.view.refreshAll(); true`); await ev(pump('/\\|0$/'));
  const off = await ev(`window.__lobby.view.boards.map(b => b.shownKey)`);
  check('boards show OFFLINE when the server cannot be reached', off.every(k => /\\|0$/.test(k)), JSON.stringify(off));
  await ev(`(() => { const L = window.__lobby.LOBBY, b = L.boards[3], [cx, cz] = L.world(10, b.lz); window.__place(cx, cz, Math.atan2(-(b.x - cx), -(b.z - cz))); window.__game.paused = true; return true; })()`);
  await shot('boards-offline', 2000);
  online = true; await ev(`window.__game.paused = false; window.__lobby.view.refreshAll(); true`);

  // 4. editor gate round trip
  await ev(`(() => { const G = window.__lobby.LOBBY.gate, [lx, lz] = [G.lx, G.lz + 9], [x, z] = window.__lobby.LOBBY.world(lx, lz); window.__place(x, z, G.yaw); window.__game.paused = true; return true; })()`);
  await shot('editor-gate', 2500);
  const gate = await ev(`(async () => { const G = window.__lobby.LOBBY.gate, [x, z] = window.__lobby.LOBBY.world(G.lx, G.lz + 5); window.__place(x, z, G.yaw); const S = window.__game;
    S.paused = false; S.state = 'riding'; S.crashT = 0; S.speed = 4; S.travel = G.yaw; S.vx = -Math.sin(G.yaw)*4; S.vz = -Math.cos(G.yaw)*4;
    for (let i = 0; i < 200 && !window.__editor.isOpen(); i++){ window.__sim(0.05, { steer: 0, pedal: 0.2, brake: 0 }); window.__lobby.tick(0.05); }
    const opened = window.__editor.isOpen(), fromGate = window.__lobby.fromGate(); await new Promise(r => setTimeout(r, 1200));
    if (opened) window.__editor.close(); await new Promise(r => setTimeout(r, 600));
    const E = G.exit; return { opened, fromGate, open: window.__editor.isOpen(), state: S.state, paused: S.paused, menu: window.__lobby.menu().open, atGate: Math.hypot(S.x - E.x, S.z - E.z) < 1, d: +Math.hypot(S.x - E.x, S.z - E.z).toFixed(2) }; })()`);
  check('riding through the gate opens the level editor', gate.opened && gate.fromGate, JSON.stringify(gate));
  check('closing the editor puts you back at the gate, riding', !gate.open && gate.state === 'riding' && !gate.paused && !gate.menu && gate.atGate, JSON.stringify(gate));
  const gate2 = await ev(`(() => { for (let i = 0; i < 20; i++){ window.__sim(0.05, { steer: 0, pedal: 0, brake: 0 }); window.__lobby.tick(0.05); } return window.__editor.isOpen(); })()`);
  check('the gate does not reopen the editor right away', !gate2);

  // 5. respawn and teleport
  const rs = await ev(`(() => { const L = window.__lobby.LOBBY, S = window.__game, out = {}; const ln = L.lines[1];
    const [x, z] = L.world(ln.lx, -5); window.__place(x, z, ln.start.yaw); S.run = null; out.line = window.__respawn(); out.lineOk = Math.hypot(S.x - ln.start.x, S.z - ln.start.z) < 0.6;
    const [x2, z2] = L.world(14, -8); window.__place(x2, z2, 0); out.pad = window.__respawn(); out.padOk = Math.hypot(S.x - L.spawn.x, S.z - L.spawn.z) < 0.6; return out; })()`);
  check('respawn on a warm-up line goes to the top of that line', rs.line === 'lobby' && rs.lineOk, JSON.stringify(rs));
  check('respawn elsewhere in the lobby goes to the spawn pad', rs.pad === 'lobby' && rs.padOk, JSON.stringify(rs));
  const tp = await ev(`(() => { const sp = window.__world.spots; return { last: sp[sp.length - 1].name, idx: window.__lobby.spot, n: sp.length }; })()`);
  check('the Main Lobby is a teleport spot', tp.last === 'Main Lobby' && tp.idx === tp.n - 1, JSON.stringify(tp));
  await ev(`window.__teleport(1); window.__game.paused = false; true`); await sleep(400);
  await key('y', 'KeyY', 89);
  check('the lobby key (Y) takes you back to the lobby', await ev(atSpawn));
  await ev(`window.__teleport(2); true`); await sleep(300);
  await key('Escape', 'Escape', 27);
  const pm = await ev(`[...document.querySelectorAll('#menuPanel li .mLabel')].map(e => e.textContent)`);
  const bi = pm.indexOf('Back to lobby');
  check('the pause menu has "Back to lobby"', bi > 0, pm.join(' | '));
  if (bi > 0){ await ev(`document.querySelector('#menuPanel li[data-k="${bi}"]').click()`); await sleep(400); }
  const back = await ev(`({ spawn: ${atSpawn}, paused: window.__game.paused, menu: window.__lobby.menu().open })`);
  check('"Back to lobby" returns you to the spawn pad and resumes', back.spawn && !back.paused && !back.menu, JSON.stringify(back));
  await ev(`(() => { const S = window.__game; const p = window.__world.spots[window.__lobby.spot]; window.__teleport(5); window.__teleport(window.__lobby.spot); return true; })()`);
  check('teleporting to the Main Lobby spot lands on the spawn pad', await ev(atSpawn));
  check('no page errors', errors.length === 0, errors.join(' | '));
  ws.close();
} catch (e) { check('test ran', false, String(e && e.stack || e).slice(0, 600)); }
finally { chrome.kill(); server.kill(); }
console.log(`lobby-check [${which}]: ${passed.length} passed, ${fail.length} failed`);
process.exit(fail.length ? 1 : 0);
