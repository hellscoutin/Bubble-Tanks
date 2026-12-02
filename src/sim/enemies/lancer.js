// Lancer: holds long range, stops to aim (a sight line that thickens and tracks its target), locks for the
// last 0.25 s, then fires a fast heavy bolt that orbit guards and nova pulses cannot stop: sidestep or dash.
// Twin Lancers (mini-boss, sector wave 3) are a bigger pair firing three-bolt spreads; when one pops the other
// enrages and aims faster.
import { defineEnemy, steer } from './registry.js';
import { takeToken, releaseToken, leadAngle } from './update.js';
import { G } from '../state.js';
import { enemyShoot } from '../combat.js';
import { sound } from '../fx.js';
import { rand } from '../../core/rng.js';
import { angDiff } from '../../core/math.js';
import { gfx, orb } from '../../render/gfx.js';

export const LOCK_T = 0.25;

function lancerAI(e, c, cfg) {
  const dt = c.dt, d = c.d;
  if (e.st === 'move') {
    if (d > cfg.far) steer(e, c.nx, c.ny, e.spd, dt, 3);
    else if (d < cfg.near) steer(e, -c.nx, -c.ny, e.spd, dt, 3);
    else steer(e, -c.ny * e.side, c.nx * e.side, e.spd * 0.6, dt, 3);
    e.dir = Math.atan2(c.dy, c.dx);
    e.stT -= dt;
    if (e.stT <= 0 && d < 760 && !G.dead && !c.onLure) {
      if (e.boss || takeToken(e)) { e.st = 'aim'; e.stT = e.aux = cfg.aimT(e); sound('charge', 0, e.x); }
      else e.stT = 0.4;
    }
  } else if (e.st === 'aim') {
    steer(e, 0, 0, 0, dt, 6);
    const want = c.onLure ? Math.atan2(c.dy, c.dx) : leadAngle(e, 640 * (1 + 0.5 * (c.sc.spd - 1)));
    if (e.stT > LOCK_T) e.dir += angDiff(e.dir, want) * Math.min(1, 5 * dt);
    e.stT -= dt;
    if (e.stT <= 0) {
      const sp = 640 * (1 + 0.5 * (c.sc.spd - 1)), dmg = cfg.dmg * c.sc.dmg;
      for (const off of cfg.spread) enemyShoot(e, e.dir + off, sp, dmg, cfg.boltR, true);
      sound('zap');
      e.vx -= Math.cos(e.dir) * 120; e.vy -= Math.sin(e.dir) * 120;
      e.st = 'rest'; e.stT = cfg.rest(e); releaseToken(e);
    }
  } else {
    steer(e, 0, 0, 0, dt, 4);
    e.stT -= dt;
    if (e.stT <= 0) { e.st = 'move'; e.stT = rand(1.3, 2.2) * cfg.cycle(e); }
  }
}

// The sight line: thin while tracking, thick and flashing once locked.
function sightLine(e, len) {
  if (e.st !== 'aim') return;
  const ctx = gfx.ctx, k = 1 - e.stT / (e.aux || 1), locked = e.stT <= LOCK_T;
  ctx.globalAlpha = locked ? (Math.sin(G.time * 50) > 0 ? 0.95 : 0.55) : 0.2 + 0.4 * k;
  ctx.strokeStyle = locked ? '#ffffff' : '#ff6b8a'; ctx.lineWidth = locked ? 4 : 1 + 2 * k; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(e.x + Math.cos(e.dir) * e.r, e.y + Math.sin(e.dir) * e.r);
  ctx.lineTo(e.x + Math.cos(e.dir) * len, e.y + Math.sin(e.dir) * len); ctx.stroke();
  ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
}

function drawLancer(e, fill, toP, crown) {
  const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r, a = (e.st === 'aim' || e.st === 'rest') ? e.dir : toP;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.fillStyle = e.flash > 0 ? '#fff' : '#8a2b4d'; ctx.strokeStyle = crown ? '#ffe27a' : e.line; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(r * 2.3, 0); ctx.lineTo(r * 0.4, -r * 0.42); ctx.lineTo(-r * 0.9, 0); ctx.lineTo(r * 0.4, r * 0.42); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  orb(x, y, r * 0.85, e.st === 'aim' && e.stT <= LOCK_T ? '#ffffff' : fill, crown ? '#ffe27a' : e.line, 0.85);
}

const LANCER = { near: 420, far: 560, aimT: () => 1.1, rest: () => 0.6, cycle: () => 1, dmg: 13, boltR: 5, spread: [0] };
defineEnemy({
  id: 'lancer', r: 15, hp: 40, spd: 92, touch: 8, xp: 8, mass: 1.1, cost: 5, fill: '#ff6b8a', line: '#ffd6e0',
  unlock: { wave: 7, w: 1.6 },
  update(e, c) { lancerAI(e, c, LANCER); },
  telegraph(e) { sightLine(e, 900); },
  warn(e) { return e.st === 'aim'; },
  draw(e, fill, toP) { drawLancer(e, fill, toP, false); }
});

function partnerAlive(e) {
  for (const o of G.enemies) if (o !== e && !o.dead && o.type === 'twinLancer') return true;
  return false;
}
const TWIN = {
  near: 380, far: 560, dmg: 15, boltR: 6, spread: [-0.12, 0, 0.12],
  aimT: (e) => partnerAlive(e) ? 0.95 : 0.6,
  rest: (e) => partnerAlive(e) ? 0.5 : 0.3,
  cycle: (e) => partnerAlive(e) ? 1 : 0.55
};
defineEnemy({
  id: 'twinLancer', title: 'TWIN LANCERS', boss: true,
  r: 24, hp: 220, spd: 96, touch: 14, xp: 30, mass: 5, cost: 0, fill: '#ff6b8a', line: '#ffd6e0',
  init(e) { e.stT = 1.2 + rand(0, 0.8); },   // staggered so the pair rarely fires together
  update(e, c) { lancerAI(e, c, TWIN); },
  telegraph(e) { sightLine(e, 1000); },
  warn(e) { return e.st === 'aim'; },
  draw(e, fill, toP) { drawLancer(e, fill, toP, true); }
});
