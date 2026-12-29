// On-screen sticks and buttons for phones and tablets. Hidden on desktop.
export function touchWanted(){
  return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
}

export function createTouch(onPress){
  const state = { lx: 0, ly: 0, rx: 0, ry: 0, pedal: 0, brake: 0, pump: false, pop: false, marker: false, camera: false, pause: false, jump: false };
  if (!touchWanted()) return { state, active: false };
  const root = document.createElement('div');
  root.id = 'touchPad';
  root.innerHTML = `
    <div class="tstick" data-stick="l"><i></i></div>
    <div class="tstick" data-stick="r"><i></i></div>
    <div class="tbtns">
      <button type="button" data-act="pedal">Pedal</button>
      <button type="button" data-act="brake">Brake</button>
      <button type="button" data-act="jump">Jump</button>
      <button type="button" data-act="marker">Marker</button>
      <button type="button" data-act="camera">Cam</button>
      <button type="button" data-act="pause">Pause</button>
    </div>`;
  document.body.appendChild(root);
  const style = document.createElement('style');
  style.textContent = `
    #touchPad{position:fixed;inset:0;z-index:35;pointer-events:none}
    #touchPad .tstick{pointer-events:auto;position:absolute;bottom:18px;width:132px;height:132px;border-radius:50%;background:rgba(12,16,12,.38);border:2px solid rgba(243,233,210,.45);touch-action:none}
    #touchPad .tstick[data-stick=l]{left:16px}
    #touchPad .tstick[data-stick=r]{right:16px}
    #touchPad .tstick i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(255,176,32,.85)}
    #touchPad .tbtns{pointer-events:auto;position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:46vw}
    #touchPad button{min-width:64px;min-height:44px;border:0;border-radius:8px;background:rgba(16,20,16,.78);color:#f3e9d2;font:700 15px "Barlow Condensed",sans-serif;touch-action:none}
    #menu button, #shop .bike, #shop .tab, #editor button, #overlay{touch-action:manipulation}
    body:not(.touch-ui) #touchPad{display:none}
  `;
  document.head.appendChild(style);
  const sticks = { l: { id: null, el: root.querySelector('[data-stick=l]') }, r: { id: null, el: root.querySelector('[data-stick=r]') } };
  const setStick = (which, x, y) => {
    const s = sticks[which], r = s.el.getBoundingClientRect();
    let dx = (x - (r.left + r.width / 2)) / (r.width / 2), dy = (y - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy); if (m > 1){ dx /= m; dy /= m; }
    if (which === 'l'){ state.lx = dx; state.ly = dy; } else { state.rx = dx; state.ry = dy; }
    const knob = s.el.querySelector('i');
    knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
  };
  const clearStick = which => {
    sticks[which].id = null;
    if (which === 'l'){ state.lx = 0; state.ly = 0; } else { state.rx = 0; state.ry = 0; }
    sticks[which].el.querySelector('i').style.transform = '';
  };
  root.addEventListener('pointerdown', e => {
    const stick = e.target.closest('.tstick');
    if (stick){ const which = stick.dataset.stick; sticks[which].id = e.pointerId; stick.setPointerCapture(e.pointerId); setStick(which, e.clientX, e.clientY); e.preventDefault(); return; }
    const btn = e.target.closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'pedal') state.pedal = 1;
    if (act === 'brake') state.brake = 1;
    if (act === 'jump'){ state.pump = true; state.jump = true; }
    e.preventDefault();
  });
  root.addEventListener('pointermove', e => {
    for (const which of ['l', 'r']) if (sticks[which].id === e.pointerId) setStick(which, e.clientX, e.clientY);
  });
  const end = e => {
    for (const which of ['l', 'r']) if (sticks[which].id === e.pointerId) clearStick(which);
    const btn = e.target.closest && e.target.closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'pedal') state.pedal = 0;
    if (act === 'brake') state.brake = 0;
    if (act === 'jump'){ state.pump = false; state.pop = true; }
    if (act === 'marker') state.marker = true;
    if (act === 'camera' && onPress) onPress('KeyV');
    if (act === 'pause' && onPress) onPress('KeyP');
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  document.body.classList.add('touch-ui');
  return { state, active: true, root };
}
