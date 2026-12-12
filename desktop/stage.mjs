// Copy the game next to the shell for electron-builder. The packaged app reads
// this tree from resources/game. music, the worker, tests, and tools stay out.
import { cp, rm, mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dest = path.join(here, 'staged');
const SKIP = new Set(['music', 'server', 'tests', 'tools', 'desktop', 'node_modules']);

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });

for (const name of await readdir(root)) {
  if (name.startsWith('.') || SKIP.has(name)) continue;
  await cp(path.join(root, name), path.join(dest, name), { recursive: true, dereference: true });
}

const forbidden = ['music', 'server', 'tests', 'tools', 'node_modules'];
async function walk(dir) {
  for (const name of await readdir(dir)) {
    if (forbidden.includes(name)) throw new Error('staged tree contains ' + path.relative(dest, path.join(dir, name)));
    const full = path.join(dir, name);
    if ((await stat(full)).isDirectory()) await walk(full);
  }
}
await walk(dest);

const must = [
  'index.html',
  'game.js',
  'vendor/three/build/three.module.js',
  'vendor/three/examples/jsm/loaders/GLTFLoader.js',
  'fonts/fonts.css',
  'tex/pizzo_pernice_puresky.hdr',
  'models/README.md',
  'topo.svg',
];
for (const rel of must) await stat(path.join(dest, rel));
console.log('staged game at', dest);
