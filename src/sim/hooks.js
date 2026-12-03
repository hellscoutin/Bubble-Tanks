// Effect hooks. Each effect (sim/effects/*.js) declares when it is active, as a predicate on a player's stats,
// and which events it handles. Every player has their own active lists (p.active), rebuilt after each stat
// change, so the hot loops only call effects that player's build actually has. Every hook gets the owning
// player first: the one firing, hit, hurt, collecting, or credited with the hit or the pop.
//
//   onTick(p, dt)               every simulation step while the player is up
//   onModify(p, m)              per step: scale m.dmg / m.rate / m.speed (dynamic bonuses)
//   onFire(p, info)             after each main-gun volley; info = { echo, age, ca, sa, col }
//   onHitMod(p, e, dmg, src)    before p's hit lands; returns the new damage
//   onHit(p, e, dmg, src, proc) after p's hit lands (proc: main gun, seeker or drone shot)
//   onKill(p, e)                p popped an enemy
//   onAnyKill(p, e)             a teammate popped one (team-wide effects; never called with one player)
//   onHurt(p, dmg, absorbed)    p took a hit (dmg after shields; absorbed = shield lost)
//   onLethal(p)                 p would go down; return true to prevent it
//   onDash(p)                   p started a dash
//   onDashMove(p, dt)           every step of a dash
//   onWaveClear(p, info)        a wave was cleared; info.sub collects banner text
//   onPickup(p, kind, k)        p collected a pickup
//   onEnemyShot(p, b)           an enemy shot reached p; return true if it was dealt with
//   onBlast(p, kind, x, y, r)   one of p's blasts went off (kind: shell, mine)
export const HOOKS = ['onTick', 'onModify', 'onFire', 'onHitMod', 'onHit', 'onKill', 'onAnyKill', 'onHurt', 'onLethal',
  'onDash', 'onDashMove', 'onWaveClear', 'onPickup', 'onEnemyShot', 'onBlast'];

const EFFECTS = [];
export function newActive() { const a = {}; for (const h of HOOKS) a[h] = []; return a; }

export function defineEffect(def) {
  for (const k in def) if (k !== 'id' && k !== 'when' && HOOKS.indexOf(k) < 0) throw new Error('unknown hook ' + k + ' in ' + def.id);
  EFFECTS.push(def);
  return def;
}
// Rebuild one player's active lists from their stats (p.s).
export function refreshEffects(p) {
  const active = p.active || (p.active = newActive()), s = p.s;
  for (const h of HOOKS) active[h].length = 0;
  for (const e of EFFECTS) {
    if (e.when && !e.when(s)) continue;
    for (const h of HOOKS) if (e[h]) active[h].push(e);
  }
}
export function effectIds() { return EFFECTS.map(e => e.id); }
