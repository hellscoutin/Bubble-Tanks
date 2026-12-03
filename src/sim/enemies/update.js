// Spawning and the per-step enemy loop shared by every archetype: statuses, targeting (the nearest player who is
// up, or a lure), the type's AI, movement, the arena wall, contact with every player and soft separation.
import { ENEMY } from './registry.js';
import { G, grid, newId, pushBuf, popBuf, rebuildGrid } from '../state.js';
import { waveScale } from '../scale.js';
import { playerHit, hurtPlayer } from '../combat.js';
import { addPart } from '../fx.js';
import { rand } from '../../core/rng.js';
import { crand, segDist2, TAU } from '../../core/math.js';
import { ARENA_R } from '../../data/constants.js';
import { rollAffixes, affixTick, shardPos, SHARD_N, SHARD_R } from '../affixes.js';
import { joinBossGroup } from '../bosses.js';
import { knockK } from '../overdrive.js';
import { isUp, owner, nearestPlayer } from '../players.js';

/* ---------- attack tokens: only a few telegraphed attacks wind up at once, so each stays readable ---------- */
export function maxTokens() { return Math.min(5, 2 + Math.floor(G.wave / 6)); }
export function takeToken(e) {
  if (e.token) return true;
  if (G.tokens >= maxTokens()) return false;
  e.token = true; G.tokens++;
  return true;
}
export function releaseToken(e) { if (e.token) { e.token = false; G.tokens--; } }

/* ---------- leading shots: from wave 5 enemies aim more and more ahead of a moving player (their target) ---------- */
export function leadK() { return Math.max(0, Math.min(0.75, (G.wave - 4) / 16)); }
export function leadAngle(e, speed) {
  const p = owner(e.tp), k = leadK(), t = Math.hypot(p.x - e.x, p.y - e.y) / speed * k;
  return Math.atan2(p.y + p.vy * t - e.y, p.x + p.vx * t - e.x);
}

/* ---------- elite sidestep: elites check for a player shot on a collision course and slip aside (at most every
   2 s, and only with a reaction window: very fast shots such as a Rail Lance's can't be dodged) ---------- */
function sidestep(e, dt) {
  e.dodgeT -= dt;
  if (e.dodgeT > 0 || e.frozT > 0) return;
  e.dodgeT = 0.25;
  const bs = G.bullets;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (b.dead) continue;
    const rx = e.x - b.x, ry = e.y - b.y, v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v;
    const along = rx * ux + ry * uy;
    if (along <= 0 || along > 220 || along / v < 0.12) continue;
    const across = rx * uy - ry * ux;
    if (Math.abs(across) > e.r + b.r + 6) continue;
    const side = across >= 0 ? 1 : -1;           // step to whichever side it is already leaning
    e.vx += uy * side * 300; e.vy += -ux * side * 300;
    e.dodgeT = 2;
    return;
  }
}

// Players' own enemy-HP stat (Fragile Foes): with several players, the strongest reduction applies.
function enemyHpK() {
  const ps = G.players;
  let k = ps[0].s.enemyHp;
  for (let i = 1; i < ps.length; i++) if (ps[i].s.enemyHp < k) k = ps[i].s.enemyHp;
  return k;
}
// opts (all optional): hp / maxHp absolute overrides, hpScale, rScale, head (split from a boss: shares the
// group's health pool), child (a split-off copy), affixes (force these instead of rolling)
export function spawnEnemy(type, x, y, elite, opts) {
  const d = ENEMY[type], sc = waveScale(Math.max(1, G.wave));
  const e = {
    id: newId(), type, x, y, px: x, py: y, vx: 0, vy: 0,
    r: d.r, hp: d.hp * sc.hp, spd: d.spd * sc.spd * rand(0.92, 1.08), touch: d.touch * sc.dmg, xp: d.xp, mass: d.mass,
    fill: d.fill, line: d.line, elite: !!elite && !d.boss, dead: false, inside: false,
    boss: !!d.boss, guardian: !!d.guardian, head: false, child: false,
    flash: 0, hitCd: 0, orbCd: 0, t: rand(0, 6), side: rand(0, 1) < 0.5 ? -1 : 1,
    st: 'move', stT: rand(1.2, 2.6), dir: 0, seq: 0, ring2: 0, bob: rand(0, TAU), spin: 1, aux: 0, aux2: 0,
    slowT: 0, slowAmt: 0, poisT: 0, poisDps: 0, frozT: 0, dotAcc: 0, fxAcc: 0, maxHp: 0, born: G.time,
    shield: 0, shieldCap: 0, affShield: 0, wardBy: 0, lastHit: -99, affixes: null, shardA: undefined,
    token: false, dodgeT: 0, slotA: (G.slotSeq++ * 2.39996) % TAU, sqK: 0, sqA: 0, sqT0: 0,
    tp: 0, lastBy: 0, lk: 0          // target player, last player to hit it, latched player (Tetherer)
  };
  if (e.elite) { e.r *= 1.35; e.hp *= 3; e.touch *= 1.4; e.xp *= 3; e.mass *= 1.8; }
  if (d.init) d.init(e, sc);
  e.hp *= enemyHpK() * G.mod.hp * (d.boss ? G.diff.bossHp : G.diff.enemyHp) * (d.boss ? G.coop.boss : G.coop.hp);
  e.spd *= G.mod.spd * G.diff.enemySpd;
  e.maxHp = e.hp;
  if (opts) {
    if (opts.hpScale) { e.hp *= opts.hpScale; e.maxHp = e.hp; }
    if (opts.rScale) e.r *= opts.rScale;
    if (opts.hp !== undefined) { e.hp = opts.hp; e.maxHp = opts.maxHp !== undefined ? opts.maxHp : opts.hp; }
    if (opts.head) e.head = true;
    if (opts.child) { e.child = true; e.xp *= 0.5; }
  }
  if (e.elite || (opts && opts.affixes)) rollAffixes(e, opts && opts.affixes);
  else if (G.mod.volatile > 0 && !d.boss && rand(0, 1) < G.mod.volatile) rollAffixes(e, ['volatile']);   // Volatile Sea
  if (d.boss) joinBossGroup(e, d);
  G.enemies.push(e);
  grid.insert(e);       // visible to queries for the rest of this step
  return e;
}

