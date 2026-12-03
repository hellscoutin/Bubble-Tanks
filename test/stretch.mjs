// Scenario checks for the Phase 5 stretch features: the Ascension tier, the evolution moment, the second enemy
// batch (Lobber, Tetherer, Mender, Hoarder), seeded daily runs, sector modifiers, chassis unlocks and the PWA
// build outputs.
import { existsSync, readFileSync } from 'node:fs';
import { newGame, step } from '../src/sim/game.js';
import { G } from '../src/sim/state.js';
import { spawnEnemy } from '../src/sim/enemies/update.js';
import { killEnemy, hurtPlayer, spawnShot, damageEnemy } from '../src/sim/combat.js';
import { applyRecalc, nodeState, buyNode } from '../src/sim/progression.js';
import { chooseSectorMod, startWave } from '../src/sim/waves.js';
import { PATHS, NODE } from '../src/data/paths.js';
import { ASCENSIONS, ASC_REQ } from '../src/data/ascensions.js';
import { MODIFIERS, modRecord } from '../src/data/modifiers.js';
import { utcDate, dailySeed, dailyChassis } from '../src/meta/daily.js';
import { newProgress, evaluate, isUnlocked, UNLOCKS, STARTERS } from '../src/meta/unlocks.js';
import { HOARD_GROW } from '../src/sim/enemies/hoarder.js';
import { TETHER_SLOW } from '../src/sim/enemies/tetherer.js';
import { clearAll, on } from '../src/core/events.js';
import { input, opt, resetInput } from '../src/core/input.js';
import { STEP } from '../src/data/constants.js';
import { CHASSIS } from '../src/data/chassis.js';

let fails = 0, count = 0;
function setup(wave, chassis, seed) {
  clearAll(); resetInput();
  opt.touchUI = false; opt.auto = false; input.last = 'mouse'; input.mouseX = 1e5; input.mouseY = 360;
  newGame(chassis || 'scout', seed || 9090);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = wave || 1; G.sector = Math.floor((G.wave - 1) / 5) + 1;
  return G.player;
}
function run(sec, each) { for (let i = 0; i < Math.round(sec / STEP); i++) { if (each) each(); step(STEP); } }
function hold(p) { return () => { p.vx = p.vy = 0; p.hp = p.s.maxHp; }; }
// Fill a path to 12+ points with its first evolution, ready to ascend.
function toTwelve(p, P, capIdx) {
  for (const n of P.nodes) p.up[n.id] = n.max;
  p.up[P.caps[capIdx || 0].id] = 1;
  applyRecalc(p);
}
function check(name, fn) {
  count++;
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 3).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}

