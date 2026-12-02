// Screens and menus: start (chassis picker), pause (options), upgrade tree, mutation picker, game over, and the
// flow between them.
import { el, $, ui } from './dom.js';
import { resetHud, updateHud } from './hud.js';
import { G } from '../sim/state.js';
import { newGame } from '../sim/game.js';
import { nodeState, pathPoints, buildInfo, buyNode, offerMutations, rerollMutations, takeMutation, mutCount } from '../sim/progression.js';
import { previewNode, quickPicks } from '../sim/preview.js';
import { fusionsFor } from '../data/fusions.js';
import { view } from '../core/view.js';
import { chooseSectorMod } from '../sim/waves.js';
import { utcDate, dailySeed, dailyChassis, dailyKey } from '../meta/daily.js';
import { UNLOCKS } from '../meta/unlocks.js';
import { meta, chassisOpen, unlockAll, setUnlockAll, startRunMeta, checkUnlocks } from './meta.js';
import { addText, ring, sound } from '../sim/fx.js';
import { PATHS, NODE } from '../data/paths.js';
import { ALL_MUTS, MUT_BY_ID } from '../data/mutations.js';
import { CHASSIS, chassisById } from '../data/chassis.js';
import { CAP_REQ } from '../data/constants.js';
import { ASC_REQ } from '../data/ascensions.js';
import { on } from '../core/events.js';
import { opt, resetInput } from '../core/input.js';
import { store, load } from '../core/storage.js';
import { initAudio, isMuted, setMuted } from '../fx/audio.js';

export let chassisId = chassisById(load('ff_chassis') || 'scout').id;
if (!chassisOpen(chassisId)) chassisId = 'scout';
let best = parseInt(load('ff_best') || '0', 10) || 0;
export function setChassis(id) { chassisId = chassisById(id).id; store('ff_chassis', chassisId); renderChassis(); }

/* ---------- screen state ---------- */
export function showOnly(ov) {
  el.ovStart.classList.toggle('show', ov === 'start');
  el.ovPause.classList.toggle('show', ov === 'pause');
  el.ovUp.classList.toggle('show', ov === 'up');
  el.ovMut.classList.toggle('show', ov === 'mut');
  el.ovOver.classList.toggle('show', ov === 'over');
  el.ovMod.classList.toggle('show', ov === 'mod');
}
export function setState(s) {
  ui.state = s;
  ui.renderDirty = true;
  el.hud.classList.toggle('hidden', s === 'menu');
  refreshOptions();
}
export function refreshOptions() {
  const muted = isMuted();
  el.optSound.textContent = 'Sound: ' + (muted ? 'OFF' : 'ON'); el.optSound.classList.toggle('on', !muted);
  el.optTouch.textContent = 'Touch controls: ' + (opt.touchUI ? 'ON' : 'OFF'); el.optTouch.classList.toggle('on', opt.touchUI);
  el.optAuto.textContent = 'Auto-fire: ' + (opt.auto ? 'ON' : 'OFF'); el.optAuto.classList.toggle('on', opt.auto);
  el.optAutoUp.textContent = 'Level-up picks: ' + LEVELUP_LABEL[opt.levelUp]; el.optAutoUp.classList.toggle('on', opt.levelUp !== 'off');
  el.optVibrate.textContent = 'Vibration (Android): ' + (opt.vibrate ? 'ON' : 'OFF'); el.optVibrate.classList.toggle('on', opt.vibrate);
  el.optShake.textContent = 'Screen shake: ' + (opt.shakeK >= 1 ? 'FULL' : opt.shakeK > 0 ? 'LOW' : 'OFF'); el.optShake.classList.toggle('on', opt.shakeK > 0);
  const fsOk = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  el.optFull.style.display = fsOk ? '' : 'none';
  const fsOn = !!(document.fullscreenElement || document.webkitFullscreenElement);
  el.optFull.textContent = 'Fullscreen + landscape: ' + (fsOn ? 'ON' : 'OFF'); el.optFull.classList.toggle('on', fsOn);
  el.optUnlockAllP.textContent = 'Unlock all chassis (sandbox): ' + (unlockAll() ? 'ON' : 'OFF'); el.optUnlockAllP.classList.toggle('on', unlockAll());
  el.sndWave.style.display = muted ? 'none' : '';
  el.btnMute.style.opacity = muted ? '0.55' : '1';
  el.btnAuto.classList.toggle('on', opt.auto);
  el.touchBtns.classList.toggle('hidden', !(opt.touchUI && ui.state === 'play'));
  document.body.classList.toggle('touch', opt.touchUI);
  ui.renderDirty = true;
  syncQuick();
}
const LEVELUP_LABEL = { quick: 'QUICK CARDS', full: 'FULL TREE', off: 'OFF' };
const LEVELUP_NEXT = { quick: 'full', full: 'off', off: 'quick' };
export function toggleMute() { setMuted(!isMuted()); refreshOptions(); }

