// Seeded simulation RNG (mulberry32). Every random decision that changes game state goes through here, so a
// run is reproducible from its seed: the smoke test relies on it, and daily seeded runs will too.
let a = 1;

export function seedRng(seed) { a = (seed >>> 0) || 1; }
export function rngState() { return a; }
export function newSeed() { return (Math.random() * 0xffffffff) >>> 0; }

export function rnd() {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function rand(lo, hi) { return lo + rnd() * (hi - lo); }
export function randi(lo, hi) { return Math.floor(rand(lo, hi + 1)); }
export function chance(p) { return rnd() < p; }
export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1)), t = arr[i];
    arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}
