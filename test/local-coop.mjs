// Local co-op pieces that run without a browser: the input sources (keyboard + mouse, the second keyboard
// layout, gamepads: deadzones, aiming, button presses), the zoom that fits the players on screen, the shared
// screen leash, and the sim reading players' own input records (stick aim fires, mouse look doesn't).
import { keyAction, readKbm, readKb2, readPad, padPresses, padMask, PAD, KEYS, PICK_HINTS } from '../src/ui/sources.js';
import { view, setViewSize, setZoom, fitZoom, ZOOM_MIN } from '../src/core/view.js';
import { newGame, step } from '../src/sim/game.js';
import { G } from '../src/sim/state.js';
import { LEASH_R } from '../src/sim/players.js';
import { input, newInput } from '../src/core/input.js';
import { clearAll } from '../src/core/events.js';
import { STEP } from '../src/data/constants.js';

let fails = 0, count = 0;
function check(name, fn) {
  count++;
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 3).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
function pad(axes, down) {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: (down || []).includes(i), value: (down || []).includes(i) ? 1 : 0 }));
  return { index: 0, connected: true, axes: axes || [0, 0, 0, 0], buttons };
}

/* ---------- sources ---------- */
check('keys mean different things in play and in the lobby (Space: dash in play, join in the lobby)', () => {
  const r = [keyAction('kbm', 'Space'), keyAction('kbm', 'Space', true), keyAction('kb2', 'NumpadMultiply'), keyAction('kb2', 'ControlRight', true),
    keyAction('kb2', 'ArrowRight', true), keyAction('kbm', 'KeyE'), keyAction('kbm', 'ArrowLeft'), keyAction('pad', 'Space')];
  return [r.join() === 'dash,join,pick1,join,next,tree,,', r.join()];
});
check('no key is shared between the two keyboard layouts', () => {
  const a = new Set(Object.values(KEYS.kbm).flat()), b = Object.values(KEYS.kb2).flat();
  const both = b.filter(k => a.has(k));
  return [!both.length && PICK_HINTS.kb2.length === 3, both.join() || 'none shared'];
});
check('keyboard + mouse: WASD moves (diagonals normalised), the mouse turns the gun without firing unless held', () => {
  const inp = newInput(), p = { x: 100, y: 100 };
  readKbm({ KeyW: true, KeyD: true }, inp, p, 100, 300, false);
  const a = { mx: inp.move.vx, my: inp.move.vy, mag: inp.move.mag, look: [inp.look.vx, inp.look.vy], fire: inp.fire, aim: inp.aim };
  readKbm({}, inp, p, 100, 300, true);
  return [near(a.mx, Math.SQRT1_2) && near(a.my, -Math.SQRT1_2) && near(a.mag, 1) && near(a.look[1], 1) && !a.fire && a.aim === null && inp.fire && inp.move.mag === 0, JSON.stringify(a)];
});
check('second keyboard: arrows move; numpad aims in eight directions and fires; nothing held: no aim', () => {
  const inp = newInput();
  readKb2({ ArrowLeft: true, Numpad9: true }, inp);
  const a = { mx: inp.move.vx, ax: inp.aim.vx, ay: inp.aim.vy, mag: inp.aim.mag };
  readKb2({ Numpad4: true, Numpad8: true }, inp);
  const b = { ax: inp.aim.vx, ay: inp.aim.vy };
  readKb2({}, inp);
  return [a.mx === -1 && near(a.ax, Math.SQRT1_2) && near(a.ay, -Math.SQRT1_2) && a.mag === 1 && near(b.ax, -Math.SQRT1_2) && near(b.ay, -Math.SQRT1_2) && inp.aim === null, JSON.stringify({ a, b })];
});
check('gamepad sticks: radial deadzones (0.22 move, 0.35 aim), full travel is full speed, RT fires along the last aim', () => {
  const inp = newInput();
  readPad(pad([0.15, 0.1, 0.3, 0]), inp);
  const dead = inp.move.mag === 0 && inp.aim === null;
  readPad(pad([1, 0, 0, -1]), inp);
  const full = near(inp.move.mag, 1) && inp.move.vx === 1 && near(inp.aim.vy, -1) && inp.aim.mag === 1;
  readPad(pad([0.61, 0, 0, 0], [PAD.RT]), inp);
  const half = near(inp.move.mag, 0.5) && inp.aim === null && inp.fire && near(inp.look.vy, -1);
  return [dead && full && half, JSON.stringify({ dead, full, half })];
});
check('gamepad buttons: presses are reported once (edge), a disconnected pad stops the player', () => {
  const p1 = padPresses(pad(null, [PAD.RB, PAD.Y]), 0);
  const p2 = padPresses(pad(null, [PAD.RB, PAD.Y]), p1.mask);
  const p3 = padPresses(pad(null, [PAD.Y, PAD.UP]), p2.mask);
  const inp = newInput(); inp.move = { vx: 1, vy: 0, mag: 1 };
  readPad({ connected: false }, inp);
  return [p1.presses.join() === 'Y,RB' && p2.presses.length === 0 && p3.presses.join() === 'UP' && inp.move.mag === 0 && padMask(null) === 0,
    `${p1.presses} / ${p2.presses} / ${p3.presses}`];
});