/* ---------- U2 Ascension ---------- */
check('every evolution has an ascension node, gated at 12 points behind its own evolution', () => {
  const bad = [];
  for (const P of PATHS) P.caps.forEach((c, k) => { const a = P.asc[k]; if (!a || a !== ASCENSIONS[c.id] || !NODE[a.id] || NODE[a.id].parent !== c.id || a.req !== ASC_REQ) bad.push(c.id); });
  return [!bad.length && Object.keys(ASCENSIONS).length === 16, bad.join(',')];
});
check('ascension states: locked below 12 points, locked out behind the other evolution, then buyable', () => {
  const p = setup(1), P = PATHS[0]; p.points = 5;
  p.up.twin = 3; p.up.heavy = 3; p.up.gatling = 1; applyRecalc(p);      // 7 points
  const low = nodeState(p, 'maelstromRotor'), other = nodeState(p, 'gaussWake');
  toTwelve(p, P, 0);
  const ready = nodeState(p, 'maelstromRotor');
  let evolved = null; on('evolve', (id) => { evolved = id; });
  const bought = buyNode(p, 'maelstromRotor');
  return [low === 'lock' && other === 'excl' && ready === 'ok' && bought && evolved === 'maelstromRotor' && p.s.spinUp, `${low}/${other}/${ready}, evolve event ${evolved}`];
});
check('every ascension changes the build (a stat or a switch)', () => {
  const none = [];
  PATHS.forEach(P => P.caps.forEach((c, k) => {
    const p = setup(1); toTwelve(p, P, k);
    const before = JSON.stringify(p.s);
    p.up[P.asc[k].id] = 1; applyRecalc(p);
    if (JSON.stringify(p.s) === before) none.push(P.asc[k].id);
  }));
  return [none.length === 0, none.join(',')];
});
check('Maelstrom Rotor: continuous fire spins the fire rate up', () => {
  const p = setup(4); toTwelve(p, PATHS[0], 0); p.up.maelstromRotor = 1; applyRecalc(p);
  input.mouseDown = true; step(STEP); const r0 = p.dynR;
  run(3.2); const r1 = p.dynR;
  return [r1 > r0 * 1.5, `dynR ${r0.toFixed(2)} -> ${r1.toFixed(2)}`];
});
check('Gauss Wake: a volley leaves a wake that burns enemies along it', () => {
  const p = setup(4); toTwelve(p, PATHS[0], 1); p.up.gaussWake = 1; applyRecalc(p);
  const e = spawnEnemy('bruiser', 0, -400, false); e.spd = 0; e.hp = 1e6;   // off the shot's line? no: on the wake's line after we aim at it
  input.mouseX = 640; input.mouseY = -1e5; input.mouseDown = true;
  step(STEP); input.mouseDown = false;
  const wakes = G.hazards.filter(h => h.kind === 'wake').length;
  e.x = 10; e.y = -150;                                        // beside the path the shot already passed
  run(0.8, hold(p));
  return [wakes >= 1 && e.hp < 1e6, `wakes=${wakes}, burned=${e.hp < 1e6}`];
});
check('Ashen Rebirth: rebirth slows the world for 3 s and fills the shield', () => {
  const p = setup(4); PATHS[1].nodes.forEach(n => { p.up[n.id] = n.max; }); p.up.phoenix = 1; p.up.ashenRebirth = 1; applyRecalc(p);
  p.phoenixReady = true; p.hp = 1; p.shield = 0; p.mercy = 0; hurtPlayer(50);
  step(STEP);
  return [!G.dead && G.warp < 1 && p.shield === p.s.maxShield, `warp ${G.warp}, shield ${p.shield}/${p.s.maxShield}`];
});
check('Citadel: holding still halves damage', () => {
  const p = setup(4); PATHS[1].nodes.forEach(n => { p.up[n.id] = n.max; }); p.up.fortress = 1; p.up.citadel = 1; applyRecalc(p);
  run(0.7, () => { p.vx = p.vy = 0; });
  p.shield = 0; p.mercy = 0; const h0 = p.hp; hurtPlayer(20);
  return [Math.abs(h0 - p.hp - 20 * 0.7 * 0.5) < 1e-6, `took ${(h0 - p.hp).toFixed(2)} of 20 (Fortress 0.7 x Citadel 0.5)`];
});
check('Carpet Bombing and Tempest Eye act on more targets', () => {
  let p = setup(6); toTwelve(p, PATHS[6], 1); p.up.carpetBombing = 1; applyRecalc(p);
  for (let i = 0; i < 8; i++) { const e = spawnEnemy('bruiser', Math.cos(i) * 300, Math.sin(i) * 300, false); e.spd = 0; e.hp = 1e6; }
  p.siegeT = 0; step(STEP); const shells = G.hazards.filter(h => h.kind === 'shell').length;
  p = setup(6); toTwelve(p, PATHS[4], 0); p.up.tempestEye = 1; applyRecalc(p);
  const es = []; for (let i = 0; i < 6; i++) { const e = spawnEnemy('bruiser', Math.cos(i) * 300, Math.sin(i) * 300, false); e.spd = 0; e.hp = 1e6; es.push(e); }
  p.stormT = 0; step(STEP); const struck = es.filter(e => e.hp < 1e6).length;
  return [shells === 6 && struck >= 3, `shells ${shells}, storm struck ${struck}`];
});

/* ---------- U4 evolution moment ---------- */
check('buying an evolution or ascension announces the evolution moment', () => {
  const p = setup(1); p.points = 3; for (const n of PATHS[0].nodes) p.up[n.id] = n.max; applyRecalc(p);
  const seen = []; on('evolve', (id) => seen.push(id));
  buyNode(p, 'rail'); buyNode(p, 'twin');
  return [seen.join() === 'rail', seen.join()];
});

