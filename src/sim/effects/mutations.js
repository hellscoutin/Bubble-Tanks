// Mutation behaviour. Pure-stat mutations (Glass Cannon, Bubble Bloat, Titan Frame...) need no effect.
import { defineEffect } from '../hooks.js';
import { G } from '../state.js';
import { spawnShot, pulse, heal } from '../combat.js';
import { ring, sound } from '../fx.js';
import { rnd, rand } from '../../core/rng.js';
import { clamp, TAU } from '../../core/math.js';

defineEffect({
  id: 'rearGuard', when: s => s.rear,
  onFire(p, f) {
    const s = p.s;
    spawnShot('main', p.x - f.ca * (p.r + 6), p.y - f.sa * (p.r + 6), p.aim + Math.PI, s.bspeed, s.bsize, s.dmg, s.pierce, s.blife, f.col,
      { knock: s.knock, cluster: s.cluster, bounce: s.bounce, owner: p.i });
  }
});

defineEffect({
  id: 'scattershot', when: s => s.scatter,
  onFire(p, f) {
    const s = p.s;
    for (let i = -1; i <= 1; i++) {
      spawnShot('main', p.x + f.ca * (p.r + 8), p.y + f.sa * (p.r + 8), p.aim + i * 0.28 + rand(-0.06, 0.06),
        s.bspeed * 0.85, 4, s.power * 0.35, 0, 0.32, f.col, { knock: 30, owner: p.i });
    }
  }
});

defineEffect({
  id: 'echoChamber', when: s => s.echo,
  onFire(p, f) { if (!f.echo && rnd() < 0.25) p.echoT = 0.08; }
});

defineEffect({
  id: 'kinetic', when: s => s.kinetic,
  onModify(p, m) { m.dmg *= 1 + 0.4 * clamp(Math.hypot(p.vx, p.vy) / p.s.speed, 0, 1); }
});

defineEffect({
  id: 'adrenaline', when: s => s.adren,
  onModify(p, m) { if (p.hp < p.s.maxHp * 0.4) { p.adrenOn = true; m.rate *= 1.4; m.speed *= 1.2; } }
});

defineEffect({
  id: 'bloodlust', when: s => s.blood,
  onModify(p, m) { if (p.blood > 0) m.rate *= 1 + 0.04 * p.blood; },
  onTick(p, dt) { if (p.bloodT > 0) { p.bloodT -= dt; if (p.bloodT <= 0) p.blood = 0; } },
  onKill(p) { if (G.dead) return; p.blood = Math.min(10, p.blood + 1); p.bloodT = 4; }
});

defineEffect({
  id: 'shrapnel', when: s => s.shrap,
  onKill(p, e) {
    const a = rand(0, TAU), pw = p.s.power;
    for (let i = 0; i < 4; i++) spawnShot('shard', e.x, e.y, a + i * TAU / 4, 430, 4, pw * 0.6, 0, 0.45, '#e6ecf2', { knock: 40, owner: p.i });
  }
});

defineEffect({
  id: 'mirrorFilm', when: s => s.mirror,
  onEnemyShot(p, b) {
    if (rnd() >= 0.3) return false;
    spawnShot('shard', b.x, b.y, Math.atan2(-b.vy, -b.vx), 520, 6, p.s.power * 1.5, 1, 1.2, '#ffffff', { knock: 60, owner: p.i });
    ring(b.x, b.y, 22, '#ffffff', 0.2); sound('hit');
    return true;
  }
});

defineEffect({
  id: 'novaHeart', when: s => s.novaheart,
  onTick(p, dt) { p.nhCd -= dt; },
  onHurt(p) {
    if (p.nhCd > 0) return;
    p.nhCd = 2;
    pulse(p.x, p.y, 130, p.s.power * 1.5 + 10, '#ffc2dc', p);
  }
});

defineEffect({
  id: 'vampire', when: s => s.vamp,
  onTick(p, dt) { p.vampBudget = Math.min(10, p.vampBudget + 10 * dt); },
  onHit(p, e, dmg) {
    if (p.vampBudget > 0 && !G.dead) { const hv = Math.min(p.vampBudget, dmg * 0.03); p.vampBudget -= hv; heal(hv, p); }
  }
});
