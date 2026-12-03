// Damage, death, loot and the shared spawn helpers for shots, enemy shots and hazards. Every source of damage
// to enemies goes through playerHit() so crits, statuses and mutations apply uniformly, with the player who
// owns the source (their damage bonus, effects, kill credit and Overdrive charge); every source of damage to a
// player goes through hurtPlayer(). The player arguments are optional and mean player 0 when left out.
import { G, grid, GRID_PAD, pushBuf, popBuf, shotPool, ebPool } from './state.js';
import { isUp, owner, downPlayer, teamXpNext } from './players.js';
import { ENEMY } from './enemies/registry.js';
import { spawnEnemy } from './enemies/update.js';
import { affixDeath } from './affixes.js';
import { bossKilled } from './bosses.js';
import { guardK, odActive, chargeOD } from './overdrive.js';
import { rnd, rand } from '../core/rng.js';
import { TAU, clamp } from '../core/math.js';
import { emit } from '../core/events.js';
import { burst, ring, addBolt, addText, shake, sound } from './fx.js';
import { MERCY, PICKUP_FOLD, SHOT_CAP_PRIMARY, SHOT_CAP_SECONDARY, EBULLET_CAP, HAZARD_CAP } from '../data/constants.js';

export function heal(v, p) { p = p || G.players[0]; if (!isUp(p)) return; p.hp = Math.min(p.s.maxHp, p.hp + v); }

/* ---------- queries ---------- */
export function nearestEnemy(x, y, maxD, exclude) {
  const c = grid.query(x, y, maxD, pushBuf(), GRID_PAD);
  let best = null, bd = maxD * maxD;
  for (let i = 0; i < c.length; i++) {
    const e = c[i];
    if (e.dead) continue;
    if (exclude && exclude.indexOf(e.id) >= 0) continue;
    const dx = e.x - x, dy = e.y - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = e; }
  }
  popBuf();
  return best;
}
export function enemiesNear(x, y, maxD) {
  const c = grid.query(x, y, maxD, pushBuf(), GRID_PAD), out = [], m2 = maxD * maxD;
  for (let i = 0; i < c.length; i++) {
    const e = c[i];
    if (e.dead) continue;
    const dx = e.x - x, dy = e.y - y;
    if (dx * dx + dy * dy < m2) out.push(e);
  }
  popBuf();
  return out;
}

/* ---------- damage to enemies ---------- */
// Shields (Shielded affix, Warden) soak damage before HP. Returns the damage left over.
function absorb(e, dmg) {
  if (e.shield <= 0) return dmg;
  const a = Math.min(e.shield, dmg);
  e.shield -= a;
  if (e.shield <= 0) { e.shield = 0; emit('enemyShieldBreak', e); }
  return dmg - a;
}
export function damageEnemy(e, dmg, kx, ky, crit, p) {
  if (e.dead) return;
  e.lastHit = G.time;
  if (p) e.lastBy = p.i;
  const left = absorb(e, dmg);
  e.hp -= left;
  e.flash = 0.09;
  const km = e.frozT > 0 ? 0.3 : 1;
  e.vx += kx / e.mass * km; e.vy += ky / e.mass * km;
  // squash along the knockback (cosmetic): bigger shoves and lighter bubbles squash more
  const kl = Math.hypot(kx, ky);
  e.sqK = Math.max(e.sqK, Math.min(0.32, 0.1 + kl / e.mass / 900));
  if (kl > 1) e.sqA = Math.atan2(ky, kx);
  e.sqT0 = G.time;
  emit('enemyHit', e, dmg, crit, left < dmg);
  if (e.hp <= 0) killEnemy(e, p); else sound('hit', 0, e.x);
}
export function dotEnemy(e, amt, p) {
  if (e.dead) return;
  e.lastHit = G.time;
  if (p) e.lastBy = p.i;
  amt = absorb(e, amt);
  e.hp -= amt; e.dotAcc += amt;
  if (e.dotAcc >= 4 || (e.hp <= 0 && e.dotAcc >= 1)) { addText(e.x, e.y - e.r - 4, String(Math.round(e.dotAcc)), '#b6ff8a', 11); e.dotAcc = 0; }
  if (e.hp <= 0) killEnemy(e, p);
}
// src: main | seek | ally (these proc on-hit statuses), arc | aoe | orbit | ram | misc, or dot
// p: the player the hit belongs to
export function playerHit(e, dmg, kx, ky, src, p) {
  if (e.dead) return;
  p = p || G.players[0];
  const s = p.s;
  dmg *= p.dynD * G.mod.dealt;
  const mods = p.active.onHitMod;
  for (let i = 0; i < mods.length; i++) dmg = mods[i].onHitMod(p, e, dmg, src);
  if (src === 'dot') { dotEnemy(e, dmg, p); return; }
  let crit = false;
  if (rnd() < s.critChance) { dmg *= s.critMult; crit = true; }
  damageEnemy(e, dmg, kx, ky, crit, p);
  const proc = src === 'main' || src === 'seek' || src === 'ally';
  const hs = p.active.onHit;
  for (let i = 0; i < hs.length; i++) hs[i].onHit(p, e, dmg, src, proc);
}

