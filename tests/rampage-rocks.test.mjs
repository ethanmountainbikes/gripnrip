// Rampage rocks: small rocks stay rideable, big boulders stay solid and off the riding line.
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: k => k === 'trailDescent.world' ? '"rampage"' : null, setItem(){}, removeItem(){} };
const W = await import('../world.js');
const { BOULDERS, trails, trailDist, rockContact } = W;

assert.ok(BOULDERS.length > 20, 'Rampage still has rocks');
const big = BOULDERS.filter(b => b.big);
const small = BOULDERS.filter(b => !b.big);
assert.ok(big.length >= 6, 'big boulders remain');
assert.ok(small.length >= 20, 'small rocks remain');
assert.ok(small.every(b => b.h <= 0.48 && !b.big), 'small rocks stay low');

let bigOnLine = 0, smallOnLine = 0;
for (const b of big){
  if (trailDist(b.x, b.z) < b.r * 0.95 + 1.7) bigOnLine++;
}
for (const b of small){
  if (trailDist(b.x, b.z) < 1.6) smallOnLine++;
}
assert.equal(bigOnLine, 0, 'big boulders stay off the riding line');
assert.ok(smallOnLine > 8, 'small rocks still sit on the tread');

// A point on the trail centre beside a crash garden is not inside a big rock.
const bone = trails.find(t => t.name === 'BONE CRUSHER');
let hits = 0;
for (let i = 8; i < bone.pts.length - 8; i += 3){
  const [x, z] = bone.pts[i];
  for (const b of big) if (rockContact(b, x, z)) hits++;
}
assert.equal(hits, 0, 'centreline never enters a big boulder');
console.log('rampage-rocks.test ok', { big: big.length, small: small.length, smallOnLine });
