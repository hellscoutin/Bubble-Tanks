// Headless smoke test: a scripted bot plays 20 waves with every chassis, in Node, on the real simulation code.
// It fails on any exception, NaN, unbounded entity array or unbalanced query buffer, and checks that a run is
// reproducible from its seed with or without the cosmetic feedback attached. It also prints per-wave
// time-to-kill and clear-time metrics for balance work (full detail in test/out/smoke-report.json).
//
//   node test/smoke.mjs            all chassis, 20 waves
//   node test/smoke.mjs --waves 8  shorter run
//   node test/smoke.mjs --seed-base 5000   other seeds (default 1000: chassis i uses seed 1000 + i)
//   node test/smoke.mjs --diff veteran     the chassis runs on another difficulty (chill, standard, veteran);
//                                          the determinism check always runs on Standard
import { mkdirSync, writeFileSync } from 'node:fs';
import { newGame, step } from '../src/sim/game.js';
import { chooseSectorMod } from '../src/sim/waves.js';
import { spawnEnemy } from '../src/sim/enemies/update.js';
import { spawnShot } from '../src/sim/combat.js';
import { G, bufDepth } from '../src/sim/state.js';
import { defineEffect } from '../src/sim/hooks.js';
import { nodeState, buyNode, buildInfo, offerMutations, takeMutation, pathPoints } from '../src/sim/progression.js';
import { on, clearAll } from '../src/core/events.js';
import { rngState } from '../src/core/rng.js';
import { input, opt, resetInput } from '../src/core/input.js';
import { attachJuice } from '../src/fx/juice.js';
import { CHASSIS } from '../src/data/chassis.js';
import { PATHS } from '../src/data/paths.js';
import { STEP, ARENA_R } from '../src/data/constants.js';
import { difficultyRecord, PRESETS } from '../src/data/difficulty.js';

const argWaves = process.argv.indexOf('--waves');
const WAVES = argWaves > 0 ? parseInt(process.argv[argWaves + 1], 10) : 20;
const argSeed = process.argv.indexOf('--seed-base');
const SEED_BASE = argSeed > 0 ? parseInt(process.argv[argSeed + 1], 10) : 1000;
const argDiff = process.argv.indexOf('--diff');
const DIFF_ID = argDiff > 0 ? process.argv[argDiff + 1] : 'standard';
if (!PRESETS[DIFF_ID]) { console.error('unknown --diff ' + DIFF_ID + ' (chill, standard, veteran)'); process.exit(2); }
const MAX_SIM_S = 60 * 60;          // per chassis, simulated
const STALL_S = 240;                // a wave still running after this long means something is stuck
const LIMITS = { enemies: 250, bullets: 640, ebullets: 261, parts: 600, texts: 71, pickups: 400, hazards: 110, allies: 12 };

// The bot never dies: a last-resort guard (registered through the same hook system) restores it and counts a
// "down", so every chassis reaches wave 20 and the down count says how hard the run really was.
const guard = { downs: 0, firstDownWave: 0 };
defineEffect({
  id: 'test-guard',
  onLethal(p) {
    guard.downs++;
    if (!guard.firstDownWave) guard.firstDownWave = G.wave;
    p.hp = p.s.maxHp; p.invuln = 1;
    return true;
  }
});

