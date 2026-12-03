// Boss groups. Every boss-class enemy (sector guardians, their split-off heads, mini-bosses) joins the current
// group, which shares one health bar and title. Guardian groups move through phases at 66% and 33% of the
// group's health; when the last member pops the group is defeated (a guardian awards a mutation).
import { G } from './state.js';
import { dropPickup } from './combat.js';
import { setBanner } from './fx.js';
import { emit } from '../core/events.js';
import { rand } from '../core/rng.js';

export function aliveBosses() {
  for (let i = 0; i < G.bosses.length; i++) if (!G.bosses[i].dead) return true;
  return false;
}
// Called by spawnEnemy for boss-class types. Heads (spawned from a splitting boss) inherit the parent's share
// of the group maximum rather than adding to it.
export function joinBossGroup(e, def) {
  if (!aliveBosses()) {
    G.bosses.length = 0;
    G.bossMax = 0; G.bossPhase = 0; G.bossTitle = def.title || 'GUARDIAN'; G.bossGuardian = !!def.guardian;
  }
  G.bosses.push(e);
  if (!e.head) G.bossMax += e.maxHp;
}
export function bossFrac() {
  let hp = 0;
  for (let i = 0; i < G.bosses.length; i++) { const b = G.bosses[i]; if (!b.dead) hp += Math.max(0, b.hp); }
  return G.bossMax > 0 ? hp / G.bossMax : 0;
}
export function updateBossPhase() {
  if (!G.bossGuardian || !aliveBosses()) return;
  const f = bossFrac(), ph = f <= 0.33 ? 2 : f <= 0.66 ? 1 : 0;
  if (ph > G.bossPhase) {
    G.bossPhase = ph;
    setBanner(G.bossTitle, 'Phase ' + (ph + 1));
    emit('bossPhase', ph);
  }
}
// After a boss-class enemy pops: if it was the last of its group, the group is defeated.
export function bossKilled(e) {
  if (aliveBosses()) return;
  for (let i = 0; i < G.ebullets.length; i++) G.ebullets[i].dead = true;   // the boss's shots pop with it
  if (G.bossGuardian) {
    for (let i = 0; i < 3; i++) dropPickup('heal', e.x, e.y, 14, rand(-120, 120), rand(-120, 120));
    for (const p of G.players) p.pendingMut++;          // every player gets a mutation
    G.menuT = Math.max(G.menuT, 1.3);
    setBanner(G.bossTitle + ' POPPED', 'Sector ' + G.sector + ' secured · mutation incoming');
    emit('guardianDown', e);
  } else {
    for (let i = 0; i < 2; i++) dropPickup('heal', e.x, e.y, 14, rand(-90, 90), rand(-90, 90));
    dropPickup('prism', e.x, e.y, 0, rand(-60, 60), rand(-60, 60));
    setBanner(G.bossTitle + ' POPPED', 'Repairs and a prism dropped');
    emit('miniBossDown', e);
  }
}
