// Bruiser: a heavy, slow, armour-studded bubble that pushes straight in.
import { defineEnemy, steer } from './registry.js';
import { gfx, orb, circle } from '../../render/gfx.js';
import { TAU } from '../../core/math.js';

defineEnemy({
  id: 'bruiser', r: 35, hp: 165, spd: 60, touch: 20, xp: 11, mass: 6, cost: 6, fill: '#7d8cff', line: '#d6dbff',
  unlock: { wave: 6, w: 2 },
  update(e, c) { steer(e, c.nx, c.ny, e.spd, c.dt, 2.2); },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#4b57c9'; ctx.strokeStyle = e.line; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {                                         // armour studs
      const a = e.t * 0.5 + i * TAU / 6;
      circle(x + Math.cos(a) * r * 0.98, y + Math.sin(a) * r * 0.98, r * 0.27); ctx.fill(); ctx.stroke();
    }
    orb(x, y, r, fill, e.line, 0.8);
    ctx.globalAlpha = 0.5; ctx.strokeStyle = e.line; ctx.lineWidth = 3; circle(x, y, r * 0.58); ctx.stroke(); ctx.globalAlpha = 1;
  }
});
