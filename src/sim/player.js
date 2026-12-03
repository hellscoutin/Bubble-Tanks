// A player's tank: input, movement, dashing, the main gun and timers. Build-specific behaviour (abilities,
// on-fire extras, dynamic bonuses) comes from that player's active effects (p.active, from sim/effects/).
// Each function takes the player; omitted, it is player 0.
import { G } from './state.js';
import { isUp } from './players.js';
import { nearestEnemy, spawnShot } from './combat.js';
import { addPart, emitCount, sound } from './fx.js';
import { emit } from '../core/events.js';
import { rand } from '../core/rng.js';
import { angDiff, crand } from '../core/math.js';
import { screenToWorldX, screenToWorldY } from '../core/view.js';
import { ARENA_R } from '../data/constants.js';
import { odActive, triggerOD } from './overdrive.js';

export function tryDash(ix, iy, p) {
  p = p || G.players[0];
  const s = p.s;
  if (p.charges < 1 || G.dead || !isUp(p)) return;
  let l = Math.hypot(ix, iy);
  if (l < 0.2) { ix = Math.cos(p.aim); iy = Math.sin(p.aim); l = 1; }
  p.dashX = ix / l; p.dashY = iy / l;
  p.charges--;
  if (p.dashCd <= 0) p.dashCd = s.dashCd;
  p.dashT = s.dashTime; p.invuln = Math.max(p.invuln, s.dashTime + 0.1);
  emit('dash', p);
  const hs = p.active.onDash;
  for (let i = 0; i < hs.length; i++) hs[i].onDash(p);
}

const FIRE = { echo: false, ca: 0, sa: 0, col: '' };
// `age` is how long ago (s) this volley was due; it advances the new shots so several volleys fired in one
// step spread out along their path instead of stacking on the muzzle.
export function firePlayer(echo, age, p) {
  p = p || G.players[0];
  const s = p.s, n = s.barrels, first = G.bullets.length;
  const ca = Math.cos(p.aim), sa = Math.sin(p.aim);
  p.shotCount++;
  const surge = s.surgeN > 0 && p.shotCount % s.surgeN === 0;
  const col = surge ? '#fff7c2' : s.rail ? '#e8fbff' : s.cluster ? '#ffb347' : s.poisDps > 0 ? '#9dff6a' : s.slowAmt > 0 ? '#bfe9ff' : '#7fe9ff';
  for (let i = 0; i < n; i++) {
    const off = i - (n - 1) / 2;
    const a = p.aim + off * s.spread + (s.jitter ? rand(-s.jitter, s.jitter) : 0);
    const b = spawnShot('main', p.x + ca * (p.r + 12) - sa * off * 8, p.y + sa * (p.r + 12) + ca * off * 8, a,
      s.bspeed, s.bsize * (surge ? 1.8 : 1), s.dmg * (surge ? 3 : 1), s.pierce + (surge ? 2 : 0) + (odActive(p, 'ord') ? 2 : 0), s.blife, col,
      { knock: s.knock * (surge ? 1.8 : 1), cluster: s.cluster, surge, bounce: s.bounce, rail: s.rail, owner: p.i });
    if (b) { b.vx += p.vx * 0.25; b.vy += p.vy * 0.25; }
  }
  FIRE.echo = echo; FIRE.ca = ca; FIRE.sa = sa; FIRE.col = col;
  const hs = p.active.onFire;
  for (let i = 0; i < hs.length; i++) hs[i].onFire(p, FIRE);
  if (age > 0) {
    for (let i = first; i < G.bullets.length; i++) { const b = G.bullets[i]; b.x += b.vx * age; b.y += b.vy * age; b.life -= age; }
  }
  p.recoil = 1;
  sound(surge ? 'zap' : 'shoot');
}

const MOD = { dmg: 1, rate: 1, speed: 1 };

