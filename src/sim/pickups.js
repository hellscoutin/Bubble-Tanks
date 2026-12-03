// XP orbs, repair orbs and prisms: drift, magnet pull, the wave-clear vacuum, expiry and collection. With
// several players each pickup goes to the nearest one who wants it (repair orbs: only someone hurt), using
// that player's magnet; XP collected by anyone goes into the team's pool.
import { G } from './state.js';
import { isUp } from './players.js';
import { gainXp, heal } from './combat.js';
import { burst, ring, addText, sound } from './fx.js';
import { ARENA_R } from '../data/constants.js';

export function updatePickups(dt) {
  const ps = G.pickups, pl = G.players;
  for (let i = 0; i < ps.length; i++) {
    const k = ps[i];
    if (k.dead) continue;
    k.px = k.x; k.py = k.y;
    k.t += dt;
    k.life -= dt;
    if (k.life <= 0) { k.dead = true; burst(k.x, k.y, k.kind === 'heal' ? '#8dffc4' : '#fff6c8', 4, 60, 2); continue; }
    k.vx *= Math.max(0, 1 - 3.5 * dt); k.vy *= Math.max(0, 1 - 3.5 * dt);
    let p = pl[0];
    if (pl.length > 1) {          // the nearest player up who wants it
      p = null;
      let bd = Infinity;
      for (let j = 0; j < pl.length; j++) {
        const q = pl[j];
        if (!isUp(q) || (k.kind === 'heal' && q.hp >= q.s.maxHp)) continue;
        const d2 = (q.x - k.x) * (q.x - k.x) + (q.y - k.y) * (q.y - k.y);
        if (d2 < bd) { bd = d2; p = q; }
      }
    }
    if (!G.dead && p) {
      const s = p.s, mr = s.magnet;
      const dx = p.x - k.x, dy = p.y - k.y, d = Math.hypot(dx, dy) || 1;
      const want = k.kind !== 'heal' || p.hp < s.maxHp;
      let grab = p.r + 10;
      if (k.vac && want) { // wave-clear vacuum: fly straight in, accelerating, from anywhere in the arena
        k.vac += dt;
        const vs = Math.min(1500, 500 + k.vac * 1800);
        k.vx = dx / d * vs; k.vy = dy / d * vs;
        grab += vs * dt; // never step past the player
      } else if (d < mr && want) {
        const pull = (1 - d / mr) * 1500 + 260;
        k.vx += dx / d * pull * dt; k.vy += dy / d * pull * dt;
      }
      if (d < grab && want) {
        k.dead = true;
        if (k.kind === 'xp') {
          gainXp(k.val, false, p); sound('pick');
        } else if (k.kind === 'prism') {
          addText(p.x, p.y - p.r - 14, 'PRISM', '#fff6c8', 16); ring(p.x, p.y, 70, '#fff6c8', 0.4); sound('buy');
          gainXp(G.team.xpNext * 0.5, true, p);
        } else {
          heal(k.val, p); addText(p.x, p.y - p.r - 10, '+' + Math.round(k.val), '#8dffc4', 15); sound('buy'); ring(p.x, p.y, p.r + 18, '#8dffc4', 0.3);
        }
        const hs = p.active.onPickup;
        for (let j = 0; j < hs.length; j++) hs[j].onPickup(p, k.kind, k);
        continue;
      }
    }
    k.x += k.vx * dt; k.y += k.vy * dt;
    const d = Math.hypot(k.x, k.y);
    if (d > ARENA_R - 12) { k.x *= (ARENA_R - 12) / d; k.y *= (ARENA_R - 12) / d; }
  }
}
