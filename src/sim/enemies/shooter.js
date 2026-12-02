// Shooter: holds a 250-400 px band around its target, strafes, and fires (three-way when elite or from
// wave 12). The muzzle glow telegraphs each shot.
import { defineEnemy, steer } from './registry.js';
import { leadAngle } from './update.js';
import { G } from '../state.js';
import { enemyShoot } from '../combat.js';
import { sound } from '../fx.js';
import { rand } from '../../core/rng.js';
import { gfx, orb, circle } from '../../render/gfx.js';
import { clamp } from '../../core/math.js';

defineEnemy({
  id: 'shooter', r: 18, hp: 38, spd: 96, touch: 8, xp: 6, mass: 1.2, cost: 3, fill: '#b07bff', line: '#e6d4ff',
  unlock: { wave: 2, w: 3 },
  update(e, c) {
    const d = c.d, nx = c.nx, ny = c.ny, dt = c.dt;
    if (d > 400) steer(e, nx, ny, e.spd, dt, 3);
    else if (d < 250) steer(e, -nx, -ny, e.spd, dt, 3);
    else steer(e, -ny * e.side, nx * e.side, e.spd * 0.7, dt, 3);
    e.dir = Math.atan2(c.dy, c.dx);
    e.stT -= dt * c.sm;
    if (e.stT <= 0) {
      if (d < 640 && !G.dead && !c.onLure) {
        const bs = 225 * (1 + 0.5 * (c.sc.spd - 1)), bd = 8 * c.sc.dmg, a = leadAngle(e, bs);
        enemyShoot(e, a, bs, bd);
        if (e.elite || G.wave >= 12) { enemyShoot(e, a + 0.22, bs, bd); enemyShoot(e, a - 0.22, bs, bd); }
        sound('eshoot', 0, e.x);
        e.vx -= nx * 60; e.vy -= ny * 60;
      }
      e.stT = Math.max(1.3, 2.5 - G.wave * 0.04) * rand(0.9, 1.15);
    }
  },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    const chg = clamp(1 - e.stT / 0.55, 0, 1);
    ctx.save(); ctx.translate(x, y); ctx.rotate(e.dir);
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#6d44c4'; ctx.strokeStyle = e.line; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(r * 0.5, -r * 0.3, r * 1.05, r * 0.6); ctx.fill(); ctx.stroke();
    if (chg > 0) { ctx.globalAlpha = chg; ctx.fillStyle = '#ffb199'; circle(r * 1.6, 0, 3 + chg * 6); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.restore();
    orb(x, y, r, fill, e.line, 0.8);
    ctx.fillStyle = '#2a124f'; circle(x + Math.cos(e.dir) * r * 0.3, y + Math.sin(e.dir) * r * 0.3, r * 0.3); ctx.fill();
  }
});