/* ---------- death and loot ---------- */
// p: who popped it (omitted: whoever hit it last). The score and the XP orbs are the team's; the pop's
// on-kill effects, Bounty Hunter, Lucky Find and Overdrive charge are the popper's.
export function killEnemy(e, p) {
  if (e.dead) return;
  e.dead = true;
  p = p || owner(e.lastBy);
  const s = p.s;
  G.kills++;
  G.score += Math.round(e.xp * 10 * G.mod.score * G.diff.score);
  emit('enemyKilled', e);
  const xp = e.xp * (e.elite ? 1 + 0.5 * p.up.bounty : 1);
  const orbs = clamp(Math.ceil(xp / 3), 1, 6);
  for (let i = 0; i < orbs; i++) {
    const a = rand(0, TAU);
    dropPickup('xp', e.x, e.y, xp / orbs, Math.cos(a) * rand(30, 120), Math.sin(a) * rand(30, 120));
  }
  if (e.type !== 'mite' && ((e.elite && G.mod.eliteHeal) || rnd() < (e.elite ? 0.4 : 0.05 + 0.04 * s.lucky))) dropPickup('heal', e.x, e.y, 14, rand(-40, 40), rand(-40, 40));
  if (s.lucky && (e.guardian || rnd() < s.lucky * 0.01 * (e.elite ? 5 : 1))) dropPickup('prism', e.x, e.y, 0, rand(-60, 60), rand(-60, 60));
  chargeOD(e, p);
  const ks = p.active.onKill;
  for (let i = 0; i < ks.length; i++) ks[i].onKill(p, e);
  const ps = G.players;
  if (ps.length > 1) {
    for (let j = 0; j < ps.length; j++) {
      const q = ps[j];
      if (q === p) continue;
      const as = q.active.onAnyKill;
      for (let i = 0; i < as.length; i++) as[i].onAnyKill(q, e);
    }
  }
  const T = ENEMY[e.type];
  if (T.onDeath) T.onDeath(e);
  if (e.affixes !== null) affixDeath(e, spawnEnemy);
  if (e.boss) bossKilled(e);
}
export function dropPickup(kind, x, y, val, vx, vy) {
  if (kind === 'xp' && G.pickups.length > PICKUP_FOLD) { // fold surplus into an existing orb instead of growing forever
    for (let i = 0; i < G.pickups.length; i++) if (G.pickups[i].kind === 'xp') { G.pickups[i].val += val; return; }
  }
  // repair orbs are ignored at full integrity, so they and prisms expire instead of piling up across waves
  const life = kind === 'heal' ? 18 : kind === 'prism' ? 25 : Infinity;
  G.pickups.push({ kind, x, y, px: x, py: y, vx, vy, val, t: rand(0, TAU), life, vac: false, dead: false, nid: G.nid = (G.nid + 1) & 0xffff });
}

