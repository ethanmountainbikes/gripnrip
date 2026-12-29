// Realistic bike and rider. Visual only: the procedural rig in rider.js still runs the IK,
// and this file poses the glTF meshes from those joint targets. If a file fails to load,
// the procedural bike and rider stay on screen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildRideWheel, fitWheelRadius, WHEEL_OUTER } from './wheels.js';

const BIKE_URL = new URL('./models/bike.glb', import.meta.url);
const RIDER_URL = new URL('./models/rider.glb', import.meta.url);
const RIDER_LOW_URL = new URL('./models/rider-low.glb', import.meta.url);
const loader = new GLTFLoader();
const cache = new Map();

function load(url){
  const key = url.href;
  if (!cache.has(key)) cache.set(key, loader.loadAsync(key).catch(err => { cache.delete(key); throw err; }));
  return cache.get(key);
}
const byName = (root, name) => { let hit = null; root.traverse(o => { if (!hit && o.name === name) hit = o; }); return hit; };
const worldPos = o => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

function pointBone(bone, targetWorld){
  const child = bone.children.find(c => c.isBone);
  if (!child) return;
  bone.updateWorldMatrix(true, false);
  child.updateWorldMatrix(true, false);
  const head = worldPos(bone), tail = worldPos(child);
  const cur = tail.sub(head);
  const want = targetWorld.clone().sub(head);
  if (cur.lengthSq() < 1e-8 || want.lengthSq() < 1e-8) return;
  cur.normalize(); want.normalize();
  const swing = new THREE.Quaternion().setFromUnitVectors(cur, want);
  const worldQ = bone.getWorldQuaternion(new THREE.Quaternion());
  const next = swing.multiply(worldQ);
  const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parentQ.invert().multiply(next));
  bone.updateWorldMatrix(true, true);
}
function twoBone(upper, lower, endBone, target, pole){
  upper.updateWorldMatrix(true, true);
  const A = worldPos(upper), B0 = worldPos(lower), C0 = worldPos(endBone);
  const lab = A.distanceTo(B0), lbc = B0.distanceTo(C0);
  const ac = target.clone().sub(A);
  let dist = ac.length() || 1e-4;
  dist = Math.min(lab + lbc - 1e-4, Math.max(Math.abs(lab - lbc) + 1e-4, dist));
  const dir = ac.multiplyScalar(1 / (ac.length() || 1));
  const a = (lab * lab - lbc * lbc + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, lab * lab - a * a));
  const pd = pole.clone().sub(A);
  pd.addScaledVector(dir, -pd.dot(dir));
  if (pd.lengthSq() < 1e-8) pd.crossVectors(dir, new THREE.Vector3(0, 1, 0));
  pd.normalize();
  const mid = A.clone().addScaledVector(dir, a).addScaledVector(pd, h);
  pointBone(upper, mid);
  pointBone(lower, target);
}
function ghost(mesh){
  if (!mesh.isMesh || !mesh.material) return;
  const src = [].concat(mesh.material).filter(Boolean);
  const mats = src.map(m => { const c = m.clone(); c.transparent = true; c.opacity = 0; c.depthWrite = false; return c; });
  mesh.material = mats.length === 1 ? mats[0] : mats;
  mesh.castShadow = false;
}
function hideBikeMeshes(group){
  if (!group) return;
  group.traverse(o => { if (o.isMesh) o.visible = false; });
}
// game.js spins wheels with rotation.x. A glTF wheel node already has a bind quaternion, and writing
// rotation.x rebuilds that quaternion from Euler angles and knocks the tyre off its axle.
// A fresh pivot keeps local +X as the axle (parent X is the axle on this bike) and leaves the mesh pose alone.
function spinPivot(node){
  if (!node || !node.parent) return null;
  const pivot = new THREE.Group();
  pivot.name = node.name + 'Spin';
  pivot.position.copy(node.position);
  pivot.quaternion.identity();
  node.parent.add(pivot);
  pivot.attach(node);
  return pivot;
}

