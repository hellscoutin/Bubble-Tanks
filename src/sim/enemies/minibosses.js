// Mini-bosses for the third wave of each sector (rotating): Brood Mother and Bruiser King. The third, Twin
// Lancers, lives with the Lancer in lancer.js.
import { defineEnemy, steer } from './registry.js';
import { spawnEnemy } from './update.js';
import { G } from '../state.js';
import { addEHazard } from '../ehazards.js';
import { ring, addPart, emitCount, sound, shake } from '../fx.js';
import { rand } from '../../core/rng.js';
import { angDiff, TAU } from '../../core/math.js';
import { gfx, orb, circle } from '../../render/gfx.js';
import { drawLane } from './dasher.js';

function brood(e, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(0, 0.5);
    const m = spawnEnemy('mite', e.x + Math.cos(a) * e.r * 0.8, e.y + Math.sin(a) * e.r * 0.8, false);
    m.vx = Math.cos(a) * speed; m.vy = Math.sin(a) * speed; m.inside = e.inside;
  }
}

// Brood Mother: a huge, slow splitter that swells and births a clutch of mites every few seconds, as long as
// fewer than BROOD_CAP of them are alive, for at most BROOD_CLUTCHES clutches (then she is spent, so the fight
// always ends and can't be farmed for mite XP).
export const BROOD_CAP = 8, BROOD_CLUTCHES = 6;
function mitesAlive() { let n = 0; for (const o of G.enemies) if (!o.dead && o.type === 'mite') n++; return n; }
defineEnemy({
  id: 'broodMother', title: 'BROOD MOTHER', boss: true,
  r: 46, hp: 340, spd: 52, touch: 18, xp: 45, mass: 12, cost: 0, fill: '#ffa53d', line: '#ffe2bd',
  init(e) { e.stT = 2.2; },
  update(e, c) {
    const dt = c.dt;
    if (e.st === 'move') {
      const a = Math.atan2(c.dy, c.dx) + Math.sin(e.t * 1.2 + e.bob) * 0.5;
      steer(e, Math.cos(a), Math.sin(a), e.spd, dt, 2);
      e.stT -= dt;
      if (e.stT <= 0 && !G.dead) {
        if (e.seq < BROOD_CLUTCHES && mitesAlive() < BROOD_CAP) { e.st = 'birth'; e.stT = 0.8; sound('charge'); } else e.stT = 1;
      }
    } else {
      steer(e, 0, 0, 0, dt, 4);
      e.stT -= dt;
      if (e.stT <= 0) { e.seq++; brood(e, Math.min(3 + G.sector, BROOD_CAP - mitesAlive()), 240); ring(e.x, e.y, e.r + 30, e.line, 0.35); sound('pop', 40); e.st = 'move'; e.stT = 3.2; }
    }
  },
  onDeath(e) { brood(e, 8, 280); },
  telegraph(e) {
    if (e.st !== 'birth') return;
    const ctx = gfx.ctx;
    ctx.globalAlpha = 0.3 + 0.3 * Math.sin(G.time * 24); ctx.strokeStyle = '#ffd08a'; ctx.lineWidth = 4;
    circle(e.x, e.y, e.r + 12 + (0.8 - e.stT) * 30); ctx.stroke(); ctx.globalAlpha = 1;
  },
  draw(e, fill) {
    const k = e.st === 'birth' ? 1 + 0.12 * (1 - e.stT / 0.8) : 1, r = e.r * k;
    orb(e.x, e.y, r, fill, '#ffe27a', 0.5);
    for (let i = 0; i < 6; i++) {
      const a = e.t * (i % 2 ? 1.1 : -0.8) + i * TAU / 6, rr = r * (i % 2 ? 0.5 : 0.3);
      orb(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr, r * 0.2, e.flash > 0 ? '#fff' : '#ffc14d', '#fff0c8', 0.9);
    }
  }
});

// Bruiser King: an armoured giant that winds up a telegraphed charge and slams down at the end of it,
// sending out a shockwave ring (dash through it, or be outside it).
defineEnemy({
  id: 'bruiserKing', title: 'BRUISER KING', boss: true,
  r: 56, hp: 520, spd: 56, touch: 26, xp: 55, mass: 20, cost: 0, fill: '#7d8cff', line: '#d6dbff',
  init(e) { e.stT = 2; },
  update(e, c) {
    const dt = c.dt;
    if (e.st === 'move') {
      steer(e, c.nx, c.ny, e.spd, dt, 2);
      e.stT -= dt;
      if (e.stT <= 0 && c.d < 700 && !G.dead) { e.st = 'chargeT'; e.stT = 0.9; e.dir = Math.atan2(c.dy, c.dx); sound('charge'); }
    } else if (e.st === 'chargeT') {
      steer(e, 0, 0, 0, dt, 5);
      if (e.stT > 0.25) e.dir += angDiff(e.dir, Math.atan2(c.dy, c.dx)) * Math.min(1, 6 * dt);
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'charge'; e.stT = 0.5; }
    } else if (e.st === 'charge') {
      e.vx = Math.cos(e.dir) * 560; e.vy = Math.sin(e.dir) * 560;
      e.stT -= dt;
      for (let n = emitCount(e, 'fxAcc', 50, dt); n > 0; n--) addPart(e.x, e.y, 0, 0, 0.2, e.r, e.fill, 'ghost');
      if (e.stT <= 0) {
        addEHazard({ kind: 'wave', x: e.x, y: e.y, speed: 300, maxR: 340, w: 14, dmg: 14 * c.sc.dmg });
        shake(9); sound('boom');
        e.st = 'rest'; e.stT = 0.8; e.vx *= 0.2; e.vy *= 0.2;
      }
    } else {
      steer(e, 0, 0, 0, dt, 4);
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'move'; e.stT = rand(1.8, 2.6); }
    }
  },
  lunging(e) { return e.st === 'charge'; },
  warn(e) { return e.st === 'chargeT'; },
  telegraph(e) { if (e.st === 'chargeT') drawLane(e, 420); },
  draw(e, fill) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#4b57c9'; ctx.strokeStyle = e.line; ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {                                          // armour studs
      const a = e.t * 0.4 + i * TAU / 8;
      circle(x + Math.cos(a) * r * 0.98, y + Math.sin(a) * r * 0.98, r * 0.24); ctx.fill(); ctx.stroke();
    }
    orb(x, y, r, fill, e.line, 0.8);
    ctx.fillStyle = '#ffe27a'; ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';   // crown
    ctx.beginPath(); ctx.moveTo(x - r * 0.5, y - r * 0.55);
    for (let i = 0; i <= 4; i++) { const px = x - r * 0.5 + i * r * 0.25; ctx.lineTo(px, y - r * (i % 2 ? 0.7 : 0.95)); }
    ctx.lineTo(x + r * 0.5, y - r * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 0.5; ctx.strokeStyle = e.line; ctx.lineWidth = 3; circle(x, y + r * 0.1, r * 0.5); ctx.stroke(); ctx.globalAlpha = 1;
  }
});
