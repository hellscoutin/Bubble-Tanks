// Local co-op input sources, as pure functions (no DOM) so they run under test: each reads a device into a
// player's own input record (core/input.js newInput()) and reports one-shot presses.
//
//   kbm  keyboard + mouse: WASD move, mouse aims, click (or auto-fire) fires, Space / Left Shift dash, Q Overdrive,
//        1-3 upgrade picks, E upgrade tree
//   kb2  second keyboard layout: arrows move, numpad 1-9 aim and fire (eight directions), Right Ctrl / Right Shift
//        dash, Numpad Enter / Numpad 0 Overdrive, Numpad / * - upgrade picks, Numpad + upgrade tree
//   pad  a standard-mapping gamepad: left stick moves, right stick aims and fires (or RT fires where you last
//        aimed), RB dash, Y Overdrive, D-pad left / up / right upgrade picks, Back (View) upgrade tree, Start pause
export const SRC_NAMES = { kbm: 'Keyboard + mouse', kb2: 'Second keyboard', pad: 'Gamepad' };

export const KEYS = {
  kbm: { dash: ['Space', 'ShiftLeft'], od: ['KeyQ'], picks: ['Digit1', 'Digit2', 'Digit3'], tree: ['KeyE'],
    join: ['Space'], start: ['Enter'], prev: ['KeyA'], next: ['KeyD'], leave: ['Backspace'] },
  kb2: { dash: ['ControlRight', 'ShiftRight'], od: ['NumpadEnter', 'Numpad0'], picks: ['NumpadDivide', 'NumpadMultiply', 'NumpadSubtract'],
    tree: ['NumpadAdd'], join: ['ControlRight'], start: ['NumpadEnter'], prev: ['ArrowLeft'], next: ['ArrowRight'], leave: ['NumpadDecimal'] }
};
// What each source's pick keys look like on the tray cards.
export const PICK_HINTS = { kbm: ['1', '2', '3'], kb2: ['/', '*', '−'], pad: ['◀', '▲', '▶'] };

const PLAY_ACTIONS = ['dash', 'od', 'picks', 'tree'], LOBBY_ACTIONS = ['join', 'start', 'prev', 'next', 'leave'];
// What a key code means for a keyboard source, in play (dash, od, pick0-2, tree) or in the lobby (join, start,
// prev, next, leave); null if nothing.
export function keyAction(src, code, lobby) {
  const K = KEYS[src];
  if (!K) return null;
  for (const a of lobby ? LOBBY_ACTIONS : PLAY_ACTIONS) {
    const i = K[a].indexOf(code);
    if (i >= 0) return a === 'picks' ? 'pick' + i : a;
  }
  return null;
}

const KB2_AIM = { Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1] };

function setMove(inp, x, y) {
  const l = Math.hypot(x, y);
  const m = inp.move || (inp.move = { vx: 0, vy: 0, mag: 0 });
  if (l < 1e-6) { m.vx = 0; m.vy = 0; m.mag = 0; return; }
  const k = l > 1 ? 1 / l : 1;
  m.vx = x * k; m.vy = y * k; m.mag = Math.min(1, l);
}
function keyAxes(keys, left, right, up, down) {
  return [(keys[right] ? 1 : 0) - (keys[left] ? 1 : 0), (keys[down] ? 1 : 0) - (keys[up] ? 1 : 0)];
}

// Keyboard + mouse. (wx, wy): the mouse in world space; fire: mouse held or auto-fire on.
export function readKbm(keys, inp, p, wx, wy, fire) {
  inp.last = 'pad';
  const [x, y] = keyAxes(keys, 'KeyA', 'KeyD', 'KeyW', 'KeyS');
  setMove(inp, x, y);
  const lk = inp.look || (inp.look = { vx: 1, vy: 0 });
  const dx = wx - p.x, dy = wy - p.y, l = Math.hypot(dx, dy);
  if (l > 1) { lk.vx = dx / l; lk.vy = dy / l; }
  inp.aim = null;
  inp.fire = !!fire;
}

// Second keyboard: arrows move; any numpad direction aims that way and fires.
export function readKb2(keys, inp) {
  inp.last = 'pad';
  const [x, y] = keyAxes(keys, 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown');
  setMove(inp, x, y);
  let ax = 0, ay = 0;
  for (const k in KB2_AIM) if (keys[k]) { ax += KB2_AIM[k][0]; ay += KB2_AIM[k][1]; }
  const l = Math.hypot(ax, ay);
  if (l > 0) {
    const a = inp.aimRec || (inp.aimRec = { vx: 1, vy: 0, mag: 1 });
    a.vx = ax / l; a.vy = ay / l; a.mag = 1;
    inp.aim = a;
    const lk = inp.look || (inp.look = { vx: 1, vy: 0 });
    lk.vx = a.vx; lk.vy = a.vy;
  } else inp.aim = null;
  inp.fire = false;
}

export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export const STICK_DZ = 0.22, AIM_DZ = 0.35;
function pressed(gp, i) { const b = gp.buttons && gp.buttons[i]; return !!b && (b.pressed || b.value > 0.5); }
// Radial deadzone, rescaled so full travel is full speed.
function stick(x, y, dz) {
  const l = Math.hypot(x, y);
  if (l < dz) return [0, 0, 0];
  const m = Math.min(1, (l - dz) / (1 - dz));
  return [x / l * m, y / l * m, m];
}
// The buttons down right now, as a bit mask (for edge detection between polls).
export function padMask(gp) {
  let m = 0;
  if (!gp || !gp.buttons) return 0;
  for (let i = 0; i < gp.buttons.length && i < 31; i++) if (pressed(gp, i)) m |= 1 << i;
  return m;
}
// Buttons that went down since `prev` (a mask from padMask), by name.
export function padPresses(gp, prev) {
  const now = padMask(gp), down = now & ~prev, out = [];
  for (const k in PAD) if (down & (1 << PAD[k])) out.push(k);
  return { mask: now, presses: out };
}
// Gamepad sticks and triggers into the input record. Returns the stick x for menus (chassis cycling).
export function readPad(gp, inp) {
  inp.last = 'pad';
  if (!gp || !gp.connected) { setMove(inp, 0, 0); inp.aim = null; inp.fire = false; return 0; }
  const ax = gp.axes || [];
  const [mx, my] = stick(ax[0] || 0, ax[1] || 0, STICK_DZ);
  setMove(inp, mx, my);
  const [rx, ry, rm] = stick(ax[2] || 0, ax[3] || 0, AIM_DZ);
  const lk = inp.look || (inp.look = { vx: 1, vy: 0 });
  if (rm > 0) {
    const a = inp.aimRec || (inp.aimRec = { vx: 1, vy: 0, mag: 1 });
    const l = Math.hypot(rx, ry);
    a.vx = rx / l; a.vy = ry / l; a.mag = 1;
    inp.aim = a; lk.vx = a.vx; lk.vy = a.vy;
  } else inp.aim = null;
  inp.fire = pressed(gp, PAD.RT);
  return ax[0] || 0;
}
