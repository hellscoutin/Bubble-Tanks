// Swarmers and mites: fast weavers that curve in from the side. Mites only come from splitters.
import { defineEnemy, steer } from './registry.js';
import { gfx, orb } from '../../render/gfx.js';
import { clamp } from '../../core/math.js';

function update(e, c) {
  const a = Math.atan2(c.dy, c.dx) + e.side * 0.75 * clamp((c.d - 90) / 260, 0, 1) + Math.sin(e.t * 3.2 + e.bob) * 0.32;
  steer(e, Math.cos(a), Math.sin(a), e.spd, c.dt, 4.5);
}
function draw(e, fill) {
  const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r, a = Math.atan2(e.vy, e.vx);
  ctx.fillStyle = fill; ctx.globalAlpha = 0.75;
  ctx.beginPath();                                                   // tapered tail gives a darting silhouette
  ctx.moveTo(x + Math.cos(a + 2.2) * r * 0.95, y + Math.sin(a + 2.2) * r * 0.95);
  ctx.lineTo(x - Math.cos(a) * r * 2.2, y - Math.sin(a) * r * 2.2);
  ctx.lineTo(x + Math.cos(a - 2.2) * r * 0.95, y + Math.sin(a - 2.2) * r * 0.95);
  ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  orb(x, y, r, fill, e.line, 0.82);
}

defineEnemy({ id: 'swarmer', r: 11, hp: 14, spd: 165, touch: 6, xp: 2, mass: 0.6, cost: 1, fill: '#ff6b8a', line: '#ffd0da',
  unlock: { wave: 1, w: 6 }, update, draw });
defineEnemy({ id: 'mite', r: 8, hp: 7, spd: 215, touch: 5, xp: 1, mass: 0.4, cost: 1, fill: '#ffc14d', line: '#fff0c8',
  update, draw });
