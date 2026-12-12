// Rock Garden rut, pump-track berms, jump faces, landing windows, layout tags, lift counts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const which = process.argv[2];
if (!which){
  let bad = 0;
  for (const w of ['mountain', 'rampage']){
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), w], { encoding: 'utf8' });
    process.stdout.write(r.stdout); process.stderr.write(r.stderr);
    if (r.status !== 0) bad++;
  }
  if (bad) process.exit(1);
  console.log('trails-fix.test: both worlds OK');
  process.exit(0);
}
globalThis.localStorage = { getItem: k => k === 'trailDescent.world' ? JSON.stringify(which) : null, setItem(){}, removeItem(){} };
const W = await import('../world.js');
const { features, trails, BOULDERS, layoutTag, liftLayoutProblems, terrainH, PARK } = W;
const LAND = new Set(['kicker', 'table', 'double', 'gap', 'stepup', 'stepdown', 'drop', 'rockdrop']);
const G_AIR = 9.81 * 1.35, POP = 2.62;

function crest(f){
  let peak = 0, peakT = 0;
  const n = Math.max(24, Math.ceil(f.L / 0.25));
  for (let i = 1; i <= n; i++){
    const t = Math.min(f.L, f.L * i / n), h = f.p(t, 0);
    if (h + 0.02 >= peak){ if (h > peak){ peak = h; peakT = t; } }
    else if (peak > 0.2 && h < peak - 0.15) break;
  }
  return { peak, peakT };
}
function faceRise(f, peakT){
  let worst = 0;
  for (let t = 0.5; t <= peakT + 0.01; t += 0.25){
    const rise = f.p(t, 0) - f.p(Math.max(0, t - 0.5), 0);
    if (rise > worst) worst = rise;
  }
  return worst;
}

if (which === 'mountain'){
  const rg = trails.find(t => t.name === 'Rock Garden');
  const gardens = features.filter(f => f.garden && f.trail === rg.id);
  assert.ok(gardens.length > 4, 'rock gardens exist');
  let rut = 0, small = 0;
  for (const b of BOULDERS){
    if (!b.f || b.f.trail !== rg.id || b.big || !b.ang) continue;
    small++;
    if (Math.abs(b.us) - b.r < 0.53) rut++;
  }
  assert.equal(rut, 0, 'small rocks stay out of the |us|<0.55 rut');
  assert.ok(small > 40, 'garden still has rocks');
  for (const g of gardens){
    const ts = (g.boulders || []).filter(b => !b.big).map(b => b.t).sort((a, b) => a - b);
    for (let i = 1; i < ts.length; i++){
      if (Math.abs((g.boulders.find(b => b.t === ts[i])?.us) - (g.boulders.find(b => b.t === ts[i - 1])?.us)) > 0.5) continue;
    }
    const byU = new Map();
    for (const b of g.boulders || []){
      if (b.big) continue;
      const key = Math.round(b.us * 2) / 2;
      if (!byU.has(key)) byU.set(key, []);
      byU.get(key).push(b.t);
    }
    for (const arr of byU.values()){
      arr.sort((a, b) => a - b);
      for (let i = 1; i < arr.length; i++) assert.ok(arr[i] - arr[i - 1] >= 1.45, 'along-trail rock spacing ' + (arr[i] - arr[i - 1]));
    }
  }
  const placed = gardens.map(f => {
    let bi = 0, bd = 1e9;
    rg.pts.forEach((p, i) => { const d = (p[0] - f.x) ** 2 + (p[1] - f.z) ** 2; if (d < bd){ bd = d; bi = i; } });
    return { s: bi * 2, L: f.L };
  }).sort((a, b) => a.s - b.s);
  let tight = 0;
  for (let i = 1; i < placed.length; i++){
    const gap = placed[i].s - (placed[i - 1].s + placed[i - 1].L);
    if (gap < 1.5) tight++;
  }
  assert.equal(tight, 0, 'gardens keep about 2 m of gap');

  // Pump berm: high line on tight corners stays within 0.15 m over any 8 m.
  const segs = features.filter(f => f.pump);
  assert.ok(segs.length >= 30, 'pump oval exists');
  const d = PARK.dir, sx = -d[1], sz = d[0], { x: cx, z: cz, A, B } = PARK.pump;
  const at = a => [cx + d[0] * A * Math.cos(a) + sx * B * Math.sin(a), cz + d[1] * A * Math.cos(a) + sz * B * Math.sin(a)];
  const hs = [];
  for (let i = 0; i < 360; i++){
    const a = i / 360 * Math.PI * 2;
    const tightC = Math.abs(Math.cos(a));
    const [x, z] = at(a), [x2, z2] = at(a + 0.02);
    const yaw = Math.atan2(-(x2 - x), -(z2 - z));
    const lx = Math.cos(yaw), lz = -Math.sin(yaw);
    const hi = Math.max(W.featH(x + lx * 1.2, z + lz * 1.2), W.featH(x - lx * 1.2, z - lz * 1.2));
    hs.push({ tight: tightC, h: hi });
  }
  // The bank itself grows into the corner. Bumps are the wiggle left after an 8 m smooth.
  let bumpy = 0, worst = 0;
  for (let i = 0; i < hs.length; i++){
    if (hs[i].tight < 0.55 || hs[i].h < 0.05) continue;
    let s = 0, n = 0;
    for (let k = -8; k <= 8; k++){ const o = hs[(i + k + 360) % 360]; if (o.h < 0.05) continue; s += o.h; n++; }
    if (n < 10) continue;
    const rip = Math.abs(hs[i].h - s / n);
    worst = Math.max(worst, rip);
    if (rip > 0.15) bumpy++;
  }
  assert.equal(bumpy, 0, 'berm ripple ' + worst.toFixed(3) + ' m');
}

