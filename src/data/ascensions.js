// Ascension tier: a second evolution step for each evolution, available once its path holds 12 points and that
// evolution is owned. Keyed by the evolution it extends; behaviour lives in sim/effects/ascensions.js, keyed by
// the flag stats set here.
export const ASC_REQ = 12;
export const ASCENSIONS = {
  gatling: { id: 'maelstromRotor', name: 'Maelstrom Rotor', desc: 'Firing without pause spins the rotor up: up to +60% fire rate over 3 s.',
    mods: [{ s: 'spinUp', set: true }] },
  rail: { id: 'gaussWake', name: 'Gauss Wake', desc: 'Every volley leaves a charged wake along its path that burns enemies for 1.2 s.',
    mods: [{ s: 'wake', set: true }] },
  fortress: { id: 'citadel', name: 'Citadel', desc: 'Holding still for half a second halves damage taken and doubles regeneration.',
    mods: [{ s: 'citadel', set: true }] },
  phoenix: { id: 'ashenRebirth', name: 'Ashen Rebirth', desc: 'Rebirth also slows the world for 3 s and fills your shield.',
    mods: [{ s: 'ashen', set: true }, { s: 'maxShield', add: 20 }] },
  phase: { id: 'blinkStrike', name: 'Blink Strike', desc: 'Each dash leaves an afterimage that bursts behind you.',
    mods: [{ s: 'blinkStrike', set: true }] },
  slip: { id: 'jetstream', name: 'Jetstream', desc: 'Slipstream bonuses grow to +60% fire rate and +40% damage.',
    mods: [{ s: 'jetstream', set: true }] },
  halo: { id: 'seraphRing', name: 'Seraph Ring', desc: '+2 guards; they spin faster and volley every 0.7 s.',
    mods: [{ s: 'orbitN', add: 2 }, { s: 'seraph', set: true }] },
  hive: { id: 'swarmQueen', name: 'Swarm Queen', desc: '+3 seekers and +8 seeker damage.',
    mods: [{ s: 'seekN', add: 3 }, { s: 'seekDmg', add: 8 }] },
  storm: { id: 'tempestEye', name: 'Tempest Eye', desc: 'Storm Core strikes three enemies each second, and its bolts chain.',
    mods: [{ s: 'tempestEye', set: true }] },
  tesla: { id: 'arcLattice', name: 'Arc Lattice', desc: '+2 arc targets, and arcs deal 75% damage instead of 50%.',
    mods: [{ s: 'arcN', add: 2 }, { s: 'lattice', set: true }] },
  zero: { id: 'glacierHeart', name: 'Glacier Heart', desc: 'Freeze chance rises to 25%, and frozen enemies take 30% more damage.',
    mods: [{ s: 'freeze', add: 0.13 }, { s: 'glacier', set: true }] },
  plague: { id: 'pandemic', name: 'Pandemic', desc: 'Poison is 40% stronger.',
    mods: [], derive(s) { s.poisF *= 1.4; } },
  carrier: { id: 'armada', name: 'Armada', desc: '+2 drones and +20% drone fire rate.',
    mods: [{ s: 'droneN', add: 2 }, { s: 'allyRate', mul: 1.2 }] },
  siege: { id: 'carpetBombing', name: 'Carpet Bombing', desc: 'Strikes fall on six enemies every 2.2 s.',
    mods: [{ s: 'carpet', set: true }] },
  midas: { id: 'goldenAge', name: 'Golden Age', desc: '+25% XP, and the free point comes every 2 waves.',
    mods: [{ s: 'xpMult', add: 0.25 }, { s: 'goldenAge', set: true }] },
  scrap: { id: 'reclaimer', name: 'Reclaimer', desc: '+30 max shield; XP orbs restore 3 shield instead of 1.5.',
    mods: [{ s: 'maxShield', add: 30 }, { s: 'reclaimer', set: true }] }
};
