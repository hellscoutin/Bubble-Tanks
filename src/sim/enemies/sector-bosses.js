// Sector guardians after the first: Hydra, Lighthouse and Maelstrom (the Guardian is in guardian.js). All share
// one health bar per group and change behaviour at the 66% and 33% phase marks (G.bossPhase 0/1/2).
import { defineEnemy, steer } from './registry.js';
import { spawnEnemy, leadAngle } from './update.js';
import { guardianHp } from './guardian.js';
import { G } from '../state.js';
import { enemyShoot, hurtPlayer } from '../combat.js';
import { isUp } from '../players.js';
import { ring, burst, sound, shake } from '../fx.js';
import { emit } from '../../core/events.js';
import { rand } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { gfx, orb, circle } from '../../render/gfx.js';

function spdK(sc) { return 1 + 0.5 * (sc.spd - 1); }
function fan(e, n, spread, speed, dmg, r) {
  const a0 = leadAngle(e, speed);
  for (let i = 0; i < n; i++) enemyShoot(e, a0 + (i - (n - 1) / 2) * spread, speed, dmg, r);
}

/* ---------- Hydra: spits aimed fans; at half health splits into two flanking heads ---------- */
function hydraSpit(e, c, n) {
  const dt = c.dt;
  if (e.st === 'move') {
    e.stT -= dt;
    if (e.stT <= 0 && !G.dead && c.d < 800) { e.st = 'spitT'; e.stT = 0.45; sound('charge', 0, e.x); }
    return false;
  }
  steer(e, 0, 0, 0, dt, 5);
  e.stT -= dt;
  if (e.stT <= 0) {
    fan(e, n, 0.2, 230 * spdK(c.sc), 9 * c.sc.dmg, 7);
    sound('eshoot');
    e.st = 'move'; e.stT = (e.head ? 1.4 : 1.6) - 0.3 * G.bossPhase;
  }
  return true;
}
function drawHydra(e, fill, toP, heads) {
  const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r, glow = e.st === 'spitT';
  orb(x, y, r, fill, e.line, 0.75);
  ctx.globalAlpha = 0.35; ctx.strokeStyle = e.line; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { circle(x, y, r * (0.3 + i * 0.15)); ctx.stroke(); }                       // scale rings
  ctx.globalAlpha = 1;
  const hr = heads > 1 ? r * 0.3 : r * 0.42;
  for (let i = 0; i < heads; i++) {                                      // heads on top, fanned toward the target
    const a = toP + (i - (heads - 1) / 2) * 0.6, hx = x + Math.cos(a) * (r + hr * 0.35), hy = y + Math.sin(a) * (r + hr * 0.35);
    orb(hx, hy, hr, glow && Math.sin(G.time * 30) > 0 ? '#ffffff' : (e.flash > 0 ? '#fff' : '#1f9e7c'), e.line, 0.95);
    ctx.fillStyle = '#ffe27a';
    for (const side of [-1, 1]) circle(hx + Math.cos(a + side * 0.6) * hr * 0.45, hy + Math.sin(a + side * 0.6) * hr * 0.45, hr * 0.16), ctx.fill();
  }
}

defineEnemy({
  id: 'hydra', title: 'HYDRA', boss: true, guardian: true,
  r: 66, hp: 820, spd: 64, touch: 26, xp: 60, mass: 26, cost: 0, fill: '#3fd6a8', line: '#d0fff0',
  init(e) { e.hp = guardianHp(1); e.stT = 1.6; },
  update(e, c) {
    if (e.hp <= e.maxHp * 0.5) {      // split: the body is replaced by two heads sharing what is left
      const ux = -c.ny, uy = c.nx;
      for (const s of [-1, 1]) {          // heads join the group while the body still counts as alive
        const h = spawnEnemy('hydraHead', e.x + ux * s * 46, e.y + uy * s * 46, false, { head: true, hp: e.hp / 2, maxHp: e.maxHp / 2 });
        h.side = s; h.vx = ux * s * 300; h.vy = uy * s * 300; h.inside = e.inside;
      }
      e.dead = true;                      // removed quietly: not a kill
      ring(e.x, e.y, e.r * 2.2, e.line, 0.5); burst(e.x, e.y, e.fill, 30, 320, 4); shake(10); sound('bigboom');
      emit('hydraSplit', e);
      return;
    }
    if (!hydraSpit(e, c, 3 + 2 * G.bossPhase)) {
      const a = Math.atan2(c.dy, c.dx) + Math.sin(e.t * 0.9) * 0.4;
      steer(e, Math.cos(a), Math.sin(a), e.spd, c.dt, 2);
    }
  },
  warn(e) { return e.st === 'spitT'; },
  draw(e, fill, toP) { drawHydra(e, fill, toP, 3); }
});

