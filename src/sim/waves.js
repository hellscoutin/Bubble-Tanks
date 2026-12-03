// Wave composition (a budget spent on the unlocked enemy pool), the spawn queue and wave transitions.
import { G } from './state.js';
import { UNLOCK, ENEMY } from './enemies/registry.js';
import { spawnEnemy } from './enemies/update.js';
import { sectorOf } from './scale.js';
import { heal } from './combat.js';
import { isUp, MP_SPAWN_R, returnFallen, refreshCoop } from './players.js';
import { setBanner, sound } from './fx.js';
import { emit } from '../core/events.js';
import { rnd, rand, randi, shuffle } from '../core/rng.js';
import { MODIFIERS, MOD_BY_ID, modRecord } from '../data/modifiers.js';
import { TAU } from '../core/math.js';
import { view } from '../core/view.js';

// Sector guardians rotate by sector; mini-bosses take the third wave of each sector, also rotating.
export const SECTOR_BOSSES = ['guardian', 'hydra', 'lighthouse', 'maelstrom'];
export const MINI_BOSSES = [{ type: 'broodMother', n: 1 }, { type: 'twinLancer', n: 2 }, { type: 'bruiserKing', n: 1 }];
export function sectorBoss(sector) { return SECTOR_BOSSES[(sector - 1) % SECTOR_BOSSES.length]; }

// Within each sector: build-up, steady, mini-boss, peak, guardian. budget scales the wave's size, interval
// the time between spawns (the mini-boss and guardian waves keep their own budget cuts).
export const SECTOR_CURVE = [
  { name: 'build-up', budget: 0.85, interval: 1.15 },
  { name: 'steady', budget: 1, interval: 1 },
  { name: 'mini-boss', budget: 1, interval: 1 },
  { name: 'peak', budget: 1.15, interval: 0.85 },
  { name: 'guardian', budget: 1, interval: 1 }
];
function pickForm(w) {
  if (w < 3) return 'stream';
  const r = rnd();
  return r < 0.3 ? 'encircle' : r < 0.6 ? 'pincer' : 'stream';
}
// Adaptive pacing, kept subtle (0.85..1.15): a player finishing waves healthy and fast gets slightly bigger,
// quicker waves; one finishing them hurt gets slightly smaller, slower ones.
// With several players it reads the team's average integrity (anyone down counts as empty).
export function directorUpdate(clearT) {
  const ps = G.players, expected = 6 + G.waveTotal * 1.2;
  let hpF = 0;
  for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (isUp(p)) hpF += p.hp / p.s.maxHp; }
  hpF /= ps.length;
  let target = 1;
  if (hpF < 0.4) target = 0.88;
  else if (hpF > 0.8 && clearT < expected * 0.8) target = 1.12;
  else if (hpF > 0.6) target = 1.03;
  G.dirK = Math.max(0.85, Math.min(1.15, G.dirK + (target - G.dirK) * 0.5));
}

// Three sector modifiers to choose from (seeded, so a daily run offers everyone the same ones).
export function offerSectorMods() { return shuffle(MODIFIERS.slice()).slice(0, 3); }
export function chooseSectorMod(id) {
  if (G.waveState !== 'modwait' || !MOD_BY_ID[id]) return false;
  G.mod = modRecord(id); G.modId = id; G.modSector = sectorOf(G.wave + 1); G.modOffer = null;
  emit('modChosen', id);
  startWave(G.wave + 1);
  return true;
}

