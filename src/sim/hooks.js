// Effect hooks. Each effect (sim/effects/*.js) declares when it is active, as a predicate on the player's
// stats, and which events it handles. After every stat change the active lists are rebuilt, so the hot
// loops only call effects the current build actually has.
//
//   onTick(p, dt)            every simulation step while alive
//   onModify(p, m)           per step: scale m.dmg / m.rate / m.speed (dynamic bonuses)
//   onFire(p, info)          after each main-gun volley; info = { echo, age, ca, sa, col }
//   onHitMod(e, dmg, src)    before a hit lands; returns the new damage
//   onHit(e, dmg, src, proc) after a hit lands (proc: main gun, seeker or drone shot)
//   onKill(e)                an enemy popped
//   onHurt(p, dmg, absorbed) the player took a hit (dmg after shields; absorbed = shield lost)
//   onLethal(p)              the player would die; return true to prevent it
//   onDash(p)                a dash started
//   onDashMove(p, dt)        every step of a dash
//   onWaveClear(info)        a wave was cleared; info.sub collects banner text
//   onPickup(kind, k)        the player collected a pickup
//   onEnemyShot(b)           an enemy shot reached the player; return true if it was dealt with
//   onBlast(kind, x, y, r)   a player blast went off (kind: shell, mine)
export const HOOKS = ['onTick', 'onModify', 'onFire', 'onHitMod', 'onHit', 'onKill', 'onHurt', 'onLethal',
  'onDash', 'onDashMove', 'onWaveClear', 'onPickup', 'onEnemyShot', 'onBlast'];

const EFFECTS = [];
export const active = {};
for (const h of HOOKS) active[h] = [];

export function defineEffect(def) {
  for (const k in def) if (k !== 'id' && k !== 'when' && HOOKS.indexOf(k) < 0) throw new Error('unknown hook ' + k + ' in ' + def.id);
  EFFECTS.push(def);
  return def;
}
export function refreshEffects(s) {
  for (const h of HOOKS) active[h].length = 0;
  for (const e of EFFECTS) {
    if (e.when && !e.when(s)) continue;
    for (const h of HOOKS) if (e[h]) active[h].push(e);
  }
}
export function effectIds() { return EFFECTS.map(e => e.id); }
