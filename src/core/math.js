// Pure maths helpers. `crand` is the cosmetic random source (particles, audio, background): it never feeds
// the simulation, so the seeded simulation RNG (core/rng.js) stays reproducible with or without rendering.
export const TAU = Math.PI * 2;

export function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export function crand(a, b) { return a + Math.random() * (b - a); }

// Closest approach of segment (ax,ay)->(ax+mx,ay+my) to point (cx,cy): sets SEG.t (0..1) and returns the
// squared distance.
export const SEG = { t: 0 };
export function segDist2(ax, ay, mx, my, cx, cy) {
  const ml = mx * mx + my * my;
  let t = ml > 0 ? ((cx - ax) * mx + (cy - ay) * my) / ml : 0;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  SEG.t = t;
  const qx = ax + mx * t - cx, qy = ay + my * t - cy;
  return qx * qx + qy * qy;
}
