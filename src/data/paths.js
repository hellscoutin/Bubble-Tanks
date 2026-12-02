// Upgrade paths. Each node and evolution states what it changes as stat modifiers (see data/stats.js).
// Behaviour that a stat switches on (orbit guards, mines, chain sparks...) lives in sim/effects/.
import { CAP_REQ } from './constants.js';
import { ASCENSIONS, ASC_REQ } from './ascensions.js';

export const PATHS = [
  { id: 'ord', name: 'ORDNANCE', short: 'O', title: 'GUNNER', adj: 'SIEGE', color: '#ffb347',
    flavor: 'Raw firepower: more barrels, heavier orbs and explosive impacts.',
    nodes: [
      { id: 'twin', name: 'Twin Stream', max: 3, req: 0, desc: '+1 barrel and +8% fire rate per tier.',
        mods: [{ s: 'barrels', add: 1 }, { s: 'fireRate', more: 0.08 }] },
      { id: 'heavy', name: 'Heavy Orb', max: 3, req: 0, desc: '+35% damage, +1 pierce and more knockback.',
        mods: [{ s: 'power', more: 0.35 }, { s: 'fireRate', more: -0.05 }, { s: 'pierce', add: 1 }, { s: 'knock', more: 0.7 },
               { s: 'bsize', add: 2 }, { s: 'bspeed', add: -30 }] },
      { id: 'velo', name: 'Long Barrel', max: 3, req: 2, desc: '+18% shot speed (range) and +6% crit chance.',
        mods: [{ s: 'bspeed', more: 0.18 }, { s: 'critChance', add: 0.06 }] },
      { id: 'cluster', name: 'Cluster Burst', max: 3, req: 3, desc: 'Shots burst on impact for splash damage.',
        mods: [{ s: 'cluster', add: 1 }, { s: 'clusterR', add: 16 }, { s: 'clusterF', add: 0.2 }] } ],
    caps: [
      { id: 'gatling', name: 'Gatling Rotor', desc: '+60% fire rate with a looser spread. -15% damage per shot.',
        mods: [{ s: 'power', mul: 0.85 }, { s: 'fireRate', mul: 1.6 }, { s: 'jitter', set: 0.09 }] },
      { id: 'rail', name: 'Rail Lance', desc: '+80% damage, +4 pierce, +50% shot speed. -35% fire rate.',
        mods: [{ s: 'power', mul: 1.8 }, { s: 'fireRate', mul: 0.65 }, { s: 'pierce', add: 4 }, { s: 'bspeed', mul: 1.5 },
               { s: 'blife', set: 0.95 }, { s: 'rail', set: true }] } ] },
  { id: 'hull', name: 'HULL', short: 'H', title: 'BULWARK', adj: 'IRON', color: '#6ee7a8',
    flavor: 'Outlast anything: layered armour, shields and spiked plating.',
    nodes: [
      { id: 'shell', name: 'Layered Shell', max: 5, req: 0, desc: '+30 max integrity and a thicker hull.',
        mods: [{ s: 'maxHp', add: 30 }, { s: 'radius', add: 1.4 }] },
      { id: 'film', name: 'Regen Film', max: 3, req: 0, desc: 'Faster regeneration plus a recharging shield.',
        mods: [{ s: 'regen', add: 1.6 }, { s: 'maxShield', add: 14, flat: 10 }] },
      { id: 'ram', name: 'Ram Plating', max: 3, req: 2, desc: '-20% contact damage taken; ramming hurts enemies.',
        mods: [{ s: 'contact', add: -0.2 }, { s: 'ramDmg', add: 16 }] },
      { id: 'spines', name: 'Barb Reflex', max: 3, req: 3, desc: 'Getting hit fires a ring of barbs outward.',
        mods: [{ s: 'spines', add: 1 }] } ],
    caps: [
      { id: 'fortress', name: 'Fortress Hull', desc: 'Take 30% less damage, shrug off knockback, +20 integrity. -8% speed.',
        mods: [{ s: 'dmgTaken', mul: 0.7 }, { s: 'knockTaken', mul: 0.3 }, { s: 'maxHp', add: 20 }, { s: 'speed', mul: 0.92 },
               { s: 'radius', add: 3 }] },
      { id: 'phoenix', name: 'Phoenix Core', desc: 'Survive a lethal hit at 50% integrity with a blast. Recharges on each guardian kill.',
        mods: [{ s: 'phoenix', set: true }] } ] },
  { id: 'thr', name: 'THRUSTERS', short: 'T', title: 'SKIMMER', adj: 'SWIFT', color: '#6cc7ff',
    flavor: 'Speed is armour: faster jets, more dashes and burning trails.',
    nodes: [
      { id: 'jets', name: 'Jet Tuning', max: 4, req: 0, desc: '+12% top speed and snappier acceleration.',
        mods: [{ s: 'speed', more: 0.12 }, { s: 'accel', more: 0.22 }] },
      { id: 'blink', name: 'Quick Dash', max: 3, req: 0, desc: '-18% dash cooldown and a longer dash.',
        mods: [{ s: 'dashCd', more: -0.18 }, { s: 'dashTime', add: 0.03 }] },
      { id: 'magnet', name: 'Flux Magnet', max: 3, req: 2, desc: '+45% pickup magnet radius.',
        mods: [{ s: 'magnet', more: 0.45 }] },
      { id: 'burn', name: 'Afterburn', max: 3, req: 3, desc: 'Dashing leaves a trail of scalding bubbles.',
        mods: [{ s: 'burn', add: 1 }, { s: 'burnF', add: 0.6 }] } ],
    caps: [
      { id: 'phase', name: 'Phase Drive', desc: '2 dash charges, -20% dash cooldown, and dashing through enemies damages them.',
        mods: [{ s: 'dashMax', add: 1 }, { s: 'dashCd', mul: 0.8 }, { s: 'dashDmgF', flat: 3 }] },
      { id: 'slip', name: 'Slipstream', desc: '+10% speed. While moving fast: +30% fire rate and +20% damage.',
        mods: [{ s: 'speed', mul: 1.1 }, { s: 'slip', set: true }] } ] },
  { id: 'util', name: 'UTILITY', short: 'U', title: 'WARDEN', adj: 'ARCANE', color: '#c79bff',
    flavor: 'Automated defences: orbiting guards, seekers, pulses and decoys.',
    nodes: [
      { id: 'orbit', name: 'Orbit Guards', max: 4, req: 0, desc: '+1 orbiting bubble that pops foes and blocks shots.',
        mods: [{ s: 'orbitN', add: 1 }, { s: 'orbitDmg', add: 3 }] },
      { id: 'seek', name: 'Seeker Pods', max: 3, req: 0, desc: 'Launch homing bubbles at nearby enemies.',
        mods: [{ s: 'seekN', add: 1 }, { s: 'seekCd', add: -0.2 }, { s: 'seekDmg', add: 3 }] },
      { id: 'nova', name: 'Nova Pulse', max: 3, req: 2, desc: 'Auto shockwave that blasts everything close.',
        mods: [{ s: 'novaCd', flat: 7.5, add: -1.2 }, { s: 'novaR', add: 32 }, { s: 'novaDmg', add: 20 }] },
      { id: 'lure', name: 'Lure Bubble', max: 3, req: 3, desc: 'Drops a decoy that enemies chase; it bursts when popped.',
        mods: [{ s: 'lure', add: 1 }, { s: 'lureCd', add: -1.5 }, { s: 'lureHp', add: 30 }, { s: 'lureDmg', add: 22 }] } ],
    caps: [
      { id: 'halo', name: 'Halo Array', desc: '+2 wider orbit guards, and all guards fire at enemies.',
        mods: [{ s: 'orbitN', add: 2 }, { s: 'orbitR', set: 60 }, { s: 'orbitDmg', add: 6 }, { s: 'halo', set: true }] },
      { id: 'hive', name: 'Hive Mind', desc: '+2 seekers, and seekers split into two on impact.',
        mods: [{ s: 'seekN', add: 2 }, { s: 'hive', set: true }] } ] },
  { id: 'volt', name: 'VOLTAIC', short: 'V', title: 'TEMPEST', adj: 'STORM', color: '#fff06a',
    flavor: 'Lightning and luck: chaining arcs, crits and static fields.',
    nodes: [
      { id: 'arc', name: 'Chain Spark', max: 3, req: 0, desc: 'Hits may arc to 1/2/3 nearby enemies for 50% damage.',
        mods: [{ s: 'arcN', add: 1 }, { s: 'arcChance', add: [0, 0.2, 0.35, 0.5] }] },
      { id: 'crit', name: 'Overcharge', max: 3, req: 0, desc: '+8% crit chance and +25% crit damage.',
        mods: [{ s: 'critChance', add: 0.08 }, { s: 'critMult', add: 0.25 }] },
      { id: 'field', name: 'Static Field', max: 3, req: 2, desc: 'An aura that constantly zaps nearby enemies.',
        mods: [{ s: 'fieldR', flat: 90, add: 20 }, { s: 'fieldF', add: 0.35 }] },
      { id: 'surge', name: 'Surge Shot', max: 3, req: 3, desc: 'Every 10th/7th/5th volley is a triple-damage mega bubble.',
        mods: [{ s: 'surgeN', add: [0, 10, 7, 5] }] } ],
    caps: [
      { id: 'storm', name: 'Storm Core', desc: 'Lightning strikes a nearby enemy every second.',
        mods: [{ s: 'storm', set: true }] },
      { id: 'tesla', name: 'Tesla Link', desc: 'Hits always chain, with +2 extra arc targets.',
        mods: [{ s: 'arcN', add: 2 }, { s: 'arcChance', set: 1 }] } ] },
  { id: 'alch', name: 'ALCHEMY', short: 'A', title: 'ALCHEMIST', adj: 'TOXIC', color: '#ff7ad9',
    flavor: 'Status effects: frost slows, toxins melt and popped foes fester.',
    nodes: [
      { id: 'frost', name: 'Frost Coat', max: 3, req: 0, desc: 'Hits slow enemies by 15/25/35%.',
        mods: [{ s: 'slowAmt', add: [0, 0.15, 0.25, 0.35] }] },
      { id: 'toxin', name: 'Toxin Film', max: 3, req: 0, desc: 'Hits poison enemies for damage over time.',
        mods: [{ s: 'poisF', flat: 0.3, add: 0.25 }] },
      { id: 'brittle', name: 'Brittle Shell', max: 3, req: 2, desc: 'Slowed, poisoned or frozen enemies take +12% damage.',
        mods: [{ s: 'brittle', add: 0.12 }] },
      { id: 'puddle', name: 'Acid Pools', max: 3, req: 3, desc: 'Pops have a 25/40/55% chance to leave an acid pool.',
        mods: [{ s: 'acid', add: [0, 0.25, 0.4, 0.55] }, { s: 'acidF', add: 0.3 }] } ],
    caps: [
      { id: 'zero', name: 'Absolute Zero', desc: '12% chance to freeze on hit. Frozen enemies shatter when popped.',
        mods: [{ s: 'freeze', flat: 0.12 }] },
      { id: 'plague', name: 'Plague Bloom', desc: 'Poison is 60% stronger and spreads when a poisoned enemy pops.',
        mods: [{ s: 'poisF', mul: 1.6 }, { s: 'plague', set: true }],
        // without Toxin Film, Plague Bloom still poisons at 40% of power (before its 60% boost)
        derive(s) { if (s.poisF === 0) s.poisF = 0.4 * 1.6; } } ] },
  { id: 'hang', name: 'HANGAR', short: 'G', title: 'ENGINEER', adj: 'FLEET', color: '#ff8a6b',
    flavor: 'Build an army: wingmen, mines, turrets and artillery.',
    nodes: [
      { id: 'drone', name: 'Wingman', max: 3, req: 0, desc: '+1 drone that flies with you and shoots.',
        mods: [{ s: 'droneN', add: 1 }] },
      { id: 'mines', name: 'Mine Layer', max: 3, req: 0, desc: 'Drop proximity mines behind you as you fight.',
        mods: [{ s: 'mineCd', add: [0, 2.2, 1.8, 1.4] }, { s: 'mineDmgF', add: 0.8 }] },
      { id: 'turret', name: 'Turret Drop', max: 3, req: 2, desc: 'Dashing deploys a temporary turret (max 1/2/3).',
        mods: [{ s: 'turretN', add: 1 }] },
      { id: 'servo', name: 'Servo Tuning', max: 3, req: 3, desc: 'Drones, turrets, mines and strikes: +30% rate, +25% damage.',
        mods: [{ s: 'allyRate', more: 0.3 }, { s: 'allyDmgF', more: 0.25 }, { s: 'mineCd', div: 0.3 }, { s: 'mineDmgF', more: 0.25 },
               { s: 'siegeDmgF', more: 0.25 }] } ],
    caps: [
      { id: 'carrier', name: 'Carrier Deck', desc: '+2 drones; drone shots pierce and fire 25% faster.',
        mods: [{ s: 'droneN', add: 2 }, { s: 'allyRate', mul: 1.25 }, { s: 'allyPierce', add: 1 }] },
      { id: 'siege', name: 'Siege Battery', desc: 'Calls mortar strikes on up to 3 enemies every 3 seconds.',
        mods: [{ s: 'siege', set: true }] } ] },
  { id: 'salv', name: 'SALVAGE', short: 'S', title: 'SCAVENGER', adj: 'SCRAP', color: '#dfe7ef',
    flavor: 'Profit from every pop: more XP, healing and rare finds.',
    nodes: [
      { id: 'greed', name: 'Data Siphon', max: 3, req: 0, desc: '+15% XP from all sources.',
        mods: [{ s: 'xpMult', add: 0.15 }] },
      { id: 'leech', name: 'Leech Film', max: 3, req: 0, desc: 'Heal 1/2/3 integrity per pop.',
        mods: [{ s: 'leech', add: 1 }] },
      { id: 'lucky', name: 'Lucky Find', max: 3, req: 2, desc: 'More repair drops and rare prism shards worth half a level.',
        mods: [{ s: 'lucky', add: 1 }] },
      { id: 'bounty', name: 'Bounty Hunter', max: 3, req: 3, desc: '+25% damage vs elites and guardians; elites drop more XP.',
        mods: [{ s: 'bounty', add: 0.25 }] } ],
    caps: [
      { id: 'midas', name: 'Midas Engine', desc: '+25% XP and a free upgrade point every 3 waves cleared.',
        mods: [{ s: 'xpMult', add: 0.25 }, { s: 'midas', set: true }] },
      { id: 'scrap', name: 'Scrap Armor', desc: '+30 max shield, and every XP orb collected restores shield.',
        mods: [{ s: 'maxShield', add: 30 }, { s: 'scrap', set: true }] } ] }
];

// Flat index of every node, evolution and ascension: id -> { def, path, pi, cap, asc, parent }.
// Ascensions are listed after the evolutions so their derive() runs after the evolution's.
export const NODE = {};
for (let i = 0; i < PATHS.length; i++) {
  const P = PATHS[i];
  for (const n of P.nodes) NODE[n.id] = { def: n, path: P, pi: i, cap: false, asc: false };
  for (const c of P.caps) { c.max = 1; c.req = CAP_REQ; NODE[c.id] = { def: c, path: P, pi: i, cap: true, asc: false }; }
  P.asc = P.caps.map(c => ASCENSIONS[c.id]);
}
for (let i = 0; i < PATHS.length; i++) {
  const P = PATHS[i];
  P.caps.forEach((c, k) => {
    const a = P.asc[k];
    a.max = 1; a.req = ASC_REQ; a.parent = c.id;
    NODE[a.id] = { def: a, path: P, pi: i, cap: false, asc: true, parent: c.id };
  });
}
