// Scenario checks for the Phase 3 content: each sets up a small situation in a fresh run and asserts the
// mechanic works (new enemies, elite affixes, mini-bosses, sector bosses and phases, fusions and reroll,
// stat previews and quick picks).
import { newGame, step } from '../src/sim/game.js';
import { G } from '../src/sim/state.js';
import { spawnEnemy } from '../src/sim/enemies/update.js';
import { ENEMY } from '../src/sim/enemies/registry.js';
import { startWave, sectorBoss } from '../src/sim/waves.js';
import { damageEnemy, killEnemy, pulse, enemyShoot, spawnShot, hurtPlayer, addHazard } from '../src/sim/combat.js';
import { addEHazard } from '../src/sim/ehazards.js';
import { rollAffixes, shardPos } from '../src/sim/affixes.js';
import { bossFrac } from '../src/sim/bosses.js';
import { applyRecalc, offerMutations, rerollMutations, takeMutation, nodeState } from '../src/sim/progression.js';
import { previewNode, quickPicks } from '../src/sim/preview.js';
import { tryDash } from '../src/sim/player.js';
import { waveScale } from '../src/sim/scale.js';
import { FUSIONS } from '../src/data/fusions.js';
import { NODE } from '../src/data/paths.js';
import { clearAll, on } from '../src/core/events.js';
import { input, opt, resetInput } from '../src/core/input.js';
import { STEP } from '../src/data/constants.js';

let fails = 0, count = 0;
function setup(wave) {
  clearAll(); resetInput();
  opt.touchUI = false; opt.auto = false; input.last = 'mouse'; input.mouseX = 1e5; input.mouseY = 360;
  newGame('scout', 4242);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = wave || 1; G.sector = Math.floor((G.wave - 1) / 5) + 1;
  return G.player;
}
function run(sec, each) { for (let i = 0; i < Math.round(sec / STEP); i++) { if (each) each(); step(STEP); } }
function hold(p) { return () => { p.x = p.px = p.x; p.vx = p.vy = 0; p.hp = p.s.maxHp; }; }
function own(p, up, mut) { Object.assign(p.up, up || {}); for (const m of mut || []) p.mut[m] = 1; applyRecalc(p); }
function check(name, fn) {
  count++;
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 3).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}

/* ---------- C1 enemies ---------- */
check('Puffer inflates near the player, then bursts into a ring of shots', () => {
  const p = setup(6); const e = spawnEnemy('puffer', 140, 0, false); e.inside = true;
  let inflated = false;
  run(5, () => { hold(p)(); if (e.st === 'inflate') inflated = true; });
  return [inflated && G.ebullets.length >= 8, `inflated=${inflated}, shots=${G.ebullets.length}`];
});
check('a Puffer popped while inflating never bursts', () => {
  const p = setup(6); const e = spawnEnemy('puffer', 140, 0, false); e.inside = true; e.st = 'inflate'; e.stT = 0.5;
  killEnemy(e); run(1, hold(p));
  return [G.ebullets.length === 0, `shots=${G.ebullets.length}`];
});
check('Lancer aims (tracking, then locked) and fires a heavy bolt', () => {
  const p = setup(8); const e = spawnEnemy('lancer', 480, 0, false); e.inside = true; e.stT = 0.1;
  let aimed = false, lockedDir = null, drift = 0;
  run(3, () => {
    hold(p)(); p.y = 120 * Math.sin(G.time * 3);          // keep moving so tracking shows
    if (e.st === 'aim') { aimed = true; if (e.stT <= 0.24) { if (lockedDir === null) lockedDir = e.dir; drift = Math.max(drift, Math.abs(e.dir - lockedDir)); } }
  });
  const heavy = G.ebullets.some(b => b.heavy);
  return [aimed && heavy && drift < 1e-9, `aimed=${aimed}, heavy bolt=${heavy}, drift while locked=${drift}`];
});
check('nova pulses pop normal enemy shots but not heavy Lancer bolts', () => {
  setup(8); const e = spawnEnemy('lancer', 900, 0, false);
  const a = enemyShoot(e, Math.PI, 10, 1, 5, true), b = enemyShoot(e, Math.PI, 10, 1, 5, false);
  a.x = b.x = 60; a.y = 0; b.y = 10;
  pulse(0, 0, 200, 1, '#fff');
  return [!a.dead && b.dead, `heavy dead=${a.dead}, normal dead=${b.dead}`];
});
check('Warden shields nearby allies; popping it collapses the shields', () => {
  const p = setup(10); const w = spawnEnemy('warden', 420, 0, false), s = spawnEnemy('swarmer', 460, 60, false);
  w.inside = s.inside = true; s.spd = 0;
  run(1.6, hold(p));
  const had = s.shield, by = s.wardBy === w.id;
  killEnemy(w);
  return [had > 0 && by && s.shield === 0, `shield ${had.toFixed(1)} -> ${s.shield}, linked=${by}`];
});

