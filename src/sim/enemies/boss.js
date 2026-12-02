// Sector guardian: cycles a telegraphed bullet ring (with a delayed offset second ring), a swarmer summon and
// a telegraphed charge. Below half HP it enrages: faster, shorter rests, bigger summons.
import { defineEnemy, steer } from './registry.js';
import { spawnEnemy } from './update.js';
import { G } from '../state.js';
import { enemyShoot, dropPickup } from '../combat.js';
import { ring, addPart, emitCount, sound, setBanner } from '../fx.js';
import { rand } from '../../core/rng.js';
import { angDiff, TAU } from '../../core/math.js';
import { gfx, orb, circle } from '../../render/gfx.js';
import { drawLane } from './dasher.js';

function bossRing(e, sc, offset) {
  if (e.dead) return;
  const n = 12 + 2 * G.sector, sp = 190 * (1 + 0.5 * (sc.spd - 1));
  for (let i = 0; i < n; i++) enemyShoot(e, offset + (i / n) * TAU, sp, 10 * sc.dmg, 7);
  ring(e.x, e.y, e.r + 30, '#ff9ccb', 0.3);
  sound('eshoot');
}

defineEnemy({
  id: 'boss', r: 72, hp: 820, spd: 58, touch: 28, xp: 90, mass: 30, cost: 0, fill: '#ff4fa3', line: '#ffd3ea',
  init(e) {
    e.hp = 820 * (1 + 0.8 * (G.sector - 1)) * (1 + 0.04 * G.wave);
    e.stT = 2;
    G.boss = e;
  },
  update(e, c) {
    const dt = c.dt, d = c.d, nx = c.nx, ny = c.ny, sc = c.sc, rage = e.hp < e.maxHp * 0.5;
    if (e.ring2 > 0) {
      e.ring2 -= dt;
      if (e.ring2 <= 0) bossRing(e, sc, Math.PI / (12 + 2 * G.sector));
    }
    if (e.st === 'move') {
      steer(e, nx, ny, e.spd * (rage ? 1.25 : 1), dt, 2);
      e.stT -= dt;
      if (e.stT <= 0 && !G.dead) {
        const pick = e.seq % 3; e.seq++;
        if (pick === 0) { e.st = 'ringT'; e.stT = 0.85; sound('charge'); }
        else if (pick === 1) {
          const cnt = 3 + G.sector + (rage ? 2 : 0);
          ring(e.x, e.y, e.r + 60, '#ffd3ea', 0.4);
          for (let i = 0; i < cnt; i++) {
            const a = (i / cnt) * TAU;
            const m = spawnEnemy('swarmer', e.x + Math.cos(a) * (e.r + 14), e.y + Math.sin(a) * (e.r + 14), false);
            m.vx = Math.cos(a) * 220; m.vy = Math.sin(a) * 220; m.inside = e.inside;
          }
          sound('pop');
          e.stT = rage ? 1.5 : 2.3;
        } else if (d < 760) { e.st = 'chargeT'; e.stT = 0.95; e.dir = Math.atan2(ny, nx); sound('charge'); }
        else e.stT = 0.6;
      }
    } else if (e.st === 'ringT') {
      steer(e, 0, 0, 0, dt, 4);
      e.stT -= dt;
      if (e.stT <= 0) { bossRing(e, sc, 0); e.ring2 = 0.4; e.st = 'move'; e.stT = rage ? 1.6 : 2.5; }
    } else if (e.st === 'chargeT') {
      steer(e, 0, 0, 0, dt, 5);
      if (e.stT > 0.25) e.dir += angDiff(e.dir, Math.atan2(ny, nx)) * Math.min(1, 6 * dt);
      e.stT -= dt;
      if (e.stT <= 0) { e.st = 'charge'; e.stT = 0.55; }
    } else if (e.st === 'charge') {
      e.vx = Math.cos(e.dir) * 640; e.vy = Math.sin(e.dir) * 640;
      e.stT -= dt;
      for (let n = emitCount(e, 'fxAcc', 60, dt); n > 0; n--) addPart(e.x, e.y, 0, 0, 0.2, e.r, e.fill, 'ghost');
      if (e.stT <= 0) { e.st = 'move'; e.stT = rage ? 1.4 : 2.2; G.shake = Math.min(18, Math.max(G.shake, 5)); }
    }
  },
  lunging(e) { return e.st === 'charge'; },
  telegraph(e) {
    if (e.st === 'chargeT') drawLane(e, 420);
    else if (e.st === 'ringT') {
      const ctx = gfx.ctx;
      ctx.globalAlpha = 0.3 + 0.3 * Math.sin(G.time * 26); ctx.strokeStyle = '#ff9ccb'; ctx.lineWidth = 5;
      circle(e.x, e.y, e.r + 18 + (0.85 - e.stT) * 40); ctx.stroke(); ctx.globalAlpha = 1;
    }
  },
  onDeath(e) {
    G.boss = null;
    for (let i = 0; i < 3; i++) dropPickup('heal', e.x, e.y, 14, rand(-120, 120), rand(-120, 120));
    for (let i = 0; i < G.ebullets.length; i++) G.ebullets[i].dead = true;  // the guardian's shots pop with it
    G.pendingMut++; G.menuT = Math.max(G.menuT, 1.3);
    setBanner('GUARDIAN POPPED', 'Sector ' + G.sector + ' secured · mutation incoming');
  },
  draw(e, fill, toP) {
    const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
    for (let i = 0; i < 8; i++) {
      const a = e.t * 0.8 + i * TAU / 8;
      orb(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6), r * 0.2, e.flash > 0 ? '#fff' : '#ff8cc6', e.line, 0.9);
    }
    orb(x, y, r, fill, e.line, 0.72);
    orb(x, y, r * 0.52, e.flash > 0 ? '#fff' : (e.hp < e.maxHp * 0.5 ? '#ff3b3b' : '#a61f6c'), e.line, 0.9);
    ctx.fillStyle = '#fff'; circle(x + Math.cos(toP) * r * 0.24, y + Math.sin(toP) * r * 0.24, r * 0.14); ctx.fill();
  }
});
