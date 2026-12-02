// Elite affixes. An elite rolls one affix (two from wave 11), shown as coloured pips above it.
//   shielded     a shield worth 35% of its HP that recharges after 4 s without damage
//   volatile     pops into a telegraphed blast a moment after dying
//   swift        35% faster
//   splitting    splits into two smaller copies when popped
//   regenerating heals 2.5% of max HP per second after 2 s without damage
//   orbiting     three indestructible shards circle it, blocking shots and hurting on contact
import { G } from './state.js';
import { rnd, rand } from '../core/rng.js';
import { TAU } from '../core/math.js';
import { addEHazard } from './ehazards.js';

export const AFFIX = {
  shielded: { name: 'Shielded', color: '#9fe8ff' },
  volatile: { name: 'Volatile', color: '#ff7a3c' },
  swift: { name: 'Swift', color: '#7dffb0' },
  splitting: { name: 'Splitting', color: '#ffd36a' },
  regen: { name: 'Regenerating', color: '#8dff7a' },
  orbiting: { name: 'Orbiting Shards', color: '#ff9ce0' }
};
export const AFFIX_IDS = Object.keys(AFFIX);
export const SHARD_R = 7, SHARD_N = 3;

export function affixCount(wave) { return wave >= 11 ? 2 : 1; }

// Roll and apply affixes to a freshly spawned elite (after its HP is final).
export function rollAffixes(e, forced) {
  const ids = forced ? forced.slice() : [];
  if (!forced) {
    const pool = AFFIX_IDS.slice(), n = affixCount(G.wave);
    while (ids.length < n && pool.length) ids.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  }
  e.affixes = ids;
  for (const id of ids) {
    if (id === 'shielded') { e.affShield = e.maxHp * 0.35; e.shield = Math.max(e.shield, e.affShield); e.shieldCap = Math.max(e.shieldCap, e.shield); }
    else if (id === 'swift') e.spd *= 1.35;
    else if (id === 'orbiting') e.shardA = rand(0, TAU);
  }
}
export function hasAffix(e, id) { return e.affixes !== null && e.affixes.indexOf(id) >= 0; }

export function affixTick(e, dt) {
  const quiet = G.time - e.lastHit;
  if (e.affShield > 0 && quiet > 4 && e.shield < e.affShield) e.shield = Math.min(e.affShield, e.shield + e.affShield * 0.12 * dt);
  if (hasAffix(e, 'regen') && quiet > 2 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.025 * dt);
  if (e.shardA !== undefined) e.shardA += dt * 2.2;
}
export function shardPos(e, i, out) {
  const a = e.shardA + i * TAU / SHARD_N, rr = e.r + 20;
  out.x = e.x + Math.cos(a) * rr; out.y = e.y + Math.sin(a) * rr;
  return out;
}

// On death: Volatile leaves a delayed blast; Splitting spawns two smaller copies (spawn passed in to avoid an
// import cycle).
export function affixDeath(e, spawn) {
  if (hasAffix(e, 'volatile')) addEHazard({ kind: 'blast', x: e.x, y: e.y, r: 70 + e.r, delay: 0.75, dmg: e.touch * 1.5 });
  if (hasAffix(e, 'splitting')) {
    for (let i = 0; i < 2; i++) {
      const a = rand(0, TAU);
      // copies spawn as non-elites, so scale from the base type: 35% of the elite's HP (x3) and 78% of its size (x1.35)
      const c = spawn(e.type, e.x + Math.cos(a) * e.r * 0.6, e.y + Math.sin(a) * e.r * 0.6, false, { hpScale: 0.35 * 3, rScale: 0.78 * 1.35, child: true });
      c.vx = Math.cos(a) * 200; c.vy = Math.sin(a) * 200; c.inside = e.inside;
    }
  }
}