/* ---------- C1 affixes ---------- */
check('affix count: one before wave 11, two from wave 11', () => {
  setup(4); const a = spawnEnemy('shooter', 900, 0, true);
  setup(12); const b = spawnEnemy('shooter', 900, 0, true);
  return [a.affixes.length === 1 && b.affixes.length === 2 && new Set(b.affixes).size === 2, `${a.affixes} | ${b.affixes}`];
});
check('Shielded: the shield soaks damage, then recharges after 4 s', () => {
  const p = setup(6); const e = spawnEnemy('bruiser', 600, 0, true, { affixes: ['shielded'] }); e.spd = 0;
  const hp0 = e.hp, sh0 = e.shield;
  damageEnemy(e, 20, 0, 0, false);
  const soaked = e.hp === hp0 && Math.abs(e.shield - (sh0 - 20)) < 1e-9;
  run(5, hold(p));
  return [soaked && sh0 > 0 && e.shield > sh0 - 20, `shield ${sh0.toFixed(0)} -> ${(sh0 - 20).toFixed(0)} -> ${e.shield.toFixed(0)}, hp kept=${soaked}`];
});
check('Volatile: a telegraphed blast goes off after death and hurts a player inside it', () => {
  const p = setup(6); const e = spawnEnemy('shooter', 40, 0, true, { affixes: ['volatile'] });
  killEnemy(e);
  const telegraphed = G.ehazards.length === 1 && G.ehazards[0].kind === 'blast';
  p.shield = 0; const hp0 = p.hp;
  run(1, () => { p.vx = p.vy = 0; p.x = 0; p.y = 0; });
  return [telegraphed && p.hp < hp0, `telegraphed=${telegraphed}, hp ${hp0} -> ${p.hp.toFixed(1)}`];
});
check('Swift: 35% faster', () => {
  setup(6); const e = spawnEnemy('shooter', 900, 0, true, { affixes: ['swift'] });
  const k = e.spd / (ENEMY.shooter.spd * waveScale(6).spd);
  return [k >= 0.92 * 1.35 - 1e-9 && k <= 1.08 * 1.35 + 1e-9, `speed factor ${k.toFixed(3)}`];
});
check('Splitting: pops into two smaller copies', () => {
  setup(6); const e = spawnEnemy('dasher', 900, 0, true, { affixes: ['splitting'] });
  killEnemy(e);
  const kids = G.enemies.filter(o => !o.dead && o.child && o.type === 'dasher');
  return [kids.length === 2 && kids[0].r < e.r && kids[0].maxHp < e.maxHp, `${kids.length} copies, r ${kids[0] && kids[0].r.toFixed(1)} vs ${e.r.toFixed(1)}`];
});
check('Regenerating: heals after 2 s without damage', () => {
  const p = setup(6); const e = spawnEnemy('bruiser', 600, 0, true, { affixes: ['regen'] }); e.spd = 0;
  damageEnemy(e, e.maxHp * 0.5, 0, 0, false);
  const hp1 = e.hp; run(3.5, hold(p));
  return [e.hp > hp1, `hp ${hp1.toFixed(0)} -> ${e.hp.toFixed(0)}`];
});
check('Orbiting Shards block a shot aimed at a shard', () => {
  const p = setup(6); const e = spawnEnemy('bruiser', 400, 0, true, { affixes: ['orbiting'] }); e.spd = 0; e.inside = true;
  step(STEP);
  const sp = shardPos(e, 0, { x: 0, y: 0 }), a = Math.atan2(sp.y - p.y, sp.x - p.x);
  const hp0 = e.hp, b = spawnShot('main', p.x, p.y, a, 900, 5, 50, 0, 1, '#fff');
  e.shardA -= 0; run(0.6, () => { hold(p)(); e.shardA = Math.atan2(sp.y - e.y, sp.x - e.x); });
  return [b.dead && e.hp === hp0, `shot stopped=${b.dead}, elite hp kept=${e.hp === hp0}`];
});

