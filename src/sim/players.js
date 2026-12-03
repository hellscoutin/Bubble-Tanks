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

// Enemy HP, wave size and boss HP grow with each extra player. Bigger waves drop more XP, and every team level
// gives each player a point, so the team's level curve stretches by the wave-size factor: each player levels
// about as fast as they would alone.
export function coopScale(n) {
  const k = Math.max(0, n - 1);
  return { n, hp: 1 + 0.6 * k, budget: 1 + 0.5 * k, boss: 1 + 0.75 * k, xp: 1 + 0.5 * k };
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
  if (upCount() === 0) { G.dead = true; G.deadT = 1.15; emit('playerDied'); }
}
export function revivePlayer(p, by) {
  if (p.out && by) {                       // back from out: alongside a teammate
    const a = (p.i + 1) * 2.1;
    p.x = by.x + Math.cos(a) * (by.r + p.r + 20); p.y = by.y + Math.sin(a) * (by.r + p.r + 20);
    p.px = p.x; p.py = p.y;
  }
  p.down = false; p.out = false; p.downT = 0; p.revT = 0;
  p.hp = p.s.maxHp * REVIVE_HP; p.invuln = Math.max(p.invuln, 1.5); p.mercy = 0;
  emit('playerRevived', p);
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
      if (p.downT <= 0) { p.down = false; p.out = true; p.downT = 0; p.revT = 0; emit('playerOut', p); }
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
  for (const p of ps) if (!isUp(p)) revivePlayer(p, by);
}