defineEnemy({
  id: 'hydraHead', title: 'HYDRA', boss: true, guardian: true,
  r: 44, hp: 400, spd: 98, touch: 20, xp: 40, mass: 12, cost: 0, fill: '#2fc79a', line: '#d0fff0',
  init(e) { e.stT = 0.8; },
  update(e, c) {
    if (hydraSpit(e, c, G.bossPhase >= 2 ? 5 : 3)) return;
    // flank: each head circles to its own side of the target instead of following the other
    const a = Math.atan2(c.dy, c.dx) + e.side * (c.d < 280 ? 1.5 : 0.8);
    steer(e, Math.cos(a), Math.sin(a), e.spd, c.dt, 2.5);
  },
  warn(e) { return e.st === 'spitT'; },
  draw(e, fill, toP) { drawHydra(e, fill, toP, 1); }
});

/* ---------- Lighthouse: warms up, then sweeps rotating beams with safe gaps; vents a ring between sweeps ---------- */
export const BEAM_W = 26, BEAM_LEN = 2400;
export function beamCount() { return 2 + G.bossPhase; }

defineEnemy({
  id: 'lighthouse', title: 'LIGHTHOUSE', boss: true, guardian: true,
  r: 64, hp: 820, spd: 42, touch: 24, xp: 60, mass: 40, cost: 0, fill: '#ffd34d', line: '#fff7d6',
  init(e) { e.hp = guardianHp(0.95); e.st = 'warm'; e.stT = 1.8; e.aux = rand(0, TAU); },
  update(e, c) {
    const dt = c.dt, n = beamCount();
    // drift around the middle of the arena rather than chasing
    const tx = Math.cos(e.t * 0.2) * 160 - e.x, ty = Math.sin(e.t * 0.2) * 160 - e.y, tl = Math.hypot(tx, ty) || 1;
    steer(e, tx / tl, ty / tl, Math.min(e.spd, tl), dt, 1);
    e.aux2 -= dt;
    if (e.st === 'warm') {
      e.aux += e.spin * 0.15 * dt;
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'fire'; e.stT = 3.2; sound('zap'); }
    } else if (e.st === 'fire') {
      e.aux += e.spin * (0.55 + 0.15 * G.bossPhase) * dt;
      if (!G.dead && e.aux2 <= 0) {
        let hit = false;                               // the beams sweep every player
        for (const p of G.players) {
          if (!isUp(p)) continue;
          const vx = p.x - e.x, vy = p.y - e.y;
          for (let k = 0; k < n; k++) {
            const a = e.aux + k * TAU / n, ux = Math.cos(a), uy = Math.sin(a), t = vx * ux + vy * uy;
            if (t > e.r && Math.abs(vx * uy - vy * ux) < BEAM_W / 2 + p.r * 0.5) {
              if (hurtPlayer(10 * c.sc.dmg, e.x, e.y, p)) hit = true;
              break;
            }
          }
        }
        if (hit) e.aux2 = 0.35;
      }
      e.stT -= dt;
      if (e.stT <= 0) {
        e.st = 'cool'; e.stT = 1.1;
        const m = 10 + 2 * G.bossPhase;
        for (let i = 0; i < m; i++) enemyShoot(e, e.aux + (i + 0.5) * TAU / m, 170 * spdK(c.sc), 9 * c.sc.dmg, 7);
        sound('eshoot');
      }
    } else {
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'warm'; e.stT = 1.1; e.spin = -e.spin; }
    }
  },
  warn(e) { return e.st === 'warm'; },
  telegraph(e) {
    if (e.st === 'cool') return;
    const ctx = gfx.ctx, n = beamCount(), fire = e.st === 'fire';
    for (let k = 0; k < n; k++) {
      const a = e.aux + k * TAU / n, x2 = e.x + Math.cos(a) * BEAM_LEN, y2 = e.y + Math.sin(a) * BEAM_LEN;
      const x1 = e.x + Math.cos(a) * e.r, y1 = e.y + Math.sin(a) * e.r;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      if (fire) {
        ctx.globalAlpha = 0.22; ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = BEAM_W * 1.8; ctx.stroke();
        ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fffbe6'; ctx.lineWidth = BEAM_W * 0.55; ctx.stroke();
      } else {
        ctx.globalAlpha = 0.25 + 0.2 * Math.sin(G.time * 20); ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2;
        ctx.setLineDash([14, 10]); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha = 1;
  },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    ctx.strokeStyle = '#fff7d6'; ctx.lineWidth = 4; ctx.globalAlpha = 0.6;
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + e.t * 0.1; ctx.beginPath(); ctx.arc(x, y, r + 8, a, a + 0.35); ctx.stroke(); }
    ctx.globalAlpha = 1;
    orb(x, y, r, fill, e.line, 0.7);
    orb(x, y, r * 0.45, e.flash > 0 ? '#fff' : (e.st === 'fire' ? '#fffbe6' : '#ffb000'), '#ffffff', 0.95);   // the lamp
  }
});