// Fullscreen, then lock to landscape where the browser allows it (Android Chrome); iOS Safari has no page
// fullscreen, so the option is hidden there.
export function toggleFullscreen() {
  const d = document, root = d.documentElement;
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) return;
    const pr = req.call(root, { navigationUI: 'hide' });
    const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (e) { /* unsupported */ } };
    if (pr && pr.then) pr.then(lock).catch(() => {}); else lock();
  } catch (e) { /* fullscreen refused */ }
}

/* ---------- run flow ---------- */
function resumeClock() { ui.resetClock = true; }
export function startGame(seed, daily) {
  initAudio();
  newGame(daily ? dailyChassis(daily) : chassisId, seed);
  G.daily = daily || '';
  startRunMeta();
  resetInput();
  resetHud();
  showOnly('');
  setState('play');
  resumeClock();
}
export function toMenu() {
  resetInput();
  newGame(chassisId);
  G.banner = null;
  resetHud();
  renderChassis();
  if (best > 0) el.bestLine.textContent = 'Best score: ' + best;
  showOnly('start'); setState('menu');
}
export function pauseGame() {
  if (ui.state !== 'play') return;
  resetInput(); showOnly('pause'); setState('paused');
}
export function resumeGame() {
  if (ui.state !== 'paused' && ui.state !== 'upgrade') return;
  resetInput(); showOnly(''); setState('play'); resumeClock();
}
export function gameOver() {
  if (ui.state === 'over') return;
  resetInput();
  const newBest = G.score > best;
  if (newBest) { best = G.score; store('ff_best', String(best)); }
  $('stScore').textContent = String(G.score);
  $('stWave').textContent = String(G.wave);
  $('stLevel').textContent = String(G.player.level);
  $('stKills').textContent = String(G.kills);
  const fresh = checkUnlocks().concat(meta.fresh.filter((v, i, a) => a.indexOf(v) === i));
  const uniq = fresh.filter((v, i, a) => a.indexOf(v) === i);
  el.overUnlock = $('overUnlock');
  el.overUnlock.textContent = uniq.length ? 'Unlocked: ' + uniq.map(id => chassisById(id).name).join(', ') + ' — pick it on the start screen' : '';
  const od = $('overDaily');
  if (G.daily) {
    const key = dailyKey(G.daily), prev = parseInt(load(key) || '0', 10) || 0;
    if (G.score > prev) store(key, String(G.score));
    od.textContent = 'Daily run ' + G.daily + ' · ' + (G.score > prev ? 'new daily best!' : 'daily best ' + prev);
  } else od.textContent = '';
  const mc = mutCount(G.player);
  $('overSub').textContent = (newBest ? 'New best! ' : 'Best: ' + best + ' · ') + G.player.chassis.name + ' → ' + G.build.title + (mc ? ' · ' + mc + ' mutation' + (mc > 1 ? 's' : '') : '');
  showOnly('over'); setState('over');
}

