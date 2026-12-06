// Main lobby: the 3D skate-plaza look (concrete slab with painted lines, coping on the quarter banks, line signs,
// entrance arch, the level-editor gate) plus the six standing leaderboard boards and the ride-up triggers.
// The plaza layout itself (pad, jumps, banks, spots, boards, gate) is plain math in world.js (LOBBY), so Node tests check it.
// Every material here is a MeshStandardMaterial, so the lobby takes the same sun, sky and fog as the rest of the world.
export const LOBBY_BOARD_CATS = rampage => ['time', 'speed', 'air', 'dist', 'tricks', rampage ? 'earned' : 'park'];
const BOARD_TTL = 60, TIME_CYCLE = 8;   // s: cached board results stay fresh for 60 s; the trail-times board shows the next trail every 8 s

export function createLobby({ THREE, scene, LOBBY, terrainH, RAMP, trails, CATS, fetchBoard, label, DIFF }){
  const Y = LOBBY.yaw, H0 = terrainH(LOBBY.x, LOBBY.z), root = new THREE.Group(); root.name = 'lobby'; scene.add(root);
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  const concrete = std({ color: 0xb9b6b0 }), darkCon = std({ color: 0x8f8c87 }), steel = std({ color: 0x9aa2aa, roughness: 0.45, metalness: 0.6 }), paintY = std({ color: 0xf2c230, roughness: 0.7 });
  const canvasTex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); draw(c, w, h);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { t, cv, c }; };
  const place = (o, lx, lz, y = 0, yaw = 0) => { const [x, z] = LOBBY.world(lx, lz); o.position.set(x, H0 + y, z); o.rotation.y = Y + yaw; root.add(o); return o; };
  const shadow = o => { o.traverse(m => { if (m.isMesh){ m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // ---- concrete slab with painted lines (sits 1.5 cm over the flat pad; jumps and banks are drawn on top of it)
  { const S = LOBBY.half * 2, PX = 1024, k = PX / S, L = lx => (lx + LOBBY.half) * k;
    const { t } = canvasTex(PX, PX, (c) => {
      c.fillStyle = '#bdb9b2'; c.fillRect(0, 0, PX, PX);
      for (let i = 0; i < 2600; i++){ const g = 160 + Math.random() * 50 | 0; c.fillStyle = `rgba(${g},${g - 3},${g - 8},0.35)`; c.fillRect(Math.random() * PX, Math.random() * PX, 2 + Math.random() * 3, 2 + Math.random() * 3); }
      c.strokeStyle = 'rgba(90,88,84,0.55)'; c.lineWidth = 1.5;            // expansion joints every 6 m
      for (let v = 0; v <= S; v += 6){ c.beginPath(); c.moveTo(v * k, 0); c.lineTo(v * k, PX); c.stroke(); c.beginPath(); c.moveTo(0, v * k); c.lineTo(PX, v * k); c.stroke(); }
      c.strokeStyle = '#f4f1e8'; c.lineWidth = 6; c.strokeRect(L(-LOBBY.half + 10), L(-LOBBY.half + 10), (S - 20) * k, (S - 20) * k);   // border just inside the banks
      // lane lines either side of each warm-up line, start boxes, and the line colour stripe
      for (const ln of LOBBY.lines){ const col = DIFF[ln.diff].color === '#111' ? '#222222' : DIFF[ln.diff].color;
        c.strokeStyle = '#f4f1e8'; c.lineWidth = 4; c.setLineDash([18, 12]);
        for (const s of [-1, 1]){ c.beginPath(); c.moveTo(L(ln.lx + s * 4.2), L(-31)); c.lineTo(L(ln.lx + s * 4.2), L(31)); c.stroke(); }
        c.setLineDash([]); c.fillStyle = col; c.fillRect(L(ln.lx - 3), L(28.5), 6 * k, 2.5 * k); }
      // spawn box and the yellow way to the editor gate and the boards
      c.strokeStyle = '#f2c230'; c.lineWidth = 7; c.strokeRect(L(5), L(29), 6 * k, 6 * k);
      c.setLineDash([24, 16]); c.beginPath(); c.moveTo(L(8), L(29)); c.lineTo(L(16), L(-20)); c.stroke(); c.setLineDash([]);
      c.save(); c.translate(L(8), L(20)); c.fillStyle = 'rgba(242,194,48,0.95)'; c.font = 'bold 54px "Bebas Neue", Impact, sans-serif'; c.textAlign = 'center'; c.fillText('MAIN LOBBY', 0, 0); c.restore();
      c.save(); c.translate(L(16), L(-17)); c.fillStyle = '#f4f1e8'; c.font = 'bold 30px "Bebas Neue", Impact, sans-serif'; c.textAlign = 'center'; c.fillText('LEVEL EDITOR ↑', 0, 0); c.restore();
      c.save(); c.translate(L(22), L(-4)); c.rotate(Math.PI / 2); c.fillStyle = '#f4f1e8'; c.font = 'bold 30px "Bebas Neue", Impact, sans-serif'; c.textAlign = 'center'; c.fillText('LEADERBOARDS →  RIDE UP TO A BOARD', 0, 0); c.restore();
    });
    const g = new THREE.PlaneGeometry(S, S); g.rotateX(-Math.PI / 2);
    const slab = new THREE.Mesh(g, std({ map: t, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    slab.receiveShadow = true; place(slab, 0, 0, 0.015); }

  // ---- coping pipe along the top of each quarter bank, painted yellow edge on the deck
  for (const f of LOBBY.feats.filter(f => f.bank)){ const len = f.hw * 2;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 8), steel); pipe.rotation.z = Math.PI / 2;
    const grp = new THREE.Group(); grp.add(pipe); pipe.position.set(0, 0, 0);
    const x = f.x + f.dx * 3.5, z = f.z + f.dz * 3.5; grp.position.set(x, terrainH(x, z) + 1.0 + 0.04, z); grp.rotation.y = Math.atan2(-f.dx, -f.dz); root.add(shadow(grp)); }

  // ---- line signs: a concrete post with the difficulty colour and the line name, at each line's start
  for (const ln of LOBBY.lines){ const col = DIFF[ln.diff].color === '#111' ? '#111111' : DIFF[ln.diff].color;
    const { t } = canvasTex(256, 96, (c, w, h) => { c.fillStyle = '#2b2f33'; c.fillRect(0, 0, w, h); c.fillStyle = col; c.fillRect(0, 0, 26, h); c.fillStyle = '#f4f1e8'; c.font = 'bold 40px "Bebas Neue", Impact, sans-serif'; c.textBaseline = 'middle'; c.fillText(ln.name.toUpperCase(), 38, h / 2 + 2); });
    const sign = new THREE.Group(); const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 0.25), darkCon); post.position.y = 1.1; sign.add(post);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.95), std({ map: t, side: THREE.DoubleSide })); panel.position.set(0, 2.4, 0); sign.add(panel);
    place(shadow(sign), ln.lx + 3.4, 30.5, 0, Math.PI); }

  // ---- entrance arch over the path, and the level editor gate
  const arch = (lx, lz, w, h, text, sub, yaw = 0) => { const grp = new THREE.Group();
    for (const s of [-1, 1]){ const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, h, 0.7), concrete); p.position.set(s * w / 2, h / 2, 0); grp.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.5, 0.7), darkCon); beam.position.y = h; grp.add(beam);
    const { t } = canvasTex(512, 128, (c, W, H) => { c.fillStyle = '#2b2f33'; c.fillRect(0, 0, W, H); c.strokeStyle = '#f2c230'; c.lineWidth = 8; c.strokeRect(6, 6, W - 12, H - 12);
      c.fillStyle = '#f4f1e8'; c.textAlign = 'center'; c.font = 'bold 64px "Bebas Neue", Impact, sans-serif'; c.fillText(text, W / 2, sub ? 70 : 88); if (sub){ c.font = 'bold 30px "Barlow Condensed", sans-serif'; c.fillStyle = '#f2c230'; c.fillText(sub, W / 2, 108); } });
    const pm = std({ map: t, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15 });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, w * 0.9 / 4), pm); panel.position.set(0, h + 0.25 + w * 0.9 / 8, 0); grp.add(panel);
    return place(shadow(grp), lx, lz, 0, yaw); };
  { const [elx, elz] = [11, LOBBY.half - 1]; arch(elx, elz, 9, 4.2, "GRIP 'N RIP", 'MAIN LOBBY', 0); }
  { const G = LOBBY.gate; arch(G.lx, G.lz, G.half * 2 + 0.6, 3.6, 'LEVEL EDITOR', 'RIDE THROUGH TO BUILD', 0);
    // a painted mat under the gate
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(G.half * 2, 2.4), paintY); mat.rotation.order = 'YXZ'; mat.rotation.x = -Math.PI / 2; place(mat, G.lx, G.lz, 0.03); }

  // ---- leaderboard boards
  const cats = LOBBY_BOARD_CATS(RAMP), cache = new Map();
  const boards = LOBBY.boards.map((B, i) => {
    const cat = cats[i], C = CATS.find(c => c.id === cat);
    const { t, cv, c } = canvasTex(512, 384, () => {});
    const grp = new THREE.Group();
    for (const s of [-1, 1]){ const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.4, 0.3), darkCon); p.position.set(s * 2.15, 2.2, 0); grp.add(p); }
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.4, 0.18), concrete); back.position.set(0, 2.9, -0.1); grp.add(back);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 3.2), std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.18 })); face.position.set(0, 2.9, 0.005); grp.add(face);
    const [x, z] = [B.x, B.z]; grp.position.set(x, terrainH(x, z), z); grp.rotation.y = B.yaw; root.add(shadow(grp));
    return { ...B, cat, C, t, cv, c, trail: 0, shownKey: '', cycleT: 0 };
  });
  const key = (cat, trail) => `${cat}|${RAMP ? 1 : 0}|${trail}`;
  function getBoard(cat, trail, now){ const k = key(cat, trail), e = cache.get(k);
    if (e && (e.pending || now - e.t < BOARD_TTL)) return e;
    const n = { t: now, pending: true, res: e ? e.res : undefined, fetches: (e ? e.fetches : 0) + 1 }; cache.set(k, n);
    Promise.resolve(fetchBoard ? fetchBoard(cat, RAMP ? 1 : 0, trail) : null).catch(() => null).then(r => { n.pending = false; n.t = performance.now() / 1000; n.res = r && r.ok ? r : null; n.ok = !!(r && r.ok); n.done = true; });
    return n; }
  function draw(b, e){ const c = b.c, W = 512, H = 384;
    c.fillStyle = '#23272b'; c.fillRect(0, 0, W, H); c.strokeStyle = '#f2c230'; c.lineWidth = 8; c.strokeRect(4, 4, W - 8, H - 8);
    c.fillStyle = '#f2c230'; c.font = 'bold 44px "Bebas Neue", Impact, sans-serif'; c.textAlign = 'left'; c.fillText(b.C.label.toUpperCase(), 22, 52);
    c.fillStyle = '#cfd5da'; c.font = 'bold 24px "Barlow Condensed", sans-serif';
    c.fillText(b.C.per === 'trail' ? (trails[b.trail] || {}).name.toUpperCase() + (b.cat === 'time' ? '  ·  CHANGES EVERY FEW SECONDS' : '') : (b.cat === 'park' ? 'DIRT JUMP PARK  ·  ALL RIDERS' : 'ALL RIDERS'), 22, 84);
    if (!e || (e.pending && e.res === undefined)){ c.fillStyle = '#f4f1e8'; c.font = 'bold 40px "Bebas Neue", Impact, sans-serif'; c.fillText('LOADING…', 22, 200); }
    else if (!e.res){ c.fillStyle = '#ff8a6b'; c.font = 'bold 64px "Bebas Neue", Impact, sans-serif'; c.fillText('OFFLINE', 22, 200);
      c.fillStyle = '#cfd5da'; c.font = 'bold 26px "Barlow Condensed", sans-serif'; c.fillText("Leaderboards can't load right now.", 22, 240); c.fillText('They try again every minute.', 22, 272); }
    else { const top = (e.res.top || []).slice(0, 5);
      if (!top.length){ c.fillStyle = '#f4f1e8'; c.font = 'bold 34px "Bebas Neue", Impact, sans-serif'; c.fillText('NO TIMES YET — BE THE FIRST!', 22, 200); }
      top.forEach((r, k) => { const y = 132 + k * 46; c.fillStyle = k === 0 ? '#f2c230' : '#f4f1e8'; c.font = 'bold 34px "Bebas Neue", Impact, sans-serif';
        c.textAlign = 'left'; c.fillText('#' + r.rank, 22, y); let nm = (label ? label(r) : 'Rider') + (r.me ? ' (YOU)' : ''); if (nm.length > 22) nm = nm.slice(0, 21) + '…'; c.fillText(nm.toUpperCase(), 92, y);
        c.textAlign = 'right'; c.fillText(b.C.fmt(r.v), W - 22, y); c.textAlign = 'left'; }); }
    c.fillStyle = '#9aa3aa'; c.font = 'bold 22px "Barlow Condensed", sans-serif'; c.textAlign = 'left'; c.fillText('RIDE UP TO THIS BOARD TO SEE THE TOP 20', 22, H - 22);
    b.t.needsUpdate = true; }
  let near = false;
  function update(dt, S){
    const [lx, lz] = LOBBY.local(S.x, S.z), inside = Math.abs(lx) < LOBBY.half + 120 && Math.abs(lz) < LOBBY.half + 120;
    near = inside; if (!inside) return;
    const now = performance.now() / 1000;
    for (const b of boards){
      if (b.C.per === 'trail'){ b.cycleT += dt; if (b.cycleT >= TIME_CYCLE){ b.cycleT = 0; b.trail = (b.trail + 1) % trails.length; } }
      const e = getBoard(b.cat, b.C.per === 'trail' ? b.trail : 0, now), k = `${b.trail}|${e.t}|${e.pending}|${e.done ? (e.res ? 1 : 0) : -1}`;
      if (k !== b.shownKey){ b.shownKey = k; draw(b, e); } } }
  // ride-up triggers: a board opens when you roll onto the painted spot in front of it; it re-arms once you leave.
  const armed = boards.map(() => true); let gateArmed = true, gateCool = 0;
  function triggers(S, dt){ gateCool = Math.max(0, gateCool - dt);
    if (S.air || S.lift || S.crashT > 0) return null;
    for (const b of boards){ const d = Math.hypot(S.x - b.fx, S.z - b.fz); if (d > 6) armed[b.i] = true; else if (d < 2.6 && armed[b.i]){ armed[b.i] = false; return { board: b }; } }
    const G = LOBBY.gate, [lx, lz] = LOBBY.local(S.x, S.z), gl = lx - G.lx, ga = lz - G.lz;
    if (Math.abs(gl) > G.half + 2 || Math.abs(ga) > 4) gateArmed = true;
    else if (gateArmed && gateCool <= 0 && Math.abs(gl) < G.half && Math.abs(ga) < 0.9){ gateArmed = false; gateCool = 2; return { gate: true }; }
    return null; }
  function rearm(){ gateArmed = false; gateCool = 3; armed.fill(false); }
  return { root, boards, update, triggers, rearm, cache, refreshAll(){ cache.clear(); for (const b of boards) b.shownKey = ''; }, near: () => near };
}
