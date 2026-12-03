// Player creation, stat refresh, upgrade purchases and mutation picks. Pure simulation: the upgrade and
// mutation menus (ui/menus.js) and the headless bot both call into here.
import { NODE, PATHS } from '../data/paths.js';
import { MUTS, ALL_MUTS, MUT_BY_ID, MUT_PATH } from '../data/mutations.js';
import { FUSIONS, fusionReady } from '../data/fusions.js';
import { ROMAN } from '../data/constants.js';
import { computeStats } from './stats.js';
import { refreshEffects } from './hooks.js';
import { shuffle, rnd } from '../core/rng.js';
import { emit } from '../core/events.js';

// i: the player's index in G.players. Player 0 reads the shared local input and options; the others get
// records of their own (core/input.js).
export function newPlayer(ch, i) {
  const up = {}, mut = {};
  for (const id in NODE) up[id] = 0;
  for (const m of ALL_MUTS) mut[m.id] = 0;
  if (ch.start) for (const id in ch.start) up[id] = ch.start[id];
  const p = {
    chassis: ch, x: 0, y: 0, vx: 0, vy: 0, r: 18, aim: 0, hp: 100, shield: 0, shieldDelay: 0,
    xp: 0, level: 1, xpNext: 13, points: ch.pts === undefined ? 1 : ch.pts, up: up, mut: mut,
    fireCd: 0, charges: 1, dashCd: 0, dashT: 0, dashX: 1, dashY: 0, invuln: 0, hurtFlash: 0,
    seekCd: 1, novaCd: 3, orbitA: 0, recoil: 0, trailT: 0, firing: false,
    shotCount: 0, echoT: 0, blood: 0, bloodT: 0, spineCd: 0, nhCd: 0, phoenixReady: false, midasCount: 0,
    mineT: 1, siegeT: 2, stormT: 1, fieldT: 0, lureT: 3, haloT: 1, burnT: 0, vampBudget: 10,
    slipOn: false, adrenOn: false, dynD: 1, dynR: 1, dynS: 1, s: {},
    mercy: 0, px: 0, py: 0, dashMove: false, ghostAcc: 0, stormAcc: 0,
    od: 0, odT: 0, odKind: '', odStep: 0, sqK: 0, sqA: 0, sqT0: 0,
    i: i || 0, input: null, opt: null, active: null, pendingMut: ch.mut ? 1 : 0,
    down: false, out: false, downT: 0, revT: 0, tetherK: 1, lure: null,
    ghost: false, gone: false, ghostT: 0, ghostHp: 0, ghostOut: false, joining: false
  };
  recalc(p);
  p.hp = p.s.maxHp; p.charges = p.s.dashMax; p.shield = p.s.maxShield;
  return p;
}

export function recalc(p) {
  const s = computeStats(p);
  refreshEffects(p);
  p.r = s.radius;
  if (p.hp > s.maxHp) p.hp = s.maxHp;
  if (p.shield > s.maxShield) p.shield = s.maxShield;
  if (p.charges > s.dashMax) p.charges = s.dashMax;
}
// Recalculate, and grant any max-integrity increase as healing.
export function applyRecalc(p) {
  const before = p.s.maxHp || 0;
  recalc(p);
  if (p.s.maxHp > before) p.hp = Math.min(p.s.maxHp, p.hp + (p.s.maxHp - before));
}

export function pathPoints(p, P) {
  let t = 0;
  for (const n of P.nodes) t += p.up[n.id];
  for (const c of P.caps) t += p.up[c.id];
  for (const a of P.asc) t += p.up[a.id];
  return t;
}
// 'ok' | 'max' | 'excl' (other evolution taken) | 'lock' (path points short) | 'pts' (no points)
export function nodeState(p, id) {
  const N = NODE[id], t = p.up[id];
  if (t >= N.def.max) return 'max';
  if (N.cap) for (const c of N.path.caps) if (p.up[c.id] > 0) return 'excl';
  if (N.asc && !p.up[N.parent]) {           // an ascension needs its own evolution
    for (const c of N.path.caps) if (c.id !== N.parent && p.up[c.id] > 0) return 'excl';
    return 'lock';
  }
  if (pathPoints(p, N.path) < N.def.req) return 'lock';
  if (p.points <= 0) return 'pts';
  return 'ok';
}
export function mutCount(p) { let n = 0; for (const k in p.mut) if (p.mut[k]) n++; return n; }

