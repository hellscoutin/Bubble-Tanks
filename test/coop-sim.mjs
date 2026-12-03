// Co-op simulation checks (no co-op UI yet): bot teams of 2, 3 and 4 players clear 20 waves with real downs
// and revives; then targeted checks of each rule: enemies chase the nearest player who is up, each player's
// mutations and effects stay their own, kill credit and Overdrive charge go to the popper, XP is one pool with
// personal points, pickups go to whoever wants them, downed / revive / out / back at the wave clear / run over,
// player-count scaling, a spawn radius that ignores screen size, ownership of shots, hazards, drones, turrets and
// lures, enemy attacks that reach every player, and determinism with several players.
//
//   node test/coop-sim.mjs            all checks, 20-wave team runs
//   node test/coop-sim.mjs --waves 8  shorter team runs
import { newGame, step } from '../src/sim/game.js';
import { G, bufDepth } from '../src/sim/state.js';
import { chooseSectorMod, startWave, updateWave } from '../src/sim/waves.js';
import { spawnEnemy } from '../src/sim/enemies/update.js';
import { ENEMY } from '../src/sim/enemies/registry.js';
import { playerHit, killEnemy, hurtPlayer, gainXp, spawnShot, dropPickup, enemyShoot } from '../src/sim/combat.js';
import { firePlayer, tryDash } from '../src/sim/player.js';
import { addEHazard } from '../src/sim/ehazards.js';
import { defineEffect } from '../src/sim/hooks.js';
import { nodeState, buyNode, buildInfo, offerMutations, takeMutation, pathPoints, applyRecalc } from '../src/sim/progression.js';
import { isUp, upCount, downPlayer, coopScale, DOWN_T, REVIVE_HP, MP_SPAWN_R } from '../src/sim/players.js';
import { on, clearAll } from '../src/core/events.js';
import { rngState } from '../src/core/rng.js';
import { input, opt, resetInput } from '../src/core/input.js';
import { view } from '../src/core/view.js';
import { attachJuice } from '../src/fx/juice.js';
import { PATHS } from '../src/data/paths.js';
import { STEP, ARENA_R } from '../src/data/constants.js';
import { TETHER_SLOW } from '../src/sim/enemies/tetherer.js';
import { difficultyRecord } from '../src/data/difficulty.js';

const argWaves = process.argv.indexOf('--waves');
const WAVES = argWaves > 0 ? parseInt(process.argv[argWaves + 1], 10) : 20;
const LIMITS = { enemies: 250, bullets: 640, ebullets: 261, parts: 600, texts: 71, pickups: 400, hazards: 200, allies: 48 };

let fails = 0, count = 0;
function check(name, fn) {
  count++;
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 4).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}

// The last player standing can't fall in the team runs (so every run reaches the last wave and its counts say how
// hard it was); everyone else goes down for real. Off for the rule checks.
const guard = { on: false, saves: 0 };
defineEffect({
  id: 'coop-test-guard',
  onLethal(p) {
    if (!guard.on || upCount() > 1) return false;
    guard.saves++; p.hp = p.s.maxHp; p.invuln = 1;
    return true;
  }
});

// A quiet arena (no waves) with the given chassis; players held still unless a check moves them.
function setup(chs, seed) {
  clearAll(); resetInput(); guard.on = false;
  opt.touchUI = false; opt.auto = false; input.last = 'mouse'; input.mouseX = 1e5; input.mouseY = 360;
  newGame(chs, seed || 4321);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = 3; G.sector = 1;
  return G.players;
}
function run(sec, each) { for (let i = 0; i < Math.round(sec / STEP); i++) { if (each) each(); step(STEP); } }
function pin(p, x, y) { p.x = p.px = x; p.y = p.py = y; p.vx = p.vy = 0; }

