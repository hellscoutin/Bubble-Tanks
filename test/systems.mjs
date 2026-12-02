// Scenario checks for the Phase 4 systems: Overdrive (meter, trigger, every ability), the wave director
// (formations, sector curve, adaptive pacing), enemy AI upgrades (attack tokens, leading shots, surround slots,
// elite sidestep) and the feel layer (trauma shake and kick, damage arcs, squash, off-screen warnings, audio
// panning and combo pitch, heartbeat).
import { newGame, step } from '../src/sim/game.js';
import { G } from '../src/sim/state.js';
import { spawnEnemy, maxTokens, leadK } from '../src/sim/enemies/update.js';
import { ENEMY } from '../src/sim/enemies/registry.js';
import { startWave, formationAngles, directorUpdate, SECTOR_CURVE } from '../src/sim/waves.js';
import { damageEnemy, killEnemy, hurtPlayer, gainXp, spawnShot, enemyShoot } from '../src/sim/combat.js';
import { triggerOD, odPath, chargeOD, knockK, OVERDRIVES, OD_MAX } from '../src/sim/overdrive.js';
import { applyRecalc } from '../src/sim/progression.js';
import { shake } from '../src/sim/fx.js';
import { attachJuice, tickJuice } from '../src/fx/juice.js';
import { panFor, comboStep } from '../src/fx/audio.js';
import { clearAll, on } from '../src/core/events.js';
import { input, opt, resetInput } from '../src/core/input.js';
import { view, cam } from '../src/core/view.js';
import { STEP } from '../src/data/constants.js';
import { TAU } from '../src/core/math.js';

let fails = 0, count = 0;
function setup(wave, chassis) {
  clearAll(); resetInput();
  opt.touchUI = false; opt.auto = false; opt.shakeK = 1; input.last = 'mouse'; input.mouseX = 1e5; input.mouseY = 360;
  newGame(chassis || 'scout', 777);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = wave || 1; G.sector = Math.floor((G.wave - 1) / 5) + 1;
  return G.player;
}
function run(sec, each) { for (let i = 0; i < Math.round(sec / STEP); i++) { if (each) each(); step(STEP); } }
function hold(p) { return () => { p.vx = p.vy = 0; p.hp = p.s.maxHp; }; }
function own(p, up) { Object.assign(p.up, up); applyRecalc(p); }
function fullOD(p) { p.od = OD_MAX; }
function check(name, fn) {
  count++;
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 3).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}
function angSpread(pts, cx, cy) {   // largest arc covered by the points around (cx, cy), radians
  const a = pts.map(o => Math.atan2(o.y - cy, o.x - cx)).sort((x, y) => x - y);
  let gap = a[0] + TAU - a[a.length - 1];
  for (let i = 1; i < a.length; i++) gap = Math.max(gap, a[i] - a[i - 1]);
  return TAU - gap;
}

