// Procedural, detailed MTB + skeletal rider with IK and keyframed trick poses (visual only: never touches physics).
// Bike space: +y up, front of the bike = -z, rider's right = +x. Units: metres.
import * as THREE from 'three';
import { mountRideModels } from './ridermodel.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// merge many small parts into one mesh per material (keeps the bike to a handful of draw calls)
class Bucket { constructor(){ this.m = new Map(); }
  add(geo, mat, matrix){ let a = this.m.get(mat); if (!a) this.m.set(mat, a = []); const g = geo.index ? geo.toNonIndexed() : geo.clone(); if (matrix) g.applyMatrix4(matrix); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); a.push(g); }
  build(parent){ for (const [mat, gs] of this.m){ let n = 0; for (const g of gs) n += g.attributes.position.count;
      const p = new Float32Array(n*3), q = new Float32Array(n*3); let o = 0; for (const g of gs){ p.set(g.attributes.position.array, o*3); q.set(g.attributes.normal.array, o*3); o += g.attributes.position.count; }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(p, 3)); bg.setAttribute('normal', new THREE.BufferAttribute(q, 3)); bg.computeBoundingSphere();
      const mesh = new THREE.Mesh(bg, mat); mesh.castShadow = true; parent.add(mesh); } this.m.clear(); } }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const between = (a, b) => { const d = b.clone().sub(a), L = d.length(); _q.setFromUnitVectors(UP, d.normalize()); return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), _q.clone(), V(1, 1, 1)); };
const at = (x, y, z, rx=0, ry=0, rz=0, s=[1,1,1]) => new THREE.Matrix4().compose(V(x,y,z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)), V(...s));