function lcg(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

// ---- bot ----
function spendPoints(p, br) {
  for (let guardN = 0; p.points > 0 && guardN < 50; guardN++) {
    const ok = [];
    for (const P of PATHS) for (const n of P.nodes.concat(P.caps)) if (nodeState(p, n.id) === 'ok') ok.push({ n, P });
    if (!ok.length) break;
    // favour evolutions, then the most-invested path, then anything
    // like most players, lean a little toward damage (Ordnance) so late waves stay killable
    const w = P => pathPoints(p, P) + (P.id === 'ord' ? 2 : 0);
    ok.sort((a, b) => (b.n.req === 6) - (a.n.req === 6) || w(b.P) - w(a.P) || br() - 0.5);
    const pick = br() < 0.8 ? ok[0] : ok[Math.floor(br() * ok.length)];
    buyNode(p, pick.n.id);
  }
  G.build = buildInfo(p);
}
function menuDue(br) {
  const p = G.player;
  if (p.pendingMut > 0) {
    const offer = offerMutations(p);
    if (offer.length) takeMutation(p, offer[Math.floor(br() * offer.length)].id); else p.points++;
    p.pendingMut--;
    G.build = buildInfo(p);
    G.menuT = 0.25;
    if (p.points > 0) G.upWanted = true;
    return;
  }
  if (G.upWanted && p.points > 0) spendPoints(p, br);
  G.upWanted = false;
}
const move = { id: 0, ox: 0, oy: 0, vx: 0, vy: 0, mag: 0 };
function drive(br) {
  const p = G.player;
  let fx = 0, fy = 0, close = false;
  for (const e of G.enemies) {
    const dx = p.x - e.x, dy = p.y - e.y, d2 = dx * dx + dy * dy, d = Math.sqrt(d2) || 1;
    const rep = e.r < 12 ? 100 : 320;   // small fry can't catch the bot: let them come close and shoot them
    if (d < rep) { const w = (rep - d) / rep; fx += dx / d * w * (1 + e.r / 30); fy += dy / d * w * (1 + e.r / 30); }
    if (d < e.r + p.r + 40) close = true;
  }
  for (const b of G.ebullets) {
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1;
    if (d < 90) { fx += dx / d * 0.6; fy += dy / d * 0.6; if (d < 40) close = true; }
  }
  const cd = Math.hypot(p.x, p.y);
  if (cd > ARENA_R * 0.6) { fx -= p.x / cd * (cd / ARENA_R) * 1.5; fy -= p.y / cd * (cd / ARENA_R) * 1.5; }
  // circle the centre slowly so the bot doesn't sit still between threats
  fx += -p.y / (cd + 200) * 0.4; fy += p.x / (cd + 200) * 0.4;
  // hunt: with nothing close, close in on the nearest enemy (a fast build can otherwise outrun a slow pack forever)
  let nb = null, nd = Infinity;
  for (const e of G.enemies) { const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d2 < nd) { nd = d2; nb = e; } }
  if (nb && nd > 450 * 450) { const d = Math.sqrt(nd); fx += (nb.x - p.x) / d * 1.2; fy += (nb.y - p.y) / d * 1.2; }
  const l = Math.hypot(fx, fy);
  if (l > 0.05) { move.vx = fx / Math.max(1, l); move.vy = fy / Math.max(1, l); move.mag = Math.min(1, l); input.move = move; }
  else input.move = null;
  if (close && p.charges > 0 && br() < 0.2) input.dashQueued = true;
  if (p.od >= 100 && G.enemies.length >= 3) input.odQueued = true;   // fire Overdrive when it's worth it

  // aim like a player: lead the nearest enemy by the shot's travel time (the game's auto-aim does not lead,
  // so a strafing shooter at range can dodge it indefinitely)
  let best = null, bd = 700 * 700;
  for (const e of G.enemies) {
    // like a player, focus a Warden in range first: popping it strips its pack's shields
    const d2 = ((e.x - p.x) ** 2 + (e.y - p.y) ** 2) * (e.type === 'warden' ? 0.25 : 1);
    if (d2 < bd) { bd = d2; best = e; }
  }
  if (best) bd = (best.x - p.x) ** 2 + (best.y - p.y) ** 2;
  if (best) {
    const t = Math.sqrt(bd) / p.s.bspeed;
    aim.vx = best.x + best.vx * t - p.x; aim.vy = best.y + best.vy * t - p.y;
    const l = Math.hypot(aim.vx, aim.vy) || 1;
    aim.vx /= l; aim.vy /= l; aim.mag = 1; input.aim = aim;
  } else input.aim = null;
}
const aim = { id: 1, ox: 0, oy: 0, vx: 1, vy: 0, mag: 0 };

