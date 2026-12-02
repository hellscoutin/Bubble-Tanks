// The Settings screen: renders core/settings.js as tabbed rows (segmented choices, switches, sliders and
// confirm-twice actions), saves on every change, and applies values to the game through applySetting().
import { el, ui, $ } from './dom.js';
import { SETTINGS, SECTIONS, BY_ID, getSetting, setSetting, resetSettings, isDefault, defaultOf, isStored, chosenDifficulty } from '../core/settings.js';
import { toughnessOf, pressureOf } from '../data/difficulty.js';
import { G } from '../sim/state.js';
import { on } from '../core/events.js';
import { opt } from '../core/input.js';
import { setMuted, setVolume, initAudio } from '../fx/audio.js';
import { sound } from '../sim/fx.js';

let deps = null;     // { refreshOptions, showOnly, setState, renderChassis, refreshDifficulty, toggleFullscreen, resolveInputModes, resetProgress, clearDaily }
let tab = 0, armed = null, armT = 0;
let sliding = false; // a slider is being dragged: update it in place, don't re-render the row under the thumb

// Push one setting's value into the running game.
export function applySetting(id, v) {
  switch (id) {
    case 'levelUp': opt.levelUp = v; break;
    case 'autoFire': case 'touch': if (deps) deps.resolveInputModes(); break;
    case 'modsOn': opt.modsOn = v; break;
    case 'deadzone': opt.deadzone = v; break;
    case 'tapDash': opt.tapDash = v; break;
    case 'mute': setMuted(v); break;
    case 'volume': setVolume(v); break;
    case 'heartbeat': opt.heartbeat = v; break;
    case 'shake': opt.shakeK = v; break;
    case 'flash': opt.flashK = v; break;
    case 'vibrate': opt.vibrate = v; break;
    case 'unlockAll': if (deps) deps.renderChassis(); break;
    case 'difficulty': if (deps) deps.refreshDifficulty(); break;
    default: if (BY_ID[id] && BY_ID[id].custom && deps) deps.refreshDifficulty(); break;
  }
}
export function applyAllSettings() { for (const s of SETTINGS) if (isStored(s)) applySetting(s.id, getSetting(s.id)); }

// The live summary under the difficulty choice: what the chosen difficulty adds up to, and (mid-run) what this
// run is using, since the choice only applies to the next run.
function fmtK(v) { return '×' + String(Math.round(v * 100) / 100); }
export function difficultySummary() {
  const d = chosenDifficulty();
  let s = 'Enemy toughness ' + fmtK(toughnessOf(d)) + ' · wave pressure ' + fmtK(pressureOf(d)) + ' · XP ' + fmtK(d.xp) + '<br><b>Score ' + fmtK(d.score) + '</b>';
  if (ui.settingsFrom === 'paused' && G && G.diff) s += '<br>This run: ' + G.diff.name + (G.daily ? ' (daily run)' : '') + ', score ' + fmtK(G.diff.score);
  return s;
}

function fsSupported() { return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled); }
function fsOn() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function visible(s) {
  if (s.id === 'fullscreen' && !fsSupported()) return false;
  if (s.custom && getSetting('difficulty') !== 'custom') return false;
  return true;
}
function lockedHere(s) { return s.where && s.where.indexOf(ui.settingsFrom === 'paused' ? 'pause' : 'menu') < 0; }
function label(s, v) { for (const [val, l] of s.values) if (val === v) return l; return String(v); }

function control(s) {
  const v = getSetting(s.id), dis = lockedHere(s) ? ' disabled' : '';
  if (s.type === 'choice') {
    return '<div class="seg" role="radiogroup" aria-label="' + s.label + '">' + s.values.map(([val, l], i) =>
      '<button class="' + (val === v ? 'on' : '') + '" role="radio" aria-checked="' + (val === v) + '" data-set="' + s.id + '" data-i="' + i + '"' + dis + '>' + l + '</button>').join('') + '</div>';
  }
  if (s.type === 'toggle') {
    const shown = s.invert ? !v : v;
    return '<button class="tog' + (shown ? ' on' : '') + '" role="switch" aria-checked="' + shown + '" data-set="' + s.id + '" data-tog="1"' + dis + '>' + (shown ? 'ON' : 'OFF') + '</button>';
  }
  if (s.type === 'slider') {
    return '<div class="sld"><input type="range" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + v + '" data-set="' + s.id + '" aria-label="' + s.label + '"' + dis + '>' +
           '<output>' + (s.fmt ? s.fmt(v) : v) + '</output></div>';
  }
  if (s.type === 'info') return '<div class="setInfo" id="info_' + s.id + '">' + (s.id === 'diffSummary' ? difficultySummary() : '') + '</div>';
  const text = armed === s.id ? 'Tap again to confirm' : (s.id === 'fullscreen' ? (fsOn() ? 'Exit fullscreen' : 'Go fullscreen') : s.button);
  return '<button class="opt act' + (armed === s.id ? ' armed' : '') + '" data-act="' + s.id + '"' + dis + '>' + text + '</button>';
}

