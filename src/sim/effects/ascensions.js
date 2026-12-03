// Ascension behaviour (data in data/ascensions.js). Swarm Queen, Armada and Pandemic are pure stats; Seraph
// Ring, Tempest Eye, Arc Lattice, Carpet Bombing, Golden Age, Reclaimer and Ashen Rebirth extend the effects of
// their evolution (utility, voltaic, hangar, salvage, hull).
import { defineEffect } from '../hooks.js';
import { G } from '../state.js';
import { addHazard, heal } from '../combat.js';

// Maelstrom Rotor: continuous fire spins the rotor up to +60% fire rate over 3 s; it spins down when you stop
defineEffect({
  id: 'maelstromRotor', when: s => s.spinUp,
  onTick(p, dt) { p.spin = p.firing ? Math.min(1, (p.spin || 0) + dt / 3) : Math.max(0, (p.spin || 0) - dt * 1.5); },
  onModify(p, m) { m.rate *= 1 + 0.6 * (p.spin || 0); }
});

// Gauss Wake: each volley leaves a charged line along its path that burns what it touches
defineEffect({
  id: 'gaussWake', when: s => s.wake,
  onFire(p, f) {
    if (f.echo) return;
    const s = p.s, len = s.bspeed * s.blife * 0.8;
    addHazard({ kind: 'wake', x: p.x + f.ca * p.r, y: p.y + f.sa * p.r, x2: p.x + f.ca * len, y2: p.y + f.sa * len, r: 12,
      dmg: s.dmg * s.barrels * 0.9, life: 1.2, max: 1.2, t: 0, owner: p.i });
  }
});

// Citadel: hold still to dig in (damage halving lives in overdrive.guardK); regeneration doubles too
defineEffect({
  id: 'citadel', when: s => s.citadel,
  onTick(p, dt) {
    p.stillT = Math.hypot(p.vx, p.vy) < 40 ? (p.stillT || 0) + dt : 0;
    if (p.stillT > 0.5 && !G.dead) heal(p.s.regen * dt, p);
  }
});

// Blink Strike: the dash's starting point bursts a moment later
defineEffect({
  id: 'blinkStrike', when: s => s.blinkStrike,
  onDash(p) {
    addHazard({ kind: 'shell', x: p.x, y: p.y, r: 90, dmg: Math.max(p.s.dashDmg, p.s.power * 2) * 0.8, life: 0.45, max: 0.45, owner: p.i });
  }
});

// Jetstream: Slipstream's +30% rate / +20% damage become +60% / +40% (runs after the Slipstream effect)
defineEffect({
  id: 'jetstream', when: s => s.jetstream,
  onModify(p, m) { if (p.slipOn) { m.rate *= 1.6 / 1.3; m.dmg *= 1.4 / 1.2; } }
});

// Glacier Heart: frozen enemies take 30% more damage
defineEffect({
  id: 'glacierHeart', when: s => s.glacier,
  onHitMod(p, e, dmg) { return e.frozT > 0 ? dmg * 1.3 : dmg; }
});