/* ---------- the bot team ---------- */
function lcg(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function spendPoints(p, br) {
  for (let g = 0; p.points > 0 && g < 50; g++) {
    const ok = [];
    for (const P of PATHS) for (const n of P.nodes.concat(P.caps)) if (nodeState(p, n.id) === 'ok') ok.push({ n, P });
    if (!ok.length) break;
    const w = P => pathPoints(p, P) + (P.id === 'ord' ? 2 : 0);
    ok.sort((a, b) => (b.n.req === 6) - (a.n.req === 6) || w(b.P) - w(a.P) || br() - 0.5);
    buyNode(p, (br() < 0.8 ? ok[0] : ok[Math.floor(br() * ok.length)]).n.id);
  }
}
function menus(br) {
  for (const p of G.players) {
    while (p.pendingMut > 0) {
      const offer = offerMutations(p);
      if (offer.length) takeMutation(p, offer[Math.floor(br() * offer.length)].id); else p.points++;
      p.pendingMut--;
    }
    spendPoints(p, br);
  }
  G.build = buildInfo(G.player);
  G.upWanted = false;
}
// Like the smoke bot, per player, writing that player's own input record; a player near a downed teammate goes
// to revive them.
function drive(p, br) {
  const inp = p.input;
  inp.last = 'pad';
  if (!isUp(p)) { inp.move = null; inp.aim = null; return; }
  const mv = inp.move || (inp.move = { vx: 0, vy: 0, mag: 0 }), am = inp.aimRec || (inp.aimRec = { vx: 1, vy: 0, mag: 0 });
  let fx = 0, fy = 0, close = false;
  for (const e of G.enemies) {
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.sqrt(dx * dx + dy * dy) || 1, rep = e.r < 12 ? 100 : 320;
    if (d < rep) { const w = (rep - d) / rep; fx += dx / d * w * (1 + e.r / 30); fy += dy / d * w * (1 + e.r / 30); }
    if (d < e.r + p.r + 40) close = true;
  }
  for (const b of G.ebullets) { const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1; if (d < 90) { fx += dx / d * 0.6; fy += dy / d * 0.6; if (d < 40) close = true; } }
  const cd = Math.hypot(p.x, p.y);
  if (cd > ARENA_R * 0.6) { fx -= p.x / cd * (cd / ARENA_R) * 1.5; fy -= p.y / cd * (cd / ARENA_R) * 1.5; }
  fx += -p.y / (cd + 200) * 0.4; fy += p.x / (cd + 200) * 0.4;
  // hunt: with nothing close, close in on the nearest enemy (one holding its range would otherwise wait forever)
  let nb = null, nd = Infinity;
  for (const e of G.enemies) { const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d2 < nd) { nd = d2; nb = e; } }
  if (nb && nd > 450 * 450) { const d = Math.sqrt(nd); fx += (nb.x - p.x) / d * 1.2; fy += (nb.y - p.y) / d * 1.2; }
  const down = G.players.find(q => q.down);
  if (down) {                                   // go and revive
    const dx = down.x - p.x, dy = down.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (d > p.r + down.r + 30) { fx += dx / d * 3; fy += dy / d * 3; } else { fx *= 0.2; fy *= 0.2; }
  }
  const l = Math.hypot(fx, fy);
  if (l > 0.05) { mv.vx = fx / Math.max(1, l); mv.vy = fy / Math.max(1, l); mv.mag = Math.min(1, l); } else mv.mag = 0;
  if (close && p.charges > 0 && br() < 0.2) inp.dashQueued = true;
  if (p.od >= 100 && G.enemies.length >= 3) inp.odQueued = true;
  let best = null, bd = 700 * 700;
  for (const e of G.enemies) { const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d2 < bd) { bd = d2; best = e; } }
  if (best) {
    const t = Math.sqrt(bd) / p.s.bspeed;
    am.vx = best.x + best.vx * t - p.x; am.vy = best.y + best.vy * t - p.y;
    const al = Math.hypot(am.vx, am.vy) || 1; am.vx /= al; am.vy /= al; am.mag = 1; inp.aim = am;
  } else inp.aim = null;
}
function hashAll() {
  let h = G.score * 31 + G.kills * 17 + G.wave * 7 + rngState() + Math.round(G.team.xp * 100);
  for (const p of G.players) h = (h * 13 + Math.round(p.x * 100) + Math.round(p.y * 100) * 3 + Math.round(p.hp * 100) * 5 + p.points * 11 + (p.down ? 7 : 0)) % 1e15;
  for (const e of G.enemies) h = (h * 33 + Math.round(e.x * 10) + Math.round(e.y * 10) * 7 + Math.round(e.hp * 10)) % 1e15;
  return h;
}
function teamRun(chs, seed, opts) {
  clearAll(); resetInput();
  if (opts.juice) attachJuice();
  guard.on = true; guard.saves = 0;
  const br = lcg(seed ^ 0x51ed);
  const tally = { downs: 0, revives: 0, outs: 0 };
  on('menuDue', () => menus(br));
  on('playerDowned', () => tally.downs++);
  on('playerRevived', () => tally.revives++);
  on('playerOut', () => tally.outs++);
  newGame(chs, seed, opts.diff ? { diff: difficultyRecord(opts.diff) } : undefined);
  const max = Math.round((opts.stopAt || 60 * 60) / STEP);
  for (let i = 0; i < max; i++) {
    for (const p of G.players) drive(p, br);
    if (G.waveState === 'modwait') chooseSectorMod(G.modOffer[Math.floor(br() * G.modOffer.length)].id);
    step(STEP);
    if (bufDepth() !== 0) throw new Error('query buffer stack unbalanced');
    for (const k in LIMITS) if (G[k].length > LIMITS[k]) throw new Error(`${k} grew to ${G[k].length} at wave ${G.wave}`);
    if (i % 60 === 0) {
      for (const p of G.players) if (!Number.isFinite(p.x + p.y + p.hp + p.vx + p.vy)) throw new Error('player state is not finite');
      for (const e of G.enemies) if (!Number.isFinite(e.x + e.y + e.hp)) throw new Error('enemy state is not finite');
    }
    if (G.dead) throw new Error('team wiped at wave ' + G.wave + ' despite the guard');
    if (G.waveState === 'spawn' && G.time - G.waveStart > 240) {
      const left = G.enemies.map(e => `${e.type}${e.boss ? '(boss)' : ''} st=${e.st} hp=${e.hp.toFixed(0)}/${e.maxHp.toFixed(0)} @(${e.x.toFixed(0)},${e.y.toFixed(0)})`).join('; ');
      const pl = G.players.map(p => `(${p.x.toFixed(0)},${p.y.toFixed(0)}${p.down ? ' down' : p.out ? ' out' : ''})`).join(' ');
      throw new Error(`wave ${G.wave} stalled: queue ${G.queue.length}, left: ${left}; players ${pl}`);
    }
    if (G.wave >= opts.waves && G.waveState === 'inter') break;
  }
  return { wave: G.wave, sim: G.time, kills: G.kills, level: G.team.level, saves: guard.saves, ...tally, hash: hashAll(),
    points: G.players.map(p => p.points), builds: G.players.map(p => buildInfo(p).title) };
}