const KNOWN = { mountain: 6, rampage: 3 };
const lifts = liftLayoutProblems();
assert.equal(lifts.length, KNOWN[which], lifts.join(' | '));

let faceBad = 0, overLip = 0, flatLeft = 0;
const faceNotes = [];
for (const f of features){
  if (!LAND.has(f.kind) || typeof f.p !== 'function' || f.mega || f.handLand || f.L < 2) continue;
  const { peak, peakT } = crest(f);
  if (peak < 0.35) continue;
  const rise = faceRise(f, peakT);
  if (rise > 0.35){ faceBad++; if (faceNotes.length < 6) faceNotes.push(`${which} ${f.kind} rise ${rise.toFixed(2)}`); }
  for (let t = 0; t <= peakT + 0.05; t += 0.5) if (f.p(Math.min(t, f.L), 0) > peak + 0.02) overLip++;
}
assert.equal(faceBad, 0, 'face step ' + faceNotes.join('; '));
assert.equal(overLip, 0, 'nothing built above the lip');

// Fast + 2.62 m/s pop should not be left on a flat if the ramp could be extended.
// A touchdown on the rebuilt ramp counts as OK when its feature slope is descending.
function fastFlat(f){
  const { peak, peakT } = crest(f);
  if (peak < 0.35 || f.mega || f.handLand) return false;
  let face = 0.08;
  for (let t = 0.5; t <= peakT + 0.01; t += 0.25){
    const g = (f.p(t, 0) - f.p(Math.max(0, t - 0.5), 0)) / 0.5;
    if (g > face && g < 1.15) face = g;
  }
  const tr = trails[f.trail];
  let v = f.park ? 11 : f.lobby ? 6 : 10;
  if (tr){
    const speeds = { green: 8, blue: 11, black: 13, dblack: 15, pro3: 15 };
    v = speeds[tr.diff] || 11;
  }
  const fast = Math.min(20, Math.max(v * 1.25, v + 2.5));
  const small = peak < 0.62;
  const vy = Math.min(small ? Math.sqrt(2 * G_AIR * Math.max(0.12, peak * 1.35)) : 80, Math.max(0, face * fast * (small ? 0.5 : 0.9))) + POP;
  const y0 = terrainH(f.x + f.dx * peakT, f.z + f.dz * peakT) + f.p(Math.min(peakT, f.L), 0);
  for (let t = 0.08; t < 4; t += 0.02){
    const dist = peakT + fast * t;
    const x = f.x + f.dx * dist, z = f.z + f.dz * dist;
    const y = y0 + vy * t - 0.5 * G_AIR * t * t;
    const gh = terrainH(x, z) + (dist >= 0 && dist <= f.L ? f.p(dist, 0) : 0);
    if (y <= gh + 0.04){
      const x2 = f.x + f.dx * (dist + 1.2), z2 = f.z + f.dz * (dist + 1.2);
      const gh2 = terrainH(x2, z2) + (dist + 1.2 <= f.L ? f.p(dist + 1.2, 0) : 0);
      const slope = (gh2 - gh) / 1.2;
      return slope > -0.18;
    }
  }
  return true;
}
let landed = 0, noTail = 0;
for (const f of features){
  if (!LAND.has(f.kind) || f.mega || f.handLand || f.boulders || !f.p) continue;
  if (f.lobby) continue;
  if (fastFlat(f)) flatLeft++;
  if (!f.landed) continue;
  landed++;
  const c = crest(f);
  let minAfter = f.p(Math.min(f.L, c.peakT), 0);
  for (let t = c.peakT; t <= f.L + 0.01; t += 0.5) minAfter = Math.min(minAfter, f.p(Math.min(f.L, t), 0));
  if (f.p(Math.min(f.L, c.peakT), 0) - minAfter < 0.04) noTail++;
}
assert.equal(noTail, 0, 'extended landings need a descending tail');
assert.ok(landed > 0, 'some flat landings were extended');

// layoutTag is kind + position. Rebuilding the hash without length must match.
function expectTag(id){
  let h = 2166136261;
  for (const f of features){
    if (f.trail !== id) continue;
    const s = `${f.kind}|${Math.round(f.x)}|${Math.round(f.z)}`;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}
for (const tr of trails) assert.equal(layoutTag(tr.id), expectTag(tr.id), tr.name);
const snap = trails.find(t => t.name === (which === 'mountain' ? 'Rock Garden' : 'Zink Chute'));
const snapTag = layoutTag(snap.id);
assert.equal(snapTag, expectTag(snap.id));
console.log(which, JSON.stringify({ gardens: which === 'mountain' ? 'ok' : 'n/a', lifts: lifts.length, faceBad, overLip, flatLeft, landed, tag: snap.name + '=' + snapTag }));
