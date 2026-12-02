// Lobber: hangs back, raises its mortar (telegraphed), then lobs a shell at where you are heading. The landing
// circle shrinks as the shell falls: keep moving out of it.
import { defineEnemy, steer } from './registry.js';
import { takeToken, releaseToken, leadK } from './update.js';
import { G } from '../state.js';
import { addEHazard } from '../ehazards.js';
import { sound } from '../fx.js';
import { rand } from '../../core/rng.js';
import { gfx, orb } from '../../render/gfx.js';

export const LOB_FLIGHT = 1.1, LOB_R = 58;

defineEnemy({
  id: 'lobber', r: 19, hp: 48, spd: 72, touch: 8, xp: 8, mass: 1.4, cost: 5, fill: '#e0a24a', line: '#fff0c8',
  unlock: { wave: 11, w: 1.4 },
  update(e, c) {
    const dt = c.dt, d = c.d;
    if (e.st === 'move') {
      if (d > 520) steer(e, c.nx, c.ny, e.spd, dt, 3);
      else if (d < 380) steer(e, -c.nx, -c.ny, e.spd, dt, 3);
      else steer(e, -c.ny * e.side, c.nx * e.side, e.spd * 0.5, dt, 3);
      e.stT -= dt;
      if (e.stT <= 0 && d < 720 && !G.dead && !c.onLure) {
        if (takeToken(e)) { e.st = 'aim'; e.stT = 0.5; sound('charge', 0, e.x); } else e.stT = 0.4;
      }
    } else if (e.st === 'aim') {
      steer(e, 0, 0, 0, dt, 6);
      e.stT -= dt;
      if (e.stT <= 0) {
        const p = G.player, k = 0.5 + 0.5 * leadK() / 0.75;     // leads its target, more as waves climb
        const shots = e.elite ? 2 : 1;
        for (let i = 0; i < shots; i++) {
          const lx = p.x + p.vx * LOB_FLIGHT * k + (i ? rand(-90, 90) : 0), ly = p.y + p.vy * LOB_FLIGHT * k + (i ? rand(-90, 90) : 0);
          addEHazard({ kind: 'lob', x: lx, y: ly, sx: e.x, sy: e.y, flight: LOB_FLIGHT, r: LOB_R, dmg: 12 * c.sc.dmg });
        }
        sound('eshoot', 0, e.x);
        e.st = 'rest'; e.stT = 0.8; releaseToken(e);
      }
    } else {
      steer(e, 0, 0, 0, dt, 4);
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'move'; e.stT = rand(1.8, 2.6); }
    }
  },
  warn(e) { return e.st === 'aim'; },
  draw(e, fill, toP) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r, raise = e.st === 'aim' ? 1 - e.stT / 0.5 : 0;
    ctx.save(); ctx.translate(x, y); ctx.rotate(toP - 0.9 * raise);
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#8a5a1e'; ctx.strokeStyle = e.line; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(r * 0.2, -r * 0.38, r * (0.95 + 0.25 * raise), r * 0.76); ctx.fill(); ctx.stroke();   // mortar tube
    ctx.restore();
    orb(x, y, r, fill, e.line, 0.85);
    ctx.fillStyle = '#5a3a10'; ctx.beginPath(); ctx.ellipse(x, y + r * 0.25, r * 0.55, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
  }
});
