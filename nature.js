// CC0 Poly Haven nature models, packed small for the browser. Visual only.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FILES = {
  stones: new URL('./models/nature/namaqualand_stones_01.glb', import.meta.url),
  fir: new URL('./models/nature/fir_sapling.glb', import.meta.url),
  log: new URL('./models/nature/dead_tree_trunk.glb', import.meta.url),
  fern: new URL('./models/nature/fern_02.glb', import.meta.url),
  roots: new URL('./models/nature/pine_roots.glb', import.meta.url),
};

const loader = new GLTFLoader();
let ready = null;

function firstMesh(root) {
  let mesh = null;
  root.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
  return mesh;
}

export function loadNature() {
  if (ready) return ready;
  ready = Promise.all(Object.entries(FILES).map(async ([key, url]) => {
    const gltf = await loader.loadAsync(url.href);
    const mesh = firstMesh(gltf.scene);
    if (!mesh) throw new Error('no mesh ' + key);
    mesh.geometry.computeBoundingBox();
    return [key, mesh];
  })).then(entries => Object.fromEntries(entries)).catch(err => {
    console.warn('nature models failed, keeping procedural props', err);
    ready = null;
    return null;
  });
  return ready;
}

export function placeNature(grp, spots, templates, limit) {
  if (!templates || !spots.length) return;
  const by = {};
  for (const s of spots) (by[s.kind] ||= []).push(s);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (const [kind, list] of Object.entries(by)) {
    const src = templates[kind];
    if (!src) continue;
    const n = Math.min(limit, list.length);
    const im = new THREE.InstancedMesh(src.geometry, src.material, n);
    im.castShadow = true; im.receiveShadow = true;
    for (let i = 0; i < n; i++) {
      const s = list[i];
      q.setFromAxisAngle(up, s.rot);
      M.compose(p.set(s.x, s.y, s.z), q, sc.set(s.s, s.s, s.s));
      im.setMatrixAt(i, M);
    }
    im.computeBoundingSphere();
    grp.add(im);
  }
}