// ---- one run ----
function hashState() {
  const p = G.player;
  let h = G.score * 31 + G.kills * 17 + G.wave * 7 + rngState();
  h += Math.round(p.x * 100) + Math.round(p.y * 100) * 3 + Math.round(p.hp * 100) * 5;
  for (const e of G.enemies) h = (h * 33 + Math.round(e.x * 10) + Math.round(e.y * 10) * 7 + Math.round(e.hp * 10)) % 1e15;
  return h;
}
function run(chassis, seed, opts) {
  clearAll();
  if (opts.juice) attachJuice();
  guard.downs = 0; guard.firstDownWave = 0;
  const br = lcg(seed ^ 0x9e3779b9);
  const waves = [];
  let cur = null;
  on('menuDue', () => menuDue(br));
  on('waveStart', (w) => { cur = { wave: w, kills: 0, ttkSum: 0, dmgTaken: 0, clear: 0, level: 0, byType: {} }; waves.push(cur); });
  on('enemyKilled', (e) => {
    if (!cur) return;
    const t = G.time - e.born;
    cur.kills++; cur.ttkSum += t;
    const b = cur.byType[e.type] || (cur.byType[e.type] = { n: 0, ttk: 0 });
    b.n++; b.ttk += t;
  });
  on('playerHurt', (taken, dmg) => { if (cur) cur.dmgTaken += dmg; });
  on('waveCleared', (w, dur) => { if (cur) { cur.clear = dur; cur.level = G.player.level; } });

  resetInput();
  opt.touchUI = true; opt.auto = true; input.last = 'touch';
  newGame(chassis.id, seed, { diff: difficultyRecord(opts.diff || 'standard') });
  const maxSteps = Math.round((opts.maxSim || MAX_SIM_S) / STEP);
  const peak = {};
  for (const k in LIMITS) peak[k] = 0;
  let steps = 0;
  for (; steps < maxSteps; steps++) {
    drive(br);
    if (G.waveState === 'modwait') chooseSectorMod(G.modOffer[Math.floor(br() * G.modOffer.length)].id);
    step(STEP);
    if (bufDepth() !== 0) throw new Error(`query buffer stack unbalanced (${bufDepth()}) at t=${G.time.toFixed(2)}`);
    for (const k in LIMITS) {
      const n = G[k].length;
      if (n > peak[k]) peak[k] = n;
      if (n > LIMITS[k]) throw new Error(`${k} grew to ${n} (limit ${LIMITS[k]}) at wave ${G.wave}`);
    }
    if (steps % 30 === 0) {
      const p = G.player;
      if (!Number.isFinite(p.x + p.y + p.hp + p.vx + p.vy + G.score)) throw new Error('player state is not finite at wave ' + G.wave);
      for (const arr of [G.enemies, G.bullets, G.ebullets, G.pickups]) {
        for (const o of arr) if (!Number.isFinite(o.x + o.y + (o.hp || 0))) throw new Error(`non-finite entity (${o.type || o.kind}) at wave ${G.wave}`);
      }
    }
    if (opts.stopAt && steps >= opts.stopAt) break;
    if (G.wave >= opts.waves && G.waveState === 'inter') break;
    if (G.waveState === 'spawn' && G.time - G.waveStart > STALL_S) {
      const ps = G.player.s, dps = ps.dmg * ps.barrels * ps.fireRate;
      const left = G.enemies.map(e => `${e.type}${e.elite ? '*' + e.affixes.join('+') : ''}@(${e.x.toFixed(0)},${e.y.toFixed(0)}) hp=${e.hp.toFixed(0)}/${e.maxHp.toFixed(0)} sh=${e.shield.toFixed(0)}`).join('; ') + ` | player gun dps ${dps.toFixed(0)}, build ${G.build.title}`;
      throw new Error(`wave ${G.wave} stalled for ${STALL_S} s; queue ${G.queue.length}, left: ${left}`);
    }
  }
  return { waves, peak, steps, sim: G.time, wave: G.wave, level: G.player.level, score: G.score, kills: G.kills,
    downs: guard.downs, firstDownWave: guard.firstDownWave, build: G.build.title, hash: hashState() };
}

// ---- determinism: same seed, with and without cosmetic feedback, must give the same state ----
const t0 = Date.now();
const det = [run(CHASSIS[0], 1234, { juice: true, stopAt: 120 * 90, waves: 99 }),
             run(CHASSIS[0], 1234, { juice: false, stopAt: 120 * 90, waves: 99 }),
             run(CHASSIS[0], 1234, { juice: true, stopAt: 120 * 90, waves: 99 })];
const detOk = det[0].hash === det[1].hash && det[0].hash === det[2].hash && det[0].kills > 0;
console.log(`determinism: ${detOk ? 'OK' : 'FAIL'} (3 runs of seed 1234 for 90 s: hash ${det.map(d => d.hash).join(' / ')}, ${det[0].kills} kills)`);

