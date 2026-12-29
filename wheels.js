// Round mountain-bike wheels. Visual only. Axle is local +X, centre is the origin.
import * as THREE from 'three';

const rubber = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.94, metalness: 0.02 });
const knobMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9, metalness: 0.02 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.38, metalness: 0.72 });
const spokeMat = new THREE.MeshStandardMaterial({ color: 0xd5d8dc, roughness: 0.28, metalness: 0.82 });
const hubMat = new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: 0.4, metalness: 0.65 });
const rotorMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.3, metalness: 0.78 });

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _quat = new THREE.Quaternion();

export const WHEEL_OUTER = 0.372;

function spokeMesh(a, b, radius){
  _dir.subVectors(b, a);
  const len = _dir.length() || 1e-4;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 5), spokeMat);
  _mid.copy(a).add(b).multiplyScalar(0.5);
  _quat.setFromUnitVectors(_up, _dir.multiplyScalar(1 / len));
  mesh.position.copy(_mid);
  mesh.quaternion.copy(_quat);
  mesh.castShadow = true;
  return mesh;
}

export function buildRideWheel(low = false, rear = false){
  const g = new THREE.Group();
  g.name = 'rideWheel';
  const tubular = low ? 40 : 56;
  const radial = low ? 12 : 16;
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.344, 0.028, radial, tubular), rubber);
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.011, low ? 8 : 10, tubular), rimMat);
  rim.rotation.y = Math.PI / 2;
  rim.castShadow = true;
  g.add(rim);

  const knobN = low ? 28 : 36;
  const knobGeo = new THREE.BoxGeometry(0.011, 0.006, 0.016);
  for (let i = 0; i < knobN; i++){
    const a = i / knobN * Math.PI * 2;
    const side = i % 2 ? 0.012 : -0.012;
    const knob = new THREE.Mesh(knobGeo, knobMat);
    const r = 0.369;
    knob.position.set(i % 3 === 0 ? 0 : side, Math.cos(a) * r, Math.sin(a) * r);
    knob.rotation.x = -a;
    knob.castShadow = true;
    g.add(knob);
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.11, 14), hubMat);
  hub.rotation.z = Math.PI / 2;
  hub.castShadow = true;
  g.add(hub);

  const spokeN = low ? 28 : 32;
  const rimR = 0.304;
  for (let i = 0; i < spokeN; i++){
    const a = i / spokeN * Math.PI * 2;
    const side = i % 2 ? 0.02 : -0.02;
    const twist = i % 4 < 2 ? 0.22 : -0.22;
    const p0 = new THREE.Vector3(side, Math.cos(a + twist) * 0.028, Math.sin(a + twist) * 0.028);
    const p1 = new THREE.Vector3(side * 0.15, Math.cos(a) * rimR, Math.sin(a) * rimR);
    g.add(spokeMesh(p0, p1, 0.0034));
  }

  const rotorR = rear ? 0.09 : 0.1;
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(rotorR, rotorR, 0.003, 28), rotorMat);
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = -0.062;
  g.add(rotor);
  g.userData.outer = WHEEL_OUTER;
  g.userData.spokes = spokeN;
  return g;
}

// Scale a replacement wheel so its world radius matches the tyre it replaces.
export function fitWheelRadius(wheel, sample, target = WHEEL_OUTER){
  wheel.updateWorldMatrix(true, true);
  const c = new THREE.Vector3();
  wheel.getWorldPosition(c);
  let maxR = 0;
  const v = new THREE.Vector3();
  wheel.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const pos = o.geometry.attributes.position;
    o.updateWorldMatrix(true, false);
    for (let i = 0; i < pos.count; i += 3){
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      maxR = Math.max(maxR, Math.hypot(v.y - c.y, v.z - c.z, (v.x - c.x) * 0.15));
    }
  });
  if (maxR > 0.05) wheel.scale.multiplyScalar(target / maxR);
  wheel.userData.fitted = target;
  return maxR;
}