/* ---------- C2 bosses ---------- */
check('wave plan: mini-bosses on wave 3 of each sector, guardians rotate by sector', () => {
  const got = [];
  for (const w of [3, 8, 13, 18, 5, 10, 15, 20, 25]) {
    setup(w); startWave(w);
    const b = G.queue.find(q => q.boss);
    got.push(w + ':' + (b ? b.type + 'x' + b.n : '-'));
  }
  const want = ['3:broodMotherx1', '8:twinLancerx2', '13:bruiserKingx1', '18:broodMotherx1', '5:guardianx1', '10:hydrax1', '15:lighthousex1', '20:maelstromx1', '25:guardianx1'];
  return [got.join() === want.join() && sectorBoss(5) === 'guardian', got.join(' ')];
});
check('guardian phases trigger at 66% and 33% of the group', () => {
  const p = setup(5); const e = spawnEnemy('guardian', 700, 0, false);
  const ph = [];
  e.hp = e.maxHp * 0.6; run(0.05, hold(p)); ph.push(G.bossPhase);
  e.hp = e.maxHp * 0.3; run(0.05, hold(p)); ph.push(G.bossPhase);
  return [ph.join() === '1,2', `phases ${ph}`];
});
check('Hydra splits at 50% into two flanking heads sharing the health bar; both popping ends the fight', () => {
  const p = setup(10); const e = spawnEnemy('hydra', 700, 0, false);
  e.hp = e.maxHp * 0.48; const f0 = bossFrac();
  run(0.05, hold(p));
  const heads = G.enemies.filter(o => !o.dead && o.type === 'hydraHead');
  const f1 = bossFrac(), mut0 = G.player.pendingMut;
  for (const h of heads) killEnemy(h);
  return [heads.length === 2 && heads.every(h => h.head) && Math.abs(f1 - f0) < 0.02 && G.player.pendingMut === mut0 + 1 && G.bosses.every(b => b.dead),
    `heads=${heads.length}, bar ${f0.toFixed(2)} -> ${f1.toFixed(2)}, mutation awarded=${G.player.pendingMut === mut0 + 1}`];
});
check('Lighthouse beams hurt a player in a beam and leave safe gaps', () => {
  let p = setup(15); let e = spawnEnemy('lighthouse', 0, 0, false); e.spd = 0;
  e.st = 'fire'; e.stT = 3; e.aux = 0; e.spin = 0;                    // two beams along +x and -x, not turning
  p.x = 300; p.y = 0; p.shield = 0; let hp0 = p.hp;
  run(0.3, () => { p.vx = p.vy = 0; e.vx = e.vy = 0; e.x = e.y = 0; });
  const hit = p.hp < hp0;
  p = setup(15); e = spawnEnemy('lighthouse', 0, 0, false); e.spd = 0;
  e.st = 'fire'; e.stT = 3; e.aux = 0; e.spin = 0;
  p.x = 0; p.y = 300; p.shield = 0; hp0 = p.hp;
  run(0.6, () => { p.vx = p.vy = 0; e.vx = e.vy = 0; e.x = e.y = 0; });
  return [hit && p.hp === hp0, `in beam hurt=${hit}, in gap unhurt=${p.hp === hp0}`];
});
check('Maelstrom pulls a standing player in during its pull', () => {
  const p = setup(20); const e = spawnEnemy('maelstrom', 0, 0, false);
  e.st = 'pull'; e.stT = 3; p.x = 450; p.y = 0;
  run(1, () => { e.x = e.y = 0; e.vx = e.vy = 0; p.hp = p.s.maxHp; });
  return [p.x < 420, `player x 450 -> ${p.x.toFixed(0)}`];
});
check("Bruiser King's shockwave hits once as it passes; a dash goes through it", () => {
  let p = setup(13); p.shield = 0;
  let hits = 0; on('playerHurt', () => hits++);
  addEHazard({ kind: 'wave', x: 150, y: 0, speed: 300, maxR: 340, w: 14, dmg: 20 });
  run(1.3, () => { p.vx = p.vy = 0; p.x = 0; p.y = 0; p.mercy = 0; });
  const once = hits === 1;
  p = setup(13); p.shield = 0; let hp0 = p.hp;
  addEHazard({ kind: 'wave', x: 60, y: 0, speed: 300, maxR: 340, w: 14, dmg: 20 });
  input.keys = { KeyA: true }; input.dashQueued = true;
  run(0.25);
  return [once && p.hp === hp0, `one hit=${once}, dashed through unhurt=${p.hp === hp0}`];
});
check('Twin Lancers: the survivor aims faster', () => {
  setup(8); const a = spawnEnemy('twinLancer', 600, 0, false), b = spawnEnemy('twinLancer', -600, 0, false);
  a.stT = 0; step(STEP); const together = a.aux;
  killEnemy(b); a.st = 'move'; a.stT = 0; step(STEP);
  return [together > a.aux && a.aux < 0.7, `aim time ${together} -> ${a.aux}`];
});
check('mini-boss defeat drops repairs and a prism, and awards no mutation', () => {
  const p = setup(3); const e = spawnEnemy('broodMother', 600, 0, false); const m0 = G.player.pendingMut;
  killEnemy(e);
  return [G.player.pendingMut === m0 && G.pickups.some(k => k.kind === 'prism') && G.pickups.filter(k => k.kind === 'heal').length >= 2, `pendingMut ${m0} -> ${G.player.pendingMut}`];
});

