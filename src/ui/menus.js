// Screens and menus: start (chassis picker), pause (options), upgrade tree, mutation picker, game over, and the
// flow between them.
import { el, $, ui } from './dom.js';
import { resetHud, updateHud } from './hud.js';
import { G } from '../sim/state.js';
import { newGame } from '../sim/game.js';
import { nodeState, pathPoints, buildInfo, buyNode, offerMutations, takeMutation, mutCount } from '../sim/progression.js';
import { addText, ring, sound } from '../sim/fx.js';
import { PATHS, NODE } from '../data/paths.js';
import { MUTS, MUT_BY_ID } from '../data/mutations.js';
import { CHASSIS, chassisById } from '../data/chassis.js';
import { CAP_REQ } from '../data/constants.js';
import { on } from '../core/events.js';
import { opt, resetInput } from '../core/input.js';
import { store, load } from '../core/storage.js';
import { initAudio, isMuted, setMuted } from '../fx/audio.js';

export let chassisId = chassisById(load('ff_chassis') || 'scout').id;
let best = parseInt(load('ff_best') || '0', 10) || 0;
export function setChassis(id) { chassisId = chassisById(id).id; store('ff_chassis', chassisId); renderChassis(); }

/* ---------- screen state ---------- */
export function showOnly(ov) {
  el.ovStart.classList.toggle('show', ov === 'start');
  el.ovPause.classList.toggle('show', ov === 'pause');
  el.ovUp.classList.toggle('show', ov === 'up');
  el.ovMut.classList.toggle('show', ov === 'mut');
  el.ovOver.classList.toggle('show', ov === 'over');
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
  el.optAutoUp.textContent = 'Upgrades on level-up: ' + (opt.autoUp ? 'ON' : 'OFF'); el.optAutoUp.classList.toggle('on', opt.autoUp);
  el.optVibrate.textContent = 'Vibration: ' + (opt.vibrate ? 'ON' : 'OFF'); el.optVibrate.classList.toggle('on', opt.vibrate);
  el.sndWave.style.display = muted ? 'none' : '';
  el.btnMute.style.opacity = muted ? '0.55' : '1';
  el.btnAuto.classList.toggle('on', opt.auto);
  el.touchBtns.classList.toggle('hidden', !(opt.touchUI && ui.state === 'play'));
  document.body.classList.toggle('touch', opt.touchUI);
  ui.renderDirty = true;
}
export function toggleMute() { setMuted(!isMuted()); refreshOptions(); }

/* ---------- run flow ---------- */
function resumeClock() { ui.resetClock = true; }
export function startGame(seed) {
  initAudio();
  newGame(chassisId, seed);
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
  const mc = mutCount(G.player);
  $('overSub').textContent = (newBest ? 'New best! ' : 'Best: ' + best + ' · ') + G.player.chassis.name + ' → ' + G.build.title + (mc ? ' · ' + mc + ' mutation' + (mc > 1 ? 's' : '') : '');
  showOnly('over'); setState('over');
}

/* ---------- chassis picker ---------- */
export function renderChassis() {
  let html = '';
  for (const C of CHASSIS) {
    html += '<button class="chs' + (C.id === chassisId ? ' on' : '') + '" data-ch="' + C.id + '"><div class="cn"><i style="background:' + C.color + '"></i>' +
            C.name.toUpperCase() + '</div><div class="cd">' + C.desc + '</div></button>';
  }
  el.chassisGrid.innerHTML = html;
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
  const tier = cap ? (t ? 'OWNED' : (st === 'excl' ? 'LOCKED OUT' : 'EVOLVE')) : (t >= N.max ? 'MAX' : t + '/' + N.max);
  let pips = '';
  if (!cap) { for (let k = 0; k < N.max; k++) pips += '<i' + (k < t ? ' class="f"' : '') + '></i>'; pips = '<div class="pips">' + pips + '</div>'; }
  const req = st === 'lock' ? '<div class="req">Needs ' + N.req + ' points in ' + P.name + '</div>' : '';
  return '<button class="' + cls + '" data-node="' + N.id + '"><div class="nm"><span>' + N.name + '</span><span class="tier">' + tier + '</span></div>' +
         '<div class="ds">' + N.desc + '</div>' + req + pips + '</button>';
}
function statRow(k, v) { return '<div class="statRow"><span>' + k + '</span><b>' + v + '</b></div>'; }

export function renderUpgrades() {
  if (!G) return;
  const p = G.player, s = p.s;
  let html = '';
  for (let i = 0; i < PATHS.length; i++) {
    const T = PATHS[i];
    let avail = false;
    for (const n of T.nodes.concat(T.caps)) if (nodeState(p, n.id) === 'ok') avail = true;
    html += '<button class="tab' + (i === upTab ? ' sel' : '') + (avail ? ' avail' : '') + '" data-tab="' + i + '" style="color:' + T.color + '">' +
            (i + 1) + ' ' + T.name + '<b>' + pathPoints(p, T) + '</b></button>';
  }
  el.upTabs.innerHTML = html;

  const P = PATHS[upTab], pts = pathPoints(p, P);
  html = '<div class="pathHead">' + P.name + ' · ' + P.title + ' LINE<span>' + P.flavor + '</span></div><div class="grid2">';
  for (const n of P.nodes) html += nodeHtml(p, n, false, P);
  html += '</div><div class="capHead"><span>EVOLUTION · CHOOSE ONE</span><span>' + Math.min(pts, CAP_REQ) + ' / ' + CAP_REQ + '</span></div><div class="grid2">';
  for (const c of P.caps) html += nodeHtml(p, c, true, P);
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
  for (const m of MUTS) if (p.mut[m.id]) { any = true; html += '<span class="mchip" title="' + m.desc + '">' + m.name + '</span>'; }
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
  G.upWanted = false;
  G.menuT = G.pendingMut > 0 ? 0.25 : 0;
  upOpenedAt = performance.now();
  // jump to an invested path with something affordable if the current tab has nothing to buy
  const p = G.player;
  let ok = PATHS[upTab].nodes.concat(PATHS[upTab].caps).some(n => nodeState(p, n.id) === 'ok');
  if (!ok && p.points > 0) {
    for (let i = 0; i < PATHS.length && !ok; i++) {
      if (pathPoints(p, PATHS[i]) > 0 && PATHS[i].nodes.concat(PATHS[i].caps).some(n => nodeState(p, n.id) === 'ok')) { upTab = i; ok = true; }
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
  let html = '';
  for (let i = 0; i < mutOffer.length; i++) {
    html += '<button class="mut" data-mut="' + mutOffer[i].id + '"><div class="mn">' + mutOffer[i].name + '</div><div class="md">' + mutOffer[i].desc + '</div><div class="mk">PRESS ' + (i + 1) + '</div></button>';
  }
  el.mutGrid.innerHTML = html;
  resetInput();
  upOpenedAt = performance.now();
  showOnly('mut'); setState('mutate');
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
  else if (G.upWanted && opt.autoUp && G.player.points > 0) openUpgrades();
  G.upWanted = false;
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
  bind('optAutoUp', () => { opt.autoUp = !opt.autoUp; store('ff_autoup', opt.autoUp ? '1' : '0'); refreshOptions(); });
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
    setChassis(b.getAttribute('data-ch'));
    sound('pick');
  });
  on('menuDue', onMenuDue);
  on('gameOver', gameOver);
  renderChassis();
  if (best > 0) el.bestLine.textContent = 'Best score: ' + best;
}