/* ---------- second enemy batch ---------- */
check('Lobber lobs at where you are heading; the landing hurts if you stay in the circle', () => {
  const p = setup(12); const e = spawnEnemy('lobber', 460, 0, false); e.inside = true; e.stT = 0;
  p.shield = 0;
  let lob = null;
  run(0.8, () => { p.x = 0; p.y = 0; p.vx = 0; p.vy = 120; p.mercy = 0; if (!lob) lob = G.ehazards.find(h => h.kind === 'lob'); });
  const landY = lob ? lob.y : NaN, led = landY > 40;          // aimed ahead of the moving player
  const h0 = p.hp;
  if (lob) { lob.x = p.x; lob.y = p.y; }
  run(1.2, () => { p.x = 0; p.y = 0; p.vx = p.vy = 0; p.mercy = 0; });
  return [!!lob && led && p.hp < h0, `lob landing y ${landY.toFixed(0)} (player at 0 moving +y), hurt=${p.hp < h0}`];
});
check('Tetherer latches a slowing, draining beam; a dash snaps it', () => {
  const p = setup(14); const e = spawnEnemy('tetherer', 200, 0, false); e.inside = true; e.stT = 0;
  p.shield = 0;
  let slowed = false, drained = false; const h0 = p.hp;
  run(1.5, () => { p.x = 0; p.y = 0; p.mercy = 0; if (G.player.tetherK === TETHER_SLOW) slowed = true; });
  drained = p.hp < h0;
  const tethered = e.st === 'tether';
  input.keys = { KeyA: true }; input.dashQueued = true; run(0.1);
  return [slowed && drained && tethered && e.st === 'stun', `slowed=${slowed}, drained=${drained}, after dash: ${e.st}`];
});
check('Mender heals hurt allies nearby and flees when approached', () => {
  const p = setup(12); const m = spawnEnemy('mender', 500, 0, false), a = spawnEnemy('bruiser', 560, 60, false);
  m.inside = a.inside = true; a.spd = 0; a.hp = a.maxHp * 0.5; m.stT = 0.05;
  run(0.2, hold(p)); const healed = a.hp > a.maxHp * 0.5;
  m.x = 150; m.y = 0; const d0 = Math.hypot(m.x, m.y);
  run(1, hold(p)); const d1 = Math.hypot(m.x, m.y);
  return [healed && d1 > d0 + 40, `ally ${(a.hp / a.maxHp * 100).toFixed(0)}%, mender ${d0.toFixed(0)} -> ${d1.toFixed(0)} px away`];
});
check('Hoarder eats floor XP, grows, and pops for a jackpot', () => {
  const p = setup(9); const h = spawnEnemy('hoarder', 300, 0, false); h.inside = true;
  for (let i = 0; i < 10; i++) G.pickups.push({ kind: 'xp', x: 340 + i * 12, y: 30, px: 0, py: 0, vx: 0, vy: 0, val: 4, t: 0, life: Infinity, vac: false, dead: false });
  run(3, () => { hold(p)(); p.x = -600; p.y = 0; });
  const ate = h.hoard, grew = h.r > h.baseR;
  const xp0 = G.pickups.filter(k => !k.dead && k.kind === 'xp').reduce((t, k) => t + k.val, 0);
  killEnemy(h);
  const xp1 = G.pickups.filter(k => !k.dead && k.kind === 'xp').reduce((t, k) => t + k.val, 0);
  return [ate >= 30 && grew && xp1 - xp0 >= ate * 1.5, `ate ${ate}, r ${h.baseR.toFixed(0)} -> ${h.r.toFixed(0)}, jackpot ${(xp1 - xp0).toFixed(0)} XP`];
});
check('the new enemies join the spawn pool at their waves', () => {
  const seen = new Set();
  for (let w = 8; w <= 19; w++) { setup(w, 'scout', 100 + w); startWave(w); for (const q of G.queue) seen.add(q.type); }
  return [['lobber', 'tetherer', 'mender', 'hoarder'].every(t => seen.has(t)), [...seen].join(',')];
});

/* ---------- daily runs ---------- */
check('daily seed and chassis come from the UTC date: same day same run, next day different', () => {
  const d1 = utcDate(new Date(Date.UTC(2026, 11, 2, 23, 59))), d1b = utcDate(new Date(Date.UTC(2026, 11, 2, 0, 1))), d2 = utcDate(new Date(Date.UTC(2026, 11, 3, 0, 1)));
  return [d1 === '2026-12-02' && d1 === d1b && dailySeed(d1) === dailySeed(d1b) && dailySeed(d1) !== dailySeed(d2) && CHASSIS.some(c => c.id === dailyChassis(d1)),
    `${d1}: seed ${dailySeed(d1)} ${dailyChassis(d1)}; ${d2}: seed ${dailySeed(d2)} ${dailyChassis(d2)}`];
});
check('a daily seed replays the same opening', () => {
  const run1 = () => { setup(1, dailyChassis('2026-12-02'), dailySeed('2026-12-02')); G.interT = 0.1; G.wave = 0; run(0.2); chooseSectorMod(G.modOffer[0].id); return G.queue.map(q => q.type + q.n).join() + '|' + G.modId; };
  const a = run1(), b = run1();
  return [a === b && a.length > 3, a];
});

