// Layout-split boards: unchanged trails keep old plain-board times; changed trails open a fresh board.
// New-client submits still pass checkpoint validation on both kinds of trail.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

register('data:text/javascript,' + encodeURIComponent(`import { readFileSync } from 'node:fs';
export async function load(url, ctx, next){ if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(new URL(url), 'utf8') + ';' }; return next(url, ctx); }`));
const { Store, boardTrail, trailLayoutChanged } = await import('../server/src/store.js');
const TRAILS = JSON.parse(readFileSync(new URL('../server/src/trails.json', import.meta.url), 'utf8'));

const db = new DatabaseSync(':memory:');
const sql = { exec(q, ...p) { const st = db.prepare(q); const rows = /^\s*(SELECT|WITH)/i.test(q) ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows }; } };
const store = new Store({ storage: { sql } }, { PEPPER: 'test', ADMIN: 'reviewer-secret' });
let ipN = 0;
const call = async (path, body) => {
  const r = await store.fetch(new Request('https://x' + path, { method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': '10.0.1.' + (ipN++ % 250) } }));
  return { status: r.status, ...(await r.json()) };
};
const SAVE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const saveCode = () => { let c = ''; while (c.length < 16) c += SAVE_ALPHA[Math.floor(Math.random() * SAVE_ALPHA.length)]; return c; };

const unchanged = [];
const changed = [];
for (const world of ['mountain', 'rampage']) {
  TRAILS[world].forEach((tr, i) => {
    assert.equal(tr.unchanged, tr.layout === tr.prevLayout, tr.name + ' unchanged flag');
    (tr.unchanged ? unchanged : changed).push({ world, i, ...tr });
  });
}
assert.deepEqual(unchanged.map(t => t.name).sort(), ['MEGA SEND', 'Rock Garden']);
assert.ok(changed.length >= 20, 'most trails changed');

assert.equal(boardTrail('mountain', 5, '194bl3'), 5, 'Rock Garden stays on the plain board');
assert.equal(boardTrail('mountain', 9, 'htdztw'), 9, 'MEGA SEND stays on the plain board');
assert.equal(trailLayoutChanged('mountain', 0), true);
assert.notEqual(boardTrail('mountain', 0, TRAILS.mountain[0].layout), 0, 'Summit DH opens a split board');

const code = saveCode();
assert.equal((await call('/save/put', { code, data: { name: [1, 2], earned: 10 } })).ok, true);

// Old stored times sit on the plain trail index, as the live worker wrote them.
const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('test:' + code)))].map(x => x.toString(16).padStart(2, '0')).join('');
const putOld = (w, t, ms) => db.prepare('INSERT INTO stats (c, w, t, h, na, nb, v, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('time', w, t, h, 1, 2, ms, Date.now());
putOld(0, 5, 20450);   // Rock Garden 20.450 s
putOld(0, 9, 39025);   // MEGA SEND 39.025 s
putOld(0, 0, 46692);   // Summit DH 46.692 s

const rock = await call('/lb/get', { cat: 'time', world: 0, trail: 5, layout: '194bl3', code });
assert.equal(rock.ok, true);
assert.equal(rock.total, 1, 'Rock Garden still shows the old time');
assert.equal(rock.top[0].v, 20.45);

const mega = await call('/lb/get', { cat: 'time', world: 0, trail: 9, layout: 'htdztw', code });
assert.equal(mega.total, 1, 'MEGA SEND still shows the old time');
assert.equal(mega.top[0].v, 39.025);

const summit = await call('/lb/get', { cat: 'time', world: 0, trail: 0, layout: TRAILS.mountain[0].layout, code });
assert.equal(summit.total, 0, 'changed trail shows a fresh board');
const summitOld = await call('/lb/get', { cat: 'time', world: 0, trail: 0, code });
assert.equal(summitOld.total, 1, 'old Summit DH time is still stored on the plain board');

function slowRun(tr) {
  const marks = [18, ...tr.cps, tr.len - 8];
  const cps = [];
  let t = 0;
  for (let i = 1; i < marks.length - 1; i++) { t += Math.max(8, (marks[i] - marks[i - 1]) / 12); cps.push(+t.toFixed(3)); }
  t += Math.max(8, (marks[marks.length - 1] - marks[marks.length - 2]) / 12);
  return { time: +t.toFixed(3), cps };
}

const rockRun = slowRun(TRAILS.mountain[5]);
const rockSub = await call('/lb/submit', { code, world: 0, trail: 5, name: 'Rock Garden', layout: '194bl3', ...rockRun });
assert.equal(rockSub.ok, true, JSON.stringify(rockSub));
const rockAfter = await call('/lb/get', { cat: 'time', world: 0, trail: 5, layout: '194bl3', code });
assert.ok(rockAfter.top.some(e => e.v === 20.45), 'old Rock Garden time remains after a new submit');

const summitRun = slowRun(TRAILS.mountain[0]);
const summitSub = await call('/lb/submit', { code, world: 0, trail: 0, name: 'Summit DH', layout: TRAILS.mountain[0].layout, ...summitRun });
assert.equal(summitSub.ok, true, JSON.stringify(summitSub));
const summitFresh = await call('/lb/get', { cat: 'time', world: 0, trail: 0, layout: TRAILS.mountain[0].layout, code });
assert.equal(summitFresh.total, 1, 'new Summit DH time lands on the fresh board');
assert.equal(summitFresh.top[0].v, summitRun.time);
const summitPlain = await call('/lb/get', { cat: 'time', world: 0, trail: 0, code });
assert.equal(summitPlain.top[0].v, 46.692, 'old Summit DH time stays on the plain board');

console.log('lb-layout.test ok', { unchanged: unchanged.map(t => t.name), changed: changed.length });
