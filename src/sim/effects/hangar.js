// HANGAR path behaviour: Mine Layer, Turret Drop and Siege Battery. Wingman drones are a core system
// (sim/allies.js) because drones and turrets share their targeting and firing.
import { defineEffect } from '../hooks.js';
import { G } from '../state.js';
import { enemiesNear, addHazard, countKind } from '../combat.js';
import { sound } from '../fx.js';
import { shuffle } from '../../core/rng.js';
import { crand } from '../../core/math.js';

defineEffect({
  id: 'mines', when: s => s.mineCd > 0,
  onTick(p, dt) {
    const s = p.s;
    p.mineT -= dt;
    if (p.mineT > 0) return;
    p.mineT = s.mineCd;
    if (G.enemies.length && countKind(G.hazards, 'mine') < 14) {
      addHazard({ kind: 'mine', x: p.x - Math.cos(p.aim) * (p.r + 8), y: p.y - Math.sin(p.aim) * (p.r + 8), r: 80, dmg: s.mineDmg,
        life: 22, max: 22, delay: 0.5, t: crand(0, 3), owner: p.i });
      sound('mine');
    }
  }
});

defineEffect({
  id: 'turrets', when: s => s.turretN > 0,
  onDash(p) {
    const ts = [];
    for (const a of G.allies) if (a.kind === 'turret' && !a.dead && a.owner === p.i) ts.push(a);
    while (ts.length >= p.s.turretN) ts.shift().dead = true;   // the player's oldest turret makes room
    G.allies.push({ kind: 'turret', x: p.x, y: p.y, px: p.x, py: p.y, aim: p.aim, cd: 0.25, life: 7, max: 7, slot: 0, dead: false, owner: p.i, nid: G.nid = (G.nid + 1) & 0xffff });
  }
});

defineEffect({
  id: 'siege', when: s => s.siege,
  onTick(p, dt) {
    p.siegeT -= dt;
    if (p.siegeT > 0) return;
    const c = enemiesNear(p.x, p.y, 650);
    if (!c.length) { p.siegeT = 0.4; return; }
    shuffle(c);
    const n = p.s.carpet ? 6 : 3;                 // Carpet Bombing: six strikes, every 2.2 s
    for (let i = 0; i < Math.min(n, c.length); i++) {
      addHazard({ kind: 'shell', x: c[i].x + c[i].vx * 0.5, y: c[i].y + c[i].vy * 0.5, r: 72, dmg: p.s.siegeDmg, life: 0.85, max: 0.85, owner: p.i });
    }
    p.siegeT = p.s.carpet ? 2.2 : 3;
  }
});
