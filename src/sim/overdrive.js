// Overdrive: a meter charged by pops (bosses and elites charge more) that, when full, fires an active ability
// chosen by the player's dominant path (the path with the most points; before any points, the chassis' line).
import { G } from './state.js';
import { PATHS } from '../data/paths.js';
import { pathPoints } from './progression.js';
import { enemiesNear, playerHit, pulse, addHazard, heal } from './combat.js';
import { isUp } from './players.js';
import { ring, addBolt, setBanner, sound, shake } from './fx.js';
import { emit } from '../core/events.js';
import { rand, shuffle } from '../core/rng.js';
import { TAU } from '../core/math.js';

export const OD_MAX = 100;
export const OVERDRIVES = {
  ord: { name: 'BARRAGE', desc: 'Double fire rate and +2 pierce for 4 s.', dur: 4 },
  hull: { name: 'BULWARK', desc: 'Take 80% less damage and ignore knockback for 5 s.', dur: 5 },
  thr: { name: 'TIME SLOW', desc: 'Enemies and their shots move at 35% speed for 4 s.', dur: 4 },
  util: { name: 'NOVA CASCADE', desc: 'Five shockwaves over 2.5 s that also pop enemy shots.', dur: 2.5 },
  volt: { name: 'THUNDERCLAP', desc: 'Lightning strikes up to 12 enemies nearby and stuns them.', dur: 0.6 },
  alch: { name: 'FROST NOVA', desc: 'Freezes and poisons everything close for 2.5 s (bosses are slowed).', dur: 0.6 },
  hang: { name: 'AIRSTRIKE', desc: 'Eight mortar shells rain on nearby enemies.', dur: 1.5 },
  salv: { name: 'VACUUM', desc: 'Pulls in every pickup, repairs 25% and doubles XP for 6 s.', dur: 6 }
};
const CHASSIS_LINE = { scout: 'ord', gunner: 'ord', bulwark: 'hull', skimmer: 'thr', tinker: 'hang', sparker: 'volt', alchemist: 'alch', gambler: 'salv' };

// The path whose Overdrive the player would fire right now.
export function odPath(p) {
  let best = null, bv = 0;
  for (const P of PATHS) { const v = pathPoints(p, P); if (v > bv) { bv = v; best = P.id; } }
  return best || CHASSIS_LINE[p.chassis.id] || 'ord';
}
export function odActive(p, kind) { return p.odT > 0 && (!kind || p.odKind === kind); }

// Pops charge the popper's meter: about 1 + half the XP value, more for elites; a boss pop is worth a quarter.
export function chargeOD(e, p) {
  p = p || G.players[0];
  if (G.dead || !isUp(p) || p.odT > 0) return;
  const before = p.od;
  p.od = Math.min(OD_MAX, p.od + (e.boss ? 25 : 1 + e.xp * 0.5) * G.mod.od);
  if (before < OD_MAX && p.od >= OD_MAX) emit('odReady', p);
}

export function triggerOD(p) {
  p = p || G.players[0];
  if (G.dead || !isUp(p) || p.od < OD_MAX || p.odT > 0) return false;
  const kind = odPath(p), def = OVERDRIVES[kind], s = p.s;
  p.od = 0; p.odKind = kind; p.odT = def.dur; p.odStep = 0;
  setBanner('OVERDRIVE', def.name);
  ring(p.x, p.y, 160, '#ffe27a', 0.5); ring(p.x, p.y, 90, '#ffffff', 0.4);
  shake(6);
  if (kind === 'thr') G.warpT = Math.max(G.warpT, def.dur);
  else if (kind === 'volt') {
    const c = enemiesNear(p.x, p.y, 520).sort((a, b) => ((a.x - p.x) ** 2 + (a.y - p.y) ** 2) - ((b.x - p.x) ** 2 + (b.y - p.y) ** 2));
    for (let i = 0; i < Math.min(12, c.length); i++) {
      const e = c[i];
      addBolt(e.x + rand(-60, 60), e.y - 460, e.x, e.y, '#fff8b0', 0.3);
      if (!e.boss) e.frozT = Math.max(e.frozT, 0.8);
      playerHit(e, s.power * 5, 0, 0, 'arc', p);
    }
    sound('zap');
  } else if (kind === 'alch') {
    for (const e of enemiesNear(p.x, p.y, 360)) {
      if (e.boss) { e.slowT = 2.5; e.slowAmt = Math.max(e.slowAmt, 0.5); }
      else e.frozT = Math.max(e.frozT, 2.5);
      e.poisT = Math.max(e.poisT, 4); e.poisDps = Math.max(e.poisDps, s.power * 0.8);
    }
    ring(p.x, p.y, 360, '#d8f4ff', 0.6); sound('freeze');
  } else if (kind === 'hang') {
    let c = enemiesNear(p.x, p.y, 650);
    shuffle(c);
    for (let i = 0; i < 8; i++) {
      const t = c.length ? c[i % c.length] : null, a = rand(0, TAU), d = rand(80, 300);
      const x = t ? t.x + t.vx * 0.4 : p.x + Math.cos(a) * d, y = t ? t.y + t.vy * 0.4 : p.y + Math.sin(a) * d;
      addHazard({ kind: 'shell', x, y, r: 80, dmg: s.power * 3.2, life: 0.55 + i * 0.12, max: 0.55 + i * 0.12, owner: p.i });
    }
  } else if (kind === 'salv') {
    for (const k of G.pickups) k.vac = k.vac || 1e-3;
    heal(s.maxHp * 0.25, p);
  }
  emit('overdrive', kind, p);
  return true;
}

// Per step while an Overdrive runs (the main loop calls it before the player moves).
export function updateOD(dt, p) {
  p = p || G.players[0];
  if (p.odT <= 0) return;
  if (p.odKind === 'util') {
    // five shockwaves at 0.5 s intervals
    const due = Math.floor((OVERDRIVES.util.dur - p.odT) / 0.5) + 1;
    while (p.odStep < Math.min(5, due)) { p.odStep++; pulse(p.x, p.y, 230, p.s.power * 3 + 20, '#ffe9a8', p); }
  }
  p.odT -= dt;
  if (p.odT <= 0) {
    p.odT = 0;
    emit('overdriveEnd', p.odKind, p);
  }
}
// Damage and knockback multipliers while Bulwark runs.
export function guardK(p) {
  return (p.odT > 0 && p.odKind === 'hull' ? 0.2 : 1) * (p.s.citadel && p.stillT > 0.5 ? 0.5 : 1);   // Bulwark; Citadel
}
export function knockK(p) { return p.s.knockTaken * (p.odT > 0 && p.odKind === 'hull' ? 0 : 1); }