/* ---------- chassis picker ---------- */
export function renderChassis() {
  let html = '';
  for (const C of CHASSIS) {
    const open = chassisOpen(C.id);
    html += '<button class="chs' + (C.id === chassisId ? ' on' : '') + (open ? '' : ' locked') + '" data-ch="' + C.id + '"><div class="cn"><i style="background:' + C.color + '"></i>' +
            (open ? '' : '🔒 ') + C.name.toUpperCase() + '</div><div class="cd">' + C.desc + '</div>' +
            (open ? '' : '<div class="lockreq">' + UNLOCKS[C.id].desc + '</div>') + '</button>';
  }
  el.chassisGrid.innerHTML = html;
  const date = utcDate(), best = parseInt(load(dailyKey(date)) || '0', 10) || 0;
  el.dailyLine.textContent = 'Daily run ' + date + ' (UTC) · ' + chassisById(dailyChassis(date)).name + ' · same seed for everyone' + (best ? ' · your best ' + best : '');
  el.optUnlockAll.textContent = 'Sandbox: all chassis unlocked — ' + (unlockAll() ? 'ON' : 'OFF');
  el.optUnlockAll.classList.toggle('on', unlockAll());
}
export function startDaily() { const d = utcDate(); startGame(dailySeed(d), d); }
function toggleUnlockAll() {
  setUnlockAll(!unlockAll());
  if (!chassisOpen(chassisId)) { chassisId = 'scout'; store('ff_chassis', chassisId); }
  renderChassis(); refreshOptions();
}

/* ---------- sector modifier picker ---------- */
export let modOffer = [];
export function openModPicker() {
  if (ui.state !== 'play' || !G || G.waveState !== 'modwait' || !G.modOffer) return;
  modOffer = G.modOffer;
  el.modTitle.textContent = 'SECTOR ' + (Math.floor(G.wave / 5) + 1);
  el.modGrid.innerHTML = modOffer.map((m, i) => '<button class="mod" data-mod="' + m.id + '"><div class="mn">' + m.name + '</div><div class="md">' + m.desc + '</div><div class="mk">PRESS ' + (i + 1) + '</div></button>').join('');
  resetInput(); upOpenedAt = performance.now();
  showOnly('mod'); setState('modpick');
  sound('wave');
}
export function pickSectorMod(id, immediate) {
  if (ui.state !== 'modpick' || (!immediate && performance.now() - upOpenedAt < 380)) return;
  if (!chooseSectorMod(id)) return;
  sound('buy');
  resetInput(); showOnly(''); setState('play'); resumeClock();
}

/* ---------- upgrade menu ---------- */
let upTab = 0, upOpenedAt = 0;
export function setUpTab(i) { upTab = (i + PATHS.length) % PATHS.length; renderUpgrades(); }
export function getUpTab() { return upTab; }

