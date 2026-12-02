// The hand-written recalc() from the single-file game (commit 0c544db), kept verbatim as the reference for
// test/stats-parity.mjs. Do not edit: it is the definition of "balance unchanged" for the modifier engine.
const BARREL_F = [1, 0.8, 0.68, 0.6, 0.54, 0.5, 0.46];

export function legacyRecalc(u, m, ch) {
  var s = {};
  // --- ordnance
  s.barrels = 1 + u.twin + (m.spray ? 2 : 0);
  s.spread = m.spray ? 0.13 : 0.055;
  var power = 12 * (1 + 0.35 * u.heavy) * (ch.dmg || 1);
  if (m.glass) power *= 1.5;
  if (m.bloat) power *= 1.15;
  if (m.spray) power *= 0.8;
  if (u.gatling) power *= 0.85;
  if (u.rail) power *= 1.8;
  s.power = power;
  s.dmg = power * BARREL_F[Math.min(BARREL_F.length - 1, s.barrels - 1)];
  var rate = 4.2 * (1 + 0.08 * u.twin) * (1 - 0.05 * u.heavy);
  if (u.gatling) rate *= 1.6;
  if (u.rail) rate *= 0.65;
  if (m.overclock) rate *= 1.25;
  s.fireRate = rate;
  s.jitter = u.gatling ? 0.09 : 0;
  s.pierce = u.heavy + (u.rail ? 4 : 0);
  s.knock = 70 * (1 + 0.7 * u.heavy);
  s.bsize = (5 + 2 * u.heavy) * (m.bloat ? 1.7 : 1);
  s.bspeed = (640 - 30 * u.heavy) * (1 + 0.18 * u.velo) * (u.rail ? 1.5 : 1) * (m.bloat ? 0.88 : 1);
  s.blife = u.rail ? 0.95 : 1.12;
  s.rail = !!u.rail;
  s.critChance = 0.03 + 0.06 * u.velo + 0.08 * u.crit + (ch.crit || 0) + (m.luckystar ? 0.1 : 0);
  s.critMult = 2 + 0.25 * u.crit + (m.luckystar ? 0.5 : 0);
  s.cluster = u.cluster;
  s.clusterR = 42 + 16 * u.cluster;
  s.clusterF = 0.3 + 0.2 * u.cluster;
  // --- hull
  s.maxHp = Math.round((100 + 30 * u.shell + (ch.hp || 0) + (u.fortress ? 20 : 0) + (m.titan ? 40 : 0)) * (m.glass ? 0.7 : 1));
  s.regen = 1 + 1.6 * u.film;
  s.maxShield = (u.film > 0 ? 10 + 14 * u.film : 0) + (u.scrap ? 30 : 0);
  s.contact = 1 - 0.2 * u.ram;
  s.dmgTaken = u.fortress ? 0.7 : 1;
  s.knockTaken = u.fortress ? 0.3 : 1;
  s.ramDmg = 16 * u.ram + (m.titan ? 14 : 0);
  s.spines = u.spines;
  s.phoenix = !!u.phoenix;
  // --- thrusters
  s.speed = 250 * (1 + 0.12 * u.jets) * (ch.spd || 1) * (u.fortress ? 0.92 : 1) * (u.slip ? 1.1 : 1);
  s.accel = 7 * (1 + 0.22 * u.jets);
  s.dashCd = 2.6 * (1 - 0.18 * u.blink) * (u.phase ? 0.8 : 1) * (m.overclock ? 1.25 : 1);
  s.dashTime = 0.17 + 0.03 * u.blink;
  s.dashMax = u.phase ? 2 : 1;
  s.dashDmg = u.phase ? power * 3 : 0;
  s.magnet = 135 * (1 + 0.45 * u.magnet) * (m.magnetar ? 2 : 1);
  s.burn = u.burn;
  s.burnDps = power * (1 + 0.6 * u.burn);
  s.slip = !!u.slip;
  // --- utility
  s.orbitN = u.orbit + (u.halo ? 2 : 0);
  s.orbitR = u.halo ? 60 : 40;
  s.orbitDmg = 11 + 3 * u.orbit + (u.halo ? 6 : 0);
  s.halo = !!u.halo;
  s.seekN = u.seek + (u.hive ? 2 : 0);
  s.seekCd = Math.max(1, 1.7 - 0.2 * u.seek);
  s.seekDmg = 13 + 3 * u.seek;
  s.hive = !!u.hive;
  s.novaCd = u.nova > 0 ? 7.5 - 1.2 * u.nova : 0;
  s.novaR = 150 + 32 * u.nova;
  s.novaDmg = 26 + 20 * u.nova;
  s.lure = u.lure;
  s.lureCd = 10 - 1.5 * u.lure;
  s.lureHp = 40 + 30 * u.lure;
  s.lureDmg = 30 + 22 * u.lure;
  // --- voltaic
  s.arcN = u.arc + (u.tesla ? 2 : 0);
  s.arcChance = u.tesla ? 1 : [0, 0.2, 0.35, 0.5][u.arc];
  s.fieldR = u.field ? 90 + 20 * u.field : 0;
  s.fieldDps = power * (0.4 + 0.35 * u.field);
  s.surgeN = [0, 10, 7, 5][u.surge];
  s.storm = !!u.storm;
  // --- alchemy
  s.slowAmt = [0, 0.15, 0.25, 0.35][u.frost];
  s.poisDps = (u.toxin ? power * (0.3 + 0.25 * u.toxin) : (u.plague ? power * 0.4 : 0)) * (u.plague ? 1.6 : 1);
  s.brittle = 0.12 * u.brittle;
  s.acid = [0, 0.25, 0.4, 0.55][u.puddle];
  s.acidDps = power * (0.9 + 0.3 * u.puddle);
  s.freeze = u.zero ? 0.12 : 0;
  s.plague = !!u.plague;
  // --- hangar
  var servo = 1 + 0.25 * u.servo;
  s.droneN = u.drone + (u.carrier ? 2 : 0);
  s.allyRate = 1.8 * (1 + 0.3 * u.servo) * (u.carrier ? 1.25 : 1);
  s.allyDmg = power * 0.5 * servo;
  s.allyPierce = u.carrier ? 1 : 0;
  s.mineCd = [0, 2.2, 1.8, 1.4][u.mines] / (1 + 0.3 * u.servo);
  s.mineDmg = power * (2.2 + 0.8 * u.mines) * servo;
  s.turretN = u.turret;
  s.siege = !!u.siege;
  s.siegeDmg = power * 2.6 * servo;
  // --- salvage
  s.xpMult = 1 + 0.15 * u.greed + (u.midas ? 0.25 : 0) + (m.magnetar ? 0.1 : 0);
  s.leech = u.leech;
  s.lucky = u.lucky;
  s.bounty = 0.25 * u.bounty;
  s.midas = !!u.midas;
  s.scrap = !!u.scrap;
  // --- mutation flags
  s.rear = !!m.rear; s.bounce = m.ricochet ? 1 : 0; s.scatter = !!m.scatter; s.echo = !!m.echo;
  s.mirror = !!m.mirror; s.adren = !!m.adren; s.kinetic = !!m.kinetic; s.shrap = !!m.shrap; s.blood = !!m.blood;
  s.waveHeal = m.wind ? 0.35 : 0; s.novaheart = !!m.novaheart; s.vamp = !!m.vamp;
  s.enemyHp = m.fragile ? 0.88 : 1; s.ebSpeed = m.dilation ? 0.78 : 1;

  var r = (18 + 1.4 * u.shell + (u.fortress ? 3 : 0)) * (m.titan ? 1.25 : 1) * (ch.size || 1);
  return { s: s, r: r };
}

// The legacy chassis table (stat fields instead of modifiers).
export const LEGACY_CHASSIS = {
  scout: {}, gunner: { dmg: 1.15, hp: -15 }, bulwark: { hp: 40, spd: 0.9, size: 1.1 }, skimmer: { spd: 1.15, hp: -10, size: 0.92 },
  tinker: { dmg: 0.9 }, sparker: { crit: 0.05 }, alchemist: { hp: -10 }, gambler: {}
};
