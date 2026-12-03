// Player shots (swept against enemies, hits resolved in path order; each credits its owner) and enemy shots
// (tested against every player who is up).
import { G, grid, GRID_PAD, pushBuf, popBuf } from './state.js';
import { isUp, owner } from './players.js';
import { nearestEnemy, playerHit, explode, spawnShot, hurtPlayer } from './combat.js';
import { addPart, burst, emitCount } from './fx.js';
import { clamp, angDiff, segDist2, SEG } from '../core/math.js';
import { ARENA_R } from '../data/constants.js';
import { SHARD_R } from './affixes.js';

const FAR2 = (ARENA_R + 500) * (ARENA_R + 500);

export function updateBullets(dt) {
  const bs = G.bullets;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (b.dead) continue;
    const p = owner(b.owner), s = p.s;
    b.px = b.x; b.py = b.y;
    b.life -= dt;
    if (b.life <= 0) { b.dead = true; continue; }
    if (b.kind === 'seek') {
      if (!b.target || b.target.dead) b.target = nearestEnemy(b.x, b.y, 520);
      let ang = Math.atan2(b.vy, b.vx);
      const sp = Math.min(470, Math.hypot(b.vx, b.vy) + 500 * dt);
      if (b.target) ang += clamp(angDiff(ang, Math.atan2(b.target.y - b.y, b.target.x - b.x)), -7 * dt, 7 * dt);
      b.vx = Math.cos(ang) * sp; b.vy = Math.sin(ang) * sp;
      for (let c = emitCount(b, 'fxAcc', 30, dt); c > 0; c--) addPart(b.x, b.y, 0, 0, 0.25, 2.5, '#d9bcff', 'dot');
    } else if (b.rail) for (let c = emitCount(b, 'fxAcc', 36, dt); c > 0; c--) addPart(b.x, b.y, 0, 0, 0.18, b.r * 0.8, '#bfefff', 'dot');
    const ox = b.x, oy = b.y, mx = b.vx * dt, my = b.vy * dt;
    b.x += mx; b.y += my;
    if (b.x * b.x + b.y * b.y > FAR2) { b.dead = true; continue; }
    // orbiting shards around Orbiting elites stop shots outright
    const sh = G.shards;
    for (let k = 0; k < sh.length; k += 2) {
      if (segDist2(ox, oy, mx, my, sh[k], sh[k + 1]) < (SHARD_R + b.r) * (SHARD_R + b.r)) {
        b.dead = true; b.x = ox + mx * SEG.t; b.y = oy + my * SEG.t;
        burst(b.x, b.y, '#ffc4ec', 3, 90, 2);
        break;
      }
    }
    if (b.dead) continue;
    const src = b.kind === 'seek' ? 'seek' : b.kind === 'ally' ? 'ally' : b.kind === 'main' ? 'main' : b.barb ? 'barb' : 'misc';
    // Swept test: a fast shot can travel further than a small enemy is wide in one step, so check the whole
    // segment it covered and resolve hits in the order it reached them.
    const c = grid.queryBox(Math.min(ox, b.x) - b.r - grid.maxR - GRID_PAD, Math.min(oy, b.y) - b.r - grid.maxR - GRID_PAD,
      Math.max(ox, b.x) + b.r + grid.maxR + GRID_PAD, Math.max(oy, b.y) + b.r + grid.maxR + GRID_PAD, pushBuf());
    let guard = 0;
    while (!b.dead && guard++ < 12) {
      let best = null, bt = 2;
      for (let j = 0; j < c.length; j++) {
        const e = c[j];
        if (e.dead) continue;
        const rr = e.r + b.r;
        if (segDist2(ox, oy, mx, my, e.x, e.y) < rr * rr && SEG.t < bt && b.hit.indexOf(e.id) < 0) { bt = SEG.t; best = e; }
      }
      if (!best) break;
      const e = best, hx = ox + mx * bt, hy = oy + my * bt, sl = Math.hypot(b.vx, b.vy) || 1;
      b.hit.push(e.id);
      burst(hx, hy, '#dff8ff', 3, 110, 2);
      playerHit(e, b.dmg, b.vx / sl * b.knock, b.vy / sl * b.knock, src, p);
      if (b.cluster > 0) explode(hx, hy, s.clusterR, b.dmg * s.clusterF, '#ffb347', e.id, p);
      if (b.split) {
        const ba = Math.atan2(b.vy, b.vx);
        for (let q = -1; q <= 1; q += 2) spawnShot('seek', hx, hy, ba + q * 1.1, 300, 4, b.dmg * 0.5, 0, 1.4, '#c79bff', { knock: 30, hit: [e.id], owner: b.owner });
        b.split = false;
      }
      if (b.pierce > 0) { b.pierce--; b.dmg *= 0.85; }
      else if (b.bounce > 0) {
        b.x = hx; b.y = hy;
        const nt = nearestEnemy(b.x, b.y, 320, b.hit);
        if (nt) {
          const na = Math.atan2(nt.y - b.y, nt.x - b.x);
          b.vx = Math.cos(na) * sl; b.vy = Math.sin(na) * sl;
          b.bounce--; b.life = Math.max(b.life, 0.6);
          addPart(b.x, b.y, 0, 0, 0.2, 8, '#ffffff', 'ring');
        } else b.dead = true;
        break;
      } else { b.x = hx; b.y = hy; b.dead = true; }
    }
    popBuf();
  }
}

export function updateEBullets(dt) {
  const bs = G.ebullets, ps = G.players;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (b.dead) continue;
    b.px = b.x; b.py = b.y;
    b.life -= dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.life <= 0) { b.dead = true; continue; }
    if (G.dead) continue;
    for (let q = 0; q < ps.length; q++) {
      const p = ps[q];
      if (!isUp(p)) continue;
      const dx = p.x - b.x, dy = p.y - b.y, rr = p.r + b.r - 2;
      if (dx * dx + dy * dy >= rr * rr) continue;
      if (p.invuln > 0) continue; // dashing through shots is the reward for good timing
      b.dead = true;
      const hs = p.active.onEnemyShot;
      let handled = false;
      for (let j = 0; j < hs.length && !handled; j++) handled = hs[j].onEnemyShot(p, b);
      if (!handled) {
        hurtPlayer(b.dmg, b.x - b.vx, b.y - b.vy, p);
        burst(b.x, b.y, '#ff9a8a', 5, 120, 2.4);
      }
      break;
    }
  }
}
