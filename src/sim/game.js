// Run setup and the fixed simulation step. Importing this module registers every enemy type and effect.
import './enemies/swarm.js';
import './enemies/shooter.js';
import './enemies/splitter.js';
import './enemies/dasher.js';
import './enemies/bruiser.js';
import './enemies/puffer.js';
import './enemies/lancer.js';
import './enemies/warden.js';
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
import { input } from '../core/input.js';
import { cam, screenToWorldX, screenToWorldY } from '../core/view.js';
import { chassisById } from '../data/chassis.js';

function notDead(o) { return !o.dead; }
function alive(o) { return o.life > 0; }

// Start a run. `seed` makes it reproducible; omitted, a fresh one is drawn.
export function newGame(chassisId, seed) {
  const ch = chassisById(chassisId);
  if (G) recycle(G);
  resetIds();
  const s = seed === undefined ? newSeed() : seed >>> 0;
  seedRng(s);
  setGame({
    seed: s, time: 0, wave: 0, sector: 1, waveState: 'inter', interT: 1.2, queue: [], spawnT: 0, waveTotal: 1, waveStart: 0,
    enemies: [], bullets: [], ebullets: [], pickups: [], parts: [], texts: [], allies: [], hazards: [], lure: null,
    ehazards: [], shards: [], bosses: [], bossTitle: '', bossMax: 0, bossPhase: 0, bossGuardian: false,
    score: 0, kills: 0, shake: 0, shx: 0, shy: 0, flash: 0, banner: null,
    hitStop: 0, hitStopCd: 0, hitStopLast: 0, slowT: 0,
    dead: false, deadT: 0, overSent: false, player: null, build: null,
    pendingMut: ch.mut ? 1 : 0, menuT: ch.mut ? 0.9 : 0, upWanted: false
  });
  G.player = newPlayer(ch);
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

  if (!G.dead) updatePlayer(dt);
  updateWave(dt);
  updateAllies(dt);
  updateEnemies(dt);   // rebuilds the grid after moving, for everything below
  updateBossPhase();
  updateEHazards(dt);
  updateHazards(dt);
  updateBullets(dt);
  updateEBullets(dt);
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
  if (G.lure && G.lure.dead) G.lure = null;

  // camera: follow the player, leaning a little toward the mouse
  const p = G.player, look = input.last === 'mouse' ? 0.1 : 0;
  const tx = p.x + (screenToWorldX(input.mouseX) - p.x) * look, ty = p.y + (screenToWorldY(input.mouseY) - p.y) * look;
  cam.x = lerp(cam.x, tx, Math.min(1, 6 * dt)); cam.y = lerp(cam.y, ty, Math.min(1, 6 * dt));
  G.shake = Math.max(0, G.shake - (18 * G.shake + 6) * dt * 0.35);
  // the offset is rolled here, not in render, so a paused frame holds still
  if (G.shake > 0.1) { G.shx = crand(-1, 1) * G.shake; G.shy = crand(-1, 1) * G.shake; } else G.shx = G.shy = 0;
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
