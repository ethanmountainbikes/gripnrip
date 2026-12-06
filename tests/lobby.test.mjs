// Main lobby layout, both worlds: the plaza is flat and clear of every trail, jump, path, lift, the shop and the park;
// its warm-up jumps are small with safe landings; the lobby path joins the valley plaza without new path or lift problems.
// Run with no argument to check both worlds (each world loads in its own process, since world.js picks the world at import).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const which = process.argv[2];
if (!which){
  let bad = 0;
  for (const w of ['mountain', 'rampage']){ const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), w], { encoding: 'utf8' });
    process.stdout.write(r.stdout); process.stderr.write(r.stderr); if (r.status !== 0) bad++; }
  if (bad) process.exit(1); else { console.log('lobby.test: both worlds OK'); process.exit(0); }
}
globalThis.localStorage = { getItem: k => k === 'trailDescent.world' ? JSON.stringify(which) : null };
const W = await import('../world.js');
const { LOBBY, inLobby, features, trails, connectors, LIFTS, SHOP, PARK, spots, terrainH, featH, trailDist, liftLineDist, treesInCell, TCELL } = W;
const fail = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} [${which}] ${name}${info ? ' — ' + info : ''}`); if (!ok) fail.push(name); };

// 1. path and lift layout: nothing new. These pre-existing problems were already reported at d621789 (not near the lobby).
const KNOWN_LIFT = {
  mountain: ['West Ridge Lift bottom station 2.6 m from a path', 'West Ridge Lift tower at 20 m is 11.8 m from a trail/jump/path', 'West Ridge Lift tower at 125 m is 4.4 m from a trail/jump/path',
    'East Hills Lift tower at 140 m is 13.6 m from a trail/jump/path', 'connector 15 passes 6.8 m from the park/a jump at (900,-750)', 'connector 16 passes 12.9 m from the park/a jump at (1098,-323)'],
  rampage: ['Summit Shuttle tower at 20 m is 11.9 m from a trail/jump/path', 'Summit Shuttle tower at 158 m is 2.5 m from a trail/jump/path', 'Summit Shuttle tower at 275 m is 6.6 m from a trail/jump/path'],
};
const pt = W.pathTrailProblems(), lp = W.liftLayoutProblems(), extra = lp.filter(p => !KNOWN_LIFT[which].includes(p));
check('pathTrailProblems() is empty', pt.length === 0, pt.join(' | '));
check('liftLayoutProblems() has nothing new (only the known pre-lobby list)', extra.length === 0, extra.join(' | '));
check('liftLayoutProblems() count unchanged', lp.length === KNOWN_LIFT[which].length, `${lp.length} vs ${KNOWN_LIFT[which].length}`);

// 2. the plaza footprint (+12 m) is flat and clear of trails, other features, other paths, lifts, the shop and the park
const own = features.filter(f => f.lobby), others = features.filter(f => !f.lobby);
const lobbyPath = connectors.find(c => !c.explore && Math.hypot(c.pts[0][0] - LOBBY.entrance[0], c.pts[0][1] - LOBBY.entrance[1]) < 3);
check('lobby connector path exists from the entrance', !!lobbyPath);
const valley = which === 'rampage' ? [0, 385] : [-150, 380];
if (lobbyPath){ const e = lobbyPath.pts[lobbyPath.pts.length - 1]; check('lobby path ends at the valley plaza', Math.hypot(e[0] - valley[0], e[1] - valley[1]) < 3, e.map(v => v.toFixed(0)).join(',')); }
let minTrail = 1e9, minFeat = 1e9, minPath = 1e9, minLift = 1e9, flatErr = 0; const h0 = terrainH(LOBBY.x, LOBBY.z);
const fClear = (x, z) => { let m = 1e9; for (const f of others){ const rx = x - f.x, rz = z - f.z, t = Math.max(0, Math.min(f.L, rx*f.dx + rz*f.dz)), u = Math.max(0, Math.abs(rx*f.dz - rz*f.dx) - f.hw); m = Math.min(m, Math.hypot(rx*f.dx + rz*f.dz - t, u)); } return m; };
for (let lx = -LOBBY.half - 12; lx <= LOBBY.half + 12; lx += 3) for (let lz = -LOBBY.half - 12; lz <= LOBBY.half + 12; lz += 3){
  const [x, z] = LOBBY.world(lx, lz);
  minTrail = Math.min(minTrail, trailDist(x, z)); minFeat = Math.min(minFeat, fClear(x, z)); minLift = Math.min(minLift, liftLineDist(x, z), ...LIFTS.flatMap(L => [Math.hypot(x - L.bx, z - L.bz), Math.hypot(x - L.tx, z - L.tz)]));
  for (const c of connectors){ if (c === lobbyPath) continue; for (let i = 0; i < c.pts.length; i += 2) minPath = Math.min(minPath, Math.hypot(x - c.pts[i][0], z - c.pts[i][1])); }
  if (Math.abs(lx) <= LOBBY.half && Math.abs(lz) <= LOBBY.half) flatErr = Math.max(flatErr, Math.abs(terrainH(x, z) - h0)); }
check('plaza is >= 20 m from every trail', minTrail >= 20, minTrail.toFixed(1) + ' m');
check('plaza is >= 20 m from every other jump/feature', minFeat >= 20, minFeat.toFixed(1) + ' m');
check('plaza is >= 10 m from every other path', minPath >= 10, minPath.toFixed(1) + ' m');
check('plaza is >= 25 m from every lift station and lift line', minLift >= 25, minLift.toFixed(1) + ' m');
check('plaza is dead flat (concrete)', flatErr < 0.01, flatErr.toFixed(3) + ' m');
const dShop = Math.hypot(SHOP.x - LOBBY.x, SHOP.z - LOBBY.z) - LOBBY.half * 1.42; check('plaza is clear of the bike shop yard', dShop > 30, dShop.toFixed(0) + ' m');
if (which === 'mountain'){ const dPark = Math.hypot(PARK.x - LOBBY.x, PARK.z - LOBBY.z) - PARK.r - LOBBY.half * 1.42; check('plaza is clear of the dirt jump park', dPark > 30, dPark.toFixed(0) + ' m'); }
// the lobby path stays off the lobby jumps (>= 15 m, like every connector)
if (lobbyPath){ let m = 1e9; for (const p of lobbyPath.pts) for (const f of own.filter(f => f.lobbyLine && f.kind === 'table')){ const rx = p[0] - f.x, rz = p[1] - f.z, t = Math.max(0, Math.min(f.L, rx*f.dx + rz*f.dz)); m = Math.min(m, Math.hypot(rx*f.dx + rz*f.dz - t, Math.max(0, Math.abs(rx*f.dz - rz*f.dx) - f.hw))); }
  check('lobby path is >= 15 m from the lobby jumps', m >= 15, m.toFixed(1) + ' m'); }

// 3. warm-up jumps: 2 beginner lines + 1 small pro line; everything small; every jump has a deck or a fitted landing
const peak = f => { let m = 0; for (let i = 0; i <= 80; i++) m = Math.max(m, f.p(f.L * i / 80, 0)); return m; };
check('3 warm-up lines (2 green, 1 pro)', LOBBY.lines.length === 3 && LOBBY.lines.filter(l => l.diff === 'green').length === 2, LOBBY.lines.map(l => l.name + ':' + l.diff).join(', '));
for (const ln of LOBBY.lines){ const fs = own.filter(f => f.lobbyLine === ln.name), top = Math.max(...fs.map(peak)), lim = ln.diff === 'green' ? 0.7 : 1.25;
  check(`${ln.name}: ${fs.length} features, tallest ${top.toFixed(2)} m <= ${lim} m`, fs.length >= 3 && top <= lim);
  for (const f of fs.filter(f => f.kind === 'table')){   // a crisp lip, a small step onto a flat deck to case onto, then a smooth landing no steeper than ~22 degrees
    const pk = peak(f); let lip = 0; while (lip < f.L && f.p(lip, 0) < pk - 0.001) lip += 0.05;
    let t = lip; while (t < f.L && f.p(t, 0) >= pk - 0.001) t += 0.05;
    const d0 = t + 0.1, dh = f.p(d0, 0); let end = d0; while (end < f.L && Math.abs(f.p(end + 0.05, 0) - dh) < 0.01) end += 0.05;
    let steep = 0; for (let u = end + 0.2; u <= f.L; u += 0.1) steep = Math.max(steep, (f.p(u - 0.2, 0) - f.p(u, 0)) / 0.2);
    const deck = end - d0;
    check(`${ln.name} table at ${f.x.toFixed(0)},${f.z.toFixed(0)} has a flat deck and a gentle landing`, deck >= 2.4 && pk - dh <= 0.35 && steep <= 0.42 && !f.landed, `lip ${pk.toFixed(2)} m, deck ${deck.toFixed(1)} m long at ${dh.toFixed(2)} m, steepest landing grade ${steep.toFixed(2)}`); }
  const [lx0] = LOBBY.local(ln.start.x, ln.start.z); check(`${ln.name} start is on its line and inside the plaza`, Math.abs(lx0 - ln.lx) < 0.5 && inLobby(ln.start.x, ln.start.z) && featH(ln.start.x, ln.start.z) < 0.05); }
check('every lobby feature stays inside the plaza', own.every(f => inLobby(f.x, f.z) && inLobby(f.x + f.dx*f.L, f.z + f.dz*f.L)));
check('banks and ledges are never launch lips', own.filter(f => f.bank || f.ledge).every(f => f.cut && f.kind === 'roller') && own.filter(f => f.bank).every(f => peak(f) <= 1.01));
check('lobby jumps do not touch leaderboard layout tags (no park/trail flags)', own.every(f => f.trail === -1 && !f.park && !f.groom));

// 4. spawn, boards, gate: on clean flat concrete, inside the plaza; the lobby is a teleport spot; no trees in or around it
const flatAt = (x, z) => inLobby(x, z) && featH(x, z) < 0.01;
check('spawn pad is clear', flatAt(LOBBY.spawn.x, LOBBY.spawn.z));
check('the Main Lobby is a teleport spot (last, after the Bike Shop)', spots[spots.length - 1].lobby === true && Math.hypot(spots[spots.length - 1].x - LOBBY.spawn.x, spots[spots.length - 1].z - LOBBY.spawn.z) < 0.01);
check('6 leaderboard boards, each ride-up spot clear', LOBBY.boards.length === 6 && LOBBY.boards.every(b => flatAt(b.fx, b.fz) && flatAt(b.x, b.z)));
check('editor gate and its exit are clear', flatAt(LOBBY.gate.x, LOBBY.gate.z) && flatAt(LOBBY.gate.exit.x, LOBBY.gate.exit.z));
{ let trees = 0; const ci0 = Math.floor((LOBBY.x - 80)/TCELL), ci1 = Math.floor((LOBBY.x + 80)/TCELL), cj0 = Math.floor((LOBBY.z - 80)/TCELL), cj1 = Math.floor((LOBBY.z + 80)/TCELL);
  for (let i = ci0; i <= ci1; i++) for (let j = cj0; j <= cj1; j++) for (const t of treesInCell(i, j)) if (inLobby(t.x, t.z, 8)) trees++;
  check('no trees on or right around the plaza', trees === 0, trees + ' trees'); }
check('trail and park layout tags unchanged', W.parkLayoutTag() === (which === 'rampage' ? 'ztntfp' : '1jtqsh'), W.parkLayoutTag());
if (fail.length){ console.log(`lobby.test [${which}]: ${fail.length} FAILED`); process.exit(1); } else console.log(`lobby.test [${which}]: all passed`);