export function mountRideModels(br, opts = {}){
  const low = !!opts.low;
  const job = (async () => {
    const [bikeG, riderG] = await Promise.all([load(BIKE_URL), load(low ? RIDER_LOW_URL : RIDER_URL)]);
    const bike = bikeG.scene.clone(true);
    // SkeletonUtils keeps the glTF inverse-bind matrices. Recomputing them from the live
    // world matrix pulls the skin apart once the rider is parented under the bike.
    const rider = cloneSkinned(riderG.scene);
    rider.traverse(o => {
      if (!o.isSkinnedMesh) return;
      o.skeleton.boneInverses = o.skeleton.boneInverses.map(m => m.clone());
    });
    bike.name = 'modelBike';
    rider.name = 'modelRider';
    // The cyclist faces +Z. The bike faces -Z.
    rider.rotation.y = Math.PI;
    br.root.add(bike);
    br.root.add(rider);
    bike.traverse(o => { if (o.isMesh) o.castShadow = true; });
    rider.traverse(o => { if (o.isMesh) o.castShadow = true; });
    bike.updateWorldMatrix(true, true);
    const node = n => byName(bike, n);
    const wheelF = spinPivot(node('wheel_F')), wheelR = spinPivot(node('wheel_R')), bars = node('handlebar');
    const cranks = node('cranks'), pedalL = node('pedal_L'), pedalR = node('pedal_R');
    // Only the frame shell takes the shop paint. The tyre meshes share the source body texture and stay as they are.
    const body = node('body');
    if (body){
      body.traverse(o => { if (o.isMesh) o.material = br.M.frame; });
    }
    // The split clothing was exported double-sided. The shop materials are the ones the painter writes,
    // so the jersey and pants keep taking colour, and both sides draw.
    // Front faces only. Double-sided drawing made the rider look inside out in third person.
    const makeWeave = (step, contrast) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const c = cv.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += step){
        for (let x = 0; x < 64; x += step){
          const v = ((x / step + y / step) & 1) ? 128 + contrast : 128 - contrast;
          c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x, y, step, step);
        }
      }
      const tx = new THREE.CanvasTexture(cv);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(14, 14);
      return tx;
    };
    br.M.jersey.side = THREE.FrontSide;
    br.M.jersey.roughness = 0.74;
    br.M.jersey.metalness = 0.04;
    if (!br.M.jersey.bumpMap){ br.M.jersey.bumpMap = makeWeave(2, 26); br.M.jersey.bumpScale = 0.008; br.M.jersey.needsUpdate = true; }
    br.M.pants.side = THREE.FrontSide;
    br.M.pants.roughness = 0.82;
    br.M.pants.metalness = 0.02;
    if (!br.M.pants.bumpMap){ br.M.pants.bumpMap = makeWeave(4, 22); br.M.pants.bumpScale = 0.01; br.M.pants.needsUpdate = true; }
    br.M.skin.side = THREE.FrontSide;
    br.M.skin.color.set(0xd8a882);
    br.M.skin.roughness = 0.58;
    br.M.skin.metalness = 0.02;
    const shoe = br.M.shoe || new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.7 });
    shoe.side = THREE.FrontSide;
    const paint = (root, name, mat) => { const o = byName(root, name); if (o && o.isMesh){ o.material = mat; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; } };
    paint(rider, 'Jersey', br.M.jersey);
    paint(rider, 'Pants', br.M.pants);
    paint(rider, 'Skin', br.M.skin);
    paint(rider, 'Shoes', shoe);
    const bones = {};
    rider.traverse(o => { if (o.isBone) bones[o.name] = o; });
    rider.updateWorldMatrix(true, true);
    const hipBone = bones.hips;
    const hipLocal = hipBone ? new THREE.Vector3().setFromMatrixPosition(hipBone.matrixWorld).applyMatrix4(rider.matrixWorld.clone().invert()) : new THREE.Vector3();
    const rest = {
      wheelF: wheelF ? wheelF.position.clone() : null,
      wheelR: wheelR ? wheelR.position.clone() : null,
      bars: bars ? bars.quaternion.clone() : null,
      cranks: cranks ? cranks.quaternion.clone() : null,
      pedalL: pedalL ? pedalL.quaternion.clone() : null,
      pedalR: pedalR ? pedalR.quaternion.clone() : null
    };
    const yaw = new THREE.Quaternion();
    const pose = () => {
      const J = br.root.userData.joints;
      if (!J || !hipBone) return;
      br.root.updateWorldMatrix(true, false);
      const swung = hipLocal.clone().applyQuaternion(rider.quaternion);
      rider.position.copy(J.hip).sub(swung);
      rider.updateWorldMatrix(true, true);
      const toW = v => v.clone().applyMatrix4(br.root.matrixWorld);
      const hipW = toW(J.hip);
      const fwd = new THREE.Vector3(0, 0, -1).transformDirection(br.root.matrixWorld);
      const right = new THREE.Vector3(1, 0, 0).transformDirection(br.root.matrixWorld);
      // Swing the hips so the spine aims at the helmet, then twist so the chest faces down the trail.
      // Bone +Y is not the spine on this rig, and the torso's local -Z is the face (the bike's front is -Z).
      if (bones.hips && bones.head){
        const aim = (from, to) => {
          if (from.lengthSq() < 1e-6 || to.lengthSq() < 1e-6) return;
          from.normalize(); to.normalize();
          const swing = new THREE.Quaternion().setFromUnitVectors(from, to);
          const worldQ = bones.hips.getWorldQuaternion(new THREE.Quaternion());
          const next = swing.multiply(worldQ);
          const parentQ = bones.hips.parent.getWorldQuaternion(new THREE.Quaternion());
          bones.hips.quaternion.copy(parentQ.invert().multiply(next));
          bones.hips.updateWorldMatrix(true, true);
        };
        bones.hips.updateWorldMatrix(true, true);
        const axis = toW(J.head).sub(worldPos(bones.hips));
        aim(worldPos(bones.head).sub(worldPos(bones.hips)), axis.clone());
        const face = new THREE.Vector3(0, 0, -1).applyQuaternion(J.torsoQ).transformDirection(br.root.matrixWorld);
        const chest = new THREE.Vector3(0, 0, 1).applyQuaternion(bones.hips.getWorldQuaternion(new THREE.Quaternion()));
        const ax = axis.clone().normalize();
        chest.addScaledVector(ax, -chest.dot(ax));
        face.addScaledVector(ax, -face.dot(ax));
        aim(chest, face);
      }
      const side = [-1, 1];
      for (let i = 0; i < 2; i++){
        const L = i === 0 ? 'L' : 'R';
        const out = right.clone().multiplyScalar(side[i] * 0.45);
        if (bones['upperarm_' + L] && bones['forearm_' + L] && bones['hand_' + L]){
          // The wrist joint sits on the grip. The palm is about 8 cm further along the hand, so the forearm
          // stops short and the fingers are aimed at the bar.
          const gripW = toW(J.wrist[i]);
          const reach = gripW.clone().sub(toW(J.shoulder[i]));
          if (reach.lengthSq() > 1e-8) reach.normalize(); else reach.set(0, -1, 0);
          const palm = gripW.clone().addScaledVector(reach, -0.08);
          twoBone(bones['upperarm_' + L], bones['forearm_' + L], bones['hand_' + L], palm, toW(J.shoulder[i]).add(out).addScaledVector(fwd, -0.25));
          pointBone(bones['hand_' + L], gripW);
        }
        if (bones['thigh_' + L] && bones['calf_' + L] && bones['foot_' + L])
          twoBone(bones['thigh_' + L], bones['calf_' + L], bones['foot_' + L], toW(J.ankle[i]), hipW.clone().addScaledVector(fwd, 0.55).add(out.multiplyScalar(0.4)));
      }
      if (bars && rest.bars){
        yaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), br.steer());
        bars.quaternion.copy(rest.bars).multiply(yaw);
      }
      const c = br.crank();
      if (cranks && rest.cranks){ yaw.setFromAxisAngle(new THREE.Vector3(1, 0, 0), c); cranks.quaternion.copy(rest.cranks).multiply(yaw); }
      if (pedalL && rest.pedalL){ yaw.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -c); pedalL.quaternion.copy(rest.pedalL).multiply(yaw); }
      if (pedalR && rest.pedalR){ yaw.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -c); pedalR.quaternion.copy(rest.pedalR).multiply(yaw); }
    };
    const susp = (f, r) => {
      // Compression slides the front wheel up the steer axis (handlebar local +Y) and lifts the rear wheel.
      if (wheelF && rest.wheelF) wheelF.position.copy(rest.wheelF).add(new THREE.Vector3(0, f * 0.16, 0));
      if (wheelR && rest.wheelR){ wheelR.position.copy(rest.wheelR); wheelR.position.y += r * 0.15; }
    };
    const origUpdate = br.update;
    br.update = (S, inp, dt) => { origUpdate(S, inp, dt); try { pose(); } catch (e) { if (!br._poseErr){ br._poseErr = String(e && e.message || e); console.warn('rider pose', e); } } };
    const origSusp = br.setSusp;
    br.setSusp = (f, r) => { const out = origSusp(f, r); try { susp(f, r); } catch (e) {} return out; };
    if (wheelF && wheelR){ br.wheels.length = 0; br.wheels.push(wheelF, wheelR); }
    // The source tyre mesh is a coarse casing on a broken magenta atlas, so the rubber reads thick, jagged, and wrongly coloured.
    // Keep the model axles and spin pivots, and draw a round mountain-bike wheel on each one.
    const dress = (pivot, node, rear) => {
      if (!pivot || !node) return;
      node.traverse(o => { if (o.isMesh) o.visible = false; });
      const wheel = buildRideWheel(low, rear);
      pivot.add(wheel);
      fitWheelRadius(wheel, node, WHEEL_OUTER);
    };
    dress(wheelF, node('wheel_F'), false);
    dress(wheelR, node('wheel_R'), true);
    const barMesh = node('handlebar_mesh');
    if (barMesh && barMesh.isMesh){
      barMesh.material = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.55, metalness: 0.25 });
    }
    // The procedural bike stays in the tree (so a later failure still has it) but is not drawn.
    hideBikeMeshes(br.frameG); hideBikeMeshes(br.steerG);
    // Ghost the procedural body so the chase cam still reports those parts as visible,
    // while the skinned rider is the one on screen. Hands stay drawable for the helmet cam.
    const ghostList = [], handMeshes = [];
    const addGhost = (obj, list) => {
      if (!obj) return;
      const meshes = obj.isMesh ? [obj] : [];
      if (!obj.isMesh) obj.traverse(o => { if (o.isMesh) meshes.push(o); });
      for (const mesh of meshes){ if (list.includes(mesh)) continue; ghost(mesh); if (mesh.material) list.push(mesh); }
    };
    for (const k of ['upperL','upperR','foreL','foreR','thighL','thighR','shinL','shinR','kneeL','kneeR','footL','footR']) addGhost(br.parts[k], ghostList);
    if (br.parts.torso) br.parts.torso.traverse(o => {
      if (!o.isMesh) return;
      const keep = o === br.bean.cape || o.parent === br.bean.belt || br.bean.belt.children.includes(o);
      if (!keep) addGhost(o, ghostList);
    });
    // Hands are a separate list: the helmet cam draws them, the chase cam does not.
    const hands = [br.parts.handL, br.parts.handR].filter(Boolean);
    hands.forEach(h => addGhost(h, handMeshes));
    br.noBikeScale = true;
    const p = br.root.parent, g = p && p.parent;
    if (p && p.scale) p.scale.set(1, 1, 1);
    if (g && g.scale && g.scale.x !== 1) g.scale.set(1, 1, 1);
    br.syncView = (fp, rag) => {
      rider.visible = !fp && !rag;
      // The procedural cape is a flat plane. On the skinned rider it reads as a blue slab, so it stays off.
      if (br.bean && br.bean.cape) br.bean.cape.visible = false;
      const showHands = fp || rag;
      for (const mesh of handMeshes) [].concat(mesh.material).forEach(m => { if (!m) return; m.opacity = showHands ? 1 : 0; m.transparent = !showHands; m.depthWrite = showHands; });
      ghostList.forEach(o => [].concat(o.material).forEach(m => { m.opacity = rag ? 1 : 0; m.transparent = !rag; m.depthWrite = !!rag; }));
    };
    br.model = { bike, rider, ready: true };
    br.syncView(false, false);
  })();
  br.modelReady = job.catch(err => { console.warn('rider model fallback', err); });
  return br.modelReady;
}
