// Most trails are new berm-flow lines: length or heading changed, and they still descend.
import assert from 'node:assert/strict';

const OLD = {
  mountain: { 'Summit DH': 942, 'Flow Line': 1444, 'Freeride Ridge': 862, 'North Face': 746, 'Forest Singletrack': 962, 'Rock Garden': 478, 'Drop Zone': 646, 'Meadow Flow': 394, 'Pump Line': 394, 'Hilltop Jumps': 450, 'Boreal Enduro': 650, 'Ridgeback Flow': 266, 'Eastern Traverse': 606, 'Meadow Loop': 456, 'Pine Needle': 460, 'Canyon Run': 514 },
  rampage: { 'Zink Chute': 774, 'Goblin Ridge': 858, 'Canyon Gap Line': 862, 'Stratos Drop': 878, 'Formation Ridge': 922 },
};

for (const world of ['mountain', 'rampage']){
  globalThis.localStorage = { getItem: k => k === 'trailDescent.world' ? JSON.stringify(world) : null, setItem(){}, removeItem(){} };
  const W = await import('../world.js?reshape=' + world);
  let changed = 0, total = 0;
  for (const [name, len] of Object.entries(OLD[world])){
    const tr = W.trails.find(t => t.name === name);
    assert.ok(tr, name);
    assert.ok(tr.h[0] > tr.h[tr.h.length - 1] + 4, name + ' still descends');
    total++;
    if (Math.abs(tr.len - len) >= 8) changed++;
  }
  assert.ok(changed >= Math.ceil(total * 0.55), world + ' reshaped ' + changed + '/' + total);
  const berms = W.features.filter(f => f.kind === 'berm' && f.trail >= 0);
  assert.ok(berms.length >= (world === 'mountain' ? 20 : 6), world + ' berms ' + berms.length);
  console.log(world, { changed, total, berms: berms.length });
}