/* ---------- C3 fusions ---------- */
check('a fusion is offered only once both prerequisites are owned, and takes the first slot', () => {
  const p = setup(5); own(p, { rail: 1 });
  const before = offerMutations(p).some(m => m.fusion);
  own(p, { tesla: 1 });
  const offer = offerMutations(p);
  return [!before && offer[0].id === 'ionLance' && offer.length === 3, offer.map(m => m.id).join(',')];
});
check('reroll costs a point and redraws the offer', () => {
  const p = setup(5); p.points = 1;
  const a = offerMutations(p), b = rerollMutations(p, a), c = rerollMutations(p, b || []);
  return [b && p.points === 0 && b.some(m => a.indexOf(m) < 0) && c === null, `${a.map(m => m.id)} -> ${b && b.map(m => m.id)}`];
});
check('every fusion stat flag and prerequisite resolves', () => {
  const bad = FUSIONS.filter(f => Object.keys(f.needs).some(k => !NODE[k]));
  const p = setup(5);
  for (const f of FUSIONS) { own(p, f.needs, [f.id]); }
  const flags = ['ionLance', 'comet', 'cryoShell', 'stormHalo', 'plagueHive', 'goldenFleet', 'barbed'].filter(k => !p.s[k]);
  return [!bad.length && !flags.length, `bad needs ${bad.map(f => f.id)}, missing flags ${flags}`];
});
check('Ion Lance: a main-gun hit throws an extra arc', () => {
  const p = setup(6); own(p, { rail: 1 }, ['ionLance']);
  const a = spawnEnemy('bruiser', 200, 0, false), b = spawnEnemy('bruiser', 200, 120, false);
  a.spd = b.spd = 0; const hb = b.hp;
  spawnShot('main', 150, 0, 0, 900, 5, 30, 0, 1, '#fff'); run(0.2, hold(p));
  return [b.hp < hb, `neighbour hp ${hb.toFixed(0)} -> ${b.hp.toFixed(0)}`];
});
check('Comet Drive: the end of a dash detonates a shockwave', () => {
  const p = setup(6); own(p, { phase: 1, burn: 3 }, ['cometDrive']);
  const e = spawnEnemy('bruiser', 260, 0, false); e.spd = 0; const h0 = e.hp;
  tryDash(1, 0); run(0.4, () => { p.mercy = 1; });
  return [e.hp < h0, `hp ${h0.toFixed(0)} -> ${e.hp.toFixed(0)}`];
});
check('Cryo Battery: mortar strikes freeze what they hit', () => {
  const p = setup(6); own(p, { siege: 1, zero: 1 }, ['cryoBattery']);
  const e = spawnEnemy('bruiser', 500, 0, false); e.spd = 0;
  addHazard({ kind: 'shell', x: 500, y: 0, r: 72, dmg: 1, life: 0.05, max: 0.85 });
  run(0.1, hold(p));
  return [e.frozT > 0, `frozT ${e.frozT.toFixed(2)}`];
});
check('Juggernaut: ram damage grows with max integrity, no knockback', () => {
  const p = setup(6); own(p, { fortress: 1, ram: 3 }); const r0 = p.s.ramDmg;
  own(p, {}, ['juggernaut']);
  return [Math.abs(p.s.ramDmg - r0 - 0.25 * p.s.maxHp) < 1e-9 && p.s.knockTaken === 0, `ram ${r0} -> ${p.s.ramDmg}`];
});
check('Storm Halo: orbit guards zap enemies beyond the static field', () => {
  const p = setup(6); own(p, { halo: 1, field: 1 }, ['stormHalo']);
  const e = spawnEnemy('bruiser', 190, 0, false); e.spd = 0; const h0 = e.hp;
  run(1.2, hold(p));
  return [e.hp < h0, `hp ${h0.toFixed(0)} -> ${e.hp.toFixed(0)} (field radius ${p.s.fieldR})`];
});
check('Plague Hive: seeker hits poison 50% harder', () => {
  const p = setup(6); own(p, { hive: 1, toxin: 1 }, ['plagueHive']);
  const e = spawnEnemy('bruiser', 200, 0, false); e.spd = 0;
  spawnShot('seek', 150, 0, 0, 400, 5, 10, 0, 1, '#fff', { target: e }); run(0.3, hold(p));
  return [e.poisDps >= p.s.poisDps * 1.5 - 1e-9, `poison ${e.poisDps.toFixed(1)} vs ${p.s.poisDps.toFixed(1)}`];
});
check('Golden Fleet: drones send nearby XP orbs to the player', () => {
  const p = setup(6); own(p, { drone: 1, midas: 1, carrier: 1 }, ['goldenFleet']);
  run(0.2, hold(p));
  const d = G.allies.find(a => a.kind === 'drone');
  G.pickups.push({ kind: 'xp', x: d.x + 100, y: d.y, px: 0, py: 0, vx: 0, vy: 0, val: 1, t: 0, life: Infinity, vac: false, dead: false });
  const k = G.pickups[G.pickups.length - 1]; step(STEP);
  return [!!k.vac || k.dead, `vac=${k.vac}`];
});
check('Barbed Shell: a broken shield fires barbs that restore shield on hit', () => {
  const p = setup(6); own(p, { scrap: 1, spines: 1 }, ['barbedShell']);
  p.shield = 5; p.mercy = 0;
  hurtPlayer(20);
  const barbs = G.bullets.filter(b => b.barb).length;
  const e = spawnEnemy('bruiser', p.x + 60, p.y, false); e.spd = 0; e.hp = 1e6;
  run(0.3, () => { p.hp = p.s.maxHp; });
  return [barbs === 10 && p.shield > 0, `barbs=${barbs}, shield after hits=${p.shield.toFixed(1)}`];
});

