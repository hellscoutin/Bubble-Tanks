// Dasher: approaches, winds up (red lane telegraph, aim locks for the last 0.2 s), lunges, rests.
import { defineEnemy, steer } from './registry.js';
import { takeToken, releaseToken } from './update.js';
import { G } from '../state.js';
import { addPart, emitCount, sound } from '../fx.js';
import { rand } from '../../core/rng.js';
import { angDiff } from '../../core/math.js';
import { gfx, orb } from '../../render/gfx.js';

export function drawLane(e, len) {
  const ctx = gfx.ctx, t = 0.35 + 0.35 * Math.sin(G.time * 30);
  ctx.globalAlpha = t; ctx.strokeStyle = '#ff6b6b'; ctx.lineWidth = e.r * 1.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(e.x + Math.cos(e.dir) * e.r, e.y + Math.sin(e.dir) * e.r);
  ctx.lineTo(e.x + Math.cos(e.dir) * len, e.y + Math.sin(e.dir) * len); ctx.stroke();
  ctx.globalAlpha = 0.14; ctx.lineWidth = e.r * 2.4; ctx.stroke();
  ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
}

defineEnemy({
  id: 'dasher', r: 16, hp: 46, spd: 118, touch: 11, xp: 7, mass: 1.3, cost: 4, fill: '#ff5252', line: '#ffd0d0',
  unlock: { wave: 4, w: 2.5 },
  update(e, c) {
    const dt = c.dt;
    if (e.st === 'move') {
      steer(e, c.nx, c.ny, e.spd, dt, 3.5);
      e.stT -= dt;
      if (e.stT <= 0 && c.d < 340 && !G.dead) {
        if (takeToken(e)) { e.st = 'wind'; e.stT = Math.max(0.45, 0.72 - G.wave * 0.008); e.dir = Math.atan2(c.dy, c.dx); sound('charge', 0, e.x); }
        else e.stT = 0.35;   // too many attacks winding up already: circle a little longer
      }
    } else if (e.st === 'wind') {
      steer(e, 0, 0, 0, dt, 8);
      if (e.stT > 0.2) e.dir += angDiff(e.dir, Math.atan2(c.dy, c.dx)) * Math.min(1, 8 * dt); // lock direction for the last moment
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'lunge'; e.stT = 0.36; }
    } else if (e.st === 'lunge') {
      e.vx = Math.cos(e.dir) * 700; e.vy = Math.sin(e.dir) * 700;
      e.stT -= dt;
      for (let n = emitCount(e, 'fxAcc', 36, dt); n > 0; n--) addPart(e.x, e.y, 0, 0, 0.18, e.r, e.fill, 'ghost');
      if (e.stT <= 0) { e.st = 'rest'; e.stT = 0.7; releaseToken(e); }
    } else {
      steer(e, 0, 0, 0, dt, 5);
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'move'; e.stT = rand(0.7, 1.6); }
    }
  },
  lunging(e) { return e.st === 'lunge'; },
  warn(e) { return e.st === 'wind' || e.st === 'lunge'; },
  telegraph(e) { if (e.st === 'wind') drawLane(e, 300); },
  draw(e, fill, toP) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    const a = (e.st === 'wind' || e.st === 'lunge') ? e.dir : toP;
    const sq = e.st === 'wind' ? 1 + 0.12 * Math.sin(G.time * 40) : 1;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(sq, 1 / sq);
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#c62f3d'; ctx.strokeStyle = e.line; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(r * 1.75, 0); ctx.lineTo(-r * 0.4, -r * 1.25); ctx.lineTo(-r * 1.2, -r * 0.75);
    ctx.lineTo(-r * 0.7, 0); ctx.lineTo(-r * 1.2, r * 0.75); ctx.lineTo(-r * 0.4, r * 1.25); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    orb(x, y, r * 0.8, e.st === 'wind' && Math.sin(G.time * 40) > 0 ? '#ffffff' : fill, e.line, 0.85);
  }
});
