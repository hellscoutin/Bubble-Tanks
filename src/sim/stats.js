// Builds the player's stats from base values plus every owned modifier (chassis, path nodes, evolutions,
// mutations). Per stat:  value = (base + adds + flats) * mores * muls / divs, then `set` overrides, then
// min / rounding. Fractions of power become damage values last.
import { STATS, POWER_SCALED } from '../data/stats.js';
import { NODE } from '../data/paths.js';
import { ALL_MUTS as MUTS } from '../data/mutations.js';
import { BARREL_F } from '../data/constants.js';

const NAMES = Object.keys(STATS);
const add = {}, fac = {}, setv = {}, hasSet = {};
const derives = [];

// Unowned sources (tier 0) contribute nothing; per-tier tables therefore all start at 0.
function apply(mods, t) {
  if (!mods || t <= 0) return;
  for (let i = 0; i < mods.length; i++) {
    const m = mods[i], k = m.s;
    if (m.add !== undefined) add[k] += Array.isArray(m.add) ? m.add[t] : m.add * t;
    if (m.flat !== undefined) add[k] += m.flat;
    if (m.more !== undefined) fac[k] *= 1 + m.more * t;
    if (m.mul !== undefined) fac[k] *= m.mul;
    if (m.div !== undefined) fac[k] /= 1 + m.div * t;
    if (m.set !== undefined) { setv[k] = m.set; hasSet[k] = true; }
  }
}

export function computeStats(p) {
  const s = p.s;
  for (let i = 0; i < NAMES.length; i++) { const k = NAMES[i]; add[k] = 0; fac[k] = 1; hasSet[k] = false; }
  derives.length = 0;

  apply(p.chassis.mods, 1);
  for (const id in NODE) {
    const t = p.up[id];
    if (!t) continue;
    const d = NODE[id].def;
    apply(d.mods, t);
    if (d.derive) derives.push(d.derive);
  }
  for (let i = 0; i < MUTS.length; i++) {
    const m = MUTS[i];
    if (p.mut[m.id]) { apply(m.mods, 1); if (m.derive) derives.push(m.derive); }
  }

  for (let i = 0; i < NAMES.length; i++) {
    const k = NAMES[i], def = STATS[k];
    let v;
    if (typeof def.base === 'boolean') v = hasSet[k] ? setv[k] : def.base;
    else {
      v = (def.base + add[k]) * fac[k];
      if (hasSet[k]) v = setv[k];
      if (def.min !== undefined && v < def.min) v = def.min;
      if (def.round) v = Math.round(v);
    }
    s[k] = v;
  }
  for (let i = 0; i < derives.length; i++) derives[i](s, p);

  s.dmg = s.power * BARREL_F[Math.min(BARREL_F.length - 1, s.barrels - 1)];
  for (const k in POWER_SCALED) s[k] = s.power * s[POWER_SCALED[k]];
  return s;
}