/* ---------- C4 previews and quick picks ---------- */
check('stat preview shows before -> after without changing the player', () => {
  const p = setup(1); const before = JSON.stringify(p.up) + p.s.dmg + p.s.fireRate;
  const d = previewNode(p, 'twin', 5);
  const labels = d.map(x => x.label);
  const fr = d.find(x => x.label === 'Fire rate');
  return [labels.includes('Barrels') && fr && fr.after > fr.before && JSON.stringify(p.up) + p.s.dmg + p.s.fireRate === before, d.map(x => x.text).join(' · ')];
});
check('quick picks: affordable, spread across paths, evolutions first', () => {
  const p = setup(1); p.points = 3;
  const a = quickPicks(p, 3);
  const okAll = a.every(id => nodeState(p, id) === 'ok'), paths = new Set(a.map(id => NODE[id].path.id)).size;
  own(p, { twin: 3, heavy: 3 }); p.points = 2;
  const b = quickPicks(p, 3);
  return [a.length === 3 && okAll && paths === 3 && NODE[b[0]].cap, `${a.join(',')} | with 6 ordnance: ${b.join(',')}`];
});
check('takeMutation accepts a fusion id', () => {
  const p = setup(1); own(p, { rail: 1, tesla: 1 });
  return [takeMutation(p, 'ionLance') && p.mut.ionLance === 1 && p.s.ionLance === true, ''];
});

console.log(`\ncontent: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);
