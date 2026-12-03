// Tetherer: closes in, flickers a beam at you (telegraph), then latches a draining tether that slows you to
// 55% and saps integrity. Dash to snap it (or get far away); a snapped Tetherer is stunned for a moment. It
// latches onto the player it was going after (e.lk) and stays on them until it snaps.
import { defineEnemy, steer } from './registry.js';
import { takeToken, releaseToken } from './update.js';
import { G } from '../state.js';
import { hurtPlayer } from '../combat.js';
import { isUp, owner } from '../players.js';
import { ring, sound } from '../fx.js';
import { rand } from '../../core/rng.js';
import { gfx, orb } from '../../render/gfx.js';
import { TAU } from '../../core/math.js';

export const TETHER_SLOW = 0.55, TETHER_RANGE = 440, LATCH_T = 0.6;

function snap(e) {
  e.st = 'stun'; e.stT = 1.2; releaseToken(e);
  ring(e.x, e.y, e.r + 14, '#ead6ff', 0.3); sound('zap', 0, e.x);
}

defineEnemy({
  id: 'tetherer', r: 17, hp: 60, spd: 108, touch: 6, xp: 9, mass: 1.3, cost: 5, fill: '#b05cff', line: '#ead6ff',
  unlock: { wave: 13, w: 1.2 },
  update(e, c) {
    const dt = c.dt;
    if (e.st === 'move') {
      const d = c.d;
      if (d > 230) steer(e, c.nx, c.ny, e.spd, dt, 3);
      else steer(e, -c.ny * e.side, c.nx * e.side, e.spd * 0.6, dt, 3);
      e.stT -= dt;
      if (e.stT <= 0 && d < 280 && !G.dead && !c.onLure) {
        if (takeToken(e)) { e.st = 'latch'; e.stT = LATCH_T; e.lk = c.p.i; sound('charge', 0, e.x); } else e.stT = 0.4;
      }
    } else if (e.st === 'latch') {
      const p = owner(e.lk), d = p === c.p ? c.d : Math.hypot(p.x - e.x, p.y - e.y);
      steer(e, 0, 0, 0, dt, 6);
      e.stT -= dt;
      if (d > TETHER_RANGE || p.dashT > 0 || !isUp(p)) snap(e);
      else if (e.stT <= 0) { e.st = 'tether'; e.stT = 5; e.aux = 0.5; }
    } else if (e.st === 'tether') {
      const p = owner(e.lk), same = p === c.p, d = same ? c.d : Math.hypot(p.x - e.x, p.y - e.y);
      const nx = same ? c.nx : (p.x - e.x) / (d || 1), ny = same ? c.ny : (p.y - e.y) / (d || 1);
      steer(e, d > 260 ? nx : 0, d > 260 ? ny : 0, e.spd * 0.7, dt, 3);
      p.tetherK = Math.min(p.tetherK, TETHER_SLOW);
      e.aux -= dt;
      if (e.aux <= 0) { e.aux = 0.5; if (hurtPlayer(4 * c.sc.dmg, e.x, e.y, p)) e.hp = Math.min(e.maxHp, e.hp + 4 * c.sc.dmg); }
      e.stT -= dt;
      if (p.dashT > 0 || d > TETHER_RANGE || e.stT <= 0 || G.dead || !isUp(p)) snap(e);
    } else {
      steer(e, 0, 0, 0, dt, 5);
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'move'; e.stT = rand(1.5, 2.5); }
    }
  },
  warn(e) { return e.st === 'latch' || e.st === 'tether'; },
  telegraph(e) {
    if (e.st !== 'latch' && e.st !== 'tether') return;
    const ctx = gfx.ctx, p = owner(e.lk), dx = p.x - e.x, dy = p.y - e.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const on = e.st === 'tether';
    ctx.globalAlpha = on ? 0.85 : (Math.sin(G.time * 40) > 0 ? 0.6 : 0.15);
    ctx.strokeStyle = on ? '#d39bff' : '#ead6ff'; ctx.lineWidth = on ? 4 : 1.5;
    ctx.beginPath(); ctx.moveTo(e.x, e.y);
    for (let i = 1; i <= 12; i++) {                                   // a wavering beam
      const f = i / 12, w = on ? Math.sin(f * 14 - G.time * 18) * 6 * Math.sin(f * Math.PI) : 0;
      ctx.lineTo(e.x + dx * f + nx * w, e.y + dy * f + ny * w);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
  },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    ctx.strokeStyle = e.line; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {                                     // grappling hooks
      const a = e.t * 2 + i * TAU / 3;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3), 5, a, a + 3); ctx.stroke();
    }
    orb(x, y, r, e.st === 'stun' && Math.sin(G.time * 30) > 0 ? '#ffffff' : fill, e.line, 0.85);
  }
});
