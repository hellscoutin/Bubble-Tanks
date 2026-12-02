// Difficulty: a per-run record (G.diff) with the same shape idea as the sector-modifier record (G.mod), read at
// the single points where each value applies (see the table in README). Chosen before a run and fixed for it;
// daily runs always use Standard so everyone's scores compare.
//
// Fields (multipliers; 1 = Standard):
//   xp        XP gained from orbs
//   enemyHp   HP of ordinary enemies (bosses use bossHp instead)
//   enemyDmg  damage the player takes from every enemy source
//   enemySpd  enemy movement speed
//   spawn     time between spawns within a wave (below 1 = faster)
//   budget    wave size
//   bossHp    HP of bosses and mini-bosses
//   score     derived from the others by scoreFor(), never set directly

export const DIFF_FIELDS = [
  { key: 'xp', label: 'XP gain', help: 'Higher levels you up faster (and lowers the score).', w: -0.25 },
  { key: 'enemyHp', label: 'Enemy HP', w: 0.5 },
  { key: 'enemyDmg', label: 'Damage taken', w: 0.5 },
  { key: 'enemySpd', label: 'Enemy speed', w: 0.75 },
  { key: 'spawn', label: 'Time between spawns', help: 'Lower brings each wave in faster.', w: -0.35 },
  { key: 'budget', label: 'Wave size', w: 0.35 },
  { key: 'bossHp', label: 'Boss HP', w: 0.1 }
];
export const CUSTOM_MIN = 0.5, CUSTOM_MAX = 2, CUSTOM_STEP = 0.05;
export const SCORE_MIN = 0.25, SCORE_MAX = 3;

export const PRESETS = {
  chill: { name: 'Chill', xp: 1.25, enemyHp: 0.75, enemyDmg: 0.7, enemySpd: 0.95, spawn: 1.15, budget: 0.9, bossHp: 0.8 },
  standard: { name: 'Standard', xp: 1, enemyHp: 1, enemyDmg: 1, enemySpd: 1, spawn: 1, budget: 1, bossHp: 1 },
  veteran: { name: 'Veteran', xp: 0.9, enemyHp: 1.3, enemyDmg: 1.25, enemySpd: 1.08, spawn: 0.9, budget: 1.1, bossHp: 1.25 }
};
export const DIFF_IDS = ['chill', 'standard', 'veteran', 'custom'];
export const DIFF_NAMES = { chill: 'Chill', standard: 'Standard', veteran: 'Veteran', custom: 'Custom' };
export const DIFF_COLORS = { chill: '#7fe0b0', standard: '#cfe8ff', veteran: '#ff8a6a', custom: '#c9a6ff' };

function clampCustom(v) {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 1;
  const k = Math.round((Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, n)) - CUSTOM_MIN) / CUSTOM_STEP);
  return +(CUSTOM_MIN + k * CUSTOM_STEP).toFixed(4);
}

// Score multiplier: a weighted geometric blend of how much harder each value makes the run, rounded to 0.05.
// Making anything easier lowers it, so a custom run can't be tuned to score above its real difficulty.
// The weights put Chill at ×0.6 and Veteran at ×1.5; Standard is exactly ×1.
export function scoreFor(r) {
  let l = 0;
  for (const f of DIFF_FIELDS) l += f.w * Math.log(r[f.key]);
  const k = Math.exp(l);
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, Math.round(k * 20) / 20));
}
// For the summary line: how tough each enemy is (HP × damage) and how hard the waves press (size and pace,
// and how fast enemies close in).
export function toughnessOf(r) { return r.enemyHp * r.enemyDmg; }
export function pressureOf(r) { return r.budget * r.enemySpd / r.spawn; }

// The record a run uses. `custom` supplies the Custom values ({ xp, enemyHp, ... }); missing or bad ones are 1.
export function difficultyRecord(id, custom) {
  const out = { id: 'standard', name: 'Standard' };
  if (id === 'custom') {
    out.id = 'custom'; out.name = 'Custom';
    for (const f of DIFF_FIELDS) out[f.key] = clampCustom(custom ? custom[f.key] : 1);
  } else {
    const p = PRESETS[id] || PRESETS.standard;
    out.id = PRESETS[id] ? id : 'standard'; out.name = p.name;
    for (const f of DIFF_FIELDS) out[f.key] = p[f.key];
  }
  out.score = out.id === 'standard' ? 1 : scoreFor(out);
  return out;
}
export const STANDARD = Object.freeze(difficultyRecord('standard'));
export function isStandard(r) { return !r || r.id === 'standard'; }

// Best scores are kept per difficulty: ff_best_<id>. The older single ff_best was set on Standard.
export function bestKey(id) { return 'ff_best_' + (DIFF_IDS.indexOf(id) >= 0 ? id : 'standard'); }