/* ---------- team runs ---------- */
const TEAMS = [[['scout', 'gunner'], 2101], [['bulwark', 'skimmer', 'tinker'], 3202], [['sparker', 'alchemist', 'gambler', 'scout'], 4303], [['gunner', 'gunner'], 2404]];
const VET = [[['scout', 'gunner'], 5101, 'veteran'], [['skimmer', 'sparker', 'alchemist'], 5202, 'veteran'], [['gunner', 'tinker', 'bulwark', 'gambler'], 5303, 'veteran']];
let realDowns = 0, realRevives = 0;
for (const [chs, seed, diff] of TEAMS.concat(VET)) {
  check(`${chs.length} players (${chs.join(', ')})${diff ? ' on ' + diff : ''} clear ${WAVES} waves`, () => {
    const r = teamRun(chs, seed, { juice: true, waves: WAVES, diff });
    realDowns += r.downs; realRevives += r.revives;
    return [r.wave >= WAVES, `wave ${r.wave}, ${(r.sim / 60).toFixed(1)} sim-min, team level ${r.level}, ${r.kills} pops; ${r.downs} downs, ${r.revives} revives, ${r.outs} outs, ${r.saves} last-player saves; ${r.builds.join(' / ')}`];
  });
}
check('in the team runs players really go down and get revived by teammates', () => [realDowns > 0 && realRevives > 0, `${realDowns} downs, ${realRevives} revives in all`]);
check('a 3-player run replays exactly from its seed, with or without the feedback layer', () => {
  const a = teamRun(['scout', 'tinker', 'sparker'], 777, { juice: true, waves: 99, stopAt: 90 });
  const b = teamRun(['scout', 'tinker', 'sparker'], 777, { juice: false, waves: 99, stopAt: 90 });
  const c = teamRun(['scout', 'tinker', 'sparker'], 777, { juice: true, waves: 99, stopAt: 90 });
  return [a.hash === b.hash && a.hash === c.hash && a.kills > 20, `hash ${a.hash} / ${b.hash} / ${c.hash}, ${a.kills} pops`];
});