/* ---------- C5 Overdrive ---------- */
check('pops charge the Overdrive meter (elites and bosses more) and announce when it is full', () => {
  const p = setup(4); let ready = 0; on('odReady', () => ready++);
  for (let i = 0; i < 10; i++) killEnemy(spawnEnemy('swarmer', 900, 0, false));
  const after10 = p.od;
  killEnemy(spawnEnemy('guardian', 900, 0, false));
  for (let i = 0; i < 40; i++) killEnemy(spawnEnemy('bruiser', 900, 0, true));
  return [Math.abs(after10 - 20) < 1e-9 && p.od === OD_MAX && ready === 1, `10 swarmers -> ${after10}, full=${p.od}, ready events=${ready}`];
});
check('Overdrive fires only when full, then empties the meter', () => {
  const p = setup(4); p.od = 60;
  const early = triggerOD();
  fullOD(p); const fired = triggerOD();
  return [!early && fired && p.od === 0 && p.odT > 0 && p.odKind === 'ord', `early=${early}, fired=${fired}, kind=${p.odKind}`];
});
check('the ability follows the dominant path (chassis line before any points)', () => {
  let p = setup(1, 'bulwark'); const a = odPath(p);
  own(p, { jets: 4 }); const b = odPath(p);
  p = setup(1, 'gambler'); const c = odPath(p);
  return [a === 'hull' && b === 'thr' && c === 'salv', `${a}, ${b}, ${c}`];
});
check('Q (input) triggers Overdrive inside the step', () => {
  const p = setup(4); fullOD(p); input.odQueued = true; step(STEP);
  return [p.odT > 0, `odT=${p.odT.toFixed(2)}`];
});
check('Barrage: double fire rate and +2 pierce', () => {
  const p = setup(4); step(STEP); const r0 = p.dynR;
  fullOD(p); triggerOD(); input.mouseDown = true; run(0.1);
  const shot = G.bullets.find(b => b.kind === 'main');
  return [Math.abs(p.dynR - 2 * r0) < 1e-9 && shot && shot.pierce === p.s.pierce + 2, `dynR ${r0} -> ${p.dynR}, pierce ${shot && shot.pierce}`];
});
check('Bulwark: 80% less damage and no knockback', () => {
  const p = setup(4); own(p, { shell: 3 }); fullOD(p); triggerOD();
  p.shield = 0; const hp0 = p.hp; hurtPlayer(50);
  return [Math.abs(hp0 - p.hp - 10) < 1e-9 && knockK(p) === 0, `took ${(hp0 - p.hp).toFixed(1)} of 50, knock ${knockK(p)}`];
});
check('Time Slow: enemy shots crawl at 35% for 4 s, then normal speed returns', () => {
  const p = setup(4); own(p, { jets: 2 }); fullOD(p); triggerOD();
  const e = spawnEnemy('shooter', 900, 900, false); const b = enemyShoot(e, Math.PI, 200, 1, 5); const x0 = b.x;
  run(0.5, hold(p)); const moved = x0 - b.x;
  run(4, hold(p));
  return [Math.abs(moved - 35) < 1 && G.warp === 1, `shot moved ${moved.toFixed(1)} px in 0.5 s (normal 100), warp after ${G.warp}`];
});
check('Nova Cascade: five shockwaves over 2.5 s', () => {
  const p = setup(4); own(p, { orbit: 2 }); fullOD(p); triggerOD();
  const e = spawnEnemy('bruiser', 120, 0, false); e.spd = 0; e.hp = 1e6;
  let hits = 0; on('enemyHit', (x) => { if (x === e) hits++; });
  run(2.6, hold(p));
  return [p.odStep === 5 && hits >= 5, `pulses=${p.odStep}, hits on target=${hits}`];
});
check('Thunderclap: strikes and stuns up to 12 nearby enemies', () => {
  const p = setup(4); own(p, { arc: 1 }); fullOD(p);
  const es = []; for (let i = 0; i < 15; i++) { const e = spawnEnemy('bruiser', Math.cos(i) * 300, Math.sin(i) * 300, false); e.hp = 1e6; es.push(e); }
  triggerOD();
  const struck = es.filter(e => e.hp < 1e6).length, stunned = es.filter(e => e.frozT > 0).length;
  return [struck >= 12 && struck <= 13 && stunned === 12, `struck ${struck}, stunned ${stunned}`];   // an arc can add one
});
check('Frost Nova: freezes and poisons nearby enemies; bosses are slowed instead', () => {
  const p = setup(6); own(p, { frost: 1 }); fullOD(p);
  const a = spawnEnemy('bruiser', 200, 0, false), b = spawnEnemy('guardian', -250, 0, false), far = spawnEnemy('bruiser', 700, 0, false);
  triggerOD();
  return [a.frozT >= 2.5 && a.poisT > 0 && b.frozT === 0 && b.slowT > 0 && far.frozT === 0, `near frozen=${a.frozT}, boss slowed=${b.slowT}, far untouched=${far.frozT === 0}`];
});
check('Airstrike: eight shells land on nearby enemies', () => {
  const p = setup(4); own(p, { drone: 1 }); fullOD(p);
  const e = spawnEnemy('bruiser', 300, 0, false); e.spd = 0; e.hp = 1e6;
  triggerOD(); const shells = G.hazards.filter(h => h.kind === 'shell').length;
  run(1.8, hold(p));
  return [shells === 8 && e.hp < 1e6, `shells=${shells}, target damaged=${e.hp < 1e6}`];
});
check('Vacuum: pulls every pickup, repairs 25%, doubles XP while it runs', () => {
  const p = setup(4); own(p, { greed: 1 }); fullOD(p); p.hp = p.s.maxHp * 0.5;
  G.pickups.push({ kind: 'xp', x: 900, y: 0, px: 900, py: 0, vx: 0, vy: 0, val: 1, t: 0, life: Infinity, vac: false, dead: false });
  triggerOD();
  const healed = p.hp / p.s.maxHp, vac = !!G.pickups[0].vac;
  const x0 = p.xp; gainXp(2, false); const gain = p.xp - x0;
  return [Math.abs(healed - 0.75) < 1e-9 && vac && Math.abs(gain - 2 * p.s.xpMult * 2) < 1e-9, `integrity ${healed}, vac=${vac}, xp +${gain.toFixed(1)}`];
});
check('every path has an Overdrive', () => {
  const ids = ['ord', 'hull', 'thr', 'util', 'volt', 'alch', 'hang', 'salv'];
  return [ids.every(k => OVERDRIVES[k] && OVERDRIVES[k].dur > 0), Object.keys(OVERDRIVES).join(',')];
});

