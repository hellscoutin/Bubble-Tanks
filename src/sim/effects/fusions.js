// Fusion evolution behaviour (data in data/fusions.js). Juggernaut is pure stats.
import { defineEffect } from '../hooks.js';
import { G, grid, GRID_PAD, pushBuf, popBuf } from '../state.js';
import { chainArc, pulse, nearestEnemy, playerHit, spawnShot, addHazard } from '../combat.js';
import { addBolt, ring, sound } from '../fx.js';
import { rnd, rand } from '../../core/rng.js';
import { TAU } from '../../core/math.js';

// Ion Lance: every main-gun hit throws one extra arc (on top of Tesla Link's chains)
defineEffect({
  id: 'ionLance', when: s => s.ionLance,
  onHit(p, e, dmg, src) { if (src === 'main') chainArc(e, dmg * 0.35, 1, p); }
});

// Comet Drive: the end of every dash detonates a burning shockwave
defineEffect({
  id: 'cometDrive', when: s => s.comet,
  onDashMove(p) {
    if (p.dashT > 0) return;
    pulse(p.x, p.y, 150, p.s.burnDps * 1.5 + p.s.dashDmg * 0.5, '#ffb347', p);
    ring(p.x, p.y, 110, '#ffd28a', 0.35);
  }
});

// Cryo Battery: mortar shells freeze what they hit (guardians and mini-bosses are immune)
defineEffect({
  id: 'cryoBattery', when: s => s.cryoShell,
  onBlast(p, kind, x, y, r) {
    if (kind !== 'shell') return;
    const c = grid.query(x, y, r, pushBuf(), GRID_PAD);
    let n = 0;
    for (let i = 0; i < c.length; i++) {
      const e = c[i];
      if (e.dead || e.boss || Math.hypot(e.x - x, e.y - y) > r + e.r) continue;
      e.frozT = Math.max(e.frozT, 1); n++;
    }
    popBuf();
    if (n) { ring(x, y, r + 8, '#d8f4ff', 0.35); sound('freeze'); }
  }
});

// Storm Halo: each orbit guard zaps the nearest enemy within reach twice a second
defineEffect({
  id: 'stormHalo', when: s => s.stormHalo && s.orbitN > 0,
  onTick(p, dt) {
    p.haloZap = (p.haloZap || 0) - dt;
    if (p.haloZap > 0) return;
    p.haloZap = 0.5;
    const s = p.s, oR = p.r + s.orbitR;
    let zapped = false;
    for (let i = 0; i < s.orbitN; i++) {
      const oa = p.orbitA + (i / s.orbitN) * TAU, ox = p.x + Math.cos(oa) * oR, oy = p.y + Math.sin(oa) * oR;
      const t = nearestEnemy(ox, oy, 140);
      if (!t) continue;
      addBolt(ox, oy, t.x, t.y, '#fff06a', 0.12);
      playerHit(t, s.fieldDps * 0.5, 0, 0, 'arc', p);
      zapped = true;
    }
    if (zapped) sound('zap');
  }
});

// Plague Hive: seeker hits poison harder and often leave a toxic pool
defineEffect({
  id: 'plagueHive', when: s => s.plagueHive,
  onHit(p, e, dmg, src) {
    if (src !== 'seek') return;
    const s = p.s;
    if (!e.dead) { e.poisT = Math.max(e.poisT, 3); e.poisDps = Math.max(e.poisDps, s.poisDps * 1.5); }
    if (rnd() < 0.3) addHazard({ kind: 'pool', x: e.x, y: e.y, r: 34, dmg: s.poisDps * 1.2, life: 2.5, max: 2.5, t: 0, owner: p.i });
  }
});

// Golden Fleet: the player's drones send nearby XP orbs in
defineEffect({
  id: 'goldenFleet', when: s => s.goldenFleet,
  onTick(p) {
    const as = G.allies, ps = G.pickups;
    for (let i = 0; i < as.length; i++) {
      const a = as[i];
      if (a.kind !== 'drone' || a.dead || a.owner !== p.i) continue;
      for (let j = 0; j < ps.length; j++) {
        const k = ps[j];
        if (k.kind === 'xp' && !k.vac && (k.x - a.x) ** 2 + (k.y - a.y) ** 2 < 150 * 150) k.vac = 1e-3;
      }
    }
  }
});

// Barbed Shell: a broken shield fires a ring of heavy barbs; each barb hit restores shield
defineEffect({
  id: 'barbedShell', when: s => s.barbed,
  onHurt(p, dmg, absorbed) {
    if (!(absorbed > 0) || p.shield > 0.01) return;
    const n = 10, off = rand(0, TAU);
    for (let i = 0; i < n; i++) {
      const b = spawnShot('shard', p.x, p.y, off + i * TAU / n, 520, 6, p.s.power * 1.2, 1, 0.6, '#d8fff0', { knock: 140, owner: p.i });
      if (b) b.barb = true;
    }
    ring(p.x, p.y, p.r + 30, '#d8fff0', 0.35);
  },
  onHit(p, e, dmg, src) {
    if (src !== 'barb') return;
    p.shield = Math.min(p.s.maxShield, p.shield + 4);
  }
});