/* ---------- targeting ---------- */
check('enemies go after the nearest player who is up, and leave a downed one', () => {
  const [a, b] = setup(['scout', 'gunner']);
  const e = spawnEnemy('bruiser', 250, 0, false); e.inside = true;
  run(0.6, () => { pin(a, -400, 0); pin(b, 400, 0); });
  const first = { tp: e.tp, x: e.x };
  downPlayer(b);
  run(0.8, () => { pin(a, -400, 0); });
  return [first.tp === 1 && first.x > 250 && e.tp === 0 && e.x < first.x, `went for player ${first.tp} (x ${first.x.toFixed(0)}), then player ${e.tp} (x ${e.x.toFixed(0)})`];
});
check('a Tetherer latches onto the player it chases and slows only them', () => {
  const [a, b] = setup(['scout', 'gunner']);
  G.wave = 14;
  const e = spawnEnemy('tetherer', 150, 0, false); e.inside = true; e.stT = 0;
  let slowedB = false, slowedA = false;
  run(2, () => { pin(a, -600, 0); pin(b, 0, 0); b.mercy = 0; if (b.tetherK === TETHER_SLOW) slowedB = true; if (a.tetherK !== 1) slowedA = true; });
  return [e.lk === 1 && slowedB && !slowedA, `latched on player ${e.lk}, B slowed ${slowedB}, A slowed ${slowedA}`];
});

/* ---------- each player's build is their own ---------- */
check('a mutation belongs to the player who took it (stats, effects, shots)', () => {
  const [a, b] = setup(['scout', 'scout']);
  takeMutation(b, 'rear');
  const ids = p => p.active.onFire.map(x => x.id);
  const n0 = G.bullets.length; firePlayer(false, 0, a); const na = G.bullets.length - n0;
  const n1 = G.bullets.length; firePlayer(false, 0, b); const nb = G.bullets.length - n1;
  const owners = G.bullets.slice(n1).every(s => s.owner === 1) && G.bullets.slice(n0, n1).every(s => s.owner === 0);
  return [!a.s.rear && b.s.rear && !ids(a).includes('rearGuard') && ids(b).includes('rearGuard') && nb === na + 1 && owners, `A fires ${na}, B fires ${nb}`];
});
check('a pop credits its popper: on-kill effects, Overdrive charge, kill credit; the score is shared', () => {
  const [a, b] = setup(['scout', 'scout']);
  takeMutation(a, 'blood'); takeMutation(b, 'blood');
  const e = spawnEnemy('bruiser', 300, 0, false);
  const s0 = G.score;
  playerHit(e, 1e6, 0, 0, 'main', b);
  // a shot owned by A, travelling into an enemy
  const f = spawnEnemy('swarmer', 200, 200, false); f.spd = 0;
  spawnShot('main', 200, 120, Math.PI / 2, 600, 6, 1e6, 0, 2, '#fff', { owner: 0 });
  run(0.3, () => { pin(a, -500, 0); pin(b, 500, 0); });
  return [e.dead && e.lastBy === 1 && b.blood === 1 && b.od > 0 && f.dead && f.lastBy === 0 && a.blood === 1 && G.score > s0,
    `B: blood ${b.blood}, OD ${b.od.toFixed(1)}; A: blood ${a.blood}, OD ${a.od.toFixed(1)}; score +${G.score - s0}`];
});
check('Phoenix Core recharges when a teammate pops the guardian', () => {
  const [a, b] = setup(['scout', 'bulwark']);
  b.up.phoenix = 1; applyRecalc(b); b.phoenixReady = false;
  const g = spawnEnemy('guardian', 600, 0, false);
  killEnemy(g, a);
  return [b.phoenixReady && !a.phoenixReady, `B ready ${b.phoenixReady}`];
});

