// Proves the declarative modifier engine (src/sim/stats.js) reproduces the old hand-written recalc() for
// every chassis and random builds: same keys, same values (to floating-point rounding).
import { computeStats } from '../src/sim/stats.js';
import { NODE, PATHS } from '../src/data/paths.js';
import { MUTS } from '../src/data/mutations.js';
import { CHASSIS } from '../src/data/chassis.js';
import { legacyRecalc, LEGACY_CHASSIS } from './fixtures/legacy-recalc.mjs';

let seed = 12345;
function r() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

function randomBuild(density) {
  const up = {}, mut = {};
  for (const id in NODE) up[id] = 0;
  for (const P of PATHS) {
    for (const n of P.nodes) if (r() < density) up[n.id] = 1 + Math.floor(r() * n.max);
    if (r() < density) up[P.caps[Math.floor(r() * 2)].id] = 1;   // evolutions are exclusive per path
  }
  for (const m of MUTS) mut[m.id] = r() < density * 0.5 ? 1 : 0;
  return { up, mut };
}

const BUILDS = 4000;
let checked = 0, worst = 0, worstAt = '';
const failures = [];
for (let i = 0; i < BUILDS; i++) {
  const ch = CHASSIS[i % CHASSIS.length];
  const { up, mut } = randomBuild(i < 8 ? (i % 2) : (0.15 + 0.8 * r()));  // first builds: empty and full
  const p = { chassis: ch, up, mut, s: {} };
  const s = computeStats(p);
  const L = legacyRecalc(up, mut, LEGACY_CHASSIS[ch.id]);
  const pairs = Object.entries(L.s);
  pairs.push(['radius', L.r]);
  for (const [k, want] of pairs) {
    const got = s[k];
    checked++;
    if (typeof want === 'boolean') { if (got !== want) failures.push(`${k}: want ${want} got ${got}`); continue; }
    const err = Math.abs(got - want) / Math.max(1, Math.abs(want));
    if (!(err <= 1e-9)) failures.push(`${ch.id} ${k}: want ${want} got ${got} (${JSON.stringify(up)} ${JSON.stringify(mut)})`);
    if (err > worst) { worst = err; worstAt = k; }
  }
}
if (failures.length) {
  console.log(failures.slice(0, 20).join('\n'));
  console.log(`stats parity: FAIL (${failures.length} mismatches)`);
  process.exit(1);
}
console.log(`stats parity: OK, ${BUILDS} builds x all stats (${checked} values), worst relative error ${worst.toExponential(1)} (${worstAt})`);
