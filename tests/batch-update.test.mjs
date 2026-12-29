// Node checks for biomes, editor pad, and speed-matched landing length.
import assert from 'node:assert/strict';
import { trails, biomeAt, treesInCell, loadEditorLevel, clearEditorLevel, terrainH, featH, EDITOR_ORIGIN, liftLayoutProblems, features, HALF } from '../world.js';

assert.equal(HALF, 1780);
assert.equal(biomeAt(-1360, 1420), 'meadow');
assert.equal(biomeAt(-1180, -1580), 'pine');
assert.equal(biomeAt(1360, 1500), 'desert');
assert.equal(biomeAt(0, 0), 'alpine');

for (const name of ['Meadow Loop', 'Pine Needle', 'Canyon Run']){
  const tr = trails.find(t => t.name === name);
  assert.ok(tr, name);
  assert.ok(tr.h[0] > tr.h[tr.h.length - 1] + 8, name + ' descends');
}

const meadow = treesInCell(-15, 12);
const pine = treesInCell(-15, -14);
const desert = treesInCell(15, 12);
assert.ok(meadow.some(t => t.kind === 'broad'), 'meadow trees');
assert.ok(pine.some(t => t.kind === 'pine'), 'pine trees');
assert.ok(desert.some(t => t.kind === 'scrub'), 'desert scrub');

assert.ok(terrainH(EDITOR_ORIGIN.x, EDITOR_ORIGIN.z) > 200, 'editor origin is mountain when editor is closed');
loadEditorLevel({ trails: [], objects: [{ kind: 'jump', x: 10, z: 0, yaw: 0, size: 1.2 }], sculpt: [[2, 0, 1.4]] });
assert.ok(Math.abs(terrainH(EDITOR_ORIGIN.x, EDITOR_ORIGIN.z) - 36) < 0.2, 'editor pad is a flat clearing');
assert.ok(featH(EDITOR_ORIGIN.x + 10, EDITOR_ORIGIN.z - 6) > 1.0, 'placed jump is a rideable lip');
assert.ok(terrainH(EDITOR_ORIGIN.x + 8, EDITOR_ORIGIN.z) > 37, 'sculpt raises the pad');
clearEditorLevel();

const landed = features.filter(f => f.landed);
assert.ok(landed.length > 20, 'landings were shaped');
assert.equal(liftLayoutProblems().length, 6);
console.log('batch-update.test ok', { landed: landed.length, meadow: meadow.length, pine: pine.length, desert: desert.length });