/* ---------- area damage ---------- */
export function explode(x, y, r, dmg, color, skipId, p) {
  ring(x, y, r, color || '#ffb347', 0.28);
  burst(x, y, color || '#ffd28a', 6, 170, 2.6);
  sound('boom', 0, x);
  const c = grid.query(x, y, r, pushBuf(), GRID_PAD);
  for (let i = 0; i < c.length; i++) {
    const e = c[i];
    if (e.dead || e.id === skipId) continue;
    const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy);
    if (d < r + e.r) { const k = 90 / (d || 1); playerHit(e, dmg, dx * k, dy * k, 'aoe', p); }
  }
  popBuf();
}
export function pulse(x, y, r, dmg, color, p) {
  ring(x, y, r, color, 0.4); ring(x, y, r * 0.7, '#ffffff', 0.3);
  shake(5);
  sound('nova');
  const c = grid.query(x, y, r, pushBuf(), GRID_PAD);
  for (let i = 0; i < c.length; i++) {
    const e = c[i];
    if (e.dead) continue;
    const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy) || 1;
    if (d < r + e.r) playerHit(e, dmg, dx / d * 320, dy / d * 320, 'aoe', p);
  }
  popBuf();
  const bs = G.ebullets;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (!b.dead && !b.heavy && Math.hypot(b.x - x, b.y - y) < r) { b.dead = true; burst(b.x, b.y, '#ffb0a0', 3, 80, 2); }
  }
}
export function chainArc(from, dmg, n, p) {
  const hit = [from.id];
  let cx = from.x, cy = from.y;
  for (let k = 0; k < n; k++) {
    const t = nearestEnemy(cx, cy, 190, hit);
    if (!t) break;
    hit.push(t.id);
    addBolt(cx, cy, t.x, t.y, '#fff06a', 0.18);
    const tx = t.x, ty = t.y;
    playerHit(t, dmg, 0, 0, 'arc', p);
    cx = tx; cy = ty;
  }
  if (hit.length > 1) sound('zap');
}

/* ---------- damage to a player ---------- */
// (sx, sy): where the hit came from, for the damage-direction arc and the squash (optional). Alone, a player
// at 0 HP ends the run; in co-op they go down (sim/players.js) and the run ends when nobody is up.
export function hurtPlayer(dmg, sx, sy, p) {
  p = p || G.players[0];
  const s = p.s;
  if (G.dead || !isUp(p) || p.invuln > 0 || p.mercy > 0) return false;
  dmg *= s.dmgTaken * guardK(p) * G.mod.taken * G.diff.enemyDmg;
  p.shieldDelay = 3.2;
  p.mercy = MERCY; // brief grace so a pack touching at once lands one hit, not fifteen
  const taken = dmg;
  let absorbed = 0;
  if (p.shield > 0) { absorbed = Math.min(p.shield, dmg); p.shield -= absorbed; dmg -= absorbed; }
  if (dmg > 0) { p.hp -= dmg; p.hurtFlash = 0.3; }
  p.sqK = 0.28; p.sqT0 = G.time; if (sx !== undefined) p.sqA = Math.atan2(p.y - sy, p.x - sx);
  G.lastHurt = p;                       // who, for listeners (the bus carries five arguments)
  emit('playerHurt', taken, dmg, absorbed, sx, sy);
  const hs = p.active.onHurt;
  for (let i = 0; i < hs.length; i++) hs[i].onHurt(p, dmg, absorbed);
  if (p.hp <= 0) {
    const ls = p.active.onLethal;
    for (let i = 0; i < ls.length; i++) if (ls[i].onLethal(p)) return true;
    if (G.players.length > 1) { downPlayer(p); return true; }
    p.hp = 0; G.dead = true; G.deadT = 1.15;
    emit('playerDied');
  }
  return true;
}
// XP goes into the team's pool (G.team; alone, that is player 0's own xp / level / xpNext), scaled by the
// collecting player's XP stat. Each level gives every player an upgrade point (and every fifth, a mutation).
export function gainXp(v, raw, p) {
  p = p || G.players[0];
  const T = G.team, ps = G.players;
  let leveled = false;
  T.xp += raw ? v : v * p.s.xpMult * G.mod.xp * G.diff.xp * (odActive(p, 'salv') ? 2 : 1);
  while (T.xp >= T.xpNext) {
    T.xp -= T.xpNext; T.level++;
    for (let i = 0; i < ps.length; i++) ps[i].points++;
    T.xpNext = ps.length === 1 ? 8 + T.level * 5 : teamXpNext(T.level);
    leveled = true;
    if (T.level % 5 === 0) for (let i = 0; i < ps.length; i++) ps[i].pendingMut++;
  }
  if (ps.length > 1) for (let i = 0; i < ps.length; i++) { const q = ps[i]; q.xp = T.xp; q.level = T.level; q.xpNext = T.xpNext; }
  if (leveled) {
    emit('levelUp');
    for (let i = 0; i < ps.length; i++) heal(8, ps[i]);
    G.upWanted = true;
    G.menuT = Math.max(G.menuT, 0.35); // open menus shortly after, from the main loop
  }
}

