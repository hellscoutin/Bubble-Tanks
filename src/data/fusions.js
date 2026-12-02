// Fusion evolutions: build-synergy rewards that join the mutation offer once both prerequisites are owned
// (`needs`: node or evolution id -> minimum tier). Owned like mutations (player.mut), with stat `mods` and,
// where they add behaviour, an effect in sim/effects/fusions.js keyed by their flag stat.
export const FUSIONS = [
  { id: 'ionLance', name: 'Ion Lance', needs: { rail: 1, tesla: 1 },
    desc: 'Every Rail Lance hit throws a guaranteed extra arc, and shots pierce 2 more enemies.',
    mods: [{ s: 'pierce', add: 2 }, { s: 'ionLance', set: true }] },
  { id: 'cometDrive', name: 'Comet Drive', needs: { phase: 1, burn: 3 },
    desc: 'Every dash ends in a burning shockwave.',
    mods: [{ s: 'comet', set: true }] },
  { id: 'cryoBattery', name: 'Cryo Battery', needs: { siege: 1, zero: 1 },
    desc: 'Mortar strikes hit 20% harder and freeze what they hit for a second.',
    mods: [{ s: 'siegeDmgF', more: 0.2 }, { s: 'cryoShell', set: true }] },
  { id: 'juggernaut', name: 'Juggernaut', needs: { fortress: 1, ram: 3 },
    desc: 'Ramming deals +25% of your max integrity, and nothing knocks you back.',
    mods: [{ s: 'knockTaken', mul: 0 }],
    derive(s) { s.ramDmg += 0.25 * s.maxHp; } },
  { id: 'stormHalo', name: 'Storm Halo', needs: { halo: 1, field: 1 },
    desc: 'Orbit guards carry static: each zaps a nearby enemy twice a second.',
    mods: [{ s: 'stormHalo', set: true }] },
  { id: 'plagueHive', name: 'Plague Hive', needs: { hive: 1, toxin: 1 },
    desc: 'Seeker hits poison 50% harder and often leave a toxic pool.',
    mods: [{ s: 'plagueHive', set: true }] },
  { id: 'goldenFleet', name: 'Golden Fleet', needs: { midas: 1, carrier: 1 },
    desc: 'Drones sweep nearby XP orbs to you, and +15% XP.',
    mods: [{ s: 'xpMult', add: 0.15 }, { s: 'goldenFleet', set: true }] },
  { id: 'barbedShell', name: 'Barbed Shell', needs: { scrap: 1, spines: 1 },
    desc: 'When your shield breaks, a ring of heavy barbs fires; each barb hit restores 4 shield.',
    mods: [{ s: 'barbed', set: true }] }
];
for (const f of FUSIONS) f.fusion = true;

export function fusionReady(p, f) {
  for (const id in f.needs) if ((p.up[id] || 0) < f.needs[id]) return false;
  return true;
}
// Fusions a node or evolution takes part in: [{ fusion, partner }]
export function fusionsFor(id) {
  const out = [];
  for (const f of FUSIONS) if (f.needs[id] !== undefined) for (const k in f.needs) if (k !== id) out.push({ fusion: f, partner: k });
  return out;
}
