// Puffer: drifts in, and when close stops and visibly inflates (with a dashed ring showing the burst), then
// bursts into a ring of bubbles and deflates to rest. Pop it while it inflates and the burst never happens.
import { defineEnemy, steer } from './registry.js';
import { takeToken, releaseToken } from './update.js';
import { G } from '../state.js';
import { enemyShoot } from '../combat.js';
import { ring, sound } from '../fx.js';
import { rand } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { gfx, orb, circle } from '../../render/gfx.js';

export const INFLATE_T = 0.85;
function swell(e) { return e.st === 'inflate' ? 1 + 0.55 * (1 - e.stT / INFLATE_T) : e.st === 'rest' ? 0.86 : 1; }

defineEnemy({
  id: 'puffer', r: 20, hp: 50, spd: 82, touch: 10, xp: 7, mass: 1.6, cost: 4, fill: '#4fd6c4', line: '#d4fff7',
  unlock: { wave: 4, w: 2 },
  update(e, c) {
    const dt = c.dt;
    if (e.st === 'move') {
      steer(e, c.nx, c.ny, e.spd, dt, 2.6);
      e.stT -= dt;
      if (e.stT <= 0 && c.d < 190 && !G.dead) {
        if (takeToken(e)) { e.st = 'inflate'; e.stT = INFLATE_T; sound('charge', 0, e.x); }
        else e.stT = 0.3;
      }
    } else if (e.st === 'inflate') {
      steer(e, 0, 0, 0, dt, 6);
      e.stT -= dt;
      if (e.stT <= 0) {
        const n = 8 + (e.elite ? 4 : 0) + Math.min(4, Math.floor(G.wave / 6)), off = rand(0, TAU);
        for (let i = 0; i < n; i++) enemyShoot(e, off + i * TAU / n, 200 * (1 + 0.5 * (c.sc.spd - 1)), 7 * c.sc.dmg, 6);
        ring(e.x, e.y, e.r * 2.6, e.line, 0.3);
        sound('pop', 30);
        e.st = 'rest'; e.stT = 1.3; releaseToken(e);
      }
    } else {
      steer(e, 0, 0, 0, dt, 3);
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'move'; e.stT = rand(0.6, 1.2); }
    }
  },
  warn(e) { return e.st === 'inflate'; },
  telegraph(e) {
    if (e.st !== 'inflate') return;
    const ctx = gfx.ctx, k = 1 - e.stT / INFLATE_T;
    ctx.globalAlpha = 0.25 + 0.5 * k; ctx.strokeStyle = '#9ffff0'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    circle(e.x, e.y, e.r * (2.6 - 1.2 * k)); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  },
  draw(e, fill) {
    const ctx = gfx.ctx, k = swell(e), r = e.r * k, x = e.x, y = e.y;
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#2e9e90'; ctx.strokeStyle = e.line; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
    for (let i = 0; i < 10; i++) {                                         // spines stand up as it inflates
      const a = e.t * 0.4 + i * TAU / 10, l = r + 4 + 6 * (k - 0.86);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a - 0.16) * r * 0.92, y + Math.sin(a - 0.16) * r * 0.92);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.lineTo(x + Math.cos(a + 0.16) * r * 0.92, y + Math.sin(a + 0.16) * r * 0.92);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    orb(x, y, r, e.st === 'inflate' && Math.sin(G.time * 36) > 0.6 ? '#ffffff' : fill, e.line, 0.8);
    ctx.fillStyle = '#123f3a';
    circle(x - r * 0.28, y - r * 0.05, r * 0.12); ctx.fill(); circle(x + r * 0.28, y - r * 0.05, r * 0.12); ctx.fill();
  }
});
