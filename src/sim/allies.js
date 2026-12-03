// Wingman drones (follow their player) and dash-dropped turrets (stationary, timed). Both target the nearest
// enemy and fire ally shots, which proc on-hit statuses; each belongs to a player (a.owner) and uses their
// stats. A downed player's allies hold their fire.
import { G } from './state.js';
import { isUp, owner } from './players.js';
import { nearestEnemy, spawnShot } from './combat.js';
import { burst } from './fx.js';
import { rand } from '../core/rng.js';
import { lerp, TAU } from '../core/math.js';

function dronesOf(as, i) {
  let n = 0;
  for (let k = 0; k < as.length; k++) if (as[k].kind === 'drone' && !as[k].dead && as[k].owner === i) n++;
  return n;
}
export function updateAllies(dt) {
  const as = G.allies, pl = G.players;
  for (let pi = 0; pi < pl.length; pi++) {
    const p = pl[pi];
    let drones = dronesOf(as, pi);
    while (drones < p.s.droneN) {
      as.push({ kind: 'drone', x: p.x, y: p.y, px: p.x, py: p.y, aim: 0, cd: rand(0, 0.5), slot: drones, life: 1, max: 1, dead: false, owner: pi, nid: G.nid = (G.nid + 1) & 0xffff });
      drones++;
    }
  }
  for (let i = 0; i < as.length; i++) {
    const a = as[i];
    if (a.dead) continue;
    const p = owner(a.owner), s = p.s;
    a.px = a.x; a.py = a.y;
    if (a.kind === 'drone') {
      const ang = G.time * 1.4 + a.slot / Math.max(1, s.droneN) * TAU, rr = p.r + 34 + (a.slot % 2) * 12;
      a.x = lerp(a.x, p.x + Math.cos(ang) * rr, Math.min(1, 8 * dt));
      a.y = lerp(a.y, p.y + Math.sin(ang) * rr, Math.min(1, 8 * dt));
    } else {
      a.life -= dt;
      if (a.life <= 0) { a.dead = true; burst(a.x, a.y, '#ff8a6b', 8, 120, 2.5); continue; }
    }
    if (G.dead || !isUp(p)) continue;
    a.cd -= dt;
    if (a.cd <= 0) {
      const turret = a.kind === 'turret';
      const t = nearestEnemy(a.x, a.y, turret ? 560 : 500);
      if (t) {
        a.aim = Math.atan2(t.y - a.y, t.x - a.x);
        spawnShot('ally', a.x + Math.cos(a.aim) * 9, a.y + Math.sin(a.aim) * 9, a.aim, 600, 4, s.allyDmg * (turret ? 1.2 : 1), s.allyPierce, 1.0, '#ffb3a0', { knock: 30, owner: a.owner });
        a.cd = Math.max(0, a.cd + 1 / (s.allyRate * (turret ? 1.3 : 1))); // keep the overshoot, as the main gun does
      } else a.cd = 0.15;
    }
  }
}
