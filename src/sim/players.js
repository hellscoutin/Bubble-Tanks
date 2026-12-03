// The players in a run (G.players; G.player is player 0, the local player), their shared progress and the
// co-op rules: downed bubbles, revives, player-count scaling. With one player none of the co-op rules apply and
// the run plays exactly as it always has.
import { G } from './state.js';
import { emit } from '../core/events.js';
import { TAU } from '../core/math.js';

export const MAX_PLAYERS = 4;
export const DOWN_T = 15;          // a downed bubble lasts this long without help
export const REVIVE_T = 2;         // a teammate within reach this long revives it
export const REVIVE_R = 60;        // reach: the gap between the two hulls, px
export const REVIVE_HP = 0.4;      // revived (or returned at a wave clear) with this share of integrity
export const MP_SPAWN_R = 760;     // in co-op, enemies arrive this far from a player, whatever anyone's screen size
export const LEASH_R = 440;        // local co-op: how far a player may stray from the team's middle (one shared screen)
export const COLORS = ['#6cf0ff', '#ffb347', '#8dffc4', '#ff8ad8'];   // player 1-4

// Enemy HP, wave size and boss HP grow with each extra active player (n, which can be fractional: see
// activeN). Bigger waves drop more XP, and every team level gives each player a point, so the team's level curve
// stretches with the size of the roster: each player levels about as fast as they would alone. These sit next
// to the difficulty multipliers (G.diff) as separate factors, each applied once, on the host only.
export function coopScale(n, roster) {
  const k = Math.max(0, n - 1), r = Math.max(0, (roster === undefined ? n : roster) - 1);
  return { n, roster: roster === undefined ? n : roster, hp: 1 + 0.6 * k, budget: 1 + 0.5 * k, boss: 1 + 0.75 * k, xp: 1 + 0.5 * r };
}
// Who counts toward the scaling right now: a player who is up counts 1, a downed one 0.5 (they'll probably be
// revived), anyone out, disconnected (ghost) or gone 0. Never below 1.
export function activeN() {
  let n = 0;
  for (const p of G.players) n += p.out ? 0 : p.down ? 0.5 : 1;
  return Math.max(1, n);
}
export function rosterN() { let n = 0; for (const p of G.players) if (!p.gone) n++; return Math.max(1, n); }
// Rescale for the current party (called on every join, leave, down, revive and wave start). Alone it stays 1.
export function refreshCoop() {
  if (G.players.length < 2) return;
  G.coop = coopScale(activeN(), rosterN());
}
// XP the team needs for its next level.
export function teamXpNext(level) { return (8 + level * 5) * G.coop.xp; }
// Where the players start: player 0 in the middle when alone, otherwise a small ring.
export function startPos(i, n) {
  if (n <= 1) return { x: 0, y: 0 };
  const a = -Math.PI / 2 + i * TAU / n;
  return { x: Math.cos(a) * 70, y: Math.sin(a) * 70 };
}

// Able to move, shoot, be hurt and be targeted.
export function isUp(p) { return !p.down && !p.out; }
export function owner(i) { return G.players[i] || G.players[0]; }
export function upCount() { let n = 0; for (const p of G.players) if (isUp(p)) n++; return n; }

// The player an enemy at (x, y) goes after: the nearest one still up (player 0 when alone, or when nobody is).
export function nearestPlayer(x, y) {
  const ps = G.players;
  if (ps.length === 1) return ps[0];
  let best = null, bd = Infinity;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (!isUp(p)) continue;
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best || ps[0];
}

