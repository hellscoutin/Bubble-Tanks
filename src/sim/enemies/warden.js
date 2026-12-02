// Warden: keeps its distance behind the pack and every 3 s projects shields onto up to four nearby allies
// (linked to it by visible tethers). Popping the Warden collapses the shields it granted, so it is the
// priority target; arcs, splash and seekers reach it behind the crowd.
import { defineEnemy, steer } from './registry.js';
import { G } from '../state.js';
import { ring, sound } from '../fx.js';
import { TAU } from '../../core/math.js';
import { gfx, orb, circle } from '../../render/gfx.js';

const RANGE = 320, PERIOD = 3, MAX_TARGETS = 4;

defineEnemy({
  id: 'warden', r: 22, hp: 70, spd: 70, touch: 8, xp: 9, mass: 2, cost: 5, fill: '#5fb2ff', line: '#dcefff',
  unlock: { wave: 9, w: 1.3 },
  init(e) { e.stT = 1.2; },
  update(e, c) {
    const dt = c.dt, d = c.d;
    if (d < 380) steer(e, -c.nx, -c.ny, e.spd, dt, 3);
    else if (d > 520) steer(e, c.nx, c.ny, e.spd, dt, 3);
    else steer(e, -c.ny * e.side, c.nx * e.side, e.spd * 0.5, dt, 3);
    e.stT -= dt;
    if (e.stT > 0) return;
    e.stT = PERIOD;
    const near = [];
    for (const o of G.enemies) {
      if (o === e || o.dead || o.boss || o.type === 'warden') continue;
      const dd = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
      if (dd < RANGE * RANGE) near.push({ o, dd });
    }
    near.sort((a, b) => a.dd - b.dd);
    // shields top up rather than stack, so several Wardens on one pack don't make it unkillable
    const amt = 14 * c.sc.hp * (e.elite ? 1.5 : 1);
    for (let i = 0; i < Math.min(MAX_TARGETS, near.length); i++) {
      const o = near[i].o, cap = Math.min(o.maxHp * 0.6, amt) + o.affShield;
      o.shield = Math.max(o.shield, cap);
      o.shieldCap = Math.max(o.shieldCap, o.shield);
      o.wardBy = e.id;
      ring(o.x, o.y, o.r + 10, '#9fd4ff', 0.3);
    }
    if (near.length) { ring(e.x, e.y, e.r + 16, '#9fd4ff', 0.35); sound('freeze'); }
  },
  onDeath(e) {
    for (const o of G.enemies) {
      if (o.wardBy !== e.id) continue;
      o.wardBy = 0;
      o.shield = Math.min(o.shield, o.affShield);   // a Shielded elite keeps its own shield
    }
  },
  telegraph(e) {
    // tethers to the allies this Warden is shielding
    const ctx = gfx.ctx;
    ctx.strokeStyle = '#9fd4ff'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 6]); ctx.lineDashOffset = -G.time * 30;
    for (const o of G.enemies) {
      if (o.wardBy !== e.id || o.dead || o.shield <= 0) continue;
      ctx.globalAlpha = 0.45;
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(o.x, o.y); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    ctx.strokeStyle = '#9fd4ff'; ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {                                          // rotating emitter plates
      const a = e.t * 1.2 + i * TAU / 6;
      ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.arc(x, y, r + 7, a, a + 0.6); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    orb(x, y, r, fill, e.line, 0.8);
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#e6f4ff'; circle(x, y, r * 0.3 + Math.sin(e.t * 4) * 1.5); ctx.fill();
  }
});
