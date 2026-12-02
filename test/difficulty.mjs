// Checks for difficulty (data/difficulty.js and where G.diff is read): the presets, the derived score multiplier
// (it can't be pushed up by making a run easier), Custom clamping, each value applying at its single point in the
// simulation (enemy HP and speed, boss HP, damage from each enemy source, XP, score, spawn interval, wave size),
// stacking with sector modifiers, Standard changing nothing, and the settings that choose it.
import { newGame, step } from '../src/sim/game.js';
import { G } from '../src/sim/state.js';
import { spawnEnemy } from '../src/sim/enemies/update.js';
import { startWave, updateWave, chooseSectorMod } from '../src/sim/waves.js';
import { killEnemy, hurtPlayer, gainXp, enemyShoot } from '../src/sim/combat.js';
import { modRecord } from '../src/data/modifiers.js';
import { ENEMY } from '../src/sim/enemies/registry.js';
import * as D from '../src/data/difficulty.js';
import * as S from '../src/core/settings.js';
import { clearAll, on } from '../src/core/events.js';
import { input, opt, resetInput } from '../src/core/input.js';
import { rngState } from '../src/core/rng.js';
import { STEP } from '../src/data/constants.js';

// in-memory localStorage for the settings checks (nothing reads storage while the modules load)
const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k),
  key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear()
};

let fails = 0, count = 0;
function check(name, fn) {
  count++;
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 3).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const rec = id => D.difficultyRecord(id);
// a quiet arena on wave `wave` with the given difficulty record
function setup(diff, wave, seed) {
  clearAll(); resetInput();
  opt.touchUI = false; opt.auto = false; input.last = 'mouse';
  newGame('scout', seed || 4242, diff ? { diff } : undefined);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = wave || 1; G.sector = Math.floor((G.wave - 1) / 5) + 1;
  return G.player;
}
function hashState() {
  const p = G.player;
  let h = G.score * 31 + G.kills * 17 + G.wave * 7 + rngState() + Math.round(p.x * 100) + Math.round(p.hp * 100) * 5;
  for (const e of G.enemies) h = (h * 33 + Math.round(e.x * 10) + Math.round(e.y * 10) * 7 + Math.round(e.hp * 10)) % 1e15;
  return h;
}