/* ---------- progression ---------- */
check('XP is one pool: everyone sees the same level, each gets a point per level and a mutation every fifth', () => {
  const [a, b, c] = setup(['scout', 'gunner', 'skimmer']);
  const pts = [a.points, b.points, c.points];
  gainXp(5, false, a);
  const same = G.team.xp === 5 && b.xp === 5 && c.xp === 5;
  let guardN = 0;
  while (G.team.level < 5 && guardN++ < 50) gainXp(G.team.xpNext, true, b);
  const gotPts = G.players.every((p, i) => p.points === pts[i] + 4);
  const gotMut = G.players.every(p => p.pendingMut === 1) && G.players.every(p => p.level === 5);
  const before = [a.points, b.points];
  buyNode(a, 'drone');
  return [same && gotPts && gotMut && a.points === before[0] - 1 && b.points === before[1], `level ${G.team.level}, points ${G.players.map(p => p.points).join('/')}, mutations ${G.players.map(p => p.pendingMut).join('/')}`];
});
check('the collector\'s XP stat scales what they collect (Data Siphon on one player only)', () => {
  const [a, b] = setup(['scout', 'scout']);
  b.up.greed = 3; applyRecalc(b);
  G.team.xpNext = 1e9;                           // no level-up in between
  gainXp(10, false, a); const fromA = G.team.xp;
  gainXp(10, false, b); const fromB = G.team.xp - fromA;
  return [fromA === 10 && Math.abs(fromB - 14.5) < 1e-9, `A +${fromA}, B +${fromB}`];
});
check('pickups go to the nearest player who wants them (a repair orb skips the healthy one)', () => {
  const [a, b] = setup(['scout', 'scout']);
  b.hp = b.s.maxHp * 0.5; const hb = b.hp, ha = a.hp;
  dropPickup('heal', 20, 0, 14, 0, 0); G.pickups[0].vac = 1e-3;
  dropPickup('xp', 360, 0, 5, 0, 0);
  run(1.5, () => { pin(a, 0, 0); pin(b, 400, 0); });
  return [b.hp > hb && a.hp === ha && G.team.xp === 5 && G.pickups.length === 0, `B ${hb.toFixed(0)}→${b.hp.toFixed(0)}, A ${ha}→${a.hp}, team XP ${G.team.xp}`];
});