/* ---------- C6 director, formations, AI ---------- */
check('formation angles: stream fans, pincer splits to opposite sides, encircle spreads evenly', () => {
  const s = formationAngles({ n: 4, form: 'stream' }, 0), pz = formationAngles({ n: 4, form: 'pincer' }, 0), en = formationAngles({ n: 6, form: 'encircle' }, 0);
  const sideA = pz.filter(a => Math.abs(Math.cos(a) - 1) < 0.1).length, sideB = pz.filter(a => Math.abs(Math.cos(a) + 1) < 0.1).length;
  const evenly = en.every((a, i) => Math.abs(a - i * TAU / 6) < 1e-9);
  return [Math.max(...s) - Math.min(...s) <= 0.31 && sideA === 2 && sideB === 2 && evenly, `stream span ${(Math.max(...s) - Math.min(...s)).toFixed(2)}, pincer ${sideA}+${sideB}`];
});
check('an encircling group spawns all around the player', () => {
  const p = setup(8); G.queue = [{ type: 'swarmer', n: 6, form: 'encircle' }]; G.waveState = 'spawn'; G.spawnT = 0; G.waveTotal = 6;
  step(STEP);
  const sw = G.enemies.filter(e => e.type === 'swarmer');
  return [sw.length === 6 && angSpread(sw, p.x, p.y) > 4.5, `${sw.length} spawned covering ${angSpread(sw, p.x, p.y).toFixed(2)} rad`];
});
check('waves use formations once past the opening waves', () => {
  let forms = new Set();
  for (let w = 4; w <= 14; w++) { setup(w); startWave(w); for (const q of G.queue) if (q.form) forms.add(q.form); }
  setup(1); startWave(1); const early = G.queue.every(q => !q.form || q.form === 'stream');
  return [forms.has('encircle') && forms.has('pincer') && forms.has('stream') && early, [...forms].join(',')];
});
check('sector curve: build-up, steady, mini-boss, peak, guardian', () => {
  const muls = [];
  for (let w = 6; w <= 10; w++) { setup(w); startWave(w); muls.push(G.spawnMul.toFixed(2)); }
  return [SECTOR_CURVE[3].budget > SECTOR_CURVE[0].budget && muls[0] === '1.15' && muls[3] === '0.85', `spawn interval multipliers ${muls}`];
});
check('director: hurt players get gentler waves, healthy fast ones slightly harder, within 0.85..1.15', () => {
  const p = setup(6); G.waveTotal = 20;
  p.hp = p.s.maxHp * 0.3; for (let i = 0; i < 6; i++) directorUpdate(60); const low = G.dirK;
  p.hp = p.s.maxHp; for (let i = 0; i < 6; i++) directorUpdate(5); const high = G.dirK;
  return [low < 0.92 && low >= 0.85 && high > 1.08 && high <= 1.15, `hurt ${low.toFixed(3)}, healthy+fast ${high.toFixed(3)}`];
});
check('attack tokens cap how many wind-ups happen at once', () => {
  const p = setup(6); let peak = 0;
  for (let i = 0; i < 12; i++) { const e = spawnEnemy('dasher', Math.cos(i * 0.52) * 200, Math.sin(i * 0.52) * 200, false); e.inside = true; e.stT = 0; }
  run(6, () => { hold(p)(); p.mercy = 1; peak = Math.max(peak, G.enemies.filter(e => e.st === 'wind' || e.st === 'lunge').length); });
  return [peak > 0 && peak <= maxTokens(), `peak winding ${peak}, cap ${maxTokens()}`];
});
check('shooters lead a moving player more as waves climb', () => {
  const shotAngle = (wave) => {
    const p = setup(wave); const e = spawnEnemy('shooter', 400, 0, false); e.inside = true; e.stT = 0;
    p.x = 0; p.y = 0;
    let b = null;
    run(0.3, () => { p.vx = 0; p.vy = 250; p.y = 0; p.x = 0; if (!b && G.ebullets.length) b = G.ebullets[0]; });
    return b ? Math.atan2(b.vy, b.vx) : null;
  };
  const a1 = shotAngle(1), a20 = shotAngle(20);
  return [a1 !== null && a20 !== null && Math.abs(Math.abs(a1) - Math.PI) < 0.05 && Math.abs(Math.abs(a20) - Math.PI) > 0.15 && leadK() === 0.75,
    `wave 1 ${a1 && a1.toFixed(2)}, wave 20 ${a20 && a20.toFixed(2)}`];
});
check('swarmers spread into surround slots instead of queueing in a line', () => {
  const p = setup(4); p.mercy = 99;
  for (let i = 0; i < 8; i++) { const e = spawnEnemy('swarmer', 360 + i * 8, (i - 4) * 10, false); e.inside = true; }
  run(3, () => { hold(p)(); p.x = p.y = 0; p.mercy = 99; });
  const sw = G.enemies.filter(e => e.type === 'swarmer');
  return [angSpread(sw, 0, 0) > Math.PI * 0.9, `${sw.length} swarmers cover ${angSpread(sw, 0, 0).toFixed(2)} rad around the player`];
});
check('elites sidestep a shot on a collision course; normal enemies and rail-fast shots don\'t', () => {
  const test = (elite, speed) => {
    const p = setup(8); const e = spawnEnemy('bruiser', 300, 0, elite); e.spd = 0; e.inside = true;
    spawnShot('main', 150, 0, 0, speed, 5, 1, 0, 1, '#fff');
    step(STEP);
    return Math.abs(e.vy);
  };
  const el = test(true, 640), plain = test(false, 640), rail = test(true, 2000);
  return [el > 200 && plain < 1 && rail < 1, `elite |vy| ${el.toFixed(0)}, normal ${plain.toFixed(0)}, vs rail ${rail.toFixed(0)}`];
});

