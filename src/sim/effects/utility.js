// UTILITY path behaviour: Seeker Pods (+ Hive Mind splitting), Orbit Guards (+ Halo volleys), Nova Pulse and
// the Lure Bubble.
import { defineEffect } from '../hooks.js';
import { G, grid, GRID_PAD, pushBuf, popBuf } from '../state.js';
import { nearestEnemy, playerHit, spawnShot, pulse, addHazard } from '../combat.js';
import { burst, sound } from '../fx.js';
import { TAU } from '../../core/math.js';
import { ARENA_R } from '../../data/constants.js';

defineEffect({
  id: 'seekers', when: s => s.seekN > 0,
  onTick(p, dt) {
    const s = p.s;
    p.seekCd -= dt;
    if (p.seekCd > 0) return;
    const tgt = nearestEnemy(p.x, p.y, 620);
    if (!tgt) { p.seekCd = 0.2; return; }
    p.seekCd = s.seekCd;
    for (let i = 0; i < s.seekN; i++) {
      const a = p.aim + Math.PI + (i - (s.seekN - 1) / 2) * 0.6;
      spawnShot('seek', p.x + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r, a, 260, 5, s.seekDmg, 0, 2.6, '#c79bff', { knock: 40, target: tgt, split: s.hive, owner: p.i });
    }
    sound('shoot');
  }
});

defineEffect({
  id: 'orbit', when: s => s.orbitN > 0,
  onTick(p, dt) {
    const s = p.s, oR = p.r + s.orbitR;
    p.orbitA += dt * 2.7 * (s.seraph ? 1.5 : 1);
    let haloFire = false;
    if (s.halo) { p.haloT -= dt; if (p.haloT <= 0) { p.haloT = s.seraph ? 0.7 : 1.3; haloFire = true; } }
    for (let i = 0; i < s.orbitN; i++) {
      const oa = p.orbitA + (i / s.orbitN) * TAU, ox = p.x + Math.cos(oa) * oR, oy = p.y + Math.sin(oa) * oR;
      const c = grid.query(ox, oy, 9, pushBuf(), GRID_PAD);
      for (let j = 0; j < c.length; j++) {
        const e = c[j];
        if (e.dead || e.orbCd > 0) continue;
        const dx = e.x - ox, dy = e.y - oy;
        if (dx * dx + dy * dy < (e.r + 9) * (e.r + 9)) {
          e.orbCd = 0.35;
          const dl = Math.hypot(dx, dy) || 1;
          playerHit(e, s.orbitDmg, dx / dl * 110, dy / dl * 110, 'orbit', p);
        }
      }
      popBuf();
      const ebs = G.ebullets;
      for (let j = 0; j < ebs.length; j++) {
        const eb = ebs[j];
        if (eb.dead || eb.heavy) continue;
        const dx = eb.x - ox, dy = eb.y - oy;
        if (dx * dx + dy * dy < (eb.r + 9) * (eb.r + 9)) { eb.dead = true; burst(eb.x, eb.y, '#ffb0a0', 4, 90, 2); sound('pop'); }
      }
      if (haloFire) {
        const tgt = nearestEnemy(ox, oy, 450);
        if (tgt) spawnShot('ally', ox, oy, Math.atan2(tgt.y - oy, tgt.x - ox), 520, 4, s.orbitDmg * 0.7, 0, 0.9, '#e2ccff', { knock: 30, owner: p.i });
      }
    }
  }
});

defineEffect({
  id: 'nova', when: s => s.novaCd > 0,
  onTick(p, dt) {
    const s = p.s;
    p.novaCd -= dt;
    if (p.novaCd > 0) return;
    if (nearestEnemy(p.x, p.y, s.novaR * 0.8)) { p.novaCd = s.novaCd; pulse(p.x, p.y, s.novaR, s.novaDmg, '#d9bcff', p); }
    else p.novaCd = 0;
  }
});

defineEffect({
  id: 'lure', when: s => s.lure > 0,
  onTick(p, dt) {
    if (p.lure) return;                 // one lure per player at a time
    const s = p.s;
    p.lureT -= dt;
    if (p.lureT > 0) return;
    if (!nearestEnemy(p.x, p.y, 520)) { p.lureT = 0.5; return; }
    let lx = p.x - Math.cos(p.aim) * 60, ly = p.y - Math.sin(p.aim) * 60;
    const ld = Math.hypot(lx, ly);
    if (ld > ARENA_R - 30) { lx *= (ARENA_R - 30) / ld; ly *= (ARENA_R - 30) / ld; }
    p.lure = addHazard({ kind: 'lure', x: lx, y: ly, r: 110, dmg: s.lureDmg, hp: s.lureHp, maxHp: s.lureHp, life: 6, max: 6, owner: p.i });
    p.lureT = s.lureCd;
  }
});
