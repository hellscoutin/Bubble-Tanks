// Starting hulls. `start` grants node tiers, `pts` the opening upgrade points (default 1), `mut` opening
// mutation picks; `mods` are permanent stat modifiers.
export const CHASSIS = [
  { id: 'scout', name: 'Scout', color: '#39c6ea', desc: 'Balanced hull. Starts with 2 upgrade points.', pts: 2, mods: [] },
  { id: 'gunner', name: 'Gunner', color: '#f39a3c', desc: '+15% damage, -15 integrity. Starts with Twin Stream.', start: { twin: 1 },
    mods: [{ s: 'power', mul: 1.15 }, { s: 'maxHp', add: -15 }] },
  { id: 'bulwark', name: 'Bulwark', color: '#3fbf86', desc: '+40 integrity, bigger, -10% speed. Starts with Layered Shell.', start: { shell: 1 },
    mods: [{ s: 'maxHp', add: 40 }, { s: 'speed', mul: 0.9 }, { s: 'radius', mul: 1.1 }] },
  { id: 'skimmer', name: 'Skimmer', color: '#4f9dff', desc: '+15% speed, -10 integrity. Starts with Quick Dash.', start: { blink: 1 },
    mods: [{ s: 'speed', mul: 1.15 }, { s: 'maxHp', add: -10 }, { s: 'radius', mul: 0.92 }] },
  { id: 'tinker', name: 'Tinkerer', color: '#ff7a6b', desc: '-10% damage. Starts with a Wingman drone.', start: { drone: 1 },
    mods: [{ s: 'power', mul: 0.9 }] },
  { id: 'sparker', name: 'Sparker', color: '#e2c93a', desc: '+5% crit chance. Starts with Chain Spark.', start: { arc: 1 },
    mods: [{ s: 'critChance', add: 0.05 }] },
  { id: 'alchemist', name: 'Alchemist', color: '#e86ad0', desc: '-10 integrity. Starts with Frost Coat and Toxin Film.', start: { frost: 1, toxin: 1 },
    pts: 0, mods: [{ s: 'maxHp', add: -10 }] },
  { id: 'gambler', name: 'Gambler', color: '#b8c2cc', desc: 'Opens with a random mutation pick. No starting point.', mut: 1, pts: 0, mods: [] }
];
export function chassisById(id) {
  for (const c of CHASSIS) if (c.id === id) return c;
  return CHASSIS[0];
}
