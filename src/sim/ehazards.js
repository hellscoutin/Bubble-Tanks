// Enemy-owned ground hazards, always telegraphed:
//   blast  a circle that fills in over `delay` seconds, then hurts the player if still inside (Volatile elites)
//   wave   a ring expanding from a point that hurts the player once as it passes (Bruiser King's slam)
//   lob    an arcing shell from (sx,sy) landing at (x,y) after `flight` s; its landing circle shrinks as it falls
// Dashing through either is safe (dash invulnerability).
import { G } from './state.js';
import { hurtPlayer } from './combat.js';
import { ring, burst, sound, shake } from './fx.js';
import { knockK } from './overdrive.js';

export function addEHazard(h) {
  h.t = 0; h.dead = false; h.hit = false;
  G.ehazards.push(h);
  return h;
}

export function updateEHazards(dt) {
  const p = G.player;
  for (let i = 0; i < G.ehazards.length; i++) {
    const h = G.ehazards[i];
    if (h.dead) continue;
    h.t += dt;
    if (h.kind === 'lob') {
      if (h.t < h.flight) continue;
      h.dead = true;
      ring(h.x, h.y, h.r, '#ffcf7a', 0.3); burst(h.x, h.y, '#ffe0a0', 10, 220, 3);
      sound('boom', 0, h.x);
      if (!G.dead && Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r * 0.5) hurtPlayer(h.dmg, h.x, h.y);
    } else if (h.kind === 'blast') {
      if (h.t < h.delay) continue;
      h.dead = true;
      ring(h.x, h.y, h.r, '#ff7a3c', 0.35); burst(h.x, h.y, '#ffb27a', 12, 260, 3.5);
      sound('boom'); shake(5);
      if (!G.dead && Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r * 0.5) hurtPlayer(h.dmg, h.x, h.y);
    } else if (h.kind === 'wave') {
      h.rad = h.speed * h.t;
      if (h.rad > h.maxR) { h.dead = true; continue; }
      if (h.hit || G.dead) continue;
      const d = Math.hypot(p.x - h.x, p.y - h.y);
      if (Math.abs(d - h.rad) < h.w + p.r * 0.6 && hurtPlayer(h.dmg, h.x, h.y)) {
        h.hit = true;
        const k = 260 * knockK(p) / (d || 1);
        p.vx += (p.x - h.x) * k; p.vy += (p.y - h.y) * k;
      }
    }
  }
}