/* ---------- down, revive, out, return, run over ---------- */
check('at 0 HP a co-op player goes down instead of ending the run, and can\'t be hurt while down', () => {
  const [a, b] = setup(['scout', 'scout']);
  b.mercy = 0; hurtPlayer(1e6, 0, 0, b);
  const again = hurtPlayer(10, 0, 0, b);
  return [b.down && b.hp === 0 && !G.dead && !again && b.downT === DOWN_T && isUp(a), `down ${b.down}, run over ${G.dead}`];
});
check('a teammate within 60 px for 2 s revives at 40%; walking away drains the ring and the bubble timer runs', () => {
  const [a, b] = setup(['scout', 'scout']);
  b.mercy = 0; hurtPlayer(1e6, 0, 0, b);
  const near = b.r + a.r + 40;                   // a 40 px gap
  run(1.0, () => { pin(b, 300, 0); pin(a, 300 - near, 0); });
  const half = b.revT, t0 = b.downT;
  run(0.5, () => { pin(b, 300, 0); pin(a, -300, 0); });
  const drained = b.revT, t1 = b.downT;
  run(2.0, () => { pin(b, 300, 0); pin(a, 300 - near, 0); });
  return [Math.abs(half - 1) < 0.02 && t0 === DOWN_T && Math.abs(drained - 0.5) < 0.02 && t1 < DOWN_T && !b.down && isUp(b) && Math.abs(b.hp - b.s.maxHp * REVIVE_HP) < 1 && b.invuln > 0,
    `ring ${half.toFixed(2)} s, after leaving ${drained.toFixed(2)} s, bubble ${t1.toFixed(2)} s; revived at ${(b.hp / b.s.maxHp * 100).toFixed(0)}%`];
});
check('a teammate just beyond 60 px does not revive', () => {
  const [a, b] = setup(['scout', 'scout']);
  b.mercy = 0; hurtPlayer(1e6, 0, 0, b);
  run(2.5, () => { pin(b, 300, 0); pin(a, 300 - (b.r + a.r + 62), 0); });
  return [b.down && b.revT === 0, `revive ring ${b.revT}`];
});
check('left alone for 15 s the bubble pops (out), and the next wave clear brings them back', () => {
  const [a, b] = setup(['scout', 'scout']);
  b.mercy = 0; hurtPlayer(1e6, 0, 0, b);
  run(DOWN_T + 0.1, () => { pin(b, 300, 0); pin(a, -300, 0); });
  const out = b.out && !b.down;
  G.waveState = 'spawn'; G.queue.length = 0; G.enemies.length = 0; G.wave = 4; G.waveStart = G.time;
  updateWave(STEP);
  return [out && isUp(b) && b.hp > b.s.maxHp * REVIVE_HP && Math.hypot(b.x - a.x, b.y - a.y) < 100, `out ${out}, back with ${(b.hp / b.s.maxHp * 100).toFixed(0)}% beside A`];
});
check('the run is over only when nobody is up', () => {
  const [a, b, c] = setup(['scout', 'scout', 'scout']);
  let died = 0, over = 0; on('playerDied', () => died++); on('gameOver', () => over++);
  for (const p of [a, b]) { p.mercy = 0; hurtPlayer(1e6, 0, 0, p); }
  const mid = G.dead;
  c.mercy = 0; hurtPlayer(1e6, 0, 0, c);
  run(1.3);
  return [!mid && G.dead && died === 1 && over === 1, `after two down: over ${mid}; after three: over ${G.dead}, game-over sent ${over}`];
});
check('alone, a lethal hit still ends the run at once (no downed state)', () => {
  const [a] = setup(['scout']);
  a.mercy = 0; hurtPlayer(1e6, 0, 0, a);
  return [G.dead && !a.down, `down ${a.down}, over ${G.dead}`];
});

/* ---------- scaling and spawning ---------- */
check('player-count scaling: enemy HP ×(1+0.6(n−1)), boss HP ×(1+0.75(n−1)), wave size ×(1+0.5(n−1))', () => {
  const hp = {}, boss = {}, spend = {};
  for (const n of [1, 2, 4]) {
    setup(Array(n).fill('scout'), 99);
    hp[n] = spawnEnemy('bruiser', 600, 0, false).maxHp;
    boss[n] = spawnEnemy('guardian', -600, 0, false).maxHp;
    let c = 0;
    for (let w = 2; w <= 9; w++) { startWave(w); for (const q of G.queue) if (!q.boss) c += ENEMY[q.type].cost * q.n; }
    spend[n] = c;
  }
  const k = coopScale(4);
  return [Math.abs(hp[2] / hp[1] - 1.6) < 1e-9 && Math.abs(hp[4] / hp[1] - k.hp) < 1e-9 && Math.abs(boss[2] / boss[1] - 1.75) < 1e-9 &&
    Math.abs(spend[2] / spend[1] - 1.5) < 0.05 && Math.abs(spend[4] / spend[1] - 2.5) < 0.08,
    `HP ×${(hp[2] / hp[1]).toFixed(2)} / ×${(hp[4] / hp[1]).toFixed(2)}, boss ×${(boss[2] / boss[1]).toFixed(2)}, waves ×${(spend[2] / spend[1]).toFixed(2)} / ×${(spend[4] / spend[1]).toFixed(2)}`];
});
check('in co-op, enemies arrive a fixed distance from a player whatever the screen size', () => {
  const at = [];
  for (const W of [400, 4000]) {
    view.W = W; view.H = W * 0.6;
    const [a, b] = setup(['scout', 'scout'], 55);
    G.waveState = 'inter'; G.interT = 0; G.wave = 2;
    run(4, () => { pin(a, -300, 0); pin(b, 300, 0); });
    at.push(G.enemies.map(e => Math.round(e.x) + ',' + Math.round(e.y)).join(' '));
    var dists = G.enemies.map(e => Math.min(Math.hypot(e.x - a.x, e.y - a.y), Math.hypot(e.x - b.x, e.y - b.y)));
  }
  view.W = 1280; view.H = 720;
  return [at[0] === at[1] && at[0].length > 0, `${at[0].split(' ').length} enemies at the same spots on both screens; nearest-player distance ${Math.min(...dists).toFixed(0)}–${Math.max(...dists).toFixed(0)} (spawn radius ${MP_SPAWN_R})`];
});

