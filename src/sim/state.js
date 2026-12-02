// Per-run game state and the shared simulation infrastructure (pools, spatial grid, entity ids).
import { Pool } from '../core/pool.js';
import { Grid } from '../core/grid.js';
import { ARENA_R } from '../data/constants.js';

export let G = null;         // everything about the current run; rebuilt by newGame()
export function setGame(g) { G = g; }

let nextId = 1;
export function newId() { return nextId++; }
export function resetIds() { nextId = 1; }

// Recycled short-lived objects.
export const shotPool = new Pool(() => ({ hit: [] }));
export const ebPool = new Pool(() => ({}));
export const partPool = new Pool(() => ({}));
export const textPool = new Pool(() => ({}));

// Enemies are filed into 128 px cells; the grid covers the arena plus the ring enemies spawn in.
export const grid = new Grid(128, ARENA_R + 1500);
export const GRID_PAD = 24;  // enemies shift a little (separation, knockback) between grid rebuilds

// Query buffers form a stack because queries nest: explode() iterates its candidates, a hit chain-arcs, and the
// arc runs its own nearest-enemy query. Every pushBuf() must be matched by popBuf().
const bufStack = [];
let bufTop = 0;
export function pushBuf() {
  const b = bufStack[bufTop] || (bufStack[bufTop] = []);
  bufTop++;
  b.length = 0;
  return b;
}
export function popBuf() { bufTop--; }
export function resetBufs() { bufTop = 0; }
export function bufDepth() { return bufTop; }

export function rebuildGrid() {
  grid.clear();
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) if (!es[i].dead) grid.insert(es[i]);
}
