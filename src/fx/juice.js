// Feedback for what the simulation announces on the event bus: damage numbers, pop bursts, sounds, hit-stop,
// slow-motion, screen shake, flashes and (where supported and enabled) vibration. None of it changes the
// outcome of a run, so the headless test can attach it or leave it off.
import { on } from '../core/events.js';
import { opt } from '../core/input.js';
import { crand } from '../core/math.js';
import { G } from '../sim/state.js';
import { burst, ring, addText, shake, sound, hitStop, setBanner } from '../sim/fx.js';
import { NODE } from '../data/paths.js';

function vibrate(ms) {
  if (!opt.vibrate) return;
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* unsupported */ }
}

// Per real-time frame while playing: the low-integrity heartbeat quickens as integrity falls.
let beatT = 0;
export function tickJuice(dt) {
  if (!G || G.dead) return;
  const p = G.player, f = p.hp / p.s.maxHp;
  if (f >= 0.3 || !opt.heartbeat) { beatT = 0; return; }
  beatT -= dt;
  if (beatT <= 0) { sound('heart'); beatT = 0.45 + 0.9 * (f / 0.3); }
}

export function attachJuice() {
  on('enemyHit', (e, dmg, crit, shielded) => {
    const n = String(Math.max(1, Math.round(dmg)));
    if (crit && (e.elite || e.boss)) hitStop(0.04, 0.35);
    if (shielded) addText(e.x, e.y - e.r - 4, n, '#9fe8ff', crit ? 15 : 12);
    else if (crit) addText(e.x, e.y - e.r - 6, n + '!', '#ffe27a', 17);
    else addText(e.x, e.y - e.r - 4, n, dmg >= 25 ? '#fff3c4' : '#ffffff', dmg >= 25 ? 15 : 12);
  });

  on('enemyKilled', (e) => {
    burst(e.x, e.y, e.fill, Math.min(26, 6 + Math.floor(e.r * 0.6)), 150 + e.r * 3, 2.5 + e.r * 0.09);
    ring(e.x, e.y, e.r * 1.9, e.line, 0.3);
    if (e.boss) { sound('boom'); shake(10); }
    else {
      if (e.r > 30) { sound('boom', 0, e.x); shake(6); } else sound('pop', e.r, e.x);
      if (e.elite) hitStop(0.07, 0.35);
    }
  });

  // online, another player's hit, evolution or Overdrive is theirs to feel, not this screen's
  const notMine = (p) => G.online && p && p !== G.player;
  on('playerHurt', (taken, dmg, absorbed, sx, sy) => {
    if (notMine(G.lastHurt)) return;
    const p = G.player;
    if (taken >= 15) hitStop(0.05, 0.4);
    if (absorbed > 0) ring(p.x, p.y, p.r + 16, '#bff3ff', 0.22);
    let kx = 0, ky = 0;
    if (sx !== undefined) {
      // a red arc at the screen edge points at where the hit came from; the view kicks away from it
      const a = Math.atan2(sy - p.y, sx - p.x), k = Math.min(1, 0.35 + taken / 25);
      G.hurtArcs.push({ a, t: 0.9, max: 0.9, k });
      if (G.hurtArcs.length > 6) G.hurtArcs.shift();
      kx = -Math.cos(a) * 9 * k; ky = -Math.sin(a) * 9 * k;
    }
    if (dmg > 0) {
      G.flash = Math.max(G.flash, 0.28);
      shake(4 + dmg * 0.35, kx, ky);
      addText(p.x, p.y - p.r - 10, '-' + Math.max(1, Math.round(dmg)), '#ff8a8a', 15);
      vibrate(dmg >= 15 ? 45 : 20);
    }
    sound('hurt');
  });

  on('playerDied', () => {
    const p = G.player;
    burst(p.x, p.y, '#bff3ff', 44, 460, 5);
    ring(p.x, p.y, 130, '#ffffff', 0.6); ring(p.x, p.y, 70, G.build.color, 0.4);
    shake(18); sound('over');
    vibrate(250);
  });

  on('phoenix', (p) => {
    burst(p.x, p.y, '#ffb347', 30, 380, 4);
    G.flash = 0.4; sound('level');
    vibrate([40, 30, 80]);
  });

  on('levelUp', () => {
    const p = G.player;
    sound('level');
    ring(p.x, p.y, 90, '#ffe27a', 0.5);
    addText(p.x, p.y - p.r - 22, 'LEVEL UP', '#ffe27a', 17);
  });

  // the last member of a boss group popped
  on('guardianDown', (e) => {
    shake(18); sound('bigboom'); G.flash = 0.5;
    for (let i = 0; i < 5; i++) ring(e.x + crand(-50, 50), e.y + crand(-50, 50), crand(80, 190), '#ffffff', 0.5 + i * 0.08);
    burst(e.x, e.y, '#ffffff', 40, 420, 5);
    hitStop(0.15, 0.5); G.slowT = 0.6;
    vibrate([60, 40, 120]);
  });
  on('miniBossDown', (e) => {
    shake(12); sound('bigboom'); G.flash = 0.3;
    for (let i = 0; i < 3; i++) ring(e.x, e.y, 70 + i * 50, '#ffe27a', 0.45 + i * 0.08);
    burst(e.x, e.y, '#ffe9a8', 26, 340, 4);
    hitStop(0.1, 0.5); G.slowT = 0.3;
    vibrate([40, 30, 80]);
  });
  on('bossPhase', () => {
    shake(8); sound('warn'); G.flash = Math.max(G.flash, 0.25);
    for (const b of G.bosses) if (!b.dead) ring(b.x, b.y, b.r * 2.4, '#ffffff', 0.5);
    vibrate(60);
  });
  on('enemyShieldBreak', (e) => { ring(e.x, e.y, e.r + 12, '#9fe8ff', 0.3); sound('freeze'); });

  // the evolution moment: flash, expanding rings, a beat of slow motion and a banner
  on('evolve', (id, who) => {
    if (notMine(who)) return;
    const p = G.player, N = NODE[id];
    G.flash = Math.max(G.flash, 0.45); G.slowT = Math.max(G.slowT, 0.5);
    for (let i = 0; i < 3; i++) ring(p.x, p.y, 70 + i * 70, i === 1 ? '#ffffff' : N.path.color, 0.55 + i * 0.12);
    burst(p.x, p.y, N.path.color, 24, 320, 3.5);
    setBanner(N.asc ? 'ASCENDED' : 'EVOLVED', N.def.name.toUpperCase());
    shake(6); vibrate([40, 40, 90]);
  });
  on('odReady', (who) => { if (!notMine(who)) { sound('ready'); vibrate(30); } });
  on('overdrive', (kind, who) => {
    if (notMine(who)) return;
    sound('overdrive'); hitStop(0.05, 0.3); G.flash = Math.max(G.flash, 0.15); vibrate([30, 30, 60]); });

  on('dash', (p) => { ring(p.x, p.y, p.r + 22, '#bfeaff', 0.25); sound('dash'); });
  on('waveCleared', () => sound('wave'));
}
