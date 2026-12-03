// Unit checks for the engine pieces: spatial grid, pool compaction, seeded RNG, swept segment test, hooks.
import { Grid } from '../src/core/grid.js';
import { Pool, compact } from '../src/core/pool.js';
import { seedRng, rnd, rngState } from '../src/core/rng.js';
import { segDist2, SEG } from '../src/core/math.js';
import { defineEffect, refreshEffects } from '../src/sim/hooks.js';

let fails = 0;
function check(name, ok, detail) { if (!ok) { fails++; console.log('FAIL ' + name + (detail ? ' - ' + detail : '')); } }

// grid: every entity within range must come back from a query (no false negatives), including outside the
// covered square and for large radii
{
  let s = 7;
  const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const g = new Grid(128, 2550), ents = [];
  for (let i = 0; i < 600; i++) ents.push({ x: (r() * 2 - 1) * 3200, y: (r() * 2 - 1) * 3200, r: 5 + r() * 80 });
  for (const e of ents) g.insert(e);
  const out = [];
  let checked = 0;
  for (let q = 0; q < 400; q++) {
    const x = (r() * 2 - 1) * 3000, y = (r() * 2 - 1) * 3000, rad = r() * 700;
    g.query(x, y, rad, out);
    const got = new Set(out);
    for (const e of ents) {
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < rad + e.r) { checked++; if (!got.has(e)) { check('grid query finds every overlapping entity', false, `missed at d=${d.toFixed(1)} rad=${rad.toFixed(1)} er=${e.r.toFixed(1)}`); q = 1e9; break; } }
    }
  }
  check('grid queries exercised', checked > 1000, String(checked));
  g.clear();
  g.query(0, 0, 5000, out);
  check('grid clear empties every cell', out.length === 0, String(out.length));
}

// pool + compact keeps order and recycles the rest
{
  const pool = new Pool(() => ({}));
  const arr = [1, 2, 3, 4, 5, 6].map(v => ({ v, dead: v % 2 === 0 }));
  compact(arr, o => !o.dead, pool);
  check('compact keeps survivors in order', arr.map(o => o.v).join() === '1,3,5');
  check('compact returns the rest to the pool', pool.free.length === 3);
  const o = pool.get();
  check('pool hands back recycled objects', o.v === 6);
}

// seeded RNG reproduces its sequence
{
  seedRng(99); const a = [rnd(), rnd(), rnd()], st = rngState();
  seedRng(99); const b = [rnd(), rnd(), rnd()];
  check('seeded RNG is reproducible', a.join() === b.join() && rngState() === st);
  seedRng(100);
  check('different seeds differ', rnd() !== a[0]);
  let lo = 1, hi = 0; seedRng(5);
  for (let i = 0; i < 100000; i++) { const v = rnd(); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  check('RNG stays in [0,1)', lo >= 0 && hi < 1 && lo < 0.001 && hi > 0.999, lo + ' ' + hi);
}

// swept segment test
{
  check('segment passing through a circle centre', segDist2(0, 0, 100, 0, 50, 0) === 0 && Math.abs(SEG.t - 0.5) < 1e-12);
  check('segment passing beside a circle', Math.abs(segDist2(0, 0, 100, 0, 50, 7) - 49) < 1e-9);
  check('segment closest point clamps to the end', Math.abs(segDist2(0, 0, 10, 0, 20, 0) - 100) < 1e-9 && SEG.t === 1);
}

// hooks: only effects whose predicate holds are active, per player
{
  defineEffect({ id: 'unit-a', when: s => s.flagA, onTick() {} });
  defineEffect({ id: 'unit-b', onKill() {} });
  const p = { s: { flagA: false } }, q = { s: { flagA: true } };
  refreshEffects(p); refreshEffects(q);
  check('inactive effect is skipped', !p.active.onTick.some(e => e.id === 'unit-a') && p.active.onKill.some(e => e.id === 'unit-b'));
  check('active effect is listed', q.active.onTick.some(e => e.id === 'unit-a'));
  check('each player has their own active lists', p.active.onTick !== q.active.onTick && !p.active.onTick.some(e => e.id === 'unit-a'));
  let threw = false;
  try { defineEffect({ id: 'bad', onTypo() {} }); } catch (e) { threw = true; }
  check('unknown hook names are rejected', threw);
}

console.log(fails ? `units: FAIL (${fails})` : 'units: OK');
process.exit(fails ? 1 : 0);
