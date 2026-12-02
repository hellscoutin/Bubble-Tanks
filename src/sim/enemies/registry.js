// Enemy registry. Each archetype is one file that calls defineEnemy() with:
//   stats:      r, hp, spd, touch, xp, mass, cost, fill, line
//   unlock:     { wave, w }  first wave it joins the spawn pool and its weight (omit for summoned-only types)
//   init(e)     optional, after spawn
//   update(e, c)            AI for one step; c = { dt, d, nx, ny, dx, dy, sm, onLure, sc } (target-relative)
//   draw(e, fill, toP)      body, in world space; fill is already white while the enemy flashes
//   telegraph(e)            optional, drawn under all enemies (wind-up lines and rings)
//   lunging(e)              optional, true while a charge doubles contact damage
//   onDeath(e)              optional, after loot and kill effects
export const ENEMY = {};
export const UNLOCK = [];  // spawn pool entries, ordered by unlock wave (the first is the budget filler)

export function defineEnemy(def) {
  ENEMY[def.id] = def;
  if (def.unlock) {
    UNLOCK.push({ type: def.id, wave: def.unlock.wave, w: def.unlock.w });
    UNLOCK.sort((a, b) => a.wave - b.wave);
  }
  return def;
}

// Ease velocity toward (tx,ty)*speed at rate k.
export function steer(e, tx, ty, speed, dt, k) {
  const t = Math.min(1, (k || 3.5) * dt);
  e.vx += (tx * speed - e.vx) * t;
  e.vy += (ty * speed - e.vy) * t;
}