/* ---------- downed and revive (co-op only) ---------- */
export function downPlayer(p) {
  p.hp = 0; p.down = true; p.downT = DOWN_T; p.revT = 0;
  p.dashT = 0; p.vx = 0; p.vy = 0; p.firing = false;
  emit('playerDowned', p);
  refreshCoop();
  checkAllDown();
}
// The run ends when nobody is up (disconnected and gone players don't keep it going).
export function checkAllDown() {
  if (G.players.length > 1 && !G.dead && upCount() === 0) { G.dead = true; G.deadT = 1.15; emit('playerDied'); }
}
export function revivePlayer(p, by) {
  if (p.out && by) {                       // back from out: alongside a teammate
    const a = (p.i + 1) * 2.1;
    p.x = by.x + Math.cos(a) * (by.r + p.r + 20); p.y = by.y + Math.sin(a) * (by.r + p.r + 20);
    p.px = p.x; p.py = p.y;
  }
  p.down = false; p.out = false; p.downT = 0; p.revT = 0;
  p.hp = p.joining ? p.s.maxHp : p.s.maxHp * REVIVE_HP; p.joining = false;   // a late joiner arrives whole
  p.invuln = Math.max(p.invuln, 1.5); p.mercy = 0;
  emit('playerRevived', p);
  refreshCoop();
}
// Per step: a teammate close by fills the revive ring (it drains when they leave and the bubble's own timer
// pauses meanwhile); a bubble left alone for DOWN_T pops and the player is out until the next wave clears.
export function updateDowned(dt) {
  const ps = G.players;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (!p.down) continue;
    let helper = null;
    for (let j = 0; j < ps.length; j++) {
      const q = ps[j];
      if (q === p || !isUp(q)) continue;
      if (Math.hypot(q.x - p.x, q.y - p.y) - p.r - q.r <= REVIVE_R) { helper = q; break; }
    }
    if (helper) {
      p.revT += dt;
      if (p.revT >= REVIVE_T) revivePlayer(p, helper);
    } else {
      p.revT = Math.max(0, p.revT - dt);
      p.downT -= dt;
      if (p.downT <= 0) { p.down = false; p.out = true; p.downT = 0; p.revT = 0; emit('playerOut', p); refreshCoop(); }
    }
  }
}
// Local co-op shares one screen: a player more than LEASH_R from the middle of the players who are up is drawn
// back softly, and loses the part of their speed that carries them further out.
export function leash(dt) {
  const ps = G.players;
  let n = 0, cx = 0, cy = 0;
  for (const p of ps) if (isUp(p)) { cx += p.x; cy += p.y; n++; }
  if (n < 2) return;
  cx /= n; cy /= n;
  const k = Math.min(1, 8 * dt);
  for (const p of ps) {
    if (!isUp(p)) continue;
    const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
    if (d <= LEASH_R) continue;
    const ux = dx / d, uy = dy / d, over = d - LEASH_R;
    p.x -= ux * over * k; p.y -= uy * over * k;
    const vr = p.vx * ux + p.vy * uy;
    if (vr > 0) { p.vx -= ux * vr; p.vy -= uy * vr; }
  }
}
// At a wave clear everyone downed or out comes back.
export function returnFallen() {
  const ps = G.players;
  if (ps.length < 2) return;
  let by = null;
  for (const q of ps) if (isUp(q)) { by = q; break; }
  for (const p of ps) if (!isUp(p) && !p.ghost && !p.gone) revivePlayer(p, by);
}

/* ---------- online: joining mid-run, dropping out, coming back ---------- */
export const GHOST_T = 30;     // a disconnected player's tank lingers this long (they can reconnect into it)
// A player joining a run already under way: the next free slot (or a gone player's), at the team's level with
// the points and mutations they'd have earned, waiting out of play until the next wave clears.
export function addPlayer(p) {
  const ps = G.players;
  let i = ps.findIndex(q => q.gone);
  if (i < 0) { if (ps.length >= MAX_PLAYERS) return null; i = ps.length; }
  p.i = i; p.color = COLORS[i];
  const T = G.team;
  p.points += T.level - 1;
  p.pendingMut += Math.floor(T.level / 5);
  p.xp = T.xp; p.level = T.level; p.xpNext = T.xpNext;
  let by = null;
  for (const q of ps) if (isUp(q)) { by = q; break; }
  p.x = p.px = by ? by.x + 60 : 0; p.y = p.py = by ? by.y : 0;
  if (G.time > 0) { p.out = true; p.joining = true; }
  ps[i] = p;
  emit('playerJoined', p);
  refreshCoop();
  return p;
}
// A player's connection dropped: their tank goes idle and fades (a ghost) for GHOST_T, then they're gone.
export function ghostPlayer(p) {
  if (p.ghost || p.gone) return;
  p.ghost = true; p.ghostT = GHOST_T; p.ghostHp = p.down ? 0 : p.hp; p.ghostOut = p.out;
  p.down = false; p.out = true; p.vx = p.vy = 0; p.firing = false;
  emit('playerLeft', p);
  refreshCoop();
  checkAllDown();
}
export function updateGhosts(dt) {
  for (const p of G.players) {
    if (!p.ghost) continue;
    p.ghostT -= dt;
    if (p.ghostT <= 0) { p.ghost = false; p.gone = true; emit('playerGone', p); refreshCoop(); }
  }
}
// The same player reconnecting within the grace period picks up where they left off.
export function rejoinPlayer(p) {
  if (!p.ghost) return false;
  p.ghost = false;
  if (p.ghostOut || p.ghostHp <= 0) { p.out = true; }            // they come back at the next wave clear
  else { p.out = false; p.hp = p.ghostHp; p.invuln = 1.5; }
  emit('playerRejoined', p);
  refreshCoop();
  return true;
}
