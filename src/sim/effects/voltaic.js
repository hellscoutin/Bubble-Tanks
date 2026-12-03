// VOLTAIC path behaviour: Chain Spark (and Tesla Link's always-chain), Static Field and Storm Core.
// Surge Shot is part of the main gun (sim/player.js) because it changes the volley itself.
import { defineEffect } from '../hooks.js';
import { G } from '../state.js';
import { enemiesNear, playerHit, chainArc } from '../combat.js';
import { addBolt, ring, emitCount, sound } from '../fx.js';
import { rnd, randi } from '../../core/rng.js';
import { crand } from '../../core/math.js';

defineEffect({
  id: 'chainSpark', when: s => s.arcN > 0,
  onHit(p, e, dmg, src, proc) {
    const s = p.s;
    if (proc && src !== 'ally' && rnd() < s.arcChance) chainArc(e, dmg * (s.lattice ? 0.75 : 0.5), s.arcN, p);
  }
});

defineEffect({
  id: 'staticField', when: s => s.fieldR > 0,
  onTick(p, dt) {
    const s = p.s;
    p.fieldT -= dt;
    if (p.fieldT > 0) return;
    p.fieldT = 0.25;
    const c = enemiesNear(p.x, p.y, s.fieldR + 30);
    let zaps = 0;
    for (let i = 0; i < c.length; i++) {
      const e = c[i];
      if (Math.hypot(e.x - p.x, e.y - p.y) > s.fieldR + e.r) continue;
      if (zaps < 2 && Math.random() < 0.4) { zaps++; addBolt(p.x, p.y, e.x, e.y, '#fff06a', 0.12); }
      playerHit(e, s.fieldDps * 0.25, 0, 0, 'dot', p);
    }
  }
});

defineEffect({
  id: 'stormCore', when: s => s.storm,
  onTick(p, dt) {
    for (let c = emitCount(p, 'stormAcc', 9, dt); c > 0; c--) addBolt(p.x, p.y, p.x + crand(-1, 1) * p.r * 1.6, p.y + crand(-1, 1) * p.r * 1.6, '#fff06a', 0.08);
    p.stormT -= dt;
    if (p.stormT > 0) return;
    const c = enemiesNear(p.x, p.y, 560);
    if (!c.length) { p.stormT = 0.2; return; }
    const strikes = p.s.tempestEye ? 3 : 1;          // Tempest Eye: three strikes that chain
    for (let k = 0; k < strikes && c.length; k++) {
      const e = c.splice(randi(0, c.length - 1), 1)[0];
      addBolt(e.x + crand(-70, 70), e.y - 440, e.x, e.y, '#fff8b0', 0.28);
      ring(e.x, e.y, 36, '#fff06a', 0.25);
      playerHit(e, p.s.power * 2.4, 0, 0, 'arc', p);
      if (p.s.tempestEye) chainArc(e, p.s.power * 1.2, 2, p);
    }
    sound('zap');
    p.stormT = 1.0;
  }
});
