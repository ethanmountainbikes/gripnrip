// On-screen sticks and buttons for phones and tablets. Hidden on desktop and while menus are open.
export function touchWanted(){
  return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
}

export function createTouch(onPress){
  const state = {
    lx: 0, ly: 0, rx: 0, ry: 0,
    pedal: 0, brake: 0, pump: false, pop: false,
    trick: false, marker: false, camera: false, pause: false, jump: false,
  };
  if (!touchWanted()) return { state, active: false, root: null, setVisible(){} };

  const root = document.createElement('div');
  root.id = 'touchPad';
  root.innerHTML = `
    <div class="ttop">
      <button type="button" class="tpill" data-act="marker">Marker</button>
      <button type="button" class="tpill" data-act="camera">Cam</button>
      <button type="button" class="tpill" data-act="respawn">Respawn</button>
      <button type="button" class="tpill" data-act="map">Map</button>
      <button type="button" class="tpill tpause" data-act="pause">Pause</button>
    </div>
    <div class="tstick" data-stick="l"><span>STEER</span><i></i></div>
    <div class="tstick" data-stick="r"><span>WHIP / PUMP</span><i></i></div>
    <div class="tleft">
      <button type="button" class="tact tbrake" data-act="brake">Brake</button>
    </div>
    <div class="tright">
      <button type="button" class="tact ttrick" data-act="trick">Trick</button>
      <button type="button" class="tact tjump" data-act="jump">Jump</button>
      <button type="button" class="tact tpedal" data-act="pedal">Pedal</button>
    </div>`;
  document.body.appendChild(root);

  const style = document.createElement('style');
  style.textContent = `
    #touchPad{position:fixed;inset:0;z-index:35;pointer-events:none;user-select:none;-webkit-user-select:none}
    body:not(.touch-ui) #touchPad, body.touch-hide #touchPad{display:none!important}
    body.touch-ui #speedo{right:142px!important;bottom:10px!important;transform:scale(.82);transform-origin:bottom right}
    body.touch-ui #airHud, body.touch-ui #airtime{left:142px!important;bottom:12px!important}
    #touchPad .ttop{pointer-events:auto;position:absolute;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;gap:6px;flex-wrap:nowrap}
    #touchPad .tpill{min-width:54px;min-height:36px;padding:0 10px;border:1px solid rgba(243,233,210,.32);border-radius:999px;background:rgba(16,20,16,.72);color:#f3e9d2;font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.04em;touch-action:none}
    #touchPad .tpill.on{background:rgba(255,176,32,.9);color:#141814}
    #touchPad .tstick{pointer-events:auto;position:absolute;bottom:max(14px,env(safe-area-inset-bottom));width:124px;height:124px;border-radius:50%;background:rgba(12,16,12,.38);border:2px solid rgba(243,233,210,.45);touch-action:none}
    #touchPad .tstick[data-stick=l]{left:max(16px,env(safe-area-inset-left))}
    #touchPad .tstick[data-stick=r]{right:max(16px,env(safe-area-inset-right))}
    #touchPad .tstick span{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);font:700 10px "Barlow Condensed",sans-serif;letter-spacing:.08em;color:rgba(243,233,210,.55);pointer-events:none}
    #touchPad .tstick i{position:absolute;left:50%;top:50%;width:50px;height:50px;margin:-25px 0 0 -25px;border-radius:50%;background:rgba(255,176,32,.86);box-shadow:0 2px 10px rgba(0,0,0,.45);pointer-events:none}
    #touchPad .tleft{pointer-events:auto;position:absolute;left:max(20px,env(safe-area-inset-left));bottom:calc(max(14px,env(safe-area-inset-bottom)) + 136px);display:flex;gap:8px}
    #touchPad .tright{pointer-events:auto;position:absolute;right:max(18px,env(safe-area-inset-right));bottom:calc(max(14px,env(safe-area-inset-bottom)) + 136px);display:flex;gap:8px;align-items:flex-end}
    #touchPad .tact{min-width:66px;min-height:48px;padding:0 12px;border:1.5px solid rgba(243,233,210,.42);border-radius:12px;background:rgba(16,20,16,.76);color:#f3e9d2;font:700 15px "Barlow Condensed",sans-serif;letter-spacing:.04em;touch-action:none}
    #touchPad .tact.tpedal{background:rgba(46,125,50,.84);border-color:rgba(176,245,180,.55)}
    #touchPad .tact.tbrake{background:rgba(166,44,44,.82);border-color:rgba(255,170,170,.5)}
    #touchPad .tact.tjump{background:rgba(220,132,20,.86);border-color:rgba(255,228,150,.6)}
    #touchPad .tact.on{transform:scale(.95);filter:brightness(1.22)}
    @media (max-height: 460px){
      #touchPad .tstick{width:108px;height:108px}
      #touchPad .tstick i{width:44px;height:44px;margin:-22px 0 0 -22px}
      #touchPad .tleft, #touchPad .tright{bottom:calc(max(10px,env(safe-area-inset-bottom)) + 118px)}
      #touchPad .tact{min-width:58px;min-height:42px;font-size:14px}
      #touchPad .tpill{min-height:32px;font-size:12px;padding:0 8px}
      #menuPanel{max-height:86vh;overflow-y:auto;-webkit-overflow-scrolling:touch}
      #shop{max-height:92vh;overflow-y:auto;-webkit-overflow-scrolling:touch}
    }
    #menu button, #menuPanel li, #shop .bike, #shop .tab, #shop button, #editor button, #overlay, #help button, #setupScreen button, #setupScreen input{touch-action:manipulation}
  `;
  document.head.appendChild(style);

  const sticks = {
    l: { id: null, el: root.querySelector('[data-stick=l]') },
    r: { id: null, el: root.querySelector('[data-stick=r]') },
  };
  const btnPointers = new Map(); // pointerId -> { act, btn }
  const holdCounts = { pedal: 0, brake: 0, jump: 0, trick: 0 };

  const syncHolds = () => {
    state.pedal = holdCounts.pedal > 0 ? 1 : 0;
    state.brake = holdCounts.brake > 0 ? 1 : 0;
    state.pump = holdCounts.jump > 0;
    state.trick = holdCounts.trick > 0;
  };

  const setStick = (which, x, y) => {
    const s = sticks[which], r = s.el.getBoundingClientRect();
    let dx = (x - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (y - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > 1){ dx /= m; dy /= m; }
    if (which === 'l'){ state.lx = dx; state.ly = dy; }
    else { state.rx = dx; state.ry = dy; }
    const maxPx = r.width * 0.28;
    s.el.querySelector('i').style.transform = `translate(${dx * maxPx}px, ${dy * maxPx}px)`;
  };

  const clearStick = which => {
    sticks[which].id = null;
    if (which === 'l'){ state.lx = 0; state.ly = 0; }
    else { state.rx = 0; state.ry = 0; }
    sticks[which].el.querySelector('i').style.transform = '';
  };

  const releaseAll = () => {
    clearStick('l');
    clearStick('r');
    for (const { btn } of btnPointers.values()) btn.classList.remove('on');
    btnPointers.clear();
    holdCounts.pedal = holdCounts.brake = holdCounts.jump = holdCounts.trick = 0;
    state.jump = false; state.pop = false; state.marker = false;
    syncHolds();
  };

  root.addEventListener('pointerdown', e => {
    const stick = e.target.closest('.tstick');
    if (stick){
      const which = stick.dataset.stick;
      if (sticks[which].id !== null) return;
      sticks[which].id = e.pointerId;
      try { stick.setPointerCapture(e.pointerId); } catch {}
      setStick(which, e.clientX, e.clientY);
      e.preventDefault();
      return;
    }
    const btn = e.target.closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    btnPointers.set(e.pointerId, { act, btn });
    btn.classList.add('on');
    try { btn.setPointerCapture(e.pointerId); } catch {}
    if (act === 'pedal' || act === 'brake' || act === 'jump' || act === 'trick'){
      holdCounts[act]++;
      if (act === 'jump') state.jump = true;
      syncHolds();
    }
    e.preventDefault();
  });

  root.addEventListener('pointermove', e => {
    for (const which of ['l', 'r']){
      if (sticks[which].id === e.pointerId){
        setStick(which, e.clientX, e.clientY);
        e.preventDefault();
      }
    }
  });

  const end = e => {
    for (const which of ['l', 'r']){
      if (sticks[which].id === e.pointerId) clearStick(which);
    }
    const rec = btnPointers.get(e.pointerId);
    if (!rec) return;
    btnPointers.delete(e.pointerId);
    rec.btn.classList.remove('on');
    const { act } = rec;
    if (act === 'pedal' || act === 'brake' || act === 'jump' || act === 'trick'){
      holdCounts[act] = Math.max(0, holdCounts[act] - 1);
      if (act === 'jump' && holdCounts.jump === 0){ state.jump = false; state.pop = true; }
      syncHolds();
      return;
    }
    if (e.type === 'pointercancel') return;
    if (act === 'marker') state.marker = true;
    else if (act === 'camera' && onPress) onPress('KeyV');
    else if (act === 'pause' && onPress) onPress('KeyP');
    else if (act === 'respawn' && onPress) onPress('KeyR');
    else if (act === 'map' && onPress) onPress('KeyM');
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  window.addEventListener('blur', releaseAll);

  let shown = true;
  const setVisible = v => {
    const next = !!v;
    if (next === shown) return;
    shown = next;
    document.body.classList.toggle('touch-hide', !shown);
    if (!shown) releaseAll();
  };

  document.body.classList.add('touch-ui');
  return { state, active: true, root, setVisible };
}