/* ---------- the model ---------- */
check('Standard is all ×1 with a score of exactly ×1; the presets keep their planned values', () => {
  const s = rec('standard'), c = rec('chill'), v = rec('veteran');
  const ones = D.DIFF_FIELDS.every(f => s[f.key] === 1) && s.score === 1 && D.STANDARD.score === 1;
  const plan = c.xp === 1.25 && c.enemyHp === 0.75 && c.enemyDmg === 0.7 && c.enemySpd === 0.95 && c.spawn === 1.15 && c.budget === 0.9 && c.bossHp === 0.8
    && v.xp === 0.9 && v.enemyHp === 1.3 && v.enemyDmg === 1.25 && v.enemySpd === 1.08 && v.spawn === 0.9 && v.budget === 1.1 && v.bossHp === 1.25;
  return [ones && plan, `chill score ×${c.score}, veteran ×${v.score}`];
});
check('the derived score puts Chill at ×0.6 and Veteran at ×1.5', () => [rec('chill').score === 0.6 && rec('veteran').score === 1.5, `${rec('chill').score} / ${rec('veteran').score}`]);
check('making any single value easier never raises the score, harder never lowers it', () => {
  const bad = [];
  for (const f of D.DIFF_FIELDS) {
    let prev = -1;
    // walk from easiest to hardest: for xp and spawn, higher is easier
    const vals = []; for (let v = D.CUSTOM_MIN; v <= D.CUSTOM_MAX + 1e-9; v += D.CUSTOM_STEP) vals.push(+v.toFixed(2));
    if (f.w < 0) vals.reverse();
    for (const v of vals) {
      const sc = D.difficultyRecord('custom', { [f.key]: v }).score;
      if (sc < prev) { bad.push(f.key + '@' + v); break; }
      prev = sc;
    }
  }
  return [!bad.length, bad.join(',') || 'monotonic in every field'];
});
check('no Custom mix that is easier than Standard in every value scores above ×1 (5000 random mixes)', () => {
  let s = 99, worst = 0;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 5000; i++) {
    const c = {};
    for (const f of D.DIFF_FIELDS) {
      const easier = f.w < 0 ? 1 + r() : 0.5 + r() * 0.5;   // xp/spawn above 1, the rest below 1
      c[f.key] = easier;
    }
    worst = Math.max(worst, D.difficultyRecord('custom', c).score);
  }
  const hardest = {}, easiest = {};
  for (const f of D.DIFF_FIELDS) { hardest[f.key] = f.w < 0 ? D.CUSTOM_MIN : D.CUSTOM_MAX; easiest[f.key] = f.w < 0 ? D.CUSTOM_MAX : D.CUSTOM_MIN; }
  const hi = D.difficultyRecord('custom', hardest).score, lo = D.difficultyRecord('custom', easiest).score;
  return [worst <= 1 && hi <= D.SCORE_MAX && lo >= D.SCORE_MIN && hi > 1.5 && lo < 0.6, `worst easy mix ×${worst}, hardest ×${hi}, easiest ×${lo}`];
});
check('Custom values are clamped to 0.5–2, snapped to 0.05, and bad ones become ×1', () => {
  const r = D.difficultyRecord('custom', { xp: 9, enemyHp: 0.1, enemyDmg: 1.234, enemySpd: NaN, spawn: 'fast', budget: undefined });
  return [r.xp === 2 && r.enemyHp === 0.5 && r.enemyDmg === 1.25 && r.enemySpd === 1 && r.spawn === 1 && r.budget === 1 && r.bossHp === 1 && r.id === 'custom',
    JSON.stringify(r)];
});
check('an unknown difficulty id falls back to Standard', () => { const r = D.difficultyRecord('nightmare'); return [r.id === 'standard' && r.score === 1, r.id]; });
check('best scores are kept per difficulty', () => [D.bestKey('veteran') === 'ff_best_veteran' && D.bestKey('custom') === 'ff_best_custom' && D.bestKey('??') === 'ff_best_standard', '']);

