// ALCHEMY path behaviour: on-hit statuses (frost slow, toxin, Absolute Zero freeze), Brittle Shell, Acid Pools,
// Plague Bloom spreading and frozen shatter.
import { defineEffect } from '../hooks.js';
import { G } from '../state.js';
import { enemiesNear, explode, addHazard } from '../combat.js';
import { ring, sound } from '../fx.js';
import { rnd } from '../../core/rng.js';

defineEffect({
  id: 'statuses', when: s => s.slowAmt > 0 || s.poisDps > 0 || s.freeze > 0,
  onHit(e, dmg, src, proc) {
    if (!proc || e.dead) return;
    const s = G.player.s, boss = e.type === 'boss';
    if (s.slowAmt > 0) { e.slowT = 1.5; e.slowAmt = Math.max(e.slowAmt, boss ? s.slowAmt * 0.5 : s.slowAmt); }
    if (s.poisDps > 0) { e.poisT = 3; e.poisDps = Math.max(e.poisDps, s.poisDps); }
    if (s.freeze > 0 && !boss && e.frozT <= 0 && rnd() < s.freeze) { e.frozT = 1.3; ring(e.x, e.y, e.r + 10, '#d8f4ff', 0.3); sound('freeze'); }
  }
});

defineEffect({
  id: 'brittle', when: s => s.brittle > 0,
  onHitMod(e, dmg) { return (e.slowT > 0 || e.poisT > 0 || e.frozT > 0) ? dmg * (1 + G.player.s.brittle) : dmg; }
});

defineEffect({
  id: 'acidPools', when: s => s.acid > 0,
  onKill(e) {
    const s = G.player.s;
    if (rnd() < s.acid) addHazard({ kind: 'pool', x: e.x, y: e.y, r: 40 + e.r * 0.5, dmg: s.acidDps, life: 3, max: 3, t: 0 });
  }
});

defineEffect({
  id: 'plague', when: s => s.plague,
  onKill(e) {
    if (!(e.poisT > 0)) return;
    const near = enemiesNear(e.x, e.y, 140);
    for (let i = 0; i < near.length; i++) { near[i].poisT = 3.5; near[i].poisDps = Math.max(near[i].poisDps, e.poisDps); }
    ring(e.x, e.y, 140, '#9dff6a', 0.35);
  }
});

defineEffect({
  id: 'shatter', when: s => s.freeze > 0,
  onKill(e) {
    if (!(e.frozT > 0)) return;
    sound('freeze');
    explode(e.x, e.y, 90, G.player.s.power * 1.6, '#d8f4ff', e.id);
  }
});