export function updatePlayer(dt, p) {
  p = p || G.players[0];
  const s = p.s, input = p.input, opt = p.opt, k = input.keys;
  let ix = 0, iy = 0;
  if (k.KeyA || k.ArrowLeft) ix -= 1;
  if (k.KeyD || k.ArrowRight) ix += 1;
  if (k.KeyW || k.ArrowUp) iy -= 1;
  if (k.KeyS || k.ArrowDown) iy += 1;
  const dz = opt.deadzone;
  if (input.move && input.move.mag > dz) { // radial deadzone, rescaled so full travel is still full speed
    const mk = (input.move.mag - dz) / (1 - dz) / input.move.mag;
    ix += input.move.vx * mk; iy += input.move.vy * mk;
  }
  const il = Math.hypot(ix, iy);
  if (il > 1) { ix /= il; iy /= il; }

  // aim + fire intent
  let firing = false;
  if (input.aim && input.aim.mag > 0.18) {
    p.aim = Math.atan2(input.aim.vy, input.aim.vx); firing = true;
  } else if (input.last === 'pad') {
    // a player with their own input record (gamepad, second keyboard, bot, network): input.aim above is a
    // stick that fires; input.look turns the gun without firing (a mouse), input.fire fires along it
    if (input.look && (input.look.vx || input.look.vy)) p.aim = Math.atan2(input.look.vy, input.look.vx);
    firing = !!input.fire;
  } else if (input.last === 'touch' && opt.touchUI) {
    if (opt.auto) {
      const tgt = nearestEnemy(p.x, p.y, 640);
      if (tgt) { p.aim += angDiff(p.aim, Math.atan2(tgt.y - p.y, tgt.x - p.x)) * Math.min(1, 16 * dt); firing = true; }
      else if (il > 0.2) p.aim += angDiff(p.aim, Math.atan2(iy, ix)) * Math.min(1, 8 * dt);
    } else if (il > 0.2) p.aim += angDiff(p.aim, Math.atan2(iy, ix)) * Math.min(1, 8 * dt);
  } else {
    p.aim = Math.atan2(screenToWorldY(input.mouseY) - p.y, screenToWorldX(input.mouseX) - p.x);
    firing = input.mouseDown || opt.auto;
  }
  p.firing = firing;

  // dynamic modifiers (Slipstream, Kinetic Rounds, Adrenaline, Bloodlust)
  p.slipOn = false; p.adrenOn = false;
  MOD.dmg = 1; MOD.rate = 1; MOD.speed = 1;
  const ms = p.active.onModify;
  for (let i = 0; i < ms.length; i++) ms[i].onModify(p, MOD);
  if (odActive(p, 'ord')) MOD.rate *= 2;      // Overdrive: Barrage
  p.dynD = MOD.dmg; p.dynR = MOD.rate; p.dynS = MOD.speed;

  if (input.dashQueued) { input.dashQueued = false; tryDash(ix, iy, p); }
  if (input.odQueued) { input.odQueued = false; triggerOD(p); }

  // movement
  p.px = p.x; p.py = p.y; p.dashMove = p.dashT > 0;
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.vx = p.dashX * 760; p.vy = p.dashY * 760;
    for (let c = emitCount(p, 'ghostAcc', 60, dt); c > 0; c--) addPart(p.x, p.y, 0, 0, 0.22, p.r, '#bfeaff', 'ghost');
    const ds = p.active.onDashMove;
    for (let i = 0; i < ds.length; i++) ds[i].onDashMove(p, dt);
  } else {
    const top = s.speed * p.dynS * p.tetherK, t = Math.min(1, s.accel * dt);
    p.vx += (ix * top - p.vx) * t;
    p.vy += (iy * top - p.vy) * t;
  }
  p.x += p.vx * dt; p.y += p.vy * dt;
  const d = Math.hypot(p.x, p.y), lim = ARENA_R - p.r;
  if (d > lim) { p.x *= lim / d; p.y *= lim / d; }

  // thruster trail (cosmetic)
  const spd = Math.hypot(p.vx, p.vy);
  p.trailT -= dt;
  if (spd > 60 && p.trailT <= 0) {
    p.trailT = 0.045 - 0.006 * p.up.jets;
    const ba = Math.atan2(p.vy, p.vx) + Math.PI + crand(-0.35, 0.35);
    addPart(p.x + Math.cos(ba) * p.r, p.y + Math.sin(ba) * p.r, Math.cos(ba) * 70, Math.sin(ba) * 70, 0.35,
      crand(2, 4) + p.up.jets * 0.5, p.slipOn ? '#ffffff' : (p.up.jets ? '#8fd6ff' : '#cfefff'), 'bub');
  }

  // timers
  if (p.charges < s.dashMax) {
    p.dashCd -= dt;
    if (p.dashCd <= 0) { p.charges++; p.dashCd = p.charges < s.dashMax ? s.dashCd : 0; }
  } else p.dashCd = 0;
  p.invuln = Math.max(0, p.invuln - dt);
  p.mercy = Math.max(0, p.mercy - dt);
  p.hurtFlash = Math.max(0, p.hurtFlash - dt);
  p.sqK *= Math.max(0, 1 - 8 * dt);
  p.recoil = Math.max(0, p.recoil - dt * 9);
  p.hp = Math.min(s.maxHp, p.hp + s.regen * dt);
  p.shieldDelay -= dt;
  if (s.maxShield > 0 && p.shieldDelay <= 0) p.shield = Math.min(s.maxShield, p.shield + s.maxShield * 0.3 * dt);

  // main gun: the cooldown carries its overshoot into the next interval and may fire several volleys in one
  // step, so the delivered rate matches the stat at any step size
  p.fireCd -= dt;
  if (firing) {
    const interval = 1 / (s.fireRate * p.dynR);
    let vol = 0;
    while (p.fireCd <= 0 && vol < 8) { firePlayer(false, Math.min(dt, -p.fireCd), p); p.fireCd += interval; vol++; }
    if (p.fireCd < 0) p.fireCd = 0;
  } else if (p.fireCd < 0) p.fireCd = 0;
  if (p.echoT > 0) { p.echoT -= dt; if (p.echoT <= 0) firePlayer(true, Math.min(dt, -p.echoT), p); }

  // abilities from the build
  const ts = p.active.onTick;
  for (let i = 0; i < ts.length; i++) ts[i].onTick(p, dt);
}