/* ---------- where it applies ---------- */
check('enemy HP and speed scale at spawn; bosses use boss HP instead of enemy HP', () => {
  const out = {};
  for (const id of ['standard', 'veteran']) {
    setup(rec(id), 5);
    const a = spawnEnemy('bruiser', 300, 0, false), b = spawnEnemy('guardian', -300, 0, false);
    out[id] = { hp: a.maxHp, spd: a.spd, boss: b.maxHp, bossMax: G.bossMax };
  }
  const s = out.standard, v = out.veteran;
  return [near(v.hp, s.hp * 1.3) && near(v.spd, s.spd * 1.08) && near(v.boss, s.boss * 1.25) && near(v.bossMax, s.bossMax * 1.25),
    `hp ×${(v.hp / s.hp).toFixed(3)}, speed ×${(v.spd / s.spd).toFixed(3)}, boss ×${(v.boss / s.boss).toFixed(3)}`];
});
check('difficulty stacks with the sector modifier (Fortified Shells on Veteran: HP ×1.25 × 1.3)', () => {
  setup(rec('standard'), 4); const a = spawnEnemy('shooter', 300, 0, false).maxHp;
  setup(rec('veteran'), 4); G.mod = modRecord('fortified'); const b = spawnEnemy('shooter', 300, 0, false).maxHp;
  return [near(b, a * 1.25 * 1.3), `×${(b / a).toFixed(4)}`];
});
check('damage taken scales through hurtPlayer for direct hits, contact and enemy shots', () => {
  const taken = {};
  for (const id of ['standard', 'chill']) {
    const t = taken[id] = { direct: 0, contact: 0, shot: 0 };
    let p = setup(rec(id), 6);
    p.shield = 0; p.mercy = 0; const h0 = p.hp; hurtPlayer(10, p.x + 50, p.y); t.direct = h0 - p.hp;
    // contact: a bruiser parked on the player
    p = setup(rec(id), 6); p.shield = 0; p.s.maxShield = 0;
    let sum = 0; const off = on('playerHurt', (tk) => { sum += tk; });
    const e = spawnEnemy('bruiser', p.x + 5, p.y, false); e.inside = true;
    for (let i = 0; i < 120 && !sum; i++) { e.x = p.x + 5; e.y = p.y; step(STEP); }
    t.contact = sum; off && off();
    // an enemy shot fired straight at the player
    p = setup(rec(id), 6); p.shield = 0; p.s.maxShield = 0; p.mercy = 0;
    clearAll(); sum = 0; on('playerHurt', (tk) => { sum += tk; });
    const s2 = spawnEnemy('shooter', p.x + 200, p.y, false); s2.inside = true; s2.spd = 0;
    enemyShoot(s2, Math.PI, 260, 8);
    for (let i = 0; i < 240 && !sum; i++) { s2.stT = 9; step(STEP); }
    t.shot = sum;
  }
  const s = taken.standard, c = taken.chill;
  const ok = near(c.direct, s.direct * 0.7) && s.contact > 0 && near(c.contact, s.contact * 0.7, 1e-6) && s.shot > 0 && near(c.shot, s.shot * 0.7, 1e-6);
  return [ok, `direct ${s.direct.toFixed(2)}→${c.direct.toFixed(2)}, contact ${s.contact.toFixed(2)}→${c.contact.toFixed(2)}, shot ${s.shot.toFixed(2)}→${c.shot.toFixed(2)}`];
});
check('XP from orbs scales; a raw XP grant (prism) does not', () => {
  const out = {};
  for (const id of ['standard', 'chill']) { const p = setup(rec(id), 1); p.xpNext = 1e9; gainXp(4, false); const a = p.xp; gainXp(10, true); out[id] = [a, p.xp - a]; }
  return [near(out.chill[0], out.standard[0] * 1.25) && out.chill[1] === out.standard[1], `orb ${out.standard[0]}→${out.chill[0]}, raw ${out.standard[1]}→${out.chill[1]}`];
});
check('score from pops and the wave-clear bonus scales by the score multiplier', () => {
  const out = {};
  for (const id of ['standard', 'veteran']) {
    setup(rec(id), 4);
    const e = spawnEnemy('bruiser', 400, 0, false); killEnemy(e);
    const pop = G.score;
    G.enemies.length = 0; G.queue.length = 0; G.waveState = 'spawn'; G.waveStart = G.time;
    updateWave(STEP);
    out[id] = [pop, G.score - pop];
  }
  return [near(out.veteran[0], Math.round(out.standard[0] * 1.5), 0) && out.veteran[1] === Math.round(out.standard[1] * 1.5) && out.standard[1] === 200,
    `pop ${out.standard[0]}→${out.veteran[0]}, wave-4 clear ${out.standard[1]}→${out.veteran[1]}`];
});
check('the time between spawns scales', () => {
  const out = {};
  for (const id of ['standard', 'chill']) {
    setup(rec(id), 3); startWave(3); G.spawnT = 0;
    updateWave(STEP);
    out[id] = G.spawnT;
  }
  return [near(out.chill, out.standard * 1.15), `${out.standard.toFixed(3)} s → ${out.chill.toFixed(3)} s`];
});
// what a wave spends from its budget (the enemy count alone depends on which types the dice pick)
function waveSpend() { let c = 0; for (const q of G.queue) if (!q.boss) c += ENEMY[q.type].cost * q.n; return c; }
check('wave size scales: the budget spent on waves 2–14 follows the multiplier', () => {
  const tot = {};
  for (const id of ['chill', 'standard', 'veteran']) {
    setup(rec(id), 1); let n = 0;
    for (let w = 2; w <= 14; w++) { startWave(w); n += waveSpend(); }
    tot[id] = n;
  }
  const r = tot.veteran / tot.standard, c = tot.chill / tot.standard;
  return [Math.abs(r - 1.1) < 0.03 && Math.abs(c - 0.9) < 0.03, `${JSON.stringify(tot)}: ×${r.toFixed(3)} / ×${c.toFixed(3)}`];
});
check('the adaptive director still runs on top (its own 0.85–1.15 range)', () => {
  setup(rec('veteran'), 3); G.dirK = 1.15; startWave(4); const hi = waveSpend();
  setup(rec('veteran'), 3); G.dirK = 0.85; startWave(4); const lo = waveSpend();
  return [hi > lo, `dirK 1.15 spends ${hi}, 0.85 spends ${lo}`];
});
/* ---------- Standard changes nothing ---------- */
check('no difficulty, explicit Standard and a Custom of all ×1 play out identically (60 s of waves, with a modifier)', () => {
  const hs = [];
  for (const d of [undefined, D.STANDARD, D.difficultyRecord('custom', {})]) {
    clearAll(); resetInput(); opt.touchUI = true; opt.auto = true; input.last = 'touch';
    newGame('scout', 1234, d ? { diff: d } : undefined);
    const aim = { id: 1, ox: 0, oy: 0, vx: 1, vy: 0, mag: 1 };
    for (let i = 0; i < 120 * 60; i++) {
      if (G.waveState === 'modwait') chooseSectorMod(G.modOffer[0].id);
      const p = G.player; p.hp = p.s.maxHp;
      let best = null, bd = Infinity;   // aim at the nearest enemy so pops, XP, score and level-ups all happen
      for (const e of G.enemies) { const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d2 < bd) { bd = d2; best = e; } }
      if (best) { const l = Math.sqrt(bd) || 1; aim.vx = (best.x - p.x) / l; aim.vy = (best.y - p.y) / l; input.aim = aim; } else input.aim = null;
      step(STEP);
    }
    hs.push(hashState() + '/' + G.kills + ' kills/' + G.score + ' score/L' + G.player.level);
  }
  return [hs[0] === hs[1] && hs[0] === hs[2] && G.kills > 20, hs.join(' | ')];
});
check('a new game without a difficulty gets the Standard record', () => { setup(undefined, 1); return [G.diff === D.STANDARD && G.diff.score === 1, G.diff.id]; });

