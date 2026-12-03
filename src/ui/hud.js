// The DOM HUD. Every write is cached so the DOM is only touched when a value actually changes.
import { el } from './dom.js';
import { G } from '../sim/state.js';
import { pathPoints, mutCount } from '../sim/progression.js';
import { PATHS } from '../data/paths.js';
import { view } from '../core/view.js';
import { clamp } from '../core/math.js';
import { odPath, OVERDRIVES } from '../sim/overdrive.js';
import { FUSIONS } from '../data/fusions.js';
import { MOD_BY_ID } from '../data/modifiers.js';
import { DIFF_COLORS } from '../data/difficulty.js';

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
  const team = G.players.length > 1;
  setTxt('lvl', el.lvlLbl, (team ? 'TEAM LV ' : 'LV ') + p.level);
  const bname = team ? (G.online ? 'ONLINE · ' : 'CO-OP · ') + G.players.length + ' PLAYERS' : G.build.title;
  if (cache.bname !== bname) { cache.bname = bname; el.buildName.textContent = bname; el.buildName.style.color = team ? '#cfe8ff' : G.build.color; }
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
  // Overdrive meter and buttons
  const kind = odPath(p), od = OVERDRIVES[kind], ready = p.od >= 100 && p.odT <= 0, act = p.odT > 0;
  setW('od', el.odFill, act ? p.odT / OVERDRIVES[p.odKind].dur * 100 : clamp(p.od, 0, 100));
  setTxt('odt', el.odTxt, act ? OVERDRIVES[p.odKind].name + ' ' + p.odT.toFixed(1) + 's' : ready ? od.name + ' READY' + (document.body.classList.contains('touch') ? '' : ' · Q') : 'OVERDRIVE · ' + od.name);
  const ods = (ready ? 'r' : '') + (act ? 'a' : '');
  if (cache.ods !== ods) {
    cache.ods = ods;
    for (const n of [el.odBar, el.btnOD, el.btnODT]) { n.classList.toggle('ready', ready); n.classList.toggle('active', act); }
    el.btnOD.title = od.name + ': ' + od.desc;
  }
  // status pills: timed and conditional effects, and fusions owned
  const pills = [];
  if (G.modId) pills.push(['#8fd6ff', MOD_BY_ID[G.modId].name.toUpperCase()]);
  if (G.daily) pills.push(['#ffb347', 'DAILY ' + G.daily]);
  if (G.diff.id !== 'standard') pills.push([DIFF_COLORS[G.diff.id], G.diff.name.toUpperCase() + (G.diff.id === 'custom' ? ' ×' + G.diff.score : '')]);
  if (act) pills.push(['#ffe27a', OVERDRIVES[p.odKind].name]);
  if (p.phoenixReady) pills.push(['#ffb347', 'PHOENIX READY']);
  if (p.adrenOn) pills.push(['#ff8a8a', 'ADRENALINE']);
  if (p.slipOn) pills.push(['#6cc7ff', 'SLIPSTREAM']);
  if (p.blood > 0) pills.push(['#ff6b8a', 'BLOODLUST ×' + p.blood]);
  for (const f of FUSIONS) if (p.mut[f.id]) pills.push(['#ffe27a', '✦ ' + f.name.toUpperCase()]);
  const pk = pills.map(x => x[1]).join('|');
  if (cache.pills !== pk) {
    cache.pills = pk;
    el.status.innerHTML = pills.map(x => '<span class="pill" style="color:' + x[0] + '">' + x[1] + '</span>').join('');
    hudBottomDirty = true;
  }
  const cool = p.charges < 1;
  if (cache.cool !== cool) { cache.cool = cool; el.btnDash.classList.toggle('cool', cool); }
}
