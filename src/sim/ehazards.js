// Enemy-owned ground hazards, always telegraphed:
//   blast  a circle that fills in over `delay` seconds, then hurts the player if still inside (Volatile elites)
//   wave   a ring expanding from a point that hurts the player once as it passes (Bruiser King's slam)
//   lob    an arcing shell from (sx,sy) landing at (x,y) after `flight` s; its landing circle shrinks as it falls
// Dashing through either is safe (dash invulnerability). Each hits every player it catches (a wave, each once).
import { G } from './state.js';
import { isUp } from './players.js';
import { hurtPlayer } from './combat.js';
import { ring, burst, sound, shake } from './fx.js';
import { knockK } from './overdrive.js';

export function addEHazard(h) {
  h.t = 0; h.dead = false; h.hit = false; h.hitM = 0; h.nid = G.nid = (G.nid + 1) & 0xffff;     // hitM: bit i set once the wave has hit player i
  G.ehazards.push(h);
  return h;
}

function catchAll(h) {
  const ps = G.players;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (!G.dead && isUp(p) && Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r * 0.5) hurtPlayer(h.dmg, h.x, h.y, p);
  }
}
export function updateEHazards(dt) {
  const ps = G.players;
  for (let i = 0; i < G.ehazards.length; i++) {
    const h = G.ehazards[i];
    if (h.dead) continue;
    h.t += dt;
    if (h.kind === 'lob') {
      if (h.t < h.flight) continue;
      h.dead = true;
      ring(h.x, h.y, h.r, '#ffcf7a', 0.3); burst(h.x, h.y, '#ffe0a0', 10, 220, 3);
      sound('boom', 0, h.x);
      catchAll(h);
    } else if (h.kind === 'blast') {
      if (h.t < h.delay) continue;
      h.dead = true;
      ring(h.x, h.y, h.r, '#ff7a3c', 0.35); burst(h.x, h.y, '#ffb27a', 12, 260, 3.5);
      sound('boom'); shake(5);
      catchAll(h);
    } else if (h.kind === 'wave') {
      h.rad = h.speed * h.t;
      if (h.rad > h.maxR) { h.dead = true; continue; }
      if (G.dead) continue;
      for (let j = 0; j < ps.length; j++) {
        const p = ps[j];
        if ((h.hitM & (1 << j)) || !isUp(p)) continue;
        const d = Math.hypot(p.x - h.x, p.y - h.y);
        if (Math.abs(d - h.rad) < h.w + p.r * 0.6 && hurtPlayer(h.dmg, h.x, h.y, p)) {
          h.hit = true; h.hitM |= 1 << j;
          const k = 260 * knockK(p) / (d || 1);
          p.vx += (p.x - h.x) * k; p.vy += (p.y - h.y) * k;
        }
      }
    }
  }
}