/* ---------- ownership ---------- */
check('drones, mines, turrets and lures belong to their player', () => {
  const [a, b] = setup(['scout', 'scout']);
  b.up.drone = 2; b.up.mines = 1; b.up.turret = 1; b.up.lure = 1; a.up.lure = 1;
  applyRecalc(a); applyRecalc(b);
  spawnEnemy('bruiser', 0, 250, false).spd = 0;
  b.lureT = 0; a.lureT = 0;
  run(2.5, () => { pin(a, -400, 0); pin(b, 400, 0); });
  tryDash(1, 0, b);
  run(0.1);
  const drones = G.allies.filter(x => x.kind === 'drone'), turrets = G.allies.filter(x => x.kind === 'turret');
  const mines = G.hazards.filter(h => h.kind === 'mine'), lures = G.hazards.filter(h => h.kind === 'lure');
  const ok = drones.length === 2 && drones.every(x => x.owner === 1 && Math.hypot(x.x - b.x, x.y - b.y) < 120) &&
    mines.length > 0 && mines.every(h => h.owner === 1) && turrets.length === 1 && turrets[0].owner === 1 &&
    lures.length === 2 && a.lure && b.lure && a.lure.owner === 0 && b.lure.owner === 1;
  return [ok, `drones ${drones.map(x => x.owner)}, mines ${mines.length}, turrets ${turrets.map(x => x.owner)}, lures ${lures.map(h => h.owner)}`];
});

/* ---------- enemy attacks reach every player ---------- */
check('enemy shots hit whichever player they reach', () => {
  const [a, b] = setup(['scout', 'scout']);
  const e = spawnEnemy('shooter', 0, -300, false); e.spd = 0; e.inside = true;
  pin(a, -400, 0); pin(b, 0, 0); a.mercy = b.mercy = 0; a.s.maxShield = b.s.maxShield = 0; a.shield = b.shield = 0;
  const ha = a.hp, hb = b.hp;
  enemyShoot(e, Math.PI / 2, 400, 9);
  run(1.2, () => { pin(a, -400, 0); pin(b, 0, 0); e.stT = 9; e.st = 'rest'; });
  return [b.hp < hb && a.hp === ha, `B ${hb}→${b.hp.toFixed(1)}, A ${ha}→${a.hp}`];
});
check('a shockwave ring hits each player once; a Maelstrom pulls every player', () => {
  const [a, b] = setup(['scout', 'scout']);
  let hits = [0, 0]; on('playerHurt', () => {});
  a.s.maxShield = b.s.maxShield = 0; a.shield = b.shield = 0;
  addEHazard({ kind: 'wave', x: 0, y: 0, speed: 300, maxR: 600, w: 18, dmg: 10 });
  const ha = a.hp, hb = b.hp;
  run(2.2, () => { pin(a, 150, 0); pin(b, -300, 0); a.mercy = 0; b.mercy = 0; });
  hits = [ha - a.hp, hb - b.hp];
  const [c, d] = setup(['scout', 'scout']);
  const m = spawnEnemy('maelstrom', 0, 0, false); m.st = 'pull'; m.stT = 9; m.spd = 0;
  pin(c, 400, 0); pin(d, -400, 0);
  step(STEP);
  return [hits[0] > 0 && hits[1] > 0 && hits[0] < 25 && hits[1] < 25 && c.vx < 0 && d.vx > 0, `ring took ${hits[0].toFixed(1)} / ${hits[1].toFixed(1)}; pull vx ${c.vx.toFixed(1)} / ${d.vx.toFixed(1)}`];
});

console.log(`\ncoop-sim: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);
