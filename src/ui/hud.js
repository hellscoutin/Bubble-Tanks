// The DOM HUD. Every write is cached so the DOM is only touched when a value actually changes.
import { el } from './dom.js';
import { G } from '../sim/state.js';
import { pathPoints, mutCount } from '../sim/progression.js';
import { PATHS } from '../data/paths.js';
import { view } from '../core/view.js';
import { clamp } from '../core/math.js';

let cache = {};
let hudBottomDirty = true;
export function resetHud() { cache = {}; hudBottomDirty = true; }
export function markHudLayout() { hudBottomDirty = true; }

function setTxt(key, node, v) { if (cache[key] !== v) { cache[key] = v; node.textContent = v; } }
function setW(key, node, pct) {
  const v = Math.round(pct * 10) / 10 + '%';
  if (cache[key] !== v) { cache[key] = v; node.style.width = v; }
}

export function updateHud() {
  const p = G.player, s = p.s;
  let remaining = G.enemies.length;
  for (let i = 0; i < G.queue.length; i++) remaining += G.queue[i].n;
  const prog = G.waveState === 'inter' ? (G.wave > 0 ? 1 : 0) : clamp(1 - remaining / G.waveTotal, 0, 1);
  setTxt('wave', el.waveLbl, 'SECTOR ' + G.sector + ' · WAVE ' + Math.max(1, G.wave) + ' · ' + G.score);
  setW('wavef', el.waveFill, prog * 100);
  setW('hp', el.hpFill, clamp(p.hp / s.maxHp, 0, 1) * 100);
  setW('sh', el.shFill, s.maxShield > 0 ? clamp(p.shield / s.maxShield, 0, 1) * 100 : 0);
  setTxt('hpt', el.hpTxt, Math.ceil(p.hp) + ' / ' + s.maxHp + (p.shield >= 1 ? '  +' + Math.floor(p.shield) : ''));
  setW('xp', el.xpFill, clamp(p.xp / p.xpNext, 0, 1) * 100);
  setTxt('lvl', el.lvlLbl, 'LV ' + p.level);
  if (cache.bname !== G.build.title) { cache.bname = G.build.title; el.buildName.textContent = G.build.title; el.buildName.style.color = G.build.color; }
  let key = mutCount(p) + ':';
  for (let i = 0; i < PATHS.length; i++) key += pathPoints(p, PATHS[i]) + ',';
  if (cache.chips !== key) {
    cache.chips = key;
    let html = '';
    for (let i = 0; i < PATHS.length; i++) {
      const v = pathPoints(p, PATHS[i]);
      if (v > 0) html += '<span class="chip" style="color:' + PATHS[i].color + '">' + PATHS[i].short + v + '</span>';
    }
    const mc = mutCount(p);
    if (mc) html += '<span class="chip" style="color:#ffe27a">&#10022;' + mc + '</span>';
    el.build2.innerHTML = html;
    hudBottomDirty = true; // chips can wrap onto a new line
  }
  if (hudBottomDirty && !el.hud.classList.contains('hidden')) {
    hudBottomDirty = false;
    view.hudBottom = el.hud.getBoundingClientRect().bottom;
  }
  if (cache.pts !== p.points) {
    cache.pts = p.points;
    el.upBadge.textContent = String(p.points);
    el.btnUp.classList.toggle('ready', p.points > 0);
  }
  const cool = p.charges < 1;
  if (cache.cool !== cool) { cache.cool = cool; el.btnDash.classList.toggle('cool', cool); }
}
