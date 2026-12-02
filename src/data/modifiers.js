// Sector modifiers: at the start of each sector the player picks one of three, a risk for a reward, lasting
// for that sector. Each sets fields of the run's modifier record (G.mod), read where they apply.
export const MOD_DEFAULT = { hp: 1, spd: 1, xp: 1, score: 1, swarm: 1, od: 1, taken: 1, dealt: 1, elite: 1, eliteHeal: false, volatile: 0 };

export const MODIFIERS = [
  { id: 'riptide', name: 'Riptide', desc: 'Enemies move 15% faster. +20% XP.', mod: { spd: 1.15, xp: 1.2 } },
  { id: 'fortified', name: 'Fortified Shells', desc: 'Enemies have 25% more HP. +30% XP and score.', mod: { hp: 1.25, xp: 1.3, score: 1.3 } },
  { id: 'swarmtide', name: 'Swarm Tide', desc: 'Swarms come 50% larger. Overdrive charges 50% faster.', mod: { swarm: 1.5, od: 1.5 } },
  { id: 'glasswater', name: 'Glass Water', desc: 'You deal and take 20% more damage.', mod: { dealt: 1.2, taken: 1.2 } },
  { id: 'eliteSurge', name: 'Elite Surge', desc: 'Twice as many elites, and each drops a repair orb. +20% XP.', mod: { elite: 2, eliteHeal: true, xp: 1.2 } },
  { id: 'volatileSea', name: 'Volatile Sea', desc: 'One enemy in five bursts when popped. +25% XP and score.', mod: { volatile: 0.2, xp: 1.25, score: 1.25 } },
  { id: 'calm', name: 'Calm Waters', desc: 'Enemies have 10% less HP. -15% XP.', mod: { hp: 0.9, xp: 0.85 } }
];
export const MOD_BY_ID = {};
for (const m of MODIFIERS) MOD_BY_ID[m.id] = m;

export function modRecord(id) {
  const r = Object.assign({}, MOD_DEFAULT);
  if (id && MOD_BY_ID[id]) Object.assign(r, MOD_BY_ID[id].mod);
  return r;
}