function nodeHtml(p, N, cap, P) {
  const st = nodeState(p, N.id), t = p.up[N.id];
  let cls = 'node';
  if (st === 'ok') cls += ' can';
  else if (st === 'max') cls += cap ? ' own' : ' max';
  else if (st === 'lock') cls += ' lock';
  else if (st === 'excl') cls += ' excl';
  else cls += ' no';
  const asc = NODE[N.id].asc;
  const tier = cap ? (t ? 'OWNED' : (st === 'excl' ? 'LOCKED OUT' : asc ? 'ASCEND' : 'EVOLVE')) : (t >= N.max ? 'MAX' : t + '/' + N.max);
  let pips = '';
  if (!cap) { for (let k = 0; k < N.max; k++) pips += '<i' + (k < t ? ' class="f"' : '') + '></i>'; pips = '<div class="pips">' + pips + '</div>'; }
  const req = st !== 'lock' ? '' : '<div class="req">' + (asc && !p.up[N.parent] ? 'Needs ' + NODE[N.parent].def.name + ' and ' + N.req + ' points'
    : 'Needs ' + N.req + ' points in ' + P.name) + '</div>';
  const pts = pathPoints(p, P);
  const gate = N.req > 0 && !cap ? '<span class="gch' + (pts >= N.req ? ' met' : '') + '">' + N.req + ' PTS</span>' : '';
  let extra = '';
  if (st !== 'max' && st !== 'excl') {
    const d = previewNode(p, N.id, 3);
    if (d.length) extra += '<div class="dl">' + d.map(x => x.text).join(' · ') + '</div>';
  }
  for (const { fusion, partner } of fusionsFor(N.id)) {
    const owned = p.mut[fusion.id], have = p.up[partner] >= fusion.needs[partner];
    extra += '<div class="pw' + (owned || have ? ' on' : '') + '">' + (owned ? '✦ Fused: ' + fusion.name
      : 'Pairs with ' + NODE[partner].def.name + (fusion.needs[partner] > 1 ? ' ' + fusion.needs[partner] : '') + ' → ' + fusion.name + (have ? ' ✓' : '')) + '</div>';
  }
  return '<button class="' + cls + '" data-node="' + N.id + '"><div class="nm"><span>' + N.name + gate + '</span><span class="tier">' + tier + '</span></div>' +
         '<div class="ds">' + N.desc + '</div>' + extra + req + pips + '</button>';
}
function statRow(k, v) { return '<div class="statRow"><span>' + k + '</span><b>' + v + '</b></div>'; }