export function renderSettings() {
  el.setTabs.innerHTML = SECTIONS.map((sec, i) =>
    '<button class="tab' + (i === tab ? ' sel' : '') + '" role="tab" aria-selected="' + (i === tab) + '" data-stab="' + i + '">' + sec.toUpperCase() + '</button>').join('');
  const sec = SECTIONS[tab];
  el.setBody.innerHTML = SETTINGS.filter(s => s.section === sec && visible(s)).map(s => {
    const changed = isStored(s) && !isDefault(s.id);
    const notes = [];
    if (s.help) notes.push(s.help);
    if (changed) notes.push('Default: ' + (s.type === 'choice' ? label(s, defaultOf(s.id)) : s.type === 'slider' ? (s.fmt ? s.fmt(defaultOf(s.id)) : defaultOf(s.id)) : ((s.invert ? !defaultOf(s.id) : defaultOf(s.id)) ? 'On' : 'Off')) + '.');
    if (s.nextRun && ui.settingsFrom === 'paused') notes.push('Applies from the next run.');
    if (lockedHere(s) && !s.custom) notes.push('Available from the main menu.');
    return '<div class="setRow' + (changed ? ' changed' : '') + (s.custom ? ' custom' : '') + (s.type === 'info' ? ' info' : '') + '"><div class="setL"><b>' + s.label + '</b>' + (notes.length ? '<span>' + notes.join(' ') + '</span>' : '') + '</div>' +
           '<div class="setC">' + control(s) + '</div></div>';
  }).join('');
  el.btnSetResetSec.textContent = 'RESET ' + sec.toUpperCase();
  el.btnSetResetAll.textContent = armed === '__all' ? 'TAP AGAIN TO RESET ALL' : 'RESET ALL TO DEFAULTS';
  el.btnSetResetAll.classList.toggle('armed', armed === '__all');
}

export function openSettings(from) {
  ui.settingsFrom = from;
  armed = null;
  renderSettings();
  deps.showOnly('settings'); deps.setState('settings');
}
export function closeSettings() {
  armed = null;
  if (ui.settingsFrom === 'paused') { deps.showOnly('pause'); deps.setState('paused'); }
  else { deps.renderChassis(); deps.showOnly('start'); deps.setState('menu'); }
}
export function setSettingsTab(i) { tab = Math.max(0, Math.min(SECTIONS.length - 1, i)); }
export function settingsTab(d) { tab = (tab + d + SECTIONS.length) % SECTIONS.length; armed = null; renderSettings(); }

// A destructive action takes two taps within 3 s.
function arm(id) {
  const now = performance.now();
  if (armed === id && now - armT < 3000) { armed = null; return true; }
  armed = id; armT = now; renderSettings(); sound('deny');
  return false;
}
function runAction(id) {
  const s = BY_ID[id];
  if (s.confirm && !arm(id)) return;
  if (id === 'fullscreen') deps.toggleFullscreen();
  else if (id === 'resetProgress') deps.resetProgress();
  else if (id === 'clearDaily') deps.clearDaily();
  sound('buy');
  renderSettings();
}

export function initSettingsUI(d) {
  deps = d;
  on('settingChanged', (id, v) => {
    applySetting(id, v); deps.refreshOptions();
    if (ui.state !== 'settings') return;
    if (sliding) { const inf = document.getElementById('info_diffSummary'); if (inf) inf.innerHTML = difficultySummary(); }
    else renderSettings();
  });
  el.setTabs.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-stab]') : null;
    if (b) { tab = parseInt(b.getAttribute('data-stab'), 10) || 0; armed = null; renderSettings(); }
  });
  el.setBody.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    initAudio();
    const a = e.target.closest('[data-act]');
    if (a && !a.disabled) { runAction(a.getAttribute('data-act')); return; }
    const b = e.target.closest('[data-set]');
    if (!b || b.disabled || b.tagName === 'INPUT') return;
    const s = BY_ID[b.getAttribute('data-set')];
    if (s.type === 'choice') setSetting(s.id, s.values[parseInt(b.getAttribute('data-i'), 10)][0]);
    else if (s.type === 'toggle') setSetting(s.id, !getSetting(s.id));
    sound('pick');
  });
  el.setBody.addEventListener('input', (e) => {
    const t = e.target;
    if (t.tagName !== 'INPUT' || !t.getAttribute('data-set')) return;
    const s = BY_ID[t.getAttribute('data-set')];
    sliding = true;
    try { setSetting(s.id, parseFloat(t.value)); } finally { sliding = false; }
    const out = t.parentNode.querySelector('output');
    if (out) out.textContent = s.fmt ? s.fmt(getSetting(s.id)) : getSetting(s.id);
  });
  // re-render after a slider is released (the row's "Default:" note may change)
  el.setBody.addEventListener('change', (e) => {
    const id = e.target.getAttribute ? e.target.getAttribute('data-set') : null, had = document.activeElement === e.target;
    renderSettings();
    if (id && had) { const n = el.setBody.querySelector('input[data-set="' + id + '"]'); if (n) n.focus(); }   // keyboard users keep their place
  });
  $('btnSetBack').addEventListener('click', (e) => { e.preventDefault(); closeSettings(); });
  // mid-run, the menu-only settings (difficulty) are left as they are
  el.btnSetResetSec.addEventListener('click', (e) => { e.preventDefault(); resetSettings(SECTIONS[tab], lockedHere); sound('buy'); renderSettings(); });
  el.btnSetResetAll.addEventListener('click', (e) => {
    e.preventDefault();
    if (!arm('__all')) return;
    resetSettings(undefined, lockedHere); sound('buy'); renderSettings();
  });
  document.addEventListener('fullscreenchange', () => { if (ui.state === 'settings') renderSettings(); });
}