const SP = { x: 0, y: 0 };

// c.p: the player this enemy is going after (the nearest one up); c.d / c.nx / c.ny point at it, or at a lure.
const C = { dt: 0, d: 0, nx: 0, ny: 0, dx: 0, dy: 0, sm: 1, onLure: false, sc: null, p: null };
const LURES = [];

export function updateEnemies(dt) {
  const es = G.enemies, ps = G.players, np = ps.length, sc = waveScale(Math.max(1, G.wave));
  LURES.length = 0;
  for (let i = 0; i < np; i++) { const q = ps[i]; q.tetherK = 1; if (q.lure && !q.lure.dead) LURES.push(q.lure); }   // a Tetherer's beam lowers tetherK; the player reads it next step
  const n = es.length;
  C.dt = dt; C.sc = sc;
  G.shards.length = 0;
  // attack tokens: count wind-ups in progress (bosses don't need tokens)
  G.tokens = 0;
  for (let i = 0; i < n; i++) if (es[i].token && !es[i].dead) G.tokens++;
  for (let i = 0; i < n; i++) {
    const e = es[i];
    if (e.dead) continue;
    e.t += dt; e.flash -= dt; e.hitCd -= dt; e.orbCd -= dt;
    e.sqK *= Math.max(0, 1 - 7 * dt);
    const T = ENEMY[e.type];
    if (e.elite && !e.boss) sidestep(e, dt);
    if (e.affixes !== null) affixTick(e, dt);

    // status effects
    let sm = 1;
    if (e.frozT > 0) { e.frozT -= dt; sm = 0; }
    else if (e.slowT > 0) { e.slowT -= dt; sm = 1 - e.slowAmt; }
    if (e.poisT > 0) {
      e.poisT -= dt;
      if (Math.random() < dt * 5) addPart(e.x + crand(-e.r, e.r) * 0.6, e.y + crand(-e.r, e.r) * 0.6, 0, -30, 0.5, crand(2, 3.5), '#9dff6a', 'bub');
      playerHit(e, e.poisDps * dt, 0, 0, 'dot', owner(e.lastBy));
      if (e.dead) continue;
    }

    // pick a target: the nearest player who is up; a lure bubble draws nearby enemies away from them
    const p = np === 1 ? ps[0] : nearestPlayer(e.x, e.y);
    e.tp = p.i; C.p = p;
    let lure = LURES.length ? LURES[0] : null;
    for (let k = 1; k < LURES.length; k++) {
      const L = LURES[k];
      if ((L.x - e.x) ** 2 + (L.y - e.y) ** 2 < (lure.x - e.x) ** 2 + (lure.y - e.y) ** 2) lure = L;
    }
    let tx = p.x, ty = p.y, onLure = false;
    if (lure) {
      const ld = Math.hypot(lure.x - e.x, lure.y - e.y);
      if (ld < 420 && ld < Math.hypot(p.x - e.x, p.y - e.y) * 1.3) {
        tx = lure.x; ty = lure.y; onLure = true;
        if (ld < e.r + 18) lure.hp -= e.touch * dt * 2;
      }
    }
    let dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
    C.dx = dx; C.dy = dy; C.d = d; C.nx = dx / d; C.ny = dy / d; C.sm = sm; C.onLure = onLure;

    if (e.frozT <= 0) T.update(e, C);

    e.x += e.vx * dt * sm; e.y += e.vy * dt * sm;

    // the arena wall: an enemy that has entered stays in; one still outside is steered in, so a shooter
    // holding its range can't circle outside the wall while the player hugs it
    const cd = Math.hypot(e.x, e.y);
    if (!e.inside) {
      if (cd < ARENA_R - e.r - 4) e.inside = true;
      else if (sm > 0 && cd > 1) {
        const ux = e.x / cd, uy = e.y / cd, want = -0.5 * e.spd, vr = e.vx * ux + e.vy * uy;
        if (vr > want) { const k = (vr - want) * Math.min(1, 6 * dt); e.vx -= ux * k; e.vy -= uy * k; }
      }
    } else if (cd > ARENA_R - e.r) { const f = (ARENA_R - e.r) / cd; e.x *= f; e.y *= f; }

    // orbiting shards: filed for the shot loop, and they hurt on contact
    if (e.shardA !== undefined) {
      for (let k = 0; k < SHARD_N; k++) {
        shardPos(e, k, SP);
        G.shards.push(SP.x, SP.y);
        for (let j = 0; j < np; j++) {
          const q = ps[j];
          if (!G.dead && isUp(q) && (SP.x - q.x) ** 2 + (SP.y - q.y) ** 2 < (q.r + SHARD_R) ** 2) hurtPlayer(e.touch * 0.6 * q.s.contact, SP.x, SP.y, q);
        }
      }
    }

    // contact with each player
    for (let j = 0; j < np; j++) {
      const p = ps[j], s = p.s;
      if (G.dead) break;
      if (!isUp(p)) continue;
      dx = p.x - e.x; dy = p.y - e.y; d = Math.hypot(dx, dy) || 1;
      const rr = e.r + p.r;
      if (d >= rr && p.dashMove && e.hitCd <= 0 && segDist2(p.px, p.py, p.x - p.px, p.y - p.py, e.x, e.y) < rr * rr) {
        // a dash step can be longer than a small enemy, so test the swept path: rams can't skip mites
        const sd = s.ramDmg * 2 + s.dashDmg;
        e.hitCd = 0.8;
        if (sd > 0) { playerHit(e, sd, p.dashX * 300, p.dashY * 300, 'ram', p); e.hitCd = 0.3; }
      }
      if (d < rr) {
        const nx = dx / d, ny = dy / d;
        const ov = rr - d, share = e.mass / (e.mass + 1.5);
        e.x -= nx * ov * (1 - share); e.y -= ny * ov * (1 - share);
        if (p.dashT <= 0) { const kk = knockK(p); p.x += nx * ov * share * kk; p.y += ny * ov * share * kk; }
        if (e.hitCd <= 0) {
          e.hitCd = 0.8;
          if (p.dashT > 0 || p.dashMove) {
            const dd = s.ramDmg * 2 + s.dashDmg;
            if (dd > 0) { playerHit(e, dd, -nx * 300, -ny * 300, 'ram', p); e.hitCd = 0.3; }
          } else if (e.frozT <= 0) {
            const lunging = T.lunging ? T.lunging(e) : false;
            if (hurtPlayer(e.touch * (lunging ? 2 : 1) * s.contact, e.x, e.y, p)) {
              const kb = Math.min(520, 150 + e.mass * 60) * (lunging ? 1.4 : 1) * knockK(p);
              p.vx += nx * kb; p.vy += ny * kb;
            }
            if (s.ramDmg > 0) playerHit(e, s.ramDmg, -nx * 260, -ny * 260, 'ram', p);
            else { e.vx -= nx * 120 / e.mass; e.vy -= ny * 120 / e.mass; }
          }
        }
      }
    }
  }

  // soft separation so groups stay readable; the grid limits each enemy to its neighbours
  rebuildGrid();
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (e.dead) continue;
    const c = grid.query(e.x, e.y, e.r, pushBuf(), 0);
    for (let j = 0; j < c.length; j++) {
      const o = c[j];
      if (o.dead || o.id <= e.id) continue;   // each pair once
      const dx = o.x - e.x, dy = o.y - e.y, min = e.r + o.r;
      if (dx > min || dx < -min || dy > min || dy < -min) continue;
      const d = Math.hypot(dx, dy);
      if (d < min && d > 0.001) {
        const push = (min - d) * 0.5, tm = e.mass + o.mass, nx = dx / d, ny = dy / d;
        e.x -= nx * push * (o.mass / tm) * 1.2; e.y -= ny * push * (o.mass / tm) * 1.2;
        o.x += nx * push * (e.mass / tm) * 1.2; o.y += ny * push * (e.mass / tm) * 1.2;
      }
    }
    popBuf();
  }
}
