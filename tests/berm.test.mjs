// Bike-park berms: smooth entry, banked tread, taller outer wall, clean exit.
import assert from 'node:assert/strict';

const W = await import('../world.js');
const berms = W.features.filter(f => f.kind === 'berm' && f.trail >= 0);
assert.ok(berms.length >= 8, 'named trails have berms, got ' + berms.length);

let shaped = 0;
for (const f of berms){
  const mid = f.L * 0.5, entry = 0.6, exit = f.L - 0.6;
  const hMidOut = f.p(mid, f.hw * 0.85 * Math.sign(f.p(mid, f.hw * 0.4) >= f.p(mid, -f.hw * 0.4) ? 1 : -1) || 1);
  // Sample both sides; the high side is the wall.
  const left = f.p(mid, -f.hw * 0.8), right = f.p(mid, f.hw * 0.8);
  const wall = Math.max(left, right), inside = Math.min(left, right);
  const centre = f.p(mid, 0);
  const hEntry = Math.max(f.p(entry, f.hw * 0.8), f.p(entry, -f.hw * 0.8));
  const hExit = Math.max(f.p(exit, f.hw * 0.8), f.p(exit, -f.hw * 0.8));
  if (wall > 1.4 && wall > inside + 0.7 && centre < wall * 0.55 && hEntry < wall * 0.45 && hExit < wall * 0.45) shaped++;
  assert.ok(hMidOut >= 0);
}
assert.ok(shaped >= Math.min(6, berms.length), 'berms have entry, bank and exit, shaped=' + shaped + '/' + berms.length);

const flow = W.trails.find(t => t.name === 'Flow Line');
const flowBerms = berms.filter(f => f.trail === flow.id);
assert.ok(flowBerms.length >= 1, 'Flow Line has a berm');
  assert.ok(flowBerms.some(f => Math.max(f.p(f.L * 0.5, f.hw * 0.95), f.p(f.L * 0.5, -f.hw * 0.95)) >= 2.0), 'Flow berms are big');
console.log('berm.test ok', { berms: berms.length, shaped, flow: flowBerms.length });
