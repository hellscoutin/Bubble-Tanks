// Splitter: a slow, weaving bubble carrying mites, which scatter when it pops (five from an elite).
import { defineEnemy, steer } from './registry.js';
import { spawnEnemy } from './update.js';
import { rand } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { orb } from '../../render/gfx.js';

defineEnemy({
  id: 'splitter', r: 25, hp: 62, spd: 84, touch: 12, xp: 6, mass: 2.2, cost: 4, fill: '#ffa53d', line: '#ffe2bd',
  unlock: { wave: 3, w: 2.5 },
  update(e, c) {
    const a = Math.atan2(c.dy, c.dx) + Math.sin(e.t * 1.6 + e.bob) * 0.45;
    steer(e, Math.cos(a), Math.sin(a), e.spd, c.dt, 3);
  },
  onDeath(e) {
    const n = e.elite ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(0, 0.6);
      const m = spawnEnemy('mite', e.x + Math.cos(a) * 10, e.y + Math.sin(a) * 10, false);
      m.vx = Math.cos(a) * 260; m.vy = Math.sin(a) * 260; m.inside = e.inside;
    }
  },
  draw(e, fill) {
    orb(e.x, e.y, e.r, fill, e.line, 0.5);
    for (let i = 0; i < 3; i++) {                                         // visible cargo of mites
      const a = e.t * 1.3 + i * TAU / 3;
      orb(e.x + Math.cos(a) * e.r * 0.42, e.y + Math.sin(a) * e.r * 0.42, e.r * 0.34, e.flash > 0 ? '#fff' : '#ffc14d', '#fff0c8', 0.9);
    }
  }
});
