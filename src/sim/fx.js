// Visual state that lives in the run (particles, floating numbers, shake, banner) plus the sound and hit-stop
// requests. Particles use the cosmetic random source, so they never disturb the seeded simulation.
import { G, partPool, textPool } from './state.js';
import { crand, TAU } from '../core/math.js';
import { emit } from '../core/events.js';
import { PART_SOFT, PART_HARD, TEXT_CAP } from '../data/constants.js';

// Cosmetic dots, bubbles and ghosts give way first; rings and bolts carry feedback (level-up, freeze, arcs)
// so they keep a reserve above the soft cap.
export function addPart(x, y, vx, vy, life, r, color, kind) {
  kind = kind || 'dot';
  const n = G.parts.length;
  if (n >= PART_HARD || (n >= PART_SOFT && kind !== 'ring' && kind !== 'bolt')) return;
  const q = partPool.get();
  q.x = x; q.y = y; q.vx = vx; q.vy = vy; q.life = life; q.max = life; q.r = r; q.color = color; q.kind = kind;
  q.seed = Math.random();
  G.parts.push(q);
}
export function burst(x, y, color, n, speed, size) {
  for (let i = 0; i < n; i++) {
    const a = crand(0, TAU), s = crand(0.25, 1) * speed;
    addPart(x, y, Math.cos(a) * s, Math.sin(a) * s, crand(0.25, 0.6), crand(0.5, 1) * size, color, 'dot');
  }
}
export function ring(x, y, r, color, life) { addPart(x, y, r, 0, life || 0.35, r, color, 'ring'); }
export function addBolt(x1, y1, x2, y2, color, life) { addPart(x1, y1, x2, y2, life || 0.16, 0, color, 'bolt'); }
export function addText(x, y, txt, color, size) {
  if (G.texts.length > TEXT_CAP) textPool.put(G.texts.shift());
  const t = textPool.get();
  t.x = x + crand(-6, 6); t.y = y; t.txt = txt; t.color = color || '#fff'; t.size = size || 13; t.life = 0.7; t.max = 0.7;
  G.texts.push(t);
}
// Add screen trauma (a: the old 0..18 shake scale); kick: an optional directional shove in screen px.
export function shake(a, kx, ky) {
  G.trauma = Math.min(1, G.trauma + a / 22);
  if (kx !== undefined) { G.kickX += kx; G.kickY += ky; }
}
export function setBanner(text, sub) { G.banner = { text: text, sub: sub || '', t: 0, dur: 2.4 }; }
// x: world x of the source, for stereo panning (optional)
export function sound(name, size, x) { emit('sfx', name, size, x); }

// Frame-rate independent emission: how many particles to emit this step at `rate` per second.
export function emitCount(obj, key, rate, dt) {
  const a = (obj[key] || 0) + rate * dt, n = Math.floor(a);
  obj[key] = a - n;
  return n;
}

// Small stops are rate limited so fast builds don't stutter, but a bigger stop (an elite popping right after
// the crit that hit it) always gets through. Hit-stop runs on real time (see ui/loop.js).
export function hitStop(sec, cd) {
  if (G.hitStopCd > 0 && sec < 0.1 && sec <= G.hitStopLast) return;
  G.hitStop = Math.max(G.hitStop, sec);
  G.hitStopCd = cd || 0.3;
  G.hitStopLast = sec;
}

export function updateParts(dt) {
  const ps = G.parts;
  for (let i = 0; i < ps.length; i++) {
    const q = ps[i];
    q.life -= dt;
    if (q.kind === 'bolt') q.seed = Math.random(); // re-jag lightning each step (render stays deterministic)
    else if (q.kind === 'dot' || q.kind === 'bub') {
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.vx *= Math.max(0, 1 - 3 * dt); q.vy *= Math.max(0, 1 - 3 * dt);
    }
  }
  const ts = G.texts;
  for (let i = 0; i < ts.length; i++) { ts[i].life -= dt; ts[i].y -= 34 * dt; }
}