// cosmetic skins: procedural patterns in bike space (the merged bike has no UVs), applied to a MeshStandardMaterial
export function patternize(mat){
  const u = mat.userData.skin = { uMode:{value:0}, uA:{value:new THREE.Color(1,1,1)}, uB:{value:new THREE.Color(0,0,0)}, uC:{value:new THREE.Color(0.5,0.5,0.5)}, uScale:{value:1} };
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkinP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vSkinP; uniform int uMode; uniform vec3 uA, uB, uC; uniform float uScale;
float sh1(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
float sn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(sh1(i),sh1(i+vec3(1,0,0)),f.x),mix(sh1(i+vec3(0,1,0)),sh1(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh1(i+vec3(0,0,1)),sh1(i+vec3(1,0,1)),f.x),mix(sh1(i+vec3(0,1,1)),sh1(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 skinCol(vec3 p){ p *= uScale;
  if (uMode==1) return p.y > 0.62 ? uB : uA;                                   // two-tone: top vs bottom
  if (uMode==2) return mix(uA, uB, smoothstep(-0.6, 0.6, p.z + p.y*0.4));       // fade front to back
  if (uMode==3){ float n = sn(p*9.0) + 0.5*sn(p*21.0); return n < 0.62 ? uA : n < 0.92 ? uB : uC; }   // camo
  if (uMode==4){ vec3 q = p*90.0; float w = mod(floor(q.x+q.y)+floor(q.z+q.y), 2.0); float sh = 0.5+0.5*sin((q.x+q.z)*3.14159); return mix(uA, uB, w*0.55 + sh*0.25); }   // carbon weave
  if (uMode==5){ float b = fract(p.y*14.0 + p.z*4.0); return b < 0.18 ? uB : b < 0.26 ? uC : uA; }   // stripes / racing decals
  if (uMode==6){ float h = fract(p.y*9.0); return h < 0.5 ? uA : uB; }          // hoops
  if (uMode==7){ float c = fract(p.y*8.0 + abs(p.x)*10.0); return c < 0.35 ? uB : uA; }   // chevrons
  if (uMode==8){ vec3 q = floor(p*16.0); return mod(q.x+q.y+q.z, 2.0) < 1.0 ? uA : uB; }   // checker
  if (uMode==9){ float f = sn(vec3(p.x*16.0, p.y*9.0 - p.z*20.0, 0.0))*0.8 + p.z*3.5 + 0.55; return f > 0.95 ? uA : f > 0.75 ? uC : uB; }   // flames (to the back)
  return uA; }`).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = skinCol(vSkinP);');
  };
  mat.customProgramCacheKey = () => 'skin'; return u;
}

export function buildBikeRider(frameMat, opts = {}){
  const legacy = !!opts.legacy;
  const std = (c, r=0.6, m=0) => new THREE.MeshStandardMaterial({color:c, roughness:r, metalness:m});
  const M = { rubber: std(0x151515, 0.95), black: std(0x1c1c1e, 0.55, 0.3), alu: std(0xb8bcc2, 0.3, 0.9), steel: std(0x8a8f96, 0.35, 0.9),
    gold: std(0xc9a24a, 0.25, 0.9), lower: std(0x111111, 0.4, 0.4), spring: std(0xff6a00, 0.4, 0.3), saddle: std(0x202020, 0.8),
    jersey: std(0xff7a12, 0.85), jersey2: std(0xf2f2f2, 0.85), pants: std(0x23283a, 0.9), shoe: std(0x2a2a2a, 0.8), sole: std(0x111111, 0.9),
    glove: std(0x1d1d1d, 0.85), helmet: std(0x141416, 0.75, 0.05), helmet2: std(0x3a3b40, 0.6), visor: std(0x222222, 0.5),
    lens: new THREE.MeshStandardMaterial({color:0x3a6ea8, roughness:0.05, metalness:0.9}), skin: std(0xd9a27a, 0.7), pad: std(0x333333, 0.8), strap: std(0x111111, 0.8), cape: new THREE.MeshStandardMaterial({color:0x1f5fbf, roughness:0.7, side:THREE.DoubleSide}), frame: frameMat };
  const root = new THREE.Group();
  // ---- bike geometry (side view anchors) ----
  const R = 0.37, FA = V(0, R, -0.66), RA = V(0, R, 0.59), BB = V(0, 0.33, 0.04);
  const AX = V(0, Math.cos(0.45), Math.sin(0.45));                 // steer axis: 64 deg head angle, tilted back
  const onAxis = t => FA.clone().addScaledVector(AX, t);
  const HB = onAxis(0.50), HT = onAxis(0.66), CROWN = onAxis(0.47), STEM = onAxis(0.72);
  const SEATJ = V(0, 0.86, 0.12), SADDLE = V(0, 0.98, 0.20), ROCK = V(0, 0.70, 0.10), ROCK2 = V(0, 0.76, 0.24), SHOCK0 = V(0, 0.50, -0.14);
  const frameG = new THREE.Group(), steerG = new THREE.Group(); frameG.matrixAutoUpdate = steerG.matrixAutoUpdate = false; root.add(frameG, steerG);
  const tube = (B, a, b, r, mat, x=0, seg=10) => { const A = a.clone(), Bv = b.clone(); A.x += x; Bv.x += x; B.add(new THREE.CylinderGeometry(r, r, A.distanceTo(Bv), seg), mat, between(A, Bv)); };
  const fb = new Bucket(), sb = new Bucket(), lb = new Bucket(), swb = new Bucket();
  // suspension: fork lowers + front wheel slide up the steer axis (160 mm); swingarm + rear wheel pivot about the main pivot (150 mm at the axle)
  const forkLow = new THREE.Group(); steerG.add(forkLow);
  const swing = new THREE.Group(); swing.position.copy(BB); frameG.add(swing); const swingIn = new THREE.Group(); swingIn.position.copy(BB).multiplyScalar(-1); swing.add(swingIn);
  // frame: hydroformed main tubes, rear triangle, linkage
  tube(fb, HB, HT, 0.032, M.frame); tube(fb, HB, BB.clone().add(V(0,0.04,-0.03)), 0.036, M.frame); tube(fb, HT, SEATJ, 0.029, M.frame);
  tube(fb, BB, SEATJ, 0.03, M.frame); tube(fb, SEATJ, SADDLE.clone().add(V(0,-0.06,0)), 0.016, M.black);
  for (const sx of [-0.055, 0.055]){ tube(swb, BB, RA, 0.017, M.frame, sx); tube(fb, RA, ROCK2, 0.014, M.frame, sx);
    fb.add(new THREE.BoxGeometry(0.012, 0.05, 0.2), M.black, between(ROCK.clone().add(V(sx*0.8,0,0)), ROCK2.clone().add(V(sx*0.8,0,0)))); }
  fb.add(new THREE.CylinderGeometry(0.042, 0.042, 0.11, 16), M.frame, at(0, 0.32, 0.04, 0, 0, Math.PI/2));           // BB shell / main pivot
  tube(fb, SHOCK0, ROCK, 0.022, M.black); tube(fb, SHOCK0.clone().lerp(ROCK, 0.45), ROCK, 0.03, M.steel);
  { const pts = []; for (let i = 0; i <= 64; i++){ const t = i/64, a = t*Math.PI*2*7; pts.push(V(Math.cos(a)*0.032, t*0.16 - 0.08, Math.sin(a)*0.032)); }
    const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 0.0045, 4); const c = SHOCK0.clone().lerp(ROCK, 0.4);
    fb.add(coil, M.spring, new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(UP, ROCK.clone().sub(SHOCK0).normalize()), V(1,1,1))); }
  // saddle + dropper
  fb.add(new THREE.SphereGeometry(0.075, 16, 12).scale(0.9, 0.42, 1.7), M.saddle, at(SADDLE.x, SADDLE.y, SADDLE.z, -0.08));
  fb.add(new THREE.SphereGeometry(0.04, 12, 8).scale(0.75, 0.4, 1.15), M.saddle, at(0, SADDLE.y-0.008, SADDLE.z-0.15, -0.12));
  // drivetrain: chainring, chain runs, cassette, derailleur
  fb.add(new THREE.CylinderGeometry(0.085, 0.085, 0.006, 32), M.steel, at(0.065, BB.y, BB.z, 0, 0, Math.PI/2));
  fb.add(new THREE.CylinderGeometry(0.06, 0.06, 0.008, 6), M.black, at(0.068, BB.y, BB.z, 0, 0, Math.PI/2));
  for (const s of [1, -1]){ const a = V(0.065, BB.y + s*0.085, BB.z), b = V(0.065, RA.y + s*0.06, RA.z); fb.add(new THREE.BoxGeometry(0.008, 0.012, a.distanceTo(b)), M.steel, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0,0,1), b.clone().sub(a).normalize()), V(1,1,1))); }
  fb.add(new THREE.CylinderGeometry(0.012, 0.016, 0.11, 8), M.black, at(0.075, RA.y - 0.12, RA.z + 0.02));
  // rear brake caliper
  fb.add(new THREE.SphereGeometry(0.028, 10, 8).scale(0.8, 1.1, 1.3), M.black, at(-0.085, RA.y + 0.09, RA.z - 0.06));
  // fork (steer group): crown, stanchions, lowers, arch, steerer; stem, riser bar, grips, levers; front caliper
  sb.add(new THREE.SphereGeometry(0.045, 12, 8).scale(2.3, 0.7, 0.85), M.black, new THREE.Matrix4().compose(CROWN, new THREE.Quaternion().setFromUnitVectors(UP, AX), V(1,1,1)));
  for (const sx of [-0.085, 0.085]){ const s0 = CROWN.clone(), s1 = onAxis(0.2); tube(sb, s0, s1, 0.018, M.gold, sx, 14); tube(lb, onAxis(0.26), FA, 0.027, M.lower, sx, 14);
    lb.add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), M.lower, new THREE.Matrix4().compose(onAxis(0.26).add(V(sx,0,0)), new THREE.Quaternion().setFromUnitVectors(UP, AX), V(1,1,1))); }
  lb.add(new THREE.TorusGeometry(0.085, 0.014, 6, 16, Math.PI), M.lower, new THREE.Matrix4().compose(onAxis(0.3), new THREE.Quaternion().setFromUnitVectors(V(0,1,0), AX).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2, 0, 0))), V(1,1,1)));
  tube(sb, CROWN, STEM, 0.017, M.black);
  const BARC = STEM.clone().add(V(0, 0.03, -0.05)); sb.add(new THREE.SphereGeometry(0.028, 12, 8).scale(1.1, 0.85, 1.3), M.black, at(0, STEM.y + 0.015, STEM.z - 0.03));
  const barPts = [V(-0.39, 0.03, 0.03), V(-0.22, 0.03, 0.01), V(-0.08, 0, 0), V(0.08, 0, 0), V(0.22, 0.03, 0.01), V(0.39, 0.03, 0.03)].map(p => p.add(BARC));
  sb.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(barPts), 24, 0.012, 8), M.black);
  const GRIP = [V(-0.34, 0, 0).add(barPts[0]).sub(V(-0.34,0,0)), barPts[5].clone()].map(p => p.clone().add(V(p.x < 0 ? 0.04 : -0.04, 0, 0)));
  for (const g of GRIP){ sb.add(new THREE.CylinderGeometry(0.017, 0.017, 0.13, 12), M.rubber, at(g.x, g.y, g.z, 0, 0, Math.PI/2));
    sb.add(new THREE.CapsuleGeometry(0.008, 0.09, 3, 6), M.alu, at(g.x*0.78, g.y + 0.008, g.z - 0.05, 0, Math.sign(g.x)*0.4, Math.PI/2)); }
  lb.add(new THREE.SphereGeometry(0.028, 10, 8).scale(0.8, 1.1, 1.3), M.black, at(-0.1, FA.y + 0.09, FA.z + 0.07));
  // wheels: knobby tyre, rim, 28 spokes, hub, 203/180 mm rotors
  const wheels = [];
  const makeWheel = (center, parent, rear) => { const w = new THREE.Group(); w.position.copy(center); parent.add(w); const wb = new Bucket();
    const ry = at(0,0,0,0,Math.PI/2,0);
    wb.add(new THREE.TorusGeometry(R - 0.032, 0.042, 8, 28), M.rubber, ry); wb.add(new THREE.TorusGeometry(R - 0.07, 0.014, 6, 24), M.black, ry);
    const knob = new THREE.SphereGeometry(0.012, 5, 4);
    for (let i = 0; i < 16; i++){ const a = i/16*Math.PI*2;
      for (const sx of i%2 ? [-0.028, 0.028] : [0]) { const r = R - 0.03 + (sx ? 0.03 : 0.04); wb.add(knob, M.rubber, new THREE.Matrix4().compose(V(sx, Math.cos(a)*r, Math.sin(a)*r), new THREE.Quaternion(), V(1, sx ? 0.7 : 1.15, 1.3))); } }
    wb.add(new THREE.CylinderGeometry(0.028, 0.028, 0.12, 12), M.black, at(0,0,0,0,0,Math.PI/2));
    for (let i = 0; i < 16; i++){ const a = i/16*Math.PI*2, side = i%2 ? 0.03 : -0.03, a0 = a + (i%4<2 ? 0.25 : -0.25);
      const p0 = V(side, Math.cos(a0)*0.03, Math.sin(a0)*0.03), p1 = V(0, Math.cos(a)*(R-0.08), Math.sin(a)*(R-0.08)); wb.add(new THREE.CylinderGeometry(0.0022, 0.0022, p0.distanceTo(p1), 4), M.steel, between(p0, p1)); }
    const rr = rear ? 0.09 : 0.1; wb.add(new THREE.CylinderGeometry(rr, rr, 0.003, 32), M.steel, at(-0.072, 0, 0, 0, 0, Math.PI/2)); wb.add(new THREE.CylinderGeometry(0.045, 0.045, 0.005, 6), M.black, at(-0.072, 0, 0, 0, 0, Math.PI/2));
    if (rear) for (let k = 0; k < 9; k++) wb.add(new THREE.CylinderGeometry(0.02 + k*0.0048, 0.02 + k*0.0048, 0.003, 20), M.steel, at(0.04 + k*0.004, 0, 0, 0, 0, Math.PI/2));
    wb.build(w); wheels.push(w); };
  makeWheel(FA, forkLow, false); makeWheel(RA, swingIn, true);
  // crankset: arms + flat pedals with pins (rotating group on the frame)
  const crank = new THREE.Group(); crank.position.copy(BB); frameG.add(crank); const pedals = [];
  { const cb = new Bucket(); for (const s of [1, -1]) cb.add(new THREE.CapsuleGeometry(0.014, 0.15, 4, 8), M.black, at(s*0.1, -s*0.085, 0)); cb.add(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 12), M.steel, at(0,0,0,0,0,Math.PI/2)); cb.build(crank);
    for (const s of [-1, 1]){ const p = new THREE.Group(); p.position.set(s*0.165, -s*0.17, 0); crank.add(p); const pb = new Bucket(); pb.add(new THREE.CylinderGeometry(0.048, 0.048, 0.014, 12).scale(1.05, 1, 0.85).rotateX(Math.PI/2), M.black); for (let k = 0; k < 6; k++) pb.add(new THREE.CylinderGeometry(0.003, 0.003, 0.028, 5), M.steel, at(-0.03 + (k%3)*0.03, 0, k < 3 ? -0.03 : 0.03)); pb.build(p); pedals.push(p); } }
  fb.build(frameG); sb.build(steerG); lb.build(forkLow); swb.build(swingIn);

  let bikeTris = 0; const bikeMats = new Set();
  root.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; const g = o.geometry; bikeTris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; [].concat(o.material).forEach(m => m && bikeMats.add(m)); });
  // ---- rider: ~1.78 m adult. tapered lathe limbs placed from solved joint positions ----
  // segment lengths (Winter's anthropometrics x 1.78 m): thigh 0.245H, shank+ankle 0.285H, upper arm 0.186H, forearm 0.146H
  const L = { thigh: 0.44, shin: 0.47, upper: 0.32, fore: 0.27, spine: 0.50 };
  const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; root.add(m); return m; };
  // tapered, rounded limb along +Y (centered): r0 at the proximal end (-Y), r1 at the distal end (+Y), with a muscle bulge
  const limbN = legacy ? 14 : 18;
  const taper = (r0, r1, len, bulge = 0.12, at = 0.35) => { const pts = [], n = 14, h = len/2;
    pts.push(new THREE.Vector2(0, -h - r0*0.55));
    for (let k = 1; k <= 3; k++){ const a = k/3*Math.PI/2; pts.push(new THREE.Vector2(Math.sin(a)*r0, -h - Math.cos(a)*r0*0.55)); }
    for (let i = 1; i < n; i++){ const t = i/n, rr = r0 + (r1 - r0)*t + bulge*r0*Math.exp(-(((t - at)/0.25)**2)); pts.push(new THREE.Vector2(rr, -h + t*len)); }
    for (let k = 0; k <= 3; k++){ const a = k/3*Math.PI/2; pts.push(new THREE.Vector2(Math.cos(a)*r1, h + Math.sin(a)*r1*0.55)); }
    return new THREE.LatheGeometry(pts, limbN); };
  const limb = (r0, r1, len, mat, b, at, name) => { const m = mk(taper(r0, r1, len, legacy ? b : b * 0.28, at), mat); if (name) m.name = name; return m; };
  const seg = legacy
    ? { thighL: limb(0.082, 0.056, L.thigh, M.pants, 0.15, 0.3), thighR: limb(0.082, 0.056, L.thigh, M.pants, 0.15, 0.3),
        shinL: limb(0.054, 0.036, L.shin, M.pants, 0.22, 0.28), shinR: limb(0.054, 0.036, L.shin, M.pants, 0.22, 0.28),
        upperL: limb(0.05, 0.04, L.upper, M.jersey, 0.18, 0.4, 'armUpperL'), upperR: limb(0.05, 0.04, L.upper, M.jersey, 0.18, 0.4, 'armUpperR'),
        foreL: limb(0.042, 0.03, L.fore, M.jersey2, 0.15, 0.25, 'armForeL'), foreR: limb(0.042, 0.03, L.fore, M.jersey2, 0.15, 0.25, 'armForeR') }
    : { thighL: limb(0.062, 0.042, L.thigh, M.pants, 0.15, 0.32), thighR: limb(0.062, 0.042, L.thigh, M.pants, 0.15, 0.32),
        shinL: limb(0.04, 0.028, L.shin, M.pants, 0.22, 0.3), shinR: limb(0.04, 0.028, L.shin, M.pants, 0.22, 0.3),
        upperL: limb(0.04, 0.03, L.upper, M.jersey, 0.18, 0.38, 'armUpperL'), upperR: limb(0.04, 0.03, L.upper, M.jersey, 0.18, 0.38, 'armUpperR'),
        foreL: limb(0.03, 0.022, L.fore, M.jersey, 0.12, 0.28, 'armForeL'), foreR: limb(0.03, 0.022, L.fore, M.jersey, 0.12, 0.28, 'armForeR') };
  const kneePad = [0, 1].map(() => mk(new THREE.SphereGeometry(legacy ? 0.062 : 0.048, 12, 10).scale(1, 1.25, 0.72), M.pad));
  const torso = new THREE.Group(); torso.name = 'riderTorso'; root.add(torso);
  { // torso: legacy is the original thicker build; athletic is a narrower waist and chest, still a stylized rider
    const prof = (legacy
      ? [[0,-0.06],[0.15,-0.04],[0.175,0.03],[0.16,0.12],[0.145,0.2],[0.16,0.28],[0.18,0.36],[0.185,0.42],[0.165,0.47],[0.11,0.505],[0.06,0.52],[0,0.525]]
      : [[0,-0.06],[0.105,-0.04],[0.122,0.02],[0.108,0.12],[0.098,0.2],[0.118,0.3],[0.142,0.38],[0.128,0.46],[0.082,0.5],[0.04,0.52],[0,0.53]]
    ).map(([x,y]) => new THREE.Vector2(x, y));
    const t = new THREE.Mesh(new THREE.LatheGeometry(prof, legacy ? 16 : 24).scale(1, 1, legacy ? 0.62 : 0.7), M.jersey); t.castShadow = true; torso.add(t);
    const stripePts = (legacy ? [[0.162,0.33],[0.183,0.37],[0.186,0.41]] : [[0.128,0.30],[0.148,0.36],[0.142,0.42]]).map(([x,y]) => new THREE.Vector2(x, y));
    const stripe = new THREE.Mesh(new THREE.LatheGeometry(stripePts, 20).scale(1.01, 1, legacy ? 0.63 : 0.64), M.jersey2); torso.add(stripe);
    if (legacy){ const num = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.11), M.jersey2); num.position.set(0, 0.3, 0.103); torso.add(num); }
    const hipPts = (legacy ? [[0,-0.07],[0.155,-0.05],[0.182,0.03],[0.168,0.12],[0,0.12]] : [[0,-0.16],[0.12,-0.12],[0.132,-0.02],[0.12,0.1],[0,0.12]]).map(([x,y]) => new THREE.Vector2(x, y));
    const shorts = new THREE.Mesh(new THREE.LatheGeometry(hipPts, 20).scale(1, 1, legacy ? 0.66 : 0.7), M.pants); shorts.castShadow = true; torso.add(shorts);
    for (const s of [-1, 1]){ const d = new THREE.Mesh(new THREE.SphereGeometry(legacy ? 0.06 : 0.045, 12, 10), M.jersey); d.position.set(s*(legacy ? 0.2 : 0.16), 0.45, 0); torso.add(d); }   // deltoids
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 10), M.skin); neck.position.y = 0.55; torso.add(neck); }
  // Buckle Bean extras (shown by the shop skins): cape flap on the back, belt + gold buckle, smiley face decal on the helmet
  const bean = {};
  { const cg = new THREE.PlaneGeometry(0.34, 0.5, 1, 4); const p = cg.attributes.position; for (let k = 0; k < p.count; k++){ const y = p.getY(k), x = p.getX(k); p.setX(k, x*(1 + (0.25 - y)*0.6)); p.setZ(k, 0.12 + (0.25 - y)*0.12); } cg.computeVertexNormals();
    bean.cape = new THREE.Mesh(cg, M.cape); bean.cape.position.y = 0.22; bean.cape.visible = false; torso.add(bean.cape);
    bean.belt = new THREE.Group(); bean.belt.visible = false; torso.add(bean.belt);
    const belt = new THREE.Mesh(new THREE.LatheGeometry([[0.178,0.07],[0.18,0.11]].map(([x,y]) => new THREE.Vector2(x, y)), 20).scale(1.02, 1, 0.68), std(0x1a120c, 0.7)); bean.belt.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.015), std(0xf2b705, 0.25, 0.9)); buckle.position.set(0, 0.09, -0.125); bean.belt.add(buckle); }
  const head = new THREE.Group(); root.add(head);
  { // legacy keeps the original faceted full-face (including its plain 'SR' mark). Athletic is a smooth unbranded shell.
    const H = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; head.add(m); return m; };
    if (legacy) {
    const shellG = new THREE.IcosahedronGeometry(0.14, 2).scale(0.96, 0.98, 1.14); shellG.computeVertexNormals();
    const shell = H(shellG, M.helmet, 0, 0.005, 0.005); shell.material = M.helmet;
    // faceted crown ridges (angular raised panels)
    for (const s of [-1, 1]){ H(new THREE.BoxGeometry(0.06, 0.03, 0.2), M.helmet, s*0.055, 0.125, 0.01, 0.12, 0, s*0.28); H(new THREE.BoxGeometry(0.03, 0.05, 0.13), M.helmet, s*0.115, 0.07, -0.03, 0.2, 0, s*0.55); }
    H(new THREE.BoxGeometry(0.05, 0.028, 0.22), M.helmet, 0, 0.14, 0.0, 0.1);
    // vent cutouts on the crown and brow
    for (const [x, z] of [[-0.03, -0.06], [0.03, -0.06], [-0.08, 0.02], [0.08, 0.02], [0, 0.07]]) H(new THREE.BoxGeometry(0.03, 0.012, 0.045), M.visor, x, 0.135 - Math.abs(x)*0.25, z, 0.15);
    for (const s of [-1, 1]) H(new THREE.BoxGeometry(0.035, 0.022, 0.012), M.visor, s*0.07, 0.07, -0.152, 0, s*0.4);
    // big flat peak
    H(new THREE.BoxGeometry(0.25, 0.01, 0.14).translate(0, 0, -0.07), M.helmet, 0, 0.105, -0.11, 0.2);
    H(new THREE.BoxGeometry(0.03, 0.012, 0.05), M.helmet2, 0.06, 0.112, -0.17, 0.2);   // small coloured accent on the peak
    // eye port: dark padding visible inside the opening
    H(new THREE.BoxGeometry(0.19, 0.11, 0.03), M.pad, 0, -0.005, -0.135);
    // angular chin bar: two cheek wings + a forward-swept nose block with a vented mouthpiece
    for (const s of [-1, 1]) H(new THREE.BoxGeometry(0.035, 0.085, 0.17), M.helmet, s*0.105, -0.095, -0.1, -0.15, s*0.32);
    H(new THREE.BoxGeometry(0.14, 0.075, 0.05), M.helmet, 0, -0.118, -0.19, -0.25);
    H(new THREE.BoxGeometry(0.1, 0.05, 0.04).translate(0, 0, -0.02), M.helmet, 0, -0.08, -0.2, 0.35);
    for (let k = -1; k <= 1; k++) H(new THREE.BoxGeometry(0.018, 0.04, 0.01), M.visor, k*0.03, -0.115, -0.218, -0.25);
    H(new THREE.BoxGeometry(0.2, 0.012, 0.13), M.helmet2, 0, -0.158, -0.1);   // lower rim
    // white side decals: generic triangle logo + 'SR'
    { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
      c.strokeStyle = '#fff'; c.lineWidth = 12; c.beginPath(); c.moveTo(30, 100); c.lineTo(70, 22); c.lineTo(110, 100); c.closePath(); c.stroke();
      c.fillStyle = '#fff'; c.font = 'italic bold 72px Arial'; c.fillText('SR', 130, 96);
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; const dm = new THREE.MeshBasicMaterial({map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2});
      for (const s of [-1, 1]){ const d = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), dm); d.position.set(s*0.138, -0.03, 0.02); d.rotation.y = s*Math.PI/2; if (s < 0) d.scale.x = 1; head.add(d); } }
    const lens = H(new THREE.CapsuleGeometry(0.024, 0.11, 4, 10), M.lens, 0, 0.015, -0.155, 0, 0, Math.PI/2);
    H(new THREE.CapsuleGeometry(0.032, 0.12, 4, 10).scale(1, 1, 0.5), M.black, 0, 0.015, -0.145, 0, 0, Math.PI/2);
    H(new THREE.TorusGeometry(0.137, 0.008, 6, 28).scale(0.96, 1.14, 1), M.strap, 0, 0.015, 0.0, Math.PI/2);   // goggle strap
    } else {
      // Rounded full-face shell: a lathe with a brow, a cheek and a chin, then a dark opening and a lens. No logos.
      const shellPts = [[0.02,-0.145],[0.078,-0.132],[0.112,-0.09],[0.128,-0.03],[0.132,0.04],[0.118,0.1],[0.078,0.145],[0.03,0.162],[0,0.166]].map(([x,y]) => new THREE.Vector2(x, y));
      const shell = new THREE.Mesh(new THREE.LatheGeometry(shellPts, 28).scale(1, 1, 1.12), M.helmet); shell.castShadow = true; head.add(shell);
      const peak = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10).scale(1.35, 0.18, 0.7), M.helmet); peak.position.set(0, 0.09, -0.12); peak.rotation.x = 0.35; peak.castShadow = true; head.add(peak);
      const chin = new THREE.Mesh(new THREE.SphereGeometry(0.07, 18, 14).scale(1.35, 0.55, 0.95), M.helmet); chin.position.set(0, -0.1, -0.07); chin.castShadow = true; head.add(chin);
      const lens = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.1, 6, 16), M.lens); lens.rotation.z = Math.PI/2; lens.position.set(0, -0.008, -0.145); head.add(lens);
      const pad = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.09, 4, 12).scale(1, 1, 0.35), M.black); pad.rotation.z = Math.PI/2; pad.position.set(0, -0.008, -0.125); head.add(pad);
      H(new THREE.TorusGeometry(0.126, 0.008, 8, 28).scale(0.98, 1.08, 1), M.strap, 0, 0.01, 0, Math.PI/2);
    } }
  { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = '#1a120c'; c.beginPath(); c.arc(40, 50, 10, 0, 7); c.arc(88, 50, 10, 0, 7); c.fill(); c.lineWidth = 9; c.strokeStyle = '#1a120c'; c.beginPath(); c.arc(64, 64, 34, 0.2*Math.PI, 0.8*Math.PI); c.stroke();
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; bean.face = new THREE.Group(); bean.face.visible = false; head.add(bean.face);
    for (const s of [-1, 1]){ const f = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3})); f.position.set(s*0.139, 0.03, -0.01); f.rotation.y = s*Math.PI/2; bean.face.add(f); }
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.01), std(0xf2b705, 0.25, 0.9)); bk.position.set(0, 0.03, 0.158); bean.face.add(bk); }
  const gloveBack = std(0x3ec6e0, 0.55); const glovePalm = std(0x1a1a1a, 0.8);
  const hand = [0, 1].map(i => { const g = new THREE.Group(); g.name = i ? 'handR' : 'handL'; root.add(g);
    const p = new THREE.Mesh(new THREE.SphereGeometry(legacy ? 0.042 : 0.034, 14, 12).scale(0.9, 0.55, 1.15), legacy ? M.glove : glovePalm); p.castShadow = true; g.add(p);
    if (!legacy){ const back = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8).scale(1.15, 0.45, 0.85), gloveBack); back.position.set(0, 0.012, -0.008); g.add(back);
      for (let k = 0; k < 4; k++){ const fg = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.028, 3, 6), glovePalm); fg.rotation.x = Math.PI/2; fg.position.set(-0.02 + k*0.013, -0.006, -0.05); g.add(fg); } }
    else { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.04, 4, 8).scale(1.6, 1, 1), M.glove); f.rotation.x = Math.PI/2; f.position.set(0, -0.012, -0.055); g.add(f); }
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.038, 12), M.black); cuff.rotation.x = Math.PI/2; cuff.position.z = 0.042; g.add(cuff);
    if (!legacy){ const band = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 12), std(0xf0a020, 0.6)); band.rotation.x = Math.PI/2; band.position.z = 0.028; g.add(band); }
    return g; });
  const foot = [0, 1].map(() => { const g = new THREE.Group(); root.add(g);   // flat-pedal MTB shoe, ~0.28 m long
    const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.19, legacy ? 4 : 6, legacy ? 8 : 14).scale(1.05, 0.72, 1), M.shoe); s.rotation.x = Math.PI/2; s.position.set(0, 0.045, -0.035); s.castShadow = true; g.add(s);
    const so = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 3, 8).scale(1.15, 0.35, 1), M.sole); so.rotation.x = Math.PI/2; so.position.set(0, 0.012, -0.03); g.add(so);
    const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), M.shoe); ankle.position.set(0, 0.07, 0.04); g.add(ankle); return g; });

  // ---- pose library (keyframes in bike space). w = blend weight; null = keep on grip/pedal ----
  const base = { hip: V(0, 1.03, 0.2), lean: 0.78, twist: 0, look: 0 };
  const ATTACK = { hip: V(0, 1.06, 0.34), lean: 0.95 }, PEDAL = { hip: V(0, 1.1, 0.15), lean: 0.74 };   // both clear of the saddle (top ~1.0 m)
  const POSES = {
    nohander: { hip: V(0, 1.1, 0.24), lean: 0.3, hands: [V(-0.78, 1.62, 0.12), V(0.78, 1.62, 0.12)] },               // suicide-style: arms thrown out wide, knees pinch the seat
    tuck:     { hip: V(0, 1.0, -0.02), lean: 1.0, hands: [V(-0.62, 1.42, 0.5), V(0.62, 1.42, 0.5)], tilt: 0.25 },   // bars tucked into the lap, shoulders over the bars, arms swept back
    nofooter: { hip: V(0, 1.2, 0.14), lean: 0.62, feet: [V(-0.46, 0.78, 0.42), V(0.46, 0.78, 0.42)] },              // both feet kicked off wide and back
    superman: { hip: V(0, 1.3, 0.55), lean: 1.4, feet: [V(-0.13, 1.42, 1.38), V(0.13, 1.38, 1.38)] },               // body stretched flat behind the bike, hands on the grips
    cancan:   { hip: V(0.05, 1.08, 0.18), lean: 0.7, twist: 0.25, feet: [V(0.42, 0.78, -0.18), null] },             // left leg kicked over the top tube to the right side
    nacnac:   { hip: V(0.06, 1.12, 0.22), lean: 0.72, twist: -0.3, feet: [V(-0.62, 0.98, 0.88), null], steer: 0.45 },// bars turned like a whip, foot pushed out behind the rear wheel
    xup:      { hip: V(0, 1.08, 0.18), lean: 0.62, steer: Math.PI*0.92 },                                            // bars turned ~180 deg, arms crossed on the grips
    tailwhip: { hip: V(0, 1.12, 0.12), lean: 0.6, feet: [V(-0.36, 0.86, 0.24), V(0.36, 0.86, 0.24)] },               // feet off, frame whipped around the head tube
    barspin:  { hip: V(0, 1.08, 0.2), lean: 0.6, hands: [V(-0.3, 1.36, -0.22), V(0.3, 1.36, -0.22)] },               // hands release just above the spinning bars
  };
  const TRICK_OF = { up:'nohander', ul:'tuck', down:'nofooter', left:'superman', right:'cancan', dl:'nacnac', ur:'xup', dr:'tailwhip', bar:'barspin' };
  const W = Object.fromEntries(Object.keys(POSES).map(k => [k, 0]));
  let barA = 0, tailA = 0, crankA = 0, flipW = 0, spinW = 0, pw = 0, give = 0, steerSm = 0;
  const tmp = { grip: [V(), V()], pedal: [V(), V()] };
  const axisRot = (ang) => { const m = new THREE.Matrix4().makeTranslation(FA.x, FA.y, FA.z).multiply(new THREE.Matrix4().makeRotationAxis(AX, ang)).multiply(new THREE.Matrix4().makeTranslation(-FA.x, -FA.y, -FA.z)); return m; };
  const ik = (A, T, l1, l2, pole, outMid, outEnd) => { const d0 = T.clone().sub(A); let d = d0.length(); const dir = d0.normalize(); d = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, d));
    const a = (l1*l1 - l2*l2 + d*d)/(2*d), h = Math.sqrt(Math.max(0, l1*l1 - a*a)); const pp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    outMid.copy(A).addScaledVector(dir, a).addScaledVector(pp, h); outEnd.copy(A).addScaledVector(dir, d); };
  const place = (mesh, a, b) => { mesh.position.copy(a).add(b).multiplyScalar(0.5); mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); };
  const easeTo = (v, t, k) => v + (t - v)*k;
  const toFull = (a, rate, dt) => { const tgt = Math.ceil(a/(Math.PI*2) - 1e-3)*Math.PI*2; return Math.min(tgt, a + rate*dt); };

  // Joint targets in root space. The realistic rider (ridermodel.js) reads these; physics never does.
  const joints = { hip: V(), neck: V(), head: V(), torsoQ: new THREE.Quaternion(),
    shoulder: [V(), V()], elbow: [V(), V()], wrist: [V(), V()], hipJ: [V(), V()], knee: [V(), V()], ankle: [V(), V()] };
  root.userData.joints = joints;

  function update(S, inp, dt){
    const air = S.air && S.crashT <= 0, k = 1 - Math.exp(-dt/(legacy ? 0.08 : 0.2));
    const name = air && S.trick ? TRICK_OF[S.trick] : null, amt = name ? (S.trickAmt ?? 1) : 0;
    for (const key in W) W[key] = easeTo(W[key], key === name ? 0.35 + 0.65*amt : 0, k);
    // continuous spins: barspin spins the bars, tailwhip whips the frame; on release they finish the turn and lock straight
    const rate = Math.PI*2/0.45;
    if (name === 'barspin') barA += rate*(0.5 + 0.5*amt)*dt; else barA = toFull(barA, rate, dt);
    if (name === 'tailwhip') tailA += rate*0.8*(0.5 + 0.5*amt)*dt; else tailA = toFull(tailA, rate*0.8, dt);
    if (!air){ barA = Math.round(barA/(Math.PI*2))*Math.PI*2; tailA = Math.round(tailA/(Math.PI*2))*Math.PI*2; }
    // Head-tube steer: about 28° at a standstill, about 9° once you are up to speed. Critically damped, so it does not snap.
    const speedF = Math.max(0.34, 1 - Math.min(1, (S.speed || 0) / 22));
    const steerT = (S.air ? 0 : -(inp?.steer || 0) * 0.50 * speedF) + W.xup*POSES.xup.steer + W.nacnac*POSES.nacnac.steer;
    steerSm += (steerT - steerSm) * (1 - Math.exp(-dt / 0.055));
    frameG.matrix.copy(axisRot(-tailA)); steerG.matrix.copy(axisRot(barA + steerSm)); frameG.matrixWorldNeedsUpdate = steerG.matrixWorldNeedsUpdate = true;
    // crank turns while pedalling on the ground; pedals stay level
    // crank driven by drivetrain cadence (rpm); freewheel: cranks stop and settle to level pedals (attack stance)
    const cad = inp?.cadence || 0;
    if (cad > 0) crankA -= cad/60*Math.PI*2*dt;
    else { const lvl = Math.round((crankA - Math.PI/2)/Math.PI)*Math.PI + Math.PI/2; crankA += (lvl - crankA)*Math.min(1, dt*2.5); }
    crank.rotation.x = crankA; for (const p of pedals) p.rotation.x = -crankA;
    flipW = easeTo(flipW, air ? Math.min(1, Math.abs(S.wPitch || 0)/4) : 0, k); spinW = easeTo(spinW, air ? THREE.MathUtils.clamp((S.wYaw || 0)/5, -1, 1) : 0, k);
    // targets on the bike
    for (let i = 0; i < 2; i++){ tmp.grip[i].copy(GRIP[i]).applyMatrix4(steerG.matrix);
      const p = pedals[i]; tmp.pedal[i].set(p.position.x, 0, 0).add(V(0, Math.cos(crankA)*p.position.y, Math.sin(crankA)*p.position.y)).add(BB).add(V(0, 0.03, 0)).applyMatrix4(frameG.matrix); }
    // body: blend hip / spine lean / twist from all active poses (+ flip tuck, 360 head turn, whip counter-twist)
    // always standing: coasting = attack position (level pedals, hips back over the rear wheel, chest low);
    // pedalling = standing up over the cranks. pw blends the two smoothly.
    pw = easeTo(pw, (inp?.standing || 0), 1 - Math.exp(-dt/(legacy ? 0.18 : 0.28)));
    // Elbows and knees soften on bumps, landings and a wheelie. This is pose only.
    const giveT = legacy ? 0 : Math.min(1, Math.max(0, (S.susp || 0) * 3.1) + Math.min(1, S.jolt || 0) * 0.9 + (S.wheelie ? 0.22 : 0) + Math.min(0.35, (S.landBlend || 0) * 1.2));
    give = easeTo(give, giveT, 1 - Math.exp(-dt/0.1));
    const hip = ATTACK.hip.clone().lerp(PEDAL.hip, pw); let lean = ATTACK.lean + (PEDAL.lean - ATTACK.lean)*pw, twist = -(S.tweak || 0)*0.35 + spinW*0.25, tilt = 0;
    hip.y += -flipW*0.08 - (S.susp || 0)*0.25; hip.z -= flipW*0.1; lean += flipW*0.2;
    for (const key in W){ const w = W[key]; if (w < 1e-3) continue; const P = POSES[key]; hip.lerp(P.hip, w); lean += (P.lean - base.lean)*w; twist += (P.twist || 0)*w; tilt += (P.tilt || 0)*w; }
    hip.x += (S.tweak || 0)*0.08 + (S.lean || 0)*0.16;
    twist += (S.lean || 0)*0.22;
    if (!legacy && S.wheelie){ hip.z += 0.08; hip.y += 0.03; lean -= 0.12; }
    if (!legacy && S.fakie){ hip.z += 0.05; twist += 0.15; }
    { const st = pw, ph = -crankA; hip.y += st*0.025*Math.abs(Math.cos(ph)); hip.x += st*0.035*Math.sin(ph); twist += st*0.06*Math.sin(ph); }   // out of the saddle: bob + sway with the pedal stroke
    const up = V(0, Math.cos(lean), -Math.sin(lean)), side = V(Math.cos(twist), 0, Math.sin(twist)), back = side.clone().cross(up).normalize(); side.copy(up.clone().cross(back)).normalize();
    torso.position.copy(hip); torso.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, back));
    const neck = hip.clone().addScaledVector(up, L.spine);
    // head stays level and looks ahead (or over the shoulder in a 360)
    head.position.copy(neck).addScaledVector(up, 0.1).add(V(0, 0.1, -0.02)); head.rotation.set(-0.1 + flipW*0.3*Math.sign(S.wPitch || 0), -spinW*0.9 + twist*0.5, 0);
    const shoulder = [neck.clone().addScaledVector(side, -0.2).addScaledVector(up, -0.05), neck.clone().addScaledVector(side, 0.2).addScaledVector(up, -0.05)];
    const hipJ = [hip.clone().addScaledVector(side, -0.125), hip.clone().addScaledVector(side, 0.125)];
    const handOff = W.nohander + W.tuck + W.barspin; const footOff = [W.nofooter + W.superman + W.cancan + W.nacnac + W.tailwhip, W.nofooter + W.superman + W.tailwhip];
    const mid = V(), end = V();
    for (let i = 0; i < 2; i++){ const sx = i ? 1 : -1;
      // hand target: grip, blended toward the pose's free-hand position
      const ht = tmp.grip[i].clone(); if (handOff > 1e-3){ const free = V(); let ws = 0; for (const key of ['nohander','tuck','barspin']){ const w = W[key]; if (w > 1e-3){ free.addScaledVector(POSES[key].hands[i], w); ws += w; } } if (ws > 0) ht.lerp(free.multiplyScalar(1/ws), Math.min(1, handOff)); }
      if (give > 1e-3){ ht.lerp(shoulder[i], give * 0.16); ht.y -= give * 0.05; }
      ik(shoulder[i], ht, L.upper, L.fore, V(sx*0.8, -0.3, 0.5), mid, end); place(seg[i ? 'upperR' : 'upperL'], shoulder[i], mid); place(seg[i ? 'foreR' : 'foreL'], mid, end);
      hand[i].position.copy(end); hand[i].quaternion.setFromUnitVectors(V(0,0,-1), end.clone().sub(mid).normalize());
      joints.shoulder[i].copy(shoulder[i]); joints.elbow[i].copy(mid); joints.wrist[i].copy(end);
      // foot target: pedal, blended toward the pose's free-foot position
      const ft = tmp.pedal[i].clone(); let fw = 0; const free = V();
      for (const key of ['nofooter','superman','cancan','nacnac','tailwhip']){ const P = POSES[key], w = W[key]; if (w > 1e-3 && P.feet[i]){ free.addScaledVector(P.feet[i], w); fw += w; } }
      if (fw > 0) ft.lerp(free.multiplyScalar(1/fw), Math.min(1, fw));
      if (give > 1e-3){ ft.y += give * 0.07; ft.z -= give * 0.045; }
      ik(hipJ[i], ft, L.thigh, L.shin, V(sx*0.45, 0.15, -1), mid, end); place(seg[i ? 'thighR' : 'thighL'], hipJ[i], mid); place(seg[i ? 'shinR' : 'shinL'], mid, end);
      joints.hipJ[i].copy(hipJ[i]); joints.knee[i].copy(mid); joints.ankle[i].copy(end);
      kneePad[i].position.copy(mid).add(V(0, -0.04, -0.05)); kneePad[i].quaternion.copy(seg[i ? 'shinR' : 'shinL'].quaternion);
      foot[i].position.copy(end).add(V(0, -0.06, 0)); foot[i].rotation.set(fw > 0.3 ? -0.6*Math.min(1, fw) : 0, 0, 0); }
    root.rotation.x = tilt; root.rotation.z = pw*0.07*Math.sin(-crankA);   // bike rocks side to side under a standing rider   // tuck no-hander: bike pulled up into the lap
    joints.hip.copy(hip); joints.neck.copy(neck); joints.head.copy(head.position); joints.torsoQ.copy(torso.quaternion);
  }
  for (const k of ['frame','jersey','helmet']) patternize(M[k]);
  const armLen = RA.clone().sub(BB).length();
  // f, r = travel used (0..1). Returns how far each axle moved up in bike space so the caller can keep the tyres on the ground
  const setSusp = (f, r) => { forkLow.position.copy(AX).multiplyScalar(f*0.16); swing.rotation.x = -Math.asin(Math.min(0.9, r*0.15/armLen)); return [f*0.16*AX.y, r*0.15]; };
  let triangles = 0; const matSet = new Set();
  root.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry; triangles += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    [].concat(o.material).forEach(m => m && matSet.add(m)); });
  const stats = { triangles: Math.round(triangles), riderTriangles: Math.round(triangles - bikeTris), bikeTriangles: Math.round(bikeTris), materials: matSet.size, legacy };
  const parts = { torso, head, upperL: seg.upperL, upperR: seg.upperR, foreL: seg.foreL, foreR: seg.foreR, thighL: seg.thighL, thighR: seg.thighR, shinL: seg.shinL, shinR: seg.shinR, handL: hand[0], handR: hand[1], footL: foot[0], footR: foot[1], kneeL: kneePad[0], kneeR: kneePad[1] };
  const api = { root, wheels, update, setSusp, head, parts, POSES, TRICK_OF, M, bean, stats, crank: () => crankA, steer: () => steerSm, grips: GRIP, steerG, frameG };
  if (!opts.noModel) mountRideModels(api, opts);
  return api;
}
