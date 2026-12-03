// Keyboard, mouse and touch wiring, plus the input options (touch controls, auto-fire) and their detection.
import { el, ui } from './dom.js';
import { startGame, pauseGame, resumeGame, openUpgrades, pickMutation, mutOffer, refreshOptions, toggleMute,
  setChassis, setUpTab, getUpTab, quickOpen, quickBuy, hideQuick, rerollMutation, startDaily, modOffer, pickSectorMod, restart } from './menus.js';
import { coopKey, isLocalCoop, openLobby, multiHud, localTrayPick } from './coop.js';
import { chassisOpen } from './meta.js';
import { openSettings, closeSettings, settingsTab, applyAllSettings } from './settings.js';
import { initSettings, getSetting, setSetting } from '../core/settings.js';
import { input, opt, resetInput, TAP_MS, TAP_PX, STICK_R } from '../core/input.js';

import { view } from '../core/view.js';
import { initAudio } from '../fx/audio.js';
import { CHASSIS } from '../data/chassis.js';
import { PATHS } from '../data/paths.js';

// A touchscreen laptop reports touch points but is driven by a mouse, so default from the primary pointer and
// follow whichever pointer is actually used, until the player sets the option themselves.
function mq(q) { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } }
let lastTouch = false;   // was the last pointer a finger? (drives the Auto settings)

// Load settings (migrating old keys), then apply them all.
export function initOptions() {
  lastTouch = window.matchMedia ? mq('(pointer: coarse)') : (('ontouchstart' in window) || navigator.maxTouchPoints > 0);
  initSettings({ coarse: lastTouch, reducedMotion: mq('(prefers-reduced-motion: reduce)') });
  applyAllSettings();
  resolveInputModes();
}
// Touch controls and auto-fire are On, Off, or Auto (follow the pointer in use).
export function resolveInputModes() {
  const t = getSetting('touch'), a = getSetting('autoFire');
  const touchUI = t === 'on' || (t === 'auto' && lastTouch);
  if (touchUI !== opt.touchUI) resetInput();
  opt.touchUI = touchUI;
  opt.auto = a === 'on' || (a === 'auto' && opt.touchUI);
  input.last = opt.touchUI ? 'touch' : 'mouse';
}
// F key and the AUTO button: an explicit choice that overrides Auto.
export function toggleAuto() { setSetting('autoFire', opt.auto ? 'off' : 'on'); }

function onKey(e, down) {
  const c = e.code;
  // a focused Settings slider takes the arrow keys itself
  const t = e.target;
  if (t && t.tagName === 'INPUT' && t.type === 'range' && (c === 'ArrowLeft' || c === 'ArrowRight' || c === 'ArrowUp' || c === 'ArrowDown' || c === 'Home' || c === 'End')) return;
  if (c === 'ArrowUp' || c === 'ArrowDown' || c === 'ArrowLeft' || c === 'ArrowRight' || c === 'Space' || c === 'Tab') e.preventDefault();
  if (!down) { input.keys[c] = false; return; }
  if (e.repeat) return;
  initAudio();
  input.keys[c] = true;
  if (c === 'KeyM') { toggleMute(); return; }
  const digit = c.indexOf('Digit') === 0 ? parseInt(c.charAt(5), 10) : -1;
  const st = ui.state;
  if (st === 'lobby') { coopKey(c); return; }
  // local co-op: each player's own keys (dash, overdrive, picks, tree) come first
  if ((st === 'play' || st === 'upgrade' || st === 'modpick') && coopKey(c)) return;
  if (st === 'settings') {
    if (c === 'Escape' || c === 'KeyO') closeSettings();
    else if (c === 'ArrowRight' || c === 'Tab') settingsTab(1);
    else if (c === 'ArrowLeft') settingsTab(-1);
    return;
  }
  if (c === 'KeyO' && (st === 'menu' || st === 'paused' || st === 'play')) {
    if (st === 'play') pauseGame();
    openSettings(st === 'menu' ? 'menu' : 'paused');
    return;
  }
  if (st === 'menu') {
    if (c === 'Enter' || c === 'Space') startGame();
    else if (digit >= 1 && digit <= CHASSIS.length && chassisOpen(CHASSIS[digit - 1].id)) setChassis(CHASSIS[digit - 1].id);
    else if (c === 'KeyD') startDaily();
    else if (c === 'KeyC') openLobby();
    return;
  }
  if (st === 'over') { if (c === 'Enter' || c === 'KeyR') restart(); return; }
  if (st === 'play') {
    if (isLocalCoop()) { if (c === 'KeyP' || c === 'Escape') pauseGame(); else if (c === 'KeyF') toggleAuto(); return; }
    input.last = 'mouse';
    if (c === 'Space' || c === 'ShiftLeft' || c === 'ShiftRight') input.dashQueued = true;
    else if (c === 'KeyP' || c === 'Escape') pauseGame();
    else if (c === 'KeyE' || c === 'KeyU' || c === 'Tab') { hideQuick(); openUpgrades(); }
    else if (c === 'KeyF') toggleAuto();
    else if (c === 'KeyQ') input.odQueued = true;
    else if (digit >= 1 && digit <= 3 && multiHud()) localTrayPick(digit - 1);      // online: this device's tray
    else if (digit >= 1 && digit <= 3 && quickOpen()) quickBuy(digit - 1);
  } else if (st === 'paused') {
    if (c === 'KeyP' || c === 'Escape') resumeGame();
    else if (c === 'KeyE' || c === 'KeyU' || c === 'Tab') openUpgrades();
  } else if (st === 'upgrade') {
    if (c === 'KeyE' || c === 'KeyU' || c === 'Tab' || c === 'Escape' || c === 'Enter') resumeGame();
    else if (digit >= 1 && digit <= PATHS.length) setUpTab(digit - 1);
    else if (c === 'ArrowRight') setUpTab(getUpTab() + 1);
    else if (c === 'ArrowLeft') setUpTab(getUpTab() - 1);
  } else if (st === 'modpick') {
    if (digit >= 1 && digit <= modOffer.length) pickSectorMod(modOffer[digit - 1].id, true);
  } else if (st === 'mutate') {
    if (digit >= 1 && digit <= mutOffer.length) pickMutation(mutOffer[digit - 1].id, true);
    else if (c === 'KeyR') rerollMutation();
  }
}