/* ---------- sector modifiers ---------- */
check('each sector opens with three modifiers; waves wait for the choice', () => {
  setup(5); G.wave = 5; G.interT = 0.01; G.waveState = 'inter';
  let offered = null; on('modDue', (o) => { offered = o; });
  run(0.5);
  const waiting = G.waveState === 'modwait' && G.wave === 5;
  const ok = chooseSectorMod(offered[1].id);
  return [offered && offered.length === 3 && new Set(offered.map(m => m.id)).size === 3 && waiting && ok && G.wave === 6 && G.modId === offered[1].id,
    `offered ${offered && offered.map(m => m.id)}, waited=${waiting}, now wave ${G.wave} with ${G.modId}`];
});
check('modifiers apply: Riptide speeds enemies, Glass Water raises damage both ways, Fortified adds HP', () => {
  let p = setup(6); G.mod = modRecord('riptide'); const fast = spawnEnemy('bruiser', 900, 0, false);
  G.mod = modRecord(null); const norm = spawnEnemy('bruiser', 900, 0, false);
  const spdK = fast.spd / norm.spd;
  p = setup(6); G.mod = modRecord('glasswater'); p.shield = 0; const h0 = p.hp; hurtPlayer(10);
  G.mod = modRecord('fortified'); const tough = spawnEnemy('bruiser', 900, 0, false); G.mod = modRecord(null); const base = spawnEnemy('bruiser', 900, 0, false);
  return [spdK > 1.06 && Math.abs(h0 - p.hp - 12) < 1e-6 && tough.maxHp / base.maxHp > 1.2, `speed x${spdK.toFixed(2)}, took ${(h0 - p.hp).toFixed(1)} of 10, hp x${(tough.maxHp / base.maxHp).toFixed(2)}`];
});
check('every modifier record resolves', () => {
  const bad = MODIFIERS.filter(m => { const r = modRecord(m.id); return Object.keys(m.mod).some(k => r[k] !== m.mod[k]); });
  return [!bad.length && MODIFIERS.length >= 6, MODIFIERS.map(m => m.id).join(',')];
});

/* ---------- chassis unlocks ---------- */
check('chassis unlock as runs reach their goals; starters are always open; unlock-all opens everything', () => {
  const prog = newProgress(), base = JSON.parse(JSON.stringify(prog));
  const a = evaluate(prog, base, { kills: 50, wave: 5, guardians: 0, mutations: 1 });
  const b = evaluate(prog, base, { kills: 320, wave: 9, guardians: 1, mutations: 3 });
  const open = CHASSIS.filter(c => isUnlocked(prog, c.id)).map(c => c.id);
  const all = CHASSIS.every(c => isUnlocked(newProgress(), c.id, true));
  return [a.join() === 'bulwark' && b.sort().join() === 'gambler,skimmer,sparker,tinker' && !open.includes('alchemist') && STARTERS.every(s => open.includes(s)) && all && Object.keys(UNLOCKS).length === 6,
    `first run unlocked ${a}; second ${b}; open ${open}`];
});

/* ---------- PWA ---------- */
check('build writes a valid manifest, a versioned service worker and icons beside each page', () => {
  const bad = [];
  for (const root of ['', 'dist/']) {
    for (const f of ['index.html', 'manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']) if (!existsSync(root + f)) bad.push(root + f);
    if (existsSync(root + 'manifest.webmanifest')) {
      const m = JSON.parse(readFileSync(root + 'manifest.webmanifest', 'utf8'));
      if (!m.icons.some(i => i.sizes === '512x512') || m.display !== 'fullscreen') bad.push(root + 'manifest');
    }
    if (existsSync(root + 'sw.js') && /'__VERSION__'/.test(readFileSync(root + 'sw.js', 'utf8'))) bad.push(root + 'sw.js unversioned');
  }
  return [!bad.length, bad.join(',')];
});

console.log(`\nstretch: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);
