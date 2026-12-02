// Every player stat, its base value and how it is finished. Upgrades, mutations and chassis change these only
// through modifiers (see sim/stats.js for how they combine):
//   add:  n per tier, or an array indexed by tier        flat: n once, if owned
//   more: factor (1 + n * tier)                          mul:  factor n, if owned
//   div:  divide by (1 + n * tier)                       set:  replace the value, if owned
// Stats ending in F are fractions of `power`; sim/stats.js turns them into damage values.
export const STATS = {
  // ordnance
  barrels: { base: 1 }, spread: { base: 0.055 }, power: { base: 12 }, fireRate: { base: 4.2 },
  jitter: { base: 0 }, pierce: { base: 0 }, knock: { base: 70 }, bsize: { base: 5 }, bspeed: { base: 640 },
  blife: { base: 1.12 }, rail: { base: false }, critChance: { base: 0.03 }, critMult: { base: 2 },
  cluster: { base: 0 }, clusterR: { base: 42 }, clusterF: { base: 0.3 },
  // hull
  maxHp: { base: 100, round: true }, regen: { base: 1 }, maxShield: { base: 0 }, contact: { base: 1 },
  dmgTaken: { base: 1 }, knockTaken: { base: 1 }, ramDmg: { base: 0 }, spines: { base: 0 }, phoenix: { base: false },
  radius: { base: 18 },
  // thrusters
  speed: { base: 250 }, accel: { base: 7 }, dashCd: { base: 2.6 }, dashTime: { base: 0.17 }, dashMax: { base: 1 },
  dashDmgF: { base: 0 }, magnet: { base: 135 }, burn: { base: 0 }, burnF: { base: 1 }, slip: { base: false },
  // utility
  orbitN: { base: 0 }, orbitR: { base: 40 }, orbitDmg: { base: 11 }, halo: { base: false },
  seekN: { base: 0 }, seekCd: { base: 1.7, min: 1 }, seekDmg: { base: 13 }, hive: { base: false },
  novaCd: { base: 0 }, novaR: { base: 150 }, novaDmg: { base: 26 },
  lure: { base: 0 }, lureCd: { base: 10 }, lureHp: { base: 40 }, lureDmg: { base: 30 },
  // voltaic
  arcN: { base: 0 }, arcChance: { base: 0 }, fieldR: { base: 0 }, fieldF: { base: 0.4 }, surgeN: { base: 0 },
  storm: { base: false },
  // alchemy
  slowAmt: { base: 0 }, poisF: { base: 0 }, brittle: { base: 0 }, acid: { base: 0 }, acidF: { base: 0.9 },
  freeze: { base: 0 }, plague: { base: false },
  // hangar
  droneN: { base: 0 }, allyRate: { base: 1.8 }, allyDmgF: { base: 0.5 }, allyPierce: { base: 0 },
  mineCd: { base: 0 }, mineDmgF: { base: 2.2 }, turretN: { base: 0 }, siege: { base: false }, siegeDmgF: { base: 2.6 },
  // salvage
  xpMult: { base: 1 }, leech: { base: 0 }, lucky: { base: 0 }, bounty: { base: 0 }, midas: { base: false },
  scrap: { base: false },
  // mutation switches and run modifiers
  rear: { base: false }, bounce: { base: 0 }, scatter: { base: false }, echo: { base: false }, mirror: { base: false },
  adren: { base: false }, kinetic: { base: false }, shrap: { base: false }, blood: { base: false },
  waveHeal: { base: 0 }, novaheart: { base: false }, vamp: { base: false },
  enemyHp: { base: 1 }, ebSpeed: { base: 1 },
  // fusion switches
  ionLance: { base: false }, comet: { base: false }, cryoShell: { base: false }, stormHalo: { base: false },
  plagueHive: { base: false }, goldenFleet: { base: false }, barbed: { base: false },
  // ascension switches
  spinUp: { base: false }, wake: { base: false }, citadel: { base: false }, ashen: { base: false },
  blinkStrike: { base: false }, jetstream: { base: false }, seraph: { base: false }, tempestEye: { base: false },
  lattice: { base: false }, glacier: { base: false }, carpet: { base: false }, goldenAge: { base: false },
  reclaimer: { base: false }
};

// Damage values derived from power: stat name -> its fraction-of-power stat.
export const POWER_SCALED = {
  dashDmg: 'dashDmgF', burnDps: 'burnF', fieldDps: 'fieldF', poisDps: 'poisF', acidDps: 'acidF',
  allyDmg: 'allyDmgF', mineDmg: 'mineDmgF', siegeDmg: 'siegeDmgF'
};