function newStick(e) {
  return { id: e.pointerId, ox: e.clientX, oy: e.clientY, sx: e.clientX, sy: e.clientY, vx: 0, vy: 0, mag: 0, t0: performance.now(), travel: 0 };
}
function stickSet(st, x, y) {
  st.travel = Math.max(st.travel, Math.hypot(x - st.sx, y - st.sy));
  let dx = x - st.ox, dy = y - st.oy, d = Math.hypot(dx, dy);
  if (d > STICK_R) { // let the base follow the thumb so it never runs out of travel
    st.ox += dx / d * (d - STICK_R); st.oy += dy / d * (d - STICK_R);
    dx = x - st.ox; dy = y - st.oy; d = STICK_R;
  }
  st.vx = dx / STICK_R; st.vy = dy / STICK_R; st.mag = d / STICK_R;
}
function pointerEnd(e) {
  if (input.move && e.pointerId === input.move.id) input.move = null;
  else if (input.aim && e.pointerId === input.aim.id) {
    // a quick, still tap on the aim side dashes, so the right thumb never has to leave for the DASH button
    const st = input.aim;
    if (e.type === 'pointerup' && ui.state === 'play' && opt.tapDash && st.travel < TAP_PX && performance.now() - st.t0 < TAP_MS) input.dashQueued = true;
    input.aim = null;
  } else if (e.pointerType === 'mouse' ? e.button === 0 : true) input.mouseDown = false;
}

export function initInput(canvas) {
  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', () => { resetInput(); if (ui.state === 'play') pauseGame(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && ui.state === 'play') pauseGame(); });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  // Hybrid devices: follow whichever pointer the player actually uses, until they pick a setting.
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'mouse') return;
    const touchy = e.pointerType === 'touch';
    if (touchy === lastTouch) return;
    lastTouch = touchy;
    if (getSetting('touch') !== 'auto' && getSetting('autoFire') !== 'auto') return;
    resolveInputModes();
    refreshOptions();
  }, true);

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    initAudio();
    if (ui.state !== 'play') return;
    const isTouch = e.pointerType !== 'mouse';
    if (isTouch && opt.touchUI) {
      input.last = 'touch';
      if (e.clientX < view.W / 2 && !input.move) input.move = newStick(e);
      else if (!input.aim) input.aim = newStick(e);
      else if (!input.move) input.move = newStick(e);
    } else {
      input.last = 'mouse';
      input.mouseX = e.clientX; input.mouseY = e.clientY;
      if (e.button === 2) input.dashQueued = true;
      else input.mouseDown = true;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (input.move && e.pointerId === input.move.id) { stickSet(input.move, e.clientX, e.clientY); return; }
    if (input.aim && e.pointerId === input.aim.id) { stickSet(input.aim, e.clientX, e.clientY); return; }
    if (e.pointerType === 'mouse' || !opt.touchUI) {
      input.mouseX = e.clientX; input.mouseY = e.clientY;
      if (e.pointerType === 'mouse' && ui.state === 'play') input.last = 'mouse';
    }
  });
  window.addEventListener('pointerup', pointerEnd);
  window.addEventListener('pointercancel', pointerEnd);
  document.addEventListener('touchmove', (e) => { if (!e.target.closest || !e.target.closest('.panel')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  el.btnDash.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); initAudio(); if (ui.state === 'play') input.dashQueued = true; });
  for (const b of [el.btnOD, el.btnODT]) b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); initAudio(); if (ui.state === 'play') input.odQueued = true; });
  el.btnAuto.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); initAudio(); toggleAuto(); });
}