/* ---------- C7 feel ---------- */
check('trauma shake: offsets follow trauma and the shake setting (off = still)', () => {
  let p = setup(4); shake(12); step(STEP); const on1 = Math.hypot(G.shx, G.shy), tr = G.trauma;
  p = setup(4); opt.shakeK = 0; shake(12); step(STEP); const off = Math.hypot(G.shx, G.shy);
  p = setup(4); shake(12); run(1.5, hold(p)); const later = G.trauma;
  return [tr > 0.4 && on1 > 0 && off === 0 && later === 0, `trauma ${tr.toFixed(2)}, offset ${on1.toFixed(2)} px, off ${off}, after 1.5 s ${later}`];
});
check('a hit from the east draws a damage arc pointing east and kicks the view west; arcs fade', () => {
  const p = setup(4); attachJuice(); p.shield = 0;
  hurtPlayer(20, p.x + 100, p.y);
  const arc = G.hurtArcs[0], kick = G.kickX;
  run(1, hold(p));
  return [arc && Math.abs(arc.a) < 1e-9 && kick < 0 && G.hurtArcs.length === 0, `arc angle ${arc && arc.a}, kickX ${kick.toFixed(1)}, arcs left ${G.hurtArcs.length}`];
});
check('impacts squash a bubble along the knockback, then it settles', () => {
  const p = setup(4); const e = spawnEnemy('bruiser', 600, 0, false); e.spd = 0;
  damageEnemy(e, 1, 0, 300, false);
  const k0 = e.sqK, a = e.sqA;
  run(0.8, hold(p));
  return [k0 > 0.1 && Math.abs(a - Math.PI / 2) < 1e-9 && e.sqK < 0.01 && p.sqK === 0, `squash ${k0.toFixed(2)} -> ${e.sqK.toFixed(3)}`];
});
check('telegraphed attacks report warnings (for the off-screen markers)', () => {
  setup(8); const d = spawnEnemy('dasher', 900, 0, false), l = spawnEnemy('lancer', 900, 0, false), s = spawnEnemy('swarmer', 900, 0, false);
  d.st = 'wind'; l.st = 'aim';
  return [ENEMY.dasher.warn(d) && ENEMY.lancer.warn(l) && !ENEMY.swarmer.warn && ENEMY.guardian.warn && ENEMY.bruiserKing.warn, ''];
});
check('stereo pan follows screen position; quick pops climb in pitch', () => {
  cam.x = 0; view.W = 1280; view.VS = 1;
  const left = panFor(-640), mid = panFor(0), right = panFor(640), none = panFor(undefined);
  let k = 1; for (let i = 0; i < 8; i++) k = comboStep(1000 + i * 100);
  const reset = comboStep(10000);
  return [left === -0.75 && mid === 0 && right === 0.75 && none === 0 && k > 1.2 && reset === 1, `pan ${left}/${mid}/${right}, combo pitch ${k.toFixed(3)}, after a pause ${reset}`];
});
check('low integrity plays a heartbeat that quickens as integrity falls', () => {
  const p = setup(4); const beats = []; on('sfx', (n) => { if (n === 'heart') beats.push(1); });
  p.hp = p.s.maxHp * 0.25; let t = 0; for (let i = 0; i < 200; i++) tickJuice(0.016); const at25 = beats.length;
  beats.length = 0; p.hp = p.s.maxHp * 0.05; for (let i = 0; i < 200; i++) tickJuice(0.016); const at5 = beats.length;
  beats.length = 0; p.hp = p.s.maxHp; for (let i = 0; i < 200; i++) tickJuice(0.016);
  return [at25 > 0 && at5 > at25 && beats.length === 0, `beats in 3.2 s: 25% -> ${at25}, 5% -> ${at5}, full -> ${beats.length}`];
});

console.log(`\nsystems: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);
