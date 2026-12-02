// Wave composition (a budget spent on the unlocked enemy pool), the spawn queue and wave transitions.
import { G } from './state.js';
import { UNLOCK, ENEMY } from './enemies/registry.js';
import { spawnEnemy } from './enemies/update.js';
import { sectorOf } from './scale.js';
import { heal } from './combat.js';
import { active } from './hooks.js';
import { setBanner, sound } from './fx.js';
import { emit } from '../core/events.js';
import { rnd, rand, randi } from '../core/rng.js';
import { TAU } from '../core/math.js';
import { view } from '../core/view.js';

// Sector guardians rotate by sector; mini-bosses take the third wave of each sector, also rotating.
export const SECTOR_BOSSES = ['guardian', 'hydra', 'lighthouse', 'maelstrom'];
export const MINI_BOSSES = [{ type: 'broodMother', n: 1 }, { type: 'twinLancer', n: 2 }, { type: 'bruiserKing', n: 1 }];
export function sectorBoss(sector) { return SECTOR_BOSSES[(sector - 1) % SECTOR_BOSSES.length]; }

export function startWave(w) {
  G.wave = w;
  G.sector = sectorOf(w);
  G.queue = [];
  for (let i = 0; i < G.pickups.length; i++) G.pickups[i].vac = false; // the clear-up pull ends with the break
  const isBoss = (w % 5 === 0), mini = w % 5 === 3 ? MINI_BOSSES[(G.sector - 1) % MINI_BOSSES.length] : null;
  let budget = 4 + w * 3.4 + G.sector * 1.5;
  if (isBoss) budget *= 0.55;
  else if (mini) budget *= 0.7;
  const pool = [];
  let tw = 0;
  for (const u of UNLOCK) if (u.wave <= w) { pool.push(u); tw += u.w; }
  let total = 0, guard = 0;
  while (budget >= 1 && guard++ < 400) {
    let roll = rnd() * tw, pick = pool[0];
    for (let i = 0; i < pool.length; i++) { roll -= pool[i].w; if (roll <= 0) { pick = pool[i]; break; } }
    let cost = ENEMY[pick.type].cost;
    if (cost > budget) { pick = pool[0]; cost = 1; }
    if (pick.type === 'swarmer') {
      const n = Math.min(Math.floor(budget), randi(3, 5));
      G.queue.push({ type: 'swarmer', n }); budget -= n; total += n;
    } else {
      G.queue.push({ type: pick.type, n: 1 }); budget -= cost; total += 1;
    }
  }
  const bossType = isBoss ? sectorBoss(G.sector) : mini ? mini.type : null;
  if (bossType) {
    const n = isBoss ? 1 : mini.n;
    G.queue.splice(Math.min(1, G.queue.length), 0, { type: bossType, n, boss: true });
    total += n;
  }
  G.waveTotal = Math.max(1, total);
  G.waveState = 'spawn';
  G.spawnT = 0.6;
  G.waveStart = G.time;
  emit('waveStart', w, isBoss);
  if (isBoss) { setBanner('WARNING', ENEMY[bossType].title + ' approaching · sector ' + G.sector + ' guardian'); sound('warn'); }
  else if (mini) { setBanner('WAVE ' + w, ENEMY[bossType].title + ' incoming'); sound('warn'); }
  else if ((w - 1) % 5 === 0 && w > 1) { setBanner('SECTOR ' + G.sector, 'Wave ' + w + ' — the water grows hostile'); sound('wave'); }
  else { setBanner('WAVE ' + w, ''); sound('wave'); }
}

// Spawns arrive just outside the view, in a small fan, from a random direction.
function spawnFromQueue() {
  const item = G.queue.shift();
  if (!item) return;
  const p = G.player;
  const viewR = Math.hypot(view.W, view.H) / 2 / view.VS + 70;
  const a = rand(0, TAU);
  const eliteChance = G.wave >= 4 ? Math.min(0.22, 0.03 * (G.wave - 3)) : 0;
  for (let i = 0; i < item.n; i++) {
    const aa = a + (i - (item.n - 1) / 2) * (item.boss ? 0.4 : 0.1), dd = viewR + rand(0, 60) + (item.boss ? 60 : 0);
    const elite = !item.boss && item.type !== 'swarmer' && rnd() < eliteChance;
    spawnEnemy(item.type, p.x + Math.cos(aa) * dd, p.y + Math.sin(aa) * dd, elite);
  }
}

export function updateWave(dt) {
  if (G.dead) return;
  if (G.waveState === 'inter') {
    G.interT -= dt;
    if (G.interT <= 0) startWave(G.wave + 1);
    return;
  }
  if (G.queue.length) {
    G.spawnT -= dt;
    const cap = Math.min(90, 26 + G.wave * 3);
    if (G.spawnT <= 0 && G.enemies.length < cap) {
      spawnFromQueue();
      G.spawnT = Math.max(0.28, 1.25 - G.wave * 0.055) * rand(0.8, 1.2);
    }
    if (G.enemies.length === 0 && G.spawnT > 0.5) G.spawnT = 0.5; // never leave the arena empty for long
  } else if (G.enemies.length === 0) {
    G.waveState = 'inter';
    G.interT = 2.6;
    const p = G.player, s = p.s, info = { sub: '+' + (50 * G.wave) + ' score · hull patched' };
    G.score += 50 * G.wave;
    heal(s.maxHp * (0.12 + s.waveHeal));
    const hs = active.onWaveClear;
    for (let i = 0; i < hs.length; i++) hs[i].onWaveClear(info);
    setBanner('WAVE ' + G.wave + ' CLEARED', info.sub);
    emit('waveCleared', G.wave, G.time - G.waveStart);
    for (let i = 0; i < G.pickups.length; i++) G.pickups[i].vac = 1e-3; // pull in leftovers (repair orbs only if hurt)
  }
}