/* ---------- spawning shots and hazards ---------- */
export function spawnShot(kind, x, y, a, speed, r, dmg, pierce, life, col, extra) {
  const primary = kind === 'main' || kind === 'seek' || kind === 'ally';
  if (G.bullets.length >= (primary ? SHOT_CAP_PRIMARY : SHOT_CAP_SECONDARY)) return null;
  const b = shotPool.get();
  b.kind = kind; b.x = x; b.y = y; b.px = x; b.py = y; b.vx = Math.cos(a) * speed; b.vy = Math.sin(a) * speed;
  b.r = r; b.dmg = dmg; b.pierce = pierce; b.knock = 50; b.cluster = 0; b.life = life; b.hit.length = 0; b.dead = false;
  b.target = null; b.bounce = 0; b.surge = false; b.split = false; b.rail = false; b.col = col; b.fxAcc = 0; b.barb = false; b.owner = 0;
  b.nid = G.nid = (G.nid + 1) & 0xffff;      // a network id, so online clients can follow it between snapshots
  if (extra) {
    for (const k in extra) {
      if (k === 'hit') { const h = extra.hit; for (let i = 0; i < h.length; i++) b.hit.push(h[i]); }
      else b[k] = extra[k];
    }
  }
  G.bullets.push(b);
  return b;
}
// heavy: a Lancer bolt; orbit guards and nova pulses can't pop it (dodge or dash through it instead)
export function enemyShoot(e, a, speed, dmg, r, heavy) {
  if (G.ebullets.length > EBULLET_CAP) return null;
  const s = owner(e.tp).s;          // the slowing stat of the player it is shooting at
  speed *= s.ebSpeed;
  const b = ebPool.get();
  b.x = e.x + Math.cos(a) * e.r; b.y = e.y + Math.sin(a) * e.r; b.px = b.x; b.py = b.y;
  b.vx = Math.cos(a) * speed; b.vy = Math.sin(a) * speed; b.r = r || 6; b.dmg = dmg; b.life = 4.2 / s.ebSpeed; b.dead = false;
  b.heavy = !!heavy;
  b.nid = G.nid = (G.nid + 1) & 0xffff;
  G.ebullets.push(b);
  return b;
}
// h.owner: the index of the player whose hazard it is (0 if not given)
export function addHazard(h) {
  if (G.hazards.length > HAZARD_CAP && h.kind !== 'lure' && h.kind !== 'shell') return null;
  h.dead = false;
  if (h.owner === undefined) h.owner = 0;
  h.nid = G.nid = (G.nid + 1) & 0xffff;
  G.hazards.push(h);
  return h;
}
export function countKind(arr, kind) {
  let n = 0;
  for (let i = 0; i < arr.length; i++) if (arr[i].kind === kind && !arr[i].dead) n++;
  return n;
}
