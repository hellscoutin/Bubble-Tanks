import { FUSIONS } from './fusions.js';

// Run-long mutations, offered three at a time on guardian kills and every 5th level.
export const MUTS = [
  { id: 'glass', name: 'Glass Cannon', desc: '+50% damage, but -30% max integrity.',
    mods: [{ s: 'power', mul: 1.5 }, { s: 'maxHp', mul: 0.7 }] },
  { id: 'rear', name: 'Rear Guard', desc: 'Every volley also fires a shot straight behind you.', mods: [{ s: 'rear', set: true }] },
  { id: 'ricochet', name: 'Ricochet', desc: 'Shots bounce to a new enemy once after their final hit.', mods: [{ s: 'bounce', add: 1 }] },
  { id: 'bloat', name: 'Bubble Bloat', desc: 'Shots are 70% bigger and deal +15% damage, but fly slower.',
    mods: [{ s: 'power', mul: 1.15 }, { s: 'bsize', mul: 1.7 }, { s: 'bspeed', mul: 0.88 }] },
  { id: 'spray', name: 'Spray and Pray', desc: '+2 barrels in a wide fan, -20% damage.',
    mods: [{ s: 'barrels', add: 2 }, { s: 'spread', set: 0.13 }, { s: 'power', mul: 0.8 }] },
  { id: 'wind', name: 'Second Wind', desc: 'Clearing a wave restores 35% integrity.', mods: [{ s: 'waveHeal', add: 0.35 }] },
  { id: 'adren', name: 'Adrenaline', desc: 'Below 40% integrity: +40% fire rate and +20% speed.', mods: [{ s: 'adren', set: true }] },
  { id: 'shrap', name: 'Shrapnel', desc: 'Popped enemies burst into 4 damaging shards.', mods: [{ s: 'shrap', set: true }] },
  { id: 'echo', name: 'Echo Chamber', desc: '25% chance for each volley to fire twice.', mods: [{ s: 'echo', set: true }] },
  { id: 'blood', name: 'Bloodlust', desc: 'Each pop: +4% fire rate for 4s, stacking 10 times.', mods: [{ s: 'blood', set: true }] },
  { id: 'mirror', name: 'Mirror Film', desc: '30% chance to reflect an enemy shot back as your own.', mods: [{ s: 'mirror', set: true }] },
  { id: 'titan', name: 'Titan Frame', desc: '+25% size, +40 integrity, and contact deals 14 damage.',
    mods: [{ s: 'maxHp', add: 40 }, { s: 'ramDmg', add: 14 }, { s: 'radius', mul: 1.25 }] },
  { id: 'overclock', name: 'Overclock', desc: '+25% fire rate, but dashes recharge 25% slower.',
    mods: [{ s: 'fireRate', mul: 1.25 }, { s: 'dashCd', mul: 1.25 }] },
  { id: 'magnetar', name: 'Magnetar', desc: 'Double pickup radius and +10% XP.',
    mods: [{ s: 'magnet', mul: 2 }, { s: 'xpMult', add: 0.1 }] },
  { id: 'kinetic', name: 'Kinetic Rounds', desc: 'Up to +40% damage while moving at top speed.', mods: [{ s: 'kinetic', set: true }] },
  { id: 'fragile', name: 'Fragile Foes', desc: 'Enemies spawn with 12% less HP.', mods: [{ s: 'enemyHp', mul: 0.88 }] },
  { id: 'scatter', name: 'Scattershot', desc: 'Each volley adds 3 short-range pellets.', mods: [{ s: 'scatter', set: true }] },
  { id: 'novaheart', name: 'Nova Heart', desc: 'Taking damage releases a shockwave (2s cooldown).', mods: [{ s: 'novaheart', set: true }] },
  { id: 'dilation', name: 'Time Dilation', desc: 'Enemy shots travel 22% slower.', mods: [{ s: 'ebSpeed', mul: 0.78 }] },
  { id: 'vamp', name: 'Vampire Film', desc: 'Heal for 3% of all damage dealt.', mods: [{ s: 'vamp', set: true }] },
  { id: 'luckystar', name: 'Lucky Star', desc: '+10% crit chance and +50% crit damage.',
    mods: [{ s: 'critChance', add: 0.1 }, { s: 'critMult', add: 0.5 }] }
];
// The path each mutation leans toward, used to weight offers toward the player's build.
export const MUT_PATH = {
  glass: 'ord', rear: 'ord', ricochet: 'ord', bloat: 'ord', spray: 'ord', echo: 'ord', scatter: 'ord',
  wind: 'hull', adren: 'hull', mirror: 'hull', titan: 'hull', overclock: 'thr', kinetic: 'thr',
  novaheart: 'util', dilation: 'util', blood: 'volt', luckystar: 'volt', vamp: 'alch',
  shrap: 'hang', magnetar: 'salv', fragile: 'salv'
};
// Mutations and fusions share the player's mutation slots (player.mut).
export const ALL_MUTS = MUTS.concat(FUSIONS);
export const MUT_BY_ID = {};
for (const m of ALL_MUTS) MUT_BY_ID[m.id] = m;
