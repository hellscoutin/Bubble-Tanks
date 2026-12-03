// THRUSTERS path behaviour: Afterburn trails and Slipstream.
import { defineEffect } from '../hooks.js';
import { addHazard } from '../combat.js';

defineEffect({
  id: 'afterburn', when: s => s.burn > 0,
  onDashMove(p, dt) {
    p.burnT -= dt;
    if (p.burnT <= 0) {
      p.burnT = 0.03;
      addHazard({ kind: 'fire', x: p.x, y: p.y, r: 22 + 4 * p.s.burn, dmg: p.s.burnDps, life: 1.4, max: 1.4, t: 0, owner: p.i });
    }
  }
});

defineEffect({
  id: 'slipstream', when: s => s.slip,
  onModify(p, m) {
    if (Math.hypot(p.vx, p.vy) > p.s.speed * 0.7) { p.slipOn = true; m.rate *= 1.3; m.dmg *= 1.2; }
  }
});
