// Upgrade previews and quick-pick suggestions. Pure: they never change the player.
import { computeStats } from './stats.js';
import { nodeState, pathPoints } from './progression.js';
import { NODE, PATHS } from '../data/paths.js';

// Stats worth showing, in priority order: [label, value(s), decimals, suffix]
const SHOW = [
  ['DPS', s => s.dmg * s.barrels * s.fireRate * (1 + s.critChance * (s.critMult - 1)), 0, ''],
  ['Damage', s => s.dmg, 0, ''], ['Barrels', s => s.barrels, 0, ''], ['Fire rate', s => s.fireRate, 1, '/s'],
  ['Crit', s => s.critChance * 100, 0, '%'], ['Crit dmg', s => s.critMult, 2, '×'], ['Pierce', s => s.pierce, 0, ''],
  ['Range', s => s.bspeed * s.blife, 0, ''], ['Splash', s => s.cluster ? s.clusterR : 0, 0, ''],
  ['Integrity', s => s.maxHp, 0, ''], ['Shield', s => s.maxShield, 0, ''], ['Regen', s => s.regen, 1, '/s'],
  ['Damage taken', s => s.dmgTaken * 100, 0, '%'], ['Contact taken', s => s.contact * 100, 0, '%'], ['Ram', s => s.ramDmg, 0, ''],
  ['Barbs', s => s.spines ? 4 + 2 * s.spines : 0, 0, ''],
  ['Speed', s => s.speed, 0, ''], ['Dash cooldown', s => s.dashCd, 1, 's'], ['Dash charges', s => s.dashMax, 0, ''],
  ['Dash length', s => s.dashTime * 760, 0, ''], ['Magnet', s => s.magnet, 0, ''], ['Burn', s => s.burn ? s.burnDps : 0, 0, '/s'],
  ['Orbit guards', s => s.orbitN, 0, ''], ['Guard dmg', s => s.orbitN ? s.orbitDmg : 0, 0, ''], ['Seekers', s => s.seekN, 0, ''],
  ['Seeker reload', s => s.seekN ? s.seekCd : 0, 1, 's'], ['Nova dmg', s => s.novaCd ? s.novaDmg : 0, 0, ''],
  ['Nova every', s => s.novaCd, 1, 's'], ['Lure burst', s => s.lure ? s.lureDmg : 0, 0, ''],
  ['Arc targets', s => s.arcN, 0, ''], ['Arc chance', s => s.arcChance * 100, 0, '%'], ['Field radius', s => s.fieldR, 0, ''],
  ['Field dmg', s => s.fieldR ? s.fieldDps : 0, 0, '/s'], ['Surge every', s => s.surgeN, 0, ''],
  ['Slow', s => s.slowAmt * 100, 0, '%'], ['Poison', s => s.poisDps, 0, '/s'], ['Brittle', s => s.brittle * 100, 0, '%'],
  ['Acid chance', s => s.acid * 100, 0, '%'], ['Freeze chance', s => s.freeze * 100, 0, '%'],
  ['Drones', s => s.droneN, 0, ''], ['Ally dmg', s => s.droneN || s.turretN ? s.allyDmg : 0, 0, ''],
  ['Ally rate', s => s.droneN || s.turretN ? s.allyRate : 0, 1, '/s'], ['Mine dmg', s => s.mineCd ? s.mineDmg : 0, 0, ''],
  ['Mine every', s => s.mineCd, 1, 's'], ['Turrets', s => s.turretN, 0, ''], ['Strike dmg', s => s.siege ? s.siegeDmg : 0, 0, ''],
  ['XP bonus', s => (s.xpMult - 1) * 100, 0, '%'], ['Heal per pop', s => s.leech, 0, ''], ['Vs elites', s => s.bounty * 100, 0, '%']
];

const scratch = { chassis: null, up: {}, mut: null, s: {} };
// Stats the player would have with node `id` one tier higher.
export function statsWith(p, id) {
  scratch.chassis = p.chassis; scratch.mut = p.mut;
  for (const k in p.up) scratch.up[k] = p.up[k];
  scratch.up[id] = (scratch.up[id] || 0) + 1;
  scratch.s = {};
  return computeStats(scratch);
}

function fmt(v, d, suf) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + suf; }
// What buying one more tier of `id` changes: up to `max` entries { label, before, after, text }.
export function previewNode(p, id, max) {
  const after = statsWith(p, id), before = p.s, out = [];
  for (const [label, get, d, suf] of SHOW) {
    const a = get(before), b = get(after);
    if (Math.abs(b - a) < 1e-9 || fmt(a, d, '') === fmt(b, d, '')) continue;
    out.push({ label, before: a, after: b, text: label + ' ' + fmt(a, d, suf) + ' → ' + fmt(b, d, suf) });
    if (out.length >= (max || 3)) break;
  }
  return out;
}

// Up to n affordable nodes worth suggesting on level-up: evolutions first, then lines the player is invested
// in (especially a point that opens the next gate), spread across different paths where possible.
export function quickPicks(p, n) {
  n = n || 3;
  const cand = [];
  PATHS.forEach((P, pi) => {
    const pts = pathPoints(p, P);
    for (const N of P.nodes.concat(P.caps, P.asc)) {
      if (nodeState(p, N.id) !== 'ok') continue;
      const cap = NODE[N.id].cap || NODE[N.id].asc;
      let score = (cap ? 6 : 0) + 0.6 * pts;
      for (const L of P.nodes.concat(P.caps)) if (!cap && L.req > pts && L.req === pts + 1) score += 1.5;   // opens a gate
      if (pts === 0) score += 0.3;
      score -= 0.15 * p.up[N.id] + pi * 0.001;
      cand.push({ id: N.id, path: P, score });
    }
  });
  cand.sort((a, b) => b.score - a.score);
  const out = [], used = new Set();
  for (const c of cand) if (out.length < n && !used.has(c.path.id)) { out.push(c); used.add(c.path.id); }
  for (const c of cand) if (out.length < n && out.indexOf(c) < 0) out.push(c);
  return out.map(c => c.id);
}