export function startWave(w) {
  refreshCoop();                // co-op: size the wave for whoever is in play now
  G.wave = w;
  G.sector = sectorOf(w);
  G.queue = [];
  for (let i = 0; i < G.pickups.length; i++) G.pickups[i].vac = false; // the clear-up pull ends with the break
  const isBoss = (w % 5 === 0), mini = w % 5 === 3 ? MINI_BOSSES[(G.sector - 1) % MINI_BOSSES.length] : null;
  const pos = (w - 1) % 5, curve = SECTOR_CURVE[pos];
  let budget = (4 + w * 3.4 + G.sector * 1.5) * curve.budget * G.dirK * G.diff.budget * G.coop.budget;
  if (isBoss) budget *= 0.55;
  else if (mini) budget *= 0.7;
  G.spawnMul = curve.interval / G.dirK;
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
      const base = Math.min(Math.floor(budget), randi(3, 5)), n = Math.round(base * G.mod.swarm);
      G.queue.push({ type: 'swarmer', n, form: pickForm(w) }); budget -= base; total += n;
    } else if (w >= 6 && budget >= cost * 3 && rnd() < 0.2) {
      // a squad of three arriving together from both sides or all around
      G.queue.push({ type: pick.type, n: 3, form: rnd() < 0.5 ? 'pincer' : 'encircle' }); budget -= cost * 3; total += 3;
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

// Spawns arrive just outside the view, in a small fan, from a random direction. In co-op they arrive a fixed
// distance from each player in turn, so nobody's screen size shapes the run.
// Formations: a stream arrives as a tight fan from one direction, a pincer splits between two opposite sides,
// an encirclement spreads evenly around the player.
export function formationAngles(item, a) {
  const out = [], n = item.n;
  for (let i = 0; i < n; i++) {
    if (item.form === 'encircle') out.push(a + i * TAU / n);
    else if (item.form === 'pincer') { const side = i % 2, k = Math.floor(i / 2), m = Math.ceil((n - side) / 2); out.push(a + side * Math.PI + (k - (m - 1) / 2) * 0.12); }
    else out.push(a + (i - (n - 1) / 2) * (item.boss ? 0.4 : 0.1));
  }
  return out;
}
function spawnFromQueue() {
  const item = G.queue.shift();
  if (!item) return;
  const ps = G.players;
  let p = ps[0], viewR;
  if (ps.length === 1) viewR = Math.hypot(view.W, view.H) / 2 / view.VS + 70;
  else {
    const up = ps.filter(isUp);
    if (up.length) p = up[G.spawnSeq++ % up.length];
    viewR = MP_SPAWN_R;
  }
  const angles = formationAngles(item, rand(0, TAU));
  const eliteChance = (G.wave >= 4 ? Math.min(0.22, 0.03 * (G.wave - 3)) : 0) * G.mod.elite;
  for (let i = 0; i < item.n; i++) {
    const aa = angles[i], dd = viewR + rand(0, 60) + (item.boss ? 60 : 0);
    const elite = !item.boss && item.type !== 'swarmer' && rnd() < eliteChance;
    spawnEnemy(item.type, p.x + Math.cos(aa) * dd, p.y + Math.sin(aa) * dd, elite);
  }
}

export function updateWave(dt) {
  if (G.dead) return;
  if (G.waveState === 'inter') {
    G.interT -= dt;
    if (G.interT <= 0) {
      const next = G.wave + 1, sec = sectorOf(next);
      // a new sector opens with a choice of modifiers; the waves wait until one is picked
      if (G.modsOn && (next - 1) % 5 === 0 && G.modSector !== sec) {
        G.waveState = 'modwait'; G.modOffer = offerSectorMods();
        emit('modDue', G.modOffer);
        return;
      }
      startWave(next);
    }
    return;
  }
  if (G.waveState === 'modwait') return;
  if (G.queue.length) {
    G.spawnT -= dt;
    const cap = Math.min(90, 26 + G.wave * 3);
    if (G.spawnT <= 0 && G.enemies.length < cap) {
      spawnFromQueue();
      // sector curve and director set the pace; a badly hurt player gets a little breathing room
      let hurt = 1;
      for (const q of G.players) if (isUp(q) && q.hp < q.s.maxHp * 0.25) hurt = 1.25;
      G.spawnT = Math.max(0.28, 1.25 - G.wave * 0.055) * rand(0.8, 1.2) * G.spawnMul * hurt * G.diff.spawn;
    }
    if (G.enemies.length === 0 && G.spawnT > 0.5) G.spawnT = 0.5; // never leave the arena empty for long
  } else if (G.enemies.length === 0) {
    G.waveState = 'inter';
    G.interT = G.wave % 5 === 0 ? 4 : 2.6;   // a longer breather after a guardian
    directorUpdate(G.time - G.waveStart);
    const bonus = Math.round(50 * G.wave * G.diff.score), info = { sub: '+' + bonus + ' score · hull patched' };
    G.score += bonus;
    returnFallen();             // co-op: anyone down or out comes back
    for (const p of G.players) {
      const s = p.s;
      heal(s.maxHp * (0.12 + s.waveHeal), p);
      const hs = p.active.onWaveClear;
      for (let i = 0; i < hs.length; i++) hs[i].onWaveClear(p, info);
    }
    setBanner('WAVE ' + G.wave + ' CLEARED', info.sub);
    emit('waveCleared', G.wave, G.time - G.waveStart);
    for (let i = 0; i < G.pickups.length; i++) G.pickups[i].vac = 1e-3; // pull in leftovers (repair orbs only if hurt)
  }
}