// ---- scenario checks for specific fixes ----
function scenario(name, fn) {
  clearAll();
  resetInput();
  opt.touchUI = false; opt.auto = false; input.last = 'mouse';
  newGame('scout', 77);
  G.waveState = 'inter'; G.interT = 1e9;       // no waves: the scenario sets up its own enemies
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack; }
  console.log(`scenario ${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' (' + detail + ')' : ''}`);
  return ok;
}
const scenOk = [
  scenario('a shooter spawned outside the wall comes inside while the player hugs the wall', () => {
    const p = G.player; p.x = ARENA_R - 40; p.y = 0;
    const e = spawnEnemy('shooter', ARENA_R + 260, 40, false);
    for (let i = 0; i < 120 * 8; i++) { p.x = ARENA_R - 40; p.y = 0; p.vx = p.vy = 0; p.hp = p.s.maxHp; step(STEP); }
    const r = Math.hypot(e.x, e.y);
    return [e.inside && r <= ARENA_R, `inside=${e.inside}, ${r.toFixed(0)} px from centre after 8 s`];
  }),
  scenario('secondary shards cannot starve the main gun of shot slots', () => {
    let shards = 0;
    for (let i = 0; i < 700; i++) if (spawnShot('shard', 0, 0, i, 10, 4, 1, 0, 30, '#fff')) shards++;
    const main = spawnShot('main', 0, 0, 0, 10, 4, 1, 0, 30, '#fff');
    const extraShard = spawnShot('shard', 0, 0, 0, 10, 4, 1, 0, 30, '#fff');
    return [shards === 460 && !!main && !extraShard, `${shards} shards accepted, main shot ${main ? 'accepted' : 'refused'}`];
  })
].every(Boolean);

// ---- all chassis ----
const report = { waves: WAVES, difficulty: DIFF_ID, chassis: [] };
let failed = !detOk || !scenOk;
if (DIFF_ID !== 'standard') console.log(`\ndifficulty: ${DIFF_ID}`);
console.log(`\nchassis    waves  level  downs  first-down  sim-min  peak shots/parts/enemies  build`);
for (let i = 0; i < CHASSIS.length; i++) {
  const ch = CHASSIS[i];
  let r;
  try { r = run(ch, SEED_BASE + i, { juice: true, waves: WAVES, diff: DIFF_ID }); }
  catch (e) { console.log(`${ch.id.padEnd(10)} FAIL: ${e.stack}`); failed = true; continue; }
  const reached = r.wave >= WAVES && r.waves.length >= WAVES && r.waves[WAVES - 1].clear > 0;
  if (!reached) failed = true;
  report.chassis.push({ id: ch.id, ...r });
  console.log(`${ch.id.padEnd(10)} ${String(r.wave).padStart(5)}${reached ? ' ' : '!'} ${String(r.level).padStart(6)} ${String(r.downs).padStart(6)} ${String(r.firstDownWave || '-').padStart(11)} ${(r.sim / 60).toFixed(1).padStart(8)}  ${(r.peak.bullets + '/' + r.peak.parts + '/' + r.peak.enemies).padStart(23)}  ${r.build}`);
}

// ---- per-wave balance metrics, averaged over chassis ----
console.log(`\nwave  clear-s  mean-TTK-s  kills  dmg-taken   (averaged over ${report.chassis.length} chassis)`);
for (let w = 1; w <= WAVES; w++) {
  let n = 0, clear = 0, ttk = 0, kills = 0, dmg = 0;
  for (const c of report.chassis) {
    const x = c.waves[w - 1];
    if (!x || !x.clear) continue;
    n++; clear += x.clear; kills += x.kills; dmg += x.dmgTaken; ttk += x.kills ? x.ttkSum / x.kills : 0;
  }
  if (!n) continue;
  console.log(`${String(w).padStart(4)}  ${(clear / n).toFixed(1).padStart(7)}  ${(ttk / n).toFixed(2).padStart(10)}  ${(kills / n).toFixed(0).padStart(5)}  ${(dmg / n).toFixed(0).padStart(9)}`);
}
mkdirSync('test/out', { recursive: true });
const reportFile = 'test/out/smoke-report' + (DIFF_ID === 'standard' ? '' : '-' + DIFF_ID) + '.json';
writeFileSync(reportFile, JSON.stringify(report, null, 1));
const downs = report.chassis.reduce((a, c) => a + c.downs, 0);
console.log(`\nsmoke${DIFF_ID === 'standard' ? '' : ' (' + DIFF_ID + ')'}: ${failed ? 'FAIL' : 'OK'} in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${downs} bot downs in all (report: ${reportFile})`);
process.exit(failed ? 1 : 0);