export function renderUpgrades() {
  if (!G) return;
  const p = G.player, s = p.s;
  let html = '';
  for (let i = 0; i < PATHS.length; i++) {
    const T = PATHS[i];
    let avail = false;
    for (const n of T.nodes.concat(T.caps, T.asc)) if (nodeState(p, n.id) === 'ok') avail = true;
    html += '<button class="tab' + (i === upTab ? ' sel' : '') + (avail ? ' avail' : '') + '" data-tab="' + i + '" style="color:' + T.color + '">' +
            (i + 1) + ' ' + T.name + '<b>' + pathPoints(p, T) + '</b></button>';
  }
  el.upTabs.innerHTML = html;

  const P = PATHS[upTab], pts = pathPoints(p, P);
  html = '<div class="pathHead">' + P.name + ' · ' + P.title + ' LINE<span>' + P.flavor + '</span></div>';
  // gate track: points invested against the 2 / 3 / 6 point gates
  html += '<div class="gateBar"><i style="width:' + (Math.min(pts, ASC_REQ) / ASC_REQ * 100).toFixed(1) + '%"></i>';
  for (const [g, lbl] of [[2, 'TIER 2'], [3, 'TIER 3'], [CAP_REQ, 'EVOLVE'], [ASC_REQ, 'ASCEND']]) {
    const left = (g / ASC_REQ * 100).toFixed(1) + '%';
    html += '<span class="gm' + (pts >= g ? ' on' : '') + '" style="left:' + left + '">' + g + '</span><span class="gl" style="left:' + left + '">' + lbl + '</span>';
  }
  html += '</div><div class="grid2">';
  const open = P.nodes.filter(n => n.req === 0), gated = P.nodes.filter(n => n.req > 0);
  for (const n of open) html += nodeHtml(p, n, false, P);
  html += '</div><div class="gate' + (pts >= 2 ? ' met' : '') + '"><span>' + gated.map(n => n.req).join(' / ') + ' POINTS</span></div><div class="grid2">';
  for (const n of gated) html += nodeHtml(p, n, false, P);
  html += '</div><div class="gate' + (pts >= CAP_REQ ? ' met' : '') + '"><span>' + CAP_REQ + ' POINTS · EVOLUTION · CHOOSE ONE · ' + Math.min(pts, CAP_REQ) + ' / ' + CAP_REQ + '</span></div><div class="grid2">';
  for (const c of P.caps) html += nodeHtml(p, c, true, P);
  html += '</div><div class="gate' + (pts >= ASC_REQ ? ' met' : '') + '"><span>' + ASC_REQ + ' POINTS · ASCENSION OF YOUR EVOLUTION · ' + Math.min(pts, ASC_REQ) + ' / ' + ASC_REQ + '</span></div><div class="grid2">';
  for (const a of P.asc) html += nodeHtml(p, a, true, P);
  html += '</div>';
  el.upNodes.innerHTML = html;
  el.upNodes.style.color = P.color;

  html = '<h4>' + G.build.title + '</h4>' +
    statRow('Chassis', p.chassis.name) +
    statRow('Damage', Math.round(s.dmg) + (s.barrels > 1 ? ' × ' + s.barrels : '')) +
    statRow('Fire rate', s.fireRate.toFixed(1) + '/s') +
    statRow('Crit', Math.round(s.critChance * 100) + '% · ×' + s.critMult.toFixed(2)) +
    statRow('Integrity', s.maxHp + (s.maxShield ? ' +' + s.maxShield + ' sh' : '')) +
    statRow('Regen', s.regen.toFixed(1) + '/s') +
    statRow('Speed', String(Math.round(s.speed))) +
    statRow('Dash', s.dashCd.toFixed(1) + 's' + (s.dashMax > 1 ? ' ×' + s.dashMax : '')) +
    statRow('XP bonus', '+' + Math.round((s.xpMult - 1) * 100) + '%');
  html += '<h4 class="gap">MUTATIONS</h4>';
  let any = false;
  for (const m of ALL_MUTS) if (p.mut[m.id]) { any = true; html += '<span class="mchip' + (m.fusion ? ' fusion' : '') + '" title="' + m.desc + '">' + (m.fusion ? '✦ ' : '') + m.name + '</span>'; }
  if (!any) html += '<div>None yet. Pop guardians and reach every 5th level to mutate.</div>';
  el.upSide.innerHTML = html;
  el.upPts.textContent = p.points + (p.points === 1 ? ' POINT' : ' POINTS') + ' AVAILABLE';
}
export function buyNodeUI(id) {
  if (ui.state !== 'upgrade' || !NODE[id]) return;
  if (performance.now() - upOpenedAt < 380) return;   // guard against a held fire-click buying by accident
  const p = G.player;
  if (!buyNode(p, id)) { sound('deny'); return; }
  G.build = buildInfo(p);
  sound(NODE[id].cap ? 'mut' : 'buy');
  ui.renderDirty = true; // the tank behind the menu changes shape
  renderUpgrades();
  updateHud();
}
export function openUpgrades() {
  if (ui.state !== 'play' && ui.state !== 'paused') return;
  if (G.dead) return;
  resetInput();
  ui.quick = false;           // the full tree replaces the quick-pick tray
  G.upWanted = false;
  G.menuT = G.pendingMut > 0 ? 0.25 : 0;
  upOpenedAt = performance.now();
  // jump to an invested path with something affordable if the current tab has nothing to buy
  const p = G.player;
  let ok = PATHS[upTab].nodes.concat(PATHS[upTab].caps, PATHS[upTab].asc).some(n => nodeState(p, n.id) === 'ok');
  if (!ok && p.points > 0) {
    for (let i = 0; i < PATHS.length && !ok; i++) {
      if (pathPoints(p, PATHS[i]) > 0 && PATHS[i].nodes.concat(PATHS[i].caps, PATHS[i].asc).some(n => nodeState(p, n.id) === 'ok')) { upTab = i; ok = true; }
    }
  }
  renderUpgrades();
  showOnly('up'); setState('upgrade');
}

