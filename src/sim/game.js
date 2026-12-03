// Run setup and the fixed simulation step. Importing this module registers every enemy type and effect.
import './enemies/swarm.js';
import './enemies/shooter.js';
import './enemies/splitter.js';
import './enemies/dasher.js';
import './enemies/bruiser.js';
import './enemies/puffer.js';
import './enemies/lancer.js';
import './enemies/warden.js';
import './enemies/lobber.js';
import './enemies/tetherer.js';
import './enemies/mender.js';
import './enemies/hoarder.js';
import './enemies/minibosses.js';
import './enemies/guardian.js';
import './enemies/sector-bosses.js';
import './effects/index.js';
import { G, setGame, resetIds, rebuildGrid, resetBufs, shotPool, ebPool, partPool, textPool } from './state.js';
import { newPlayer, buildInfo } from './progression.js';
import { updatePlayer } from './player.js';
import { updateWave } from './waves.js';
import { updateAllies } from './allies.js';
import { updateEnemies } from './enemies/update.js';
import { updateHazards } from './hazards.js';
import { updateBullets, updateEBullets } from './projectiles.js';
import { updatePickups } from './pickups.js';
import { updateParts, setBanner } from './fx.js';
import { updateEHazards } from './ehazards.js';
import { updateBossPhase } from './bosses.js';
import { compact } from '../core/pool.js';
import { seedRng, newSeed } from '../core/rng.js';
import { emit } from '../core/events.js';
import { lerp, crand } from '../core/math.js';
import { input, opt, newInput, newOpt } from '../core/input.js';
import { updateOD } from './overdrive.js';
import { cam, screenToWorldX, screenToWorldY } from '../core/view.js';
import { chassisById } from '../data/chassis.js';
import { modRecord } from '../data/modifiers.js';
import { STANDARD } from '../data/difficulty.js';
import { MAX_PLAYERS, coopScale, startPos, isUp, updateDowned, teamXpNext, leash, COLORS, updateGhosts } from './players.js';

function notDead(o) { return !o.dead; }
function alive(o) { return o.life > 0; }

// Start a run. `chassisId` is one chassis id, or an array of up to four for a co-op run (one per player).
// `seed` makes it reproducible; omitted, a fresh one is drawn. opts.diff: the difficulty record
// (data/difficulty.js), fixed for the run; Standard if omitted. opts.local: a local co-op run on one screen
// (every player gets their own input record, written by ui/coop.js, and a leash keeps them on screen together).
export function newGame(chassisId, seed, opts) {
  const ids = (Array.isArray(chassisId) ? chassisId : [chassisId]).slice(0, MAX_PLAYERS);
  const chs = ids.map(chassisById), ch = chs[0], n = chs.length;
  if (G) recycle(G);
  resetIds();
  const s = seed === undefined ? newSeed() : seed >>> 0;
  seedRng(s);
  setGame({
    seed: s, time: 0, wave: 0, sector: 1, waveState: 'inter', interT: 1.2, queue: [], spawnT: 0, waveTotal: 1, waveStart: 0,
    enemies: [], bullets: [], ebullets: [], pickups: [], parts: [], texts: [], allies: [], hazards: [],
    mod: modRecord(null), modId: '', modSector: 0, modOffer: null, modsOn: true, daily: '', diff: (opts && opts.diff) || STANDARD,
    warp: 1, warpT: 0, tokens: 0, slotSeq: 0, dirK: 1, spawnMul: 1, trauma: 0, kickX: 0, kickY: 0, hurtArcs: [],
    ehazards: [], shards: [], bosses: [], bossTitle: '', bossMax: 0, bossPhase: 0, bossGuardian: false,
    score: 0, kills: 0, shake: 0, shx: 0, shy: 0, flash: 0, banner: null,
    hitStop: 0, hitStopCd: 0, hitStopLast: 0, slowT: 0,
    dead: false, deadT: 0, overSent: false, players: [], team: null, coop: coopScale(n), spawnSeq: 0, build: null,
    shareScreen: !!(opts && opts.local) && n > 1, online: !!(opts && opts.online), nid: 0,
    menuT: chs.some(c => c.mut) ? 0.9 : 0, upWanted: false
  });
  // G.player: the local player (player 0), for the UI and anything not yet written for several players
  Object.defineProperty(G, 'player', { get() { return this.players[0]; }, enumerable: false });
  for (let i = 0; i < n; i++) {
    const p = newPlayer(chs[i], i), at = startPos(i, n);
    p.x = p.px = at.x; p.y = p.py = at.y;
    const own = i > 0 || (opts && opts.local);
    p.input = own ? newInput() : input;
    p.opt = own ? newOpt() : opt;
    p.color = COLORS[i];
    G.players.push(p);
  }
  // XP is one pool for the team; alone, player 0's own fields are the pool
  G.team = n === 1 ? G.players[0] : { xp: 0, level: 1, xpNext: teamXpNext(1) };
  if (n > 1) for (const p of G.players) p.xpNext = G.team.xpNext;
  G.build = buildInfo(G.player);
  cam.x = cam.px = 0; cam.y = cam.py = 0;
  setBanner('SECTOR 1', ch.name + ' chassis online');
  rebuildGrid();
  return G;
}
// Return the previous run's pooled objects so a restart doesn't allocate fresh ones.
function recycle(g) {
  for (const b of g.bullets) shotPool.put(b);
  for (const b of g.ebullets) ebPool.put(b);
  for (const q of g.parts) partPool.put(q);
  for (const t of g.texts) textPool.put(t);
}