/* ---------- Maelstrom: alternates a gravity pull with spiral barrages and a calm spell with an aimed fan ---------- */
export function maelstromPull() { return 600 + 150 * G.bossPhase; }

defineEnemy({
  id: 'maelstrom', title: 'MAELSTROM', boss: true, guardian: true,
  r: 70, hp: 820, spd: 46, touch: 28, xp: 60, mass: 40, cost: 0, fill: '#6c7dff', line: '#dfe3ff',
  init(e) { e.hp = guardianHp(1); e.st = 'calm'; e.stT = 2.4; },
  update(e, c) {
    const dt = c.dt;
    steer(e, c.nx, c.ny, e.spd, dt, 1.5);
    if (e.st === 'pull') {
      for (const p of G.players) {                   // the pull drags every player
        if (!G.dead && isUp(p) && p.dashT <= 0) {    // dashing breaks free of the pull
          const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1, P = maelstromPull();
          p.vx += dx / d * P * dt; p.vy += dy / d * P * dt;
        }
      }
      e.aux2 -= dt;
      const arms = 2 + G.bossPhase;
      while (e.aux2 <= 0) {
        e.aux2 += 0.12 - 0.015 * G.bossPhase;
        for (let k = 0; k < arms; k++) enemyShoot(e, e.aux + k * TAU / arms, 170 * spdK(c.sc), 8 * c.sc.dmg, 6);
        e.aux += 0.24 * e.spin;
      }
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'calm'; e.stT = 2; fan(e, 5, 0.22, 240 * spdK(c.sc), 10 * c.sc.dmg, 7); sound('eshoot'); }
    } else {
      e.stT -= dt;
      if (e.stT <= 0 && !G.dead) { e.st = 'pull'; e.stT = 3.2; e.spin = -e.spin; e.aux2 = 0; sound('warn'); }
    }
  },
  telegraph(e) {
    const ctx = gfx.ctx, warn = e.st === 'calm' && e.stT < 0.7;
    if (e.st !== 'pull' && !warn) return;
    ctx.strokeStyle = '#aab4ff'; ctx.lineWidth = 2; ctx.setLineDash([10, 12]);
    for (let i = 0; i < 3; i++) {                                         // rings collapsing inward
      const k = ((G.time * 0.8 + i / 3) % 1), rr = e.r + 40 + (1 - k) * 280;
      ctx.globalAlpha = (warn ? 0.25 : 0.45) * k; ctx.lineDashOffset = G.time * 40 * e.spin;
      circle(e.x, e.y, rr); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    orb(x, y, r, fill, e.line, 0.7);
    ctx.strokeStyle = '#dfe3ff'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {                                         // spiral arms
      const a0 = e.t * 1.4 * e.spin + i * TAU / 3;
      ctx.globalAlpha = 0.75; ctx.beginPath();
      for (let s = 0; s <= 10; s++) { const f = s / 10, a = a0 + f * 2.2 * e.spin, rr = r * (0.15 + 0.8 * f); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.stroke();
    }
    ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
    orb(x, y, r * 0.3, e.flash > 0 ? '#fff' : '#1a1f66', e.line, 0.95);
  }
});
