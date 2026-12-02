// Hoarder: ignores you and races for loose XP on the floor, swallowing orbs to grow bigger and tougher. Pop it
// early to deny it, or let it gorge for a bigger jackpot: it bursts into everything it ate, and more.
import { defineEnemy, steer } from './registry.js';
import { G } from '../state.js';
import { dropPickup } from '../combat.js';
import { ring, addText, sound } from '../fx.js';
import { rand } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { gfx, orb, circle } from '../../render/gfx.js';

export const HOARD_GROW = 30, JACKPOT_K = 1.5;

function nearestOrb(e) {
  let best = null, bd = 650 * 650;
  for (const k of G.pickups) {
    if (k.dead || k.vac || (k.kind !== 'xp' && k.kind !== 'prism')) continue;
    const d = (k.x - e.x) ** 2 + (k.y - e.y) ** 2;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

defineEnemy({
  id: 'hoarder', r: 16, hp: 70, spd: 125, touch: 6, xp: 5, mass: 1.2, cost: 4, fill: '#ffd34d', line: '#fff7d6',
  unlock: { wave: 8, w: 1 },
  init(e) { e.hoard = 0; e.baseR = e.r; e.tgt = null; },
  update(e, c) {
    const dt = c.dt;
    e.aux -= dt;
    if (e.aux <= 0 || !e.tgt || e.tgt.dead || e.tgt.vac) { e.aux = 0.3; e.tgt = nearestOrb(e); }
    const k = e.tgt;
    if (k) {
      const dx = k.x - e.x, dy = k.y - e.y, d = Math.hypot(dx, dy) || 1;
      steer(e, dx / d, dy / d, e.spd, dt, 4);
      if (d < e.r + 8) {                                   // swallow it
        k.dead = true; e.tgt = null;
        const v = k.kind === 'prism' ? 12 : k.val;
        e.hoard += v;
        e.r = e.baseR * (1 + Math.min(1.6, e.hoard / HOARD_GROW));
        e.hp += v * 5; e.maxHp += v * 5;
        ring(e.x, e.y, e.r + 6, '#ffe27a', 0.25);
        sound('pick', 0, e.x);
      }
    } else if (c.d < 300 && !c.onLure) steer(e, -c.nx, -c.ny, e.spd, dt, 3);     // nothing to eat: keep away
    else steer(e, Math.cos(e.bob + e.t * 0.3), Math.sin(e.bob + e.t * 0.3), e.spd * 0.5, dt, 1.5);
  },
  onDeath(e) {
    const total = e.hoard * JACKPOT_K + 6, n = Math.min(12, 3 + Math.floor(e.hoard / 6));
    for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(60, 200); dropPickup('xp', e.x, e.y, total / n, Math.cos(a) * s, Math.sin(a) * s); }
    if (e.hoard >= 30) dropPickup('prism', e.x, e.y, 0, rand(-60, 60), rand(-60, 60));
    if (e.hoard > 0) { ring(e.x, e.y, e.r * 2.4, '#ffe27a', 0.5); addText(e.x, e.y - e.r - 12, 'JACKPOT +' + Math.round(total), '#ffe27a', 16); }
  },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    orb(x, y, r, fill, e.line, 0.75);
    const coins = Math.min(8, Math.floor(e.hoard / 5));            // the hoard shows through the bubble
    for (let i = 0; i < coins; i++) {
      const a = e.t * 1.5 + i * TAU / Math.max(1, coins), rr = r * 0.45;
      ctx.fillStyle = '#fff3b0'; circle(x + Math.cos(a) * rr, y + Math.sin(a) * rr, Math.max(2, r * 0.13)); ctx.fill();
    }
    ctx.fillStyle = '#7a5a00'; circle(x + r * 0.2, y - r * 0.1, r * 0.12); ctx.fill(); circle(x - r * 0.2, y - r * 0.1, r * 0.12); ctx.fill();
  }
});