/* ---------- mutation picker ---------- */
export let mutOffer = [];
export function openMutation() {
  if (ui.state !== 'play' || G.dead) return;
  const p = G.player;
  mutOffer = offerMutations(p);
  if (!mutOffer.length) { G.pendingMut = 0; p.points++; return; }
  renderMutOffer();
  resetInput();
  upOpenedAt = performance.now();
  showOnly('mut'); setState('mutate');
  sound('mut');
}
function renderMutOffer() {
  const p = G.player;
  let html = '';
  for (let i = 0; i < mutOffer.length; i++) {
    const m = mutOffer[i];
    const head = m.fusion ? '<div class="mf">FUSION · ' + Object.keys(m.needs).map(k => NODE[k].def.name).join(' + ') + '</div>' : '';
    html += '<button class="mut' + (m.fusion ? ' fusion' : '') + '" data-mut="' + m.id + '">' + head + '<div class="mn">' + m.name + '</div><div class="md">' + m.desc + '</div><div class="mk">PRESS ' + (i + 1) + '</div></button>';
  }
  el.mutGrid.innerHTML = html;
  el.btnMutReroll.disabled = p.points < 1;
  el.btnMutReroll.textContent = 'REROLL · 1 POINT' + (p.points < 1 ? ' (NONE)' : ' (' + p.points + ' LEFT)');
}
export function rerollMutation() {
  if (ui.state !== 'mutate') return;
  const next = rerollMutations(G.player, mutOffer);
  if (!next) { sound('deny'); return; }
  mutOffer = next;
  renderMutOffer();
  sound('mut');
}
export function pickMutation(id, immediate) {
  if (ui.state !== 'mutate' || (!immediate && performance.now() - upOpenedAt < 380)) return;
  const p = G.player;
  if (id) {
    if (!takeMutation(p, id)) return;
    addText(p.x, p.y - p.r - 26, MUT_BY_ID[id].name.toUpperCase(), '#ffe27a', 16);
    ring(p.x, p.y, 110, '#ffe27a', 0.5);
  } else p.points++;
  sound('buy');
  G.pendingMut = Math.max(0, G.pendingMut - 1);
  G.build = buildInfo(p);
  resetInput(); showOnly(''); setState('play'); resumeClock();
  G.menuT = 0.25; // chain into the next pending mutation or the level-up upgrade menu
  if (p.points > 0) G.upWanted = true;
}

// The simulation asks for a menu when its short delay after a level-up or guardian kill runs out.
function onMenuDue() {
  if (G.pendingMut > 0) openMutation();
  else if (G.upWanted && G.player.points > 0) {
    if (opt.levelUp === 'full') openUpgrades();
    else if (opt.levelUp === 'quick') showQuick();
  }
  G.upWanted = false;
}

/* ---------- quick-pick tray: three one-tap upgrades without leaving the fight ---------- */
let quickIds = [];
export function quickOpen() { return ui.quick && !el.quick.classList.contains('hidden'); }
export function showQuick() { ui.quick = true; renderQuick(); }
export function hideQuick() { ui.quick = false; syncQuick(); }
export function syncQuick() {
  const show = ui.quick && ui.state === 'play' && G && !G.dead && G.player.points > 0 && quickIds.length > 0;
  el.quick.classList.toggle('hidden', !show);
  if (show) el.quick.style.top = Math.round(view.hudBottom + 8) + 'px';
  view.trayBottom = show ? el.quick.getBoundingClientRect().bottom : 0;   // the banner moves below it
}
export function renderQuick() {
  if (!G) return;
  const p = G.player;
  quickIds = p.points > 0 ? quickPicks(p, 3) : [];
  if (!quickIds.length) { ui.quick = false; syncQuick(); return; }
  let html = '';
  quickIds.forEach((id, i) => {
    const N = NODE[id], P = N.path, t = p.up[id];
    const tier = N.cap ? 'EVOLVE' : N.asc ? 'ASCEND' : (t + 1) + '/' + N.def.max;
    const d = previewNode(p, id, 2).map(x => x.text).join(' · ');
    html += '<button class="qc" data-q="' + i + '" style="color:' + P.color + '"><div class="qn"><span>' + N.def.name + '</span><i>' + tier + '</i></div>' +
            '<div class="qp">' + (i + 1) + ' · ' + P.name + '</div><div class="qd">' + (d || N.def.desc) + '</div></button>';
  });
  el.quickCards.innerHTML = html;
  el.quickPts.textContent = p.points + (p.points === 1 ? ' POINT' : ' POINTS');
  syncQuick();
}
export function quickBuy(i) {
  if (!quickOpen() || i >= quickIds.length) return;
  const p = G.player, id = quickIds[i];
  if (!buyNode(p, id)) { sound('deny'); return; }
  G.build = buildInfo(p);
  sound(NODE[id].cap ? 'mut' : 'buy');
  ring(p.x, p.y, p.r + 26, NODE[id].path.color, 0.35);
  renderQuick();
  updateHud();
}

