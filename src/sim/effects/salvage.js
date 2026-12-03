// SALVAGE path behaviour: Leech Film, Bounty Hunter, Midas Engine and Scrap Armor. Data Siphon and Lucky Find
// are pure stats (XP multiplier; drop chances in killEnemy).
import { defineEffect } from '../hooks.js';
import { G } from '../state.js';
import { heal } from '../combat.js';
import { addText } from '../fx.js';

defineEffect({
  id: 'leech', when: s => s.leech > 0,
  onKill(p) { if (!G.dead) heal(p.s.leech, p); }
});

defineEffect({
  id: 'bounty', when: s => s.bounty > 0,
  onHitMod(p, e, dmg) { return (e.elite || e.boss) ? dmg * (1 + p.s.bounty) : dmg; }
});

defineEffect({
  id: 'midas', when: s => s.midas,
  onWaveClear(p, info) {
    p.midasCount++;
    if (p.midasCount % (p.s.goldenAge ? 2 : 3) === 0) { p.points++; info.sub += ' · Midas +1 point'; addText(p.x, p.y - p.r - 24, '+1 POINT', '#ffe27a', 16); }
  }
});

defineEffect({
  id: 'scrapArmor', when: s => s.scrap,
  onPickup(p, kind) {
    if (kind !== 'xp') return;
    p.shield = Math.min(p.s.maxShield, p.shield + (p.s.reclaimer ? 3 : 1.5));
  }
});
