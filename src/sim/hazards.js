// Player-owned ground hazards: proximity mines, acid pools, afterburn fire, mortar shells and the lure bubble.
// Each belongs to a player (h.owner), whose hit and blast effects it uses.
import { G, grid, GRID_PAD, pushBuf, popBuf } from './state.js';
import { explode, playerHit } from './combat.js';
import { shake } from './fx.js';
import { owner } from './players.js';
import { segDist2 } from '../core/math.js';

function blast(kind, h, p) {
  const bl = p.active.onBlast;
  for (let i = 0; i < bl.length; i++) bl[i].onBlast(p, kind, h.x, h.y, h.r);
}

export function updateHazards(dt) {
  const hs = G.hazards;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i];
    if (h.dead) continue;
    const p = owner(h.owner);
    h.life -= dt;
    if (h.kind === 'mine') {
      h.delay -= dt; h.t += dt;
      if (h.delay <= 0) {
        const c = grid.query(h.x, h.y, 30, pushBuf(), GRID_PAD);
        for (let j = 0; j < c.length; j++) {
          const e = c[j];
          if (e.dead) continue;
          const dx = e.x - h.x, dy = e.y - h.y;
          if (dx * dx + dy * dy < (30 + e.r) * (30 + e.r)) { h.dead = true; break; }
        }
        popBuf();
        if (h.dead) { explode(h.x, h.y, h.r, h.dmg, '#ff8a6b', undefined, p); blast('mine', h, p); }
      }
      if (h.life <= 0) h.dead = true;
    } else if (h.kind === 'pool' || h.kind === 'fire') {
      h.t -= dt;
      if (h.t <= 0) {
        h.t = 0.3;
        const c = grid.query(h.x, h.y, h.r, pushBuf(), GRID_PAD);
        for (let j = 0; j < c.length; j++) {
          const e = c[j];
          if (e.dead) continue;
          const dx = e.x - h.x, dy = e.y - h.y, rr = h.r + e.r * 0.6;
          if (dx * dx + dy * dy < rr * rr) playerHit(e, h.dmg * 0.3, 0, 0, 'dot', p);
        }
        popBuf();
      }
      if (h.life <= 0) h.dead = true;
    } else if (h.kind === 'wake') {
      // Gauss Wake: a charged line that burns enemies along it
      h.t -= dt;
      if (h.t <= 0) {
        h.t = 0.3;
        const mx = h.x2 - h.x, my = h.y2 - h.y, pad = h.r + GRID_PAD;
        const c = grid.queryBox(Math.min(h.x, h.x2) - pad - grid.maxR, Math.min(h.y, h.y2) - pad - grid.maxR,
          Math.max(h.x, h.x2) + pad + grid.maxR, Math.max(h.y, h.y2) + pad + grid.maxR, pushBuf());
        for (let j = 0; j < c.length; j++) {
          const e = c[j];
          if (!e.dead && segDist2(h.x, h.y, mx, my, e.x, e.y) < (h.r + e.r) ** 2) playerHit(e, h.dmg * 0.3, 0, 0, 'dot', p);
        }
        popBuf();
      }
      if (h.life <= 0) h.dead = true;
    } else if (h.kind === 'shell') {
      if (h.life <= 0) { h.dead = true; explode(h.x, h.y, h.r, h.dmg, '#ff8a6b', undefined, p); shake(3); blast('shell', h, p); }
    } else if (h.kind === 'lure') {
      if (h.life <= 0 || h.hp <= 0) { h.dead = true; if (p.lure === h) p.lure = null; explode(h.x, h.y, h.r, h.dmg, '#c79bff', undefined, p); }
    }
  }
}
