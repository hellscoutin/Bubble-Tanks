// Browser entry point: wires the modules together and runs the main loop.
//
// The simulation advances in fixed 1/120 s steps from an accumulator, so physics, fire rates and AI behave
// the same at any display rate; rendering interpolates between steps. Hit-stop pauses the accumulator and
// guardian slow-motion feeds it at 35%. Both run on real time.
import { initDom, el, ui, $ } from './ui/dom.js';
import { updateHud, markHudLayout } from './ui/hud.js';
import { initMenus, refreshOptions, chassisId, startGame, pauseGame, resumeGame, toMenu, openUpgrades, pickMutation,
  buyNodeUI, setChassis } from './ui/menus.js';
import { initInput, initOptions } from './ui/input.js';
import { pollCoop, updateCoopHud, worldRuns, coop, trayInfo, trayPick, joinSlot, startCoop } from './ui/coop.js';
import { online, isHost, isClient, hostFrame, clientFrame, netLabel } from './ui/online.js';
import { openModPicker, pickSectorMod, startDaily } from './ui/menus.js';
import { initMeta, meta, checkUnlocks } from './ui/meta.js';
import { chooseSectorMod } from './sim/waves.js';
import { utcDate, dailySeed, dailyChassis } from './meta/daily.js';
import { initCanvas, onResize } from './render/canvas.js';
import { render } from './render/index.js';
import { attachAudio } from './fx/audio.js';
import { attachJuice, tickJuice } from './fx/juice.js';
import { getSetting, setSetting, resetSettings, chosenDifficulty } from './core/settings.js';
import { difficultyRecord } from './data/difficulty.js';
import { openSettings, closeSettings } from './ui/settings.js';
import { toggleFullscreen } from './ui/menus.js';
import { triggerOD, odPath, OVERDRIVES } from './sim/overdrive.js';
import { G, grid } from './sim/state.js';
import { newGame, step } from './sim/game.js';
import { applyRecalc, buildInfo } from './sim/progression.js';
import { gainXp, hurtPlayer, spawnShot, dropPickup } from './sim/combat.js';
import { spawnEnemy } from './sim/enemies/update.js';
import { ENEMY } from './sim/enemies/registry.js';
import { startWave } from './sim/waves.js';
import { effectIds } from './sim/hooks.js';
import { PATHS, NODE } from './data/paths.js';
import { MUTS } from './data/mutations.js';
import { CHASSIS } from './data/chassis.js';
import { STEP, MAX_STEPS } from './data/constants.js';
import { input, opt } from './core/input.js';
import { view } from './core/view.js';

let lastT = 0, acc = 0;

let netCache = '';
function updateNetHud() {
  const n = netLabel(), k = n ? n.text + n.q : '';
  if (k === netCache) return;
  netCache = k;
  el.netLbl.classList.toggle('hidden', !n);
  if (n) { el.netLbl.querySelector('span').textContent = n.text; el.netLbl.className = 'q-' + n.q; }
}
export function tick(dt) {
  pollCoop(dt);    // gamepads every frame (lobby joins, co-op input); a no-op outside co-op
  // an online client never steps the simulation: it draws what the host sends and sends its input
  if (isClient()) {
    clientFrame(dt);
    render(G, 1, ui.state === 'play');
    ui.renderDirty = false;
    tickJuice(dt);
    updateHud(); updateCoopHud(); updateNetHud();
    return;
  }
  if (online.mode === 'join' && online.client) clientFrame(dt);     // the lobby: pings, waiting for the start
  // in local co-op the world keeps running while one player is in the upgrade tree (unless set to pause);
  // an online host's world never pauses (the others are still playing)
  const running = () => ui.state === 'play' || (ui.state === 'upgrade' && worldRuns()) || (isHost() && ui.state !== 'over' && ui.state !== 'menu');
  if (running()) {
    G.hitStopCd = Math.max(0, G.hitStopCd - dt);
    if (G.hitStop > 0) G.hitStop -= dt;
    else {
      let sdt = dt;
      if (G.slowT > 0) { G.slowT -= dt; sdt = dt * 0.35; }
      acc += sdt;
      let n = 0;
      // a step can open a menu (level-up, mutation, game over): stop stepping as soon as play ends
      while (acc >= STEP && n < MAX_STEPS && running()) { step(STEP); acc -= STEP; n++; }
      if (G.waveState === 'modwait' && !G.dead && ui.state === 'play') openModPicker();
      if (n >= MAX_STEPS && acc > STEP) acc = STEP;  // drop a backlog rather than spiral
    }
    hostFrame();
    render(G, Math.min(1, acc / STEP), ui.state === 'play');
    ui.renderDirty = false;
    tickJuice(dt);
  } else if (ui.renderDirty) { // menus: the scene behind the overlay is static, so draw it once
    render(G, Math.min(1, acc / STEP), false);
    ui.renderDirty = false;
  }
  if (!running()) hostFrame();      // the lobby and the results screen keep serving the clients
  if (ui.state !== 'menu' && ui.state !== 'lobby') { updateHud(); updateCoopHud(); updateNetHud(); }
}

function frame(t) {
  requestAnimationFrame(frame);
  let dt = lastT ? (t - lastT) / 1000 : 0;
  lastT = t;
  if (ui.resetClock) { ui.resetClock = false; dt = 0; }
  if (!(dt > 0)) dt = 0;
  if (dt > 0.05) dt = 0.05;           // clamp so tab switches and hitches never become a burst of steps
  tick(dt);
}

initDom();
onResize(() => { ui.renderDirty = true; markHudLayout(); });
const canvas = initCanvas($('c'));
initOptions();
attachAudio();
attachJuice();
initMenus();
initMeta();
initInput(canvas);
newGame(chassisId);
G.banner = null;
refreshOptions();

if (location.hash.indexOf('debug') >= 0) {
  window.__ff = {
    get G() { return G; }, get state() { return ui.state; }, get renderDirty() { return ui.renderDirty; },
    input, opt, view, grid, PATHS, MUTS, CHASSIS, NODE, ENEMY, STEP, effectIds,
    step, tick, render: () => render(G, 1, ui.state === 'play'), newGame,
    gainXp, startWave, hurtPlayer, spawnEnemy, spawnShot, dropPickup, applyRecalc, buildInfo,
    getSetting, setSetting, resetSettings, openSettings, closeSettings, toggleFullscreen, chosenDifficulty, difficultyRecord,
    coop, trayInfo, trayPick, joinSlot, startCoop, online,
    triggerOD, odPath, OVERDRIVES, chooseSectorMod, pickSectorMod, openModPicker, startDaily, utcDate, dailySeed, dailyChassis, meta, checkUnlocks,
    startGame, pauseGame, resumeGame, toMenu, openUpgrades, pickMutation, buyNode: buyNodeUI, setChassis, el
  };
}
// Install / offline support, only when served over http(s): on file:// there is nothing to register.
if (/^https?:$/.test(location.protocol)) {
  const head = document.head;
  const link = (rel, href) => { const l = document.createElement('link'); l.rel = rel; l.href = href; head.appendChild(l); };
  link('manifest', 'manifest.webmanifest');
  link('apple-touch-icon', 'icons/apple-180.png');
  link('icon', 'icons/icon-192.png');
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ }); });
  }
}
requestAnimationFrame(frame);
