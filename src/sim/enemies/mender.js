// Mender: hangs behind the pack and every 2 s pulses healing (12% of max HP) into nearby allies, with a green
// ring and links. It flees when you close in, so chase it down or reach it with seekers, arcs and splash.
import { defineEnemy, steer } from './registry.js';
import { G } from '../state.js';
import { ring, sound } from '../fx.js';
import { gfx, orb, circle } from '../../render/gfx.js';

export const MEND_RANGE = 220, MEND_FRAC = 0.12, MEND_PERIOD = 2, FLEE_AT = 280;

defineEnemy({
  id: 'mender', r: 18, hp: 55, spd: 96, touch: 5, xp: 9, mass: 1.2, cost: 5, fill: '#6dffb0', line: '#e0fff0',
  unlock: { wave: 10, w: 1.3 },
  init(e) { e.stT = 1.5; },
  update(e, c) {
    const dt = c.dt, d = c.d;
    if (d < FLEE_AT && !c.onLure) steer(e, -c.nx, -c.ny, e.spd * 1.3, dt, 4);      // approached: flee
    else if (d > 460) steer(e, c.nx, c.ny, e.spd * 0.6, dt, 2);
    else steer(e, -c.ny * e.side, c.nx * e.side, e.spd * 0.5, dt, 2);
    e.aux = Math.max(0, e.aux - dt);
    e.stT -= dt;
    if (e.stT > 0) return;
    e.stT = MEND_PERIOD;
    let healed = 0;
    for (const o of G.enemies) {
      if (o === e || o.dead || o.boss || o.type === 'mender' || o.hp >= o.maxHp) continue;
      if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 > MEND_RANGE * MEND_RANGE) continue;
      o.hp = Math.min(o.maxHp, o.hp + o.maxHp * MEND_FRAC);
      ring(o.x, o.y, o.r + 8, '#6dffb0', 0.3);
      healed++;
    }
    if (healed) { e.aux = 0.4; ring(e.x, e.y, MEND_RANGE, '#6dffb0', 0.4); sound('pick', 0, e.x); }
  },
  telegraph(e) {
    if (e.aux <= 0) return;
    const ctx = gfx.ctx;
    ctx.globalAlpha = e.aux; ctx.strokeStyle = '#6dffb0'; ctx.lineWidth = 2;
    for (const o of G.enemies) {
      if (o === e || o.dead || (o.x - e.x) ** 2 + (o.y - e.y) ** 2 > MEND_RANGE * MEND_RANGE) continue;
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(o.x, o.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    ctx.globalAlpha = 0.25 + 0.2 * Math.sin(e.t * 4); ctx.strokeStyle = '#6dffb0'; ctx.lineWidth = 2; circle(x, y, r + 7); ctx.stroke(); ctx.globalAlpha = 1;
    orb(x, y, r, fill, e.line, 0.85);
    ctx.fillStyle = e.flash > 0 ? '#ff8a8a' : '#ffffff';                 // a healer's cross
    ctx.fillRect(x - r * 0.12, y - r * 0.45, r * 0.24, r * 0.9); ctx.fillRect(x - r * 0.45, y - r * 0.12, r * 0.9, r * 0.24);
  }
});