/* ---------- settings ---------- */
check('settings: the chosen preset and Custom sliders make the next run\'s record', () => {
  mem.clear(); S.initSettings({});
  const a = S.chosenDifficulty().id;
  S.setSetting('difficulty', 'veteran'); const b = S.chosenDifficulty();
  S.setSetting('difficulty', 'custom'); S.setSetting('diff_enemyHp', 1.6); S.setSetting('diff_xp', 3); S.setSetting('diff_spawn', 0.62);
  const c = S.chosenDifficulty();
  return [a === 'standard' && b.id === 'veteran' && b.score === 1.5 && c.id === 'custom' && c.enemyHp === 1.6 && c.xp === 2 && c.spawn === 0.6 && c.enemyDmg === 1,
    `custom: hp ${c.enemyHp}, xp ${c.xp}, spawn ${c.spawn}, score ×${c.score}`];
});
check('settings: difficulty is saved, refused when invalid, and menu-only', () => {
  mem.clear(); S.initSettings({});
  S.setSetting('difficulty', 'chill'); const bad = S.setSetting('difficulty', 'nightmare');
  S.initSettings({});
  const s = S.BY_ID.difficulty, sliders = S.SETTINGS.filter(x => x.custom);
  return [S.getSetting('difficulty') === 'chill' && bad === false && s.where.join() === 'menu' && sliders.length === D.DIFF_FIELDS.length && sliders.every(x => x.where.join() === 'menu'),
    `${sliders.length} Custom sliders`];
});
check('settings: a reset that keeps menu-only settings (mid-run) leaves the difficulty alone', () => {
  mem.clear(); S.initSettings({});
  S.setSetting('difficulty', 'veteran'); S.setSetting('diff_bossHp', 2); S.setSetting('levelUp', 'off');
  S.resetSettings('Gameplay', s => !!s.where && s.where.indexOf('pause') < 0);
  const kept = S.getSetting('difficulty') === 'veteran' && S.getSetting('diff_bossHp') === 2 && S.getSetting('levelUp') === 'quick';
  S.resetSettings('Gameplay');
  return [kept && S.getSetting('difficulty') === 'standard' && S.getSetting('diff_bossHp') === 1, ''];
});

console.log(`\ndifficulty: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);