/* ---------- wiring ---------- */
function bind(id, fn) {
  $(id).addEventListener('click', (e) => { e.preventDefault(); initAudio(); fn(); if (e.currentTarget.blur) e.currentTarget.blur(); });
}
export function initMenus(toggleAuto, setTouchUI) {
  bind('btnPlay', () => startGame());
  bind('btnRestart', () => startGame());
  bind('btnRestartP', () => startGame());
  bind('btnMenu', toMenu);
  bind('btnMenuP', toMenu);
  bind('btnResume', resumeGame);
  bind('btnUpClose', resumeGame);
  bind('btnUpFromPause', openUpgrades);
  bind('btnMutSkip', () => pickMutation(null));
  bind('btnPause', () => { if (ui.state === 'play') pauseGame(); else if (ui.state === 'paused') resumeGame(); });
  bind('btnUp', () => { if (ui.state === 'upgrade') resumeGame(); else openUpgrades(); });
  bind('btnMute', toggleMute);
  bind('optSound', toggleMute);
  bind('optTouch', () => setTouchUI(!opt.touchUI, true));
  bind('optAuto', toggleAuto);
  bind('optAutoUp', () => { opt.levelUp = LEVELUP_NEXT[opt.levelUp]; store('ff_levelup', opt.levelUp); refreshOptions(); });
  bind('btnMutReroll', rerollMutation);
  bind('btnDaily', startDaily);
  bind('optUnlockAll', toggleUnlockAll);
  bind('optUnlockAllP', toggleUnlockAll);
  el.modGrid.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-mod]') : null;
    if (b) { initAudio(); pickSectorMod(b.getAttribute('data-mod')); }
  });
  bind('optShake', () => { opt.shakeK = opt.shakeK >= 1 ? 0.4 : opt.shakeK > 0 ? 0 : 1; store('ff_shake', String(opt.shakeK)); refreshOptions(); });
  bind('optFull', toggleFullscreen);
  document.addEventListener('fullscreenchange', refreshOptions);
  bind('btnQuickTree', () => { hideQuick(); openUpgrades(); });
  bind('btnQuickClose', hideQuick);
  el.quickCards.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-q]') : null;
    if (b) { initAudio(); quickBuy(parseInt(b.getAttribute('data-q'), 10)); }
  });
  el.quick.addEventListener('pointerdown', (e) => e.stopPropagation());
  bind('optVibrate', () => { opt.vibrate = !opt.vibrate; store('ff_vibrate', opt.vibrate ? '1' : '0'); refreshOptions(); });
  el.ovUp.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    const t = e.target.closest('[data-tab]');
    if (t) { setUpTab(parseInt(t.getAttribute('data-tab'), 10) || 0); return; }
    const b = e.target.closest('[data-node]');
    if (b) { initAudio(); buyNodeUI(b.getAttribute('data-node')); }
  });
  el.mutGrid.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-mut]') : null;
    if (b) { initAudio(); pickMutation(b.getAttribute('data-mut')); }
  });
  el.chassisGrid.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-ch]') : null;
    if (!b) return;
    initAudio();
    if (!chassisOpen(b.getAttribute('data-ch'))) { sound('deny'); return; }
    setChassis(b.getAttribute('data-ch'));
    sound('pick');
  });
  on('menuDue', onMenuDue);
  on('gameOver', gameOver);
  renderChassis();
  if (best > 0) el.bestLine.textContent = 'Best score: ' + best;
}