/* ---------- zoom ---------- */
check('zoom: 1 when the team fits, smaller when spread, never below the minimum; the larger HUD band counts both ways', () => {
  setViewSize(1280, 720, 1); setZoom(1);
  const z1 = fitZoom(400, 300, 90, 16, 120), z2 = fitZoom(1800, 400, 90, 16, 120), z3 = fitZoom(9000, 9000, 90, 16, 120);
  const z4 = fitZoom(400, 600, 90, 16, 0), z5 = fitZoom(400, 600, 90, 16, 200);
  setZoom(0.7); const vs = view.VS; setZoom(1);
  return [z1 === 1 && z2 < 1 && z2 > ZOOM_MIN && z3 === ZOOM_MIN && z5 < z4 && near(vs, view.VS0 * 0.7), [z1, z2.toFixed(3), z3, z4.toFixed(3), z5.toFixed(3)].join(' ')];
});

/* ---------- sim: local co-op ---------- */
function quiet(local, chs) {
  clearAll();
  newGame(chs || ['scout', 'gunner'], 31, local ? { local: true } : undefined);
  G.waveState = 'inter'; G.interT = 1e9;
  return G.players;
}
check('a local co-op run gives every player (P1 too) their own input record; alone, P1 keeps the shared one', () => {
  const ps = quiet(true);
  const own = ps.every(p => p.input !== input) && ps[0].input !== ps[1].input && G.shareScreen;
  const solo = quiet(false, ['scout'])[0].input === input && !G.shareScreen;
  const online = quiet(false); const notShared = !G.shareScreen;
  return [own && solo && notShared, JSON.stringify({ own, solo, notShared })];
});
check('the sim: a stick aim fires; a mouse look turns without firing until fire is held', () => {
  const [a, b] = quiet(true);
  a.input.look = { vx: 0, vy: 1 }; a.input.fire = false;
  b.input.aim = { vx: -1, vy: 0, mag: 1 };
  const n0 = G.bullets.length;
  for (let i = 0; i < 30; i++) step(STEP);
  const own = o => G.bullets.filter(s => s.owner === o).length;
  const noFireA = own(0) === 0 && near(a.aim, Math.PI / 2), bFired = own(1) > 0 && near(Math.abs(b.aim), Math.PI);
  a.input.fire = true;
  for (let i = 0; i < 30; i++) step(STEP);
  return [noFireA && bFired && own(0) > 0, JSON.stringify({ noFireA, bFired, aShots: own(0), n0 })];
});
check('the leash (local co-op only) draws a straying player back toward the team', () => {
  let ps = quiet(true);
  ps[0].x = -800; ps[1].x = 800; ps[0].y = ps[1].y = 0;
  for (let i = 0; i < 120; i++) { ps[0].input.move = { vx: -1, vy: 0, mag: 1 }; ps[1].input.move = { vx: 1, vy: 0, mag: 1 }; step(STEP); }
  const span = ps[1].x - ps[0].x;
  ps = quiet(false);
  ps[0].x = -800; ps[1].x = 800;
  for (let i = 0; i < 120; i++) step(STEP);
  const free = ps[1].x - ps[0].x;
  return [span <= 2 * LEASH_R + 40 && free > 1500, `local span ${span.toFixed(0)} (leash ${LEASH_R} from the middle), online span ${free.toFixed(0)}`];
});

console.log(`\nlocal-coop: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);
