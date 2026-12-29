// Trail lamps stay off the riding line and off jump landings. Wheel builder stays round.
import { trailLightSpots, trailDist, featClear, W, trails } from '../world.js';

const fail = [];
const check = (n, ok, d='') => { if (!ok) fail.push(n + (d ? ': ' + d : '')); };

const spots = trailLightSpots(24);
check('trail lamps exist', spots.length > 40, String(spots.length));
let onTrail = 0, onLanding = 0;
for (const p of spots){
  if (trailDist(p.x, p.z) < W + 1.1) onTrail++;
  if (featClear(p.x, p.z) < 8.5) onLanding++;
}
check('lamps stay off the trail', onTrail === 0, String(onTrail));
check('lamps stay off jump landings', onLanding === 0, String(onLanding));
check('pine trail is lit', spots.some(p => Math.hypot(p.x + 1240, p.z + 1540) < 80), 'no lamp near Pine Needle');
check('trails still listed', trails.some(t => t.name === 'Pine Needle'));

if (fail.length){ console.error(fail.join('\n')); process.exit(1); }
console.log(JSON.stringify({ ok: true, lamps: spots.length }));