// Build name from the top two paths, e.g. "IRON GUNNER MK III".
export function buildInfo(p) {
  const arr = [];
  let total = 0;
  for (let i = 0; i < PATHS.length; i++) { const v = pathPoints(p, PATHS[i]); arr.push({ i, v }); total += v; }
  arr.sort((a, b) => (b.v - a.v) || (a.i - b.i));
  const mk = ' MK ' + ROMAN[Math.min(ROMAN.length - 1, Math.floor(total / 4))];
  if (arr[0].v === 0) return { title: p.chassis.name.toUpperCase() + mk, color: p.chassis.color, total: 0 };
  const P = PATHS[arr[0].i], Q = arr[1].v >= 2 ? PATHS[arr[1].i] : null;
  return { title: (Q ? Q.adj + ' ' : '') + P.title + mk, color: P.color, total };
}

// Spend a point on a node. Returns false if it can't be bought.
export function buyNode(p, id) {
  if (!NODE[id] || nodeState(p, id) !== 'ok') return false;
  p.up[id]++; p.points--;
  applyRecalc(p);
  if (id === 'film' || id === 'scrap') p.shield = p.s.maxShield;
  if (id === 'phoenix') p.phoenixReady = true;
  if (id === 'phase') p.charges = p.s.dashMax;
  if (NODE[id].cap || NODE[id].asc) emit('evolve', id, p);
  return true;
}

// Up to three picks the player doesn't own yet. If a fusion is ready, one slot is always a fusion (fusions are
// the payoff for committing to two lines); the rest are drawn by weight, leaning toward mutations that suit
// the paths the player has invested in. `exclude` (ids) keeps a reroll from repeating the last offer.
export function fusionsReady(p) { return FUSIONS.filter(f => !p.mut[f.id] && fusionReady(p, f)); }
export function mutationWeight(p, m) {
  if (m.fusion) return 4;
  const P = PATHS.find(x => x.id === MUT_PATH[m.id]);
  return 1 + (P ? 0.15 * pathPoints(p, P) : 0);
}
export function offerMutations(p, exclude) {
  const ex = exclude || [];
  const out = [];
  let fus = fusionsReady(p).filter(f => ex.indexOf(f.id) < 0);
  if (!fus.length) fus = fusionsReady(p);            // never hide a ready fusion just because it was rerolled
  if (fus.length) out.push(shuffle(fus.slice())[0]);
  let pool = MUTS.filter(m => !p.mut[m.id] && ex.indexOf(m.id) < 0);
  if (pool.length + out.length < 3) pool = MUTS.filter(m => !p.mut[m.id]);
  pool = pool.filter(m => out.indexOf(m) < 0);
  while (out.length < 3 && pool.length) {
    let tot = 0;
    for (const m of pool) tot += mutationWeight(p, m);
    let roll = rnd() * tot, k = 0;
    for (; k < pool.length - 1; k++) { roll -= mutationWeight(p, pool[k]); if (roll <= 0) break; }
    out.push(pool.splice(k, 1)[0]);
  }
  return out;
}
// Spend a point to redraw the offer. Returns the new offer, or null without a point to spend.
export function rerollMutations(p, current) {
  if (p.points < 1) return null;
  p.points--;
  return offerMutations(p, current.map(m => m.id));
}
export function takeMutation(p, id) {
  if (!MUT_BY_ID[id] || p.mut[id]) return false;
  p.mut[id] = 1;
  applyRecalc(p);
  return true;
}
