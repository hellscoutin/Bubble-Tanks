// HULL path behaviour: Barb Reflex and Phoenix Core.
import { defineEffect } from '../hooks.js';
import { G } from '../state.js';
import { spawnShot, pulse } from '../combat.js';
import { setBanner } from '../fx.js';
import { aliveBosses } from '../bosses.js';
import { emit } from '../../core/events.js';
import { rand } from '../../core/rng.js';
import { TAU } from '../../core/math.js';

defineEffect({
  id: 'spines', when: s => s.spines > 0,
  onTick(p, dt) { p.spineCd -= dt; },
  onHurt(p) {
    if (p.spineCd > 0) return;
    const s = p.s, n = 4 + 2 * s.spines, off = rand(0, TAU);
    p.spineCd = 0.5;
    for (let i = 0; i < n; i++) spawnShot('shard', p.x, p.y, off + i / n * TAU, 480, 5, s.power * (0.6 + 0.4 * s.spines), 1, 0.55, '#a8f5d0', { knock: 120, owner: p.i });
  }
});

defineEffect({
  id: 'phoenix', when: s => s.phoenix,
  onLethal(p) {
    if (!p.phoenixReady) return false;
    p.phoenixReady = false; p.hp = p.s.maxHp * 0.5; p.invuln = 2;
    pulse(p.x, p.y, 260, p.s.power * 4 + 30, '#ffb347', p);
    if (p.s.ashen) { G.warpT = Math.max(G.warpT, 3); p.shield = p.s.maxShield; }   // Ashen Rebirth
    setBanner('PHOENIX', 'Reborn from the foam');
    emit('phoenix', p);
    return true;
  },
  // recharges when a guardian falls, whoever pops it
  onKill(p, e) { if (e.guardian && !aliveBosses()) p.phoenixReady = true; },
  onAnyKill(p, e) { if (e.guardian && !aliveBosses()) p.phoenixReady = true; }
});