// One fixed simulation step.
export function step(dt) {
  resetBufs();
  G.time += dt;
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) { es[i].px = es[i].x; es[i].py = es[i].y; }
  cam.px = cam.x; cam.py = cam.y;
  rebuildGrid();

  const ps = G.players;
  if (!G.dead) for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (isUp(p)) { updateOD(dt, p); updatePlayer(dt, p); } }
  if (ps.length > 1 && !G.dead) { updateDowned(dt); updateGhosts(dt); }
  if (G.shareScreen && !G.dead) leash(dt);
  updateWave(dt);
  updateAllies(dt);
  // Time Slow (Overdrive) and Ashen Rebirth run the enemy side of the world slower
  if (G.warpT > 0) G.warpT -= dt;
  G.warp = G.warpT > 0 ? 0.35 : 1;
  const ew = dt * G.warp;
  updateEnemies(ew);   // rebuilds the grid after moving, for everything below
  updateBossPhase();
  updateEHazards(ew);
  updateHazards(dt);
  updateBullets(dt);
  updateEBullets(ew);
  updatePickups(dt);
  updateParts(dt);

  compact(G.enemies, notDead);
  compact(G.bullets, notDead, shotPool);
  compact(G.ebullets, notDead, ebPool);
  compact(G.pickups, notDead);
  compact(G.allies, notDead);
  compact(G.hazards, notDead);
  compact(G.ehazards, notDead);
  compact(G.bosses, notDead);
  compact(G.parts, alive, partPool);
  compact(G.texts, alive, textPool);
  for (let i = 0; i < ps.length; i++) if (ps[i].lure && ps[i].lure.dead) ps[i].lure = null;

  // camera: follow the player, leaning a little toward the mouse (online too: each screen is its own); local
  // co-op shares one screen, so there it frames the players' middle
  let tx, ty;
  if (ps.length === 1 || !G.shareScreen) {
    const p = ps[0], look = input.last === 'mouse' ? 0.1 : 0;
    tx = p.x + (screenToWorldX(input.mouseX) - p.x) * look; ty = p.y + (screenToWorldY(input.mouseY) - p.y) * look;
  } else {
    let n = 0; tx = 0; ty = 0;
    for (const p of ps) if (isUp(p)) { tx += p.x; ty += p.y; n++; }
    if (n) { tx /= n; ty /= n; } else { tx = cam.x; ty = cam.y; }
  }
  cam.x = lerp(cam.x, tx, Math.min(1, 6 * dt)); cam.y = lerp(cam.y, ty, Math.min(1, 6 * dt));
  // trauma-based shake: offset grows with trauma squared, follows smooth noise, and adds a sprung directional
  // kick; scaled by the player's shake setting. Rolled here, not in render, so a paused frame holds still.
  G.trauma = Math.max(0, G.trauma - 1.4 * dt);
  const amp = 22 * opt.shakeK * G.trauma * G.trauma, t = G.time;
  G.kickX *= Math.max(0, 1 - 14 * dt); G.kickY *= Math.max(0, 1 - 14 * dt);
  G.shx = amp * (Math.sin(t * 37.1) + Math.sin(t * 23.7 + 1.3)) * 0.5 + G.kickX * opt.shakeK;
  G.shy = amp * (Math.sin(t * 31.3 + 2.1) + Math.sin(t * 19.9 + 0.4)) * 0.5 + G.kickY * opt.shakeK;
  G.shake = G.trauma * 18;   // kept for code that reads the old scale
  for (let i = G.hurtArcs.length - 1; i >= 0; i--) { G.hurtArcs[i].t -= dt; if (G.hurtArcs[i].t <= 0) G.hurtArcs.splice(i, 1); }
  G.flash = Math.max(0, G.flash - dt);
  if (G.banner) { G.banner.t += dt; if (G.banner.t > G.banner.dur) G.banner = null; }

  if (G.dead) {
    G.deadT -= dt;
    if (G.deadT <= 0 && !G.overSent) { G.overSent = true; emit('gameOver'); }
  } else if (G.menuT > 0) {
    G.menuT -= dt;
    if (G.menuT <= 0) emit('menuDue');   // the UI opens a pending mutation or the level-up upgrades
  }
}
