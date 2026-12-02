// Player settings: one declarative list, one saved record (ff_settings), validation, reset and migration from
// the older one-key-per-option storage. No DOM here: the Settings screen (ui/settings.js) renders this list,
// and listeners on 'settingChanged' apply values to the game.
import { load, store, remove } from './storage.js';
import { emit } from './events.js';

export const SETTINGS_KEY = 'ff_settings';

// type: choice (values [[value, label]]), toggle, slider (min/max/step), or action (a button, not stored).
// def: a value, or a function of the device ({ coarse, reducedMotion }).
// where: screens that show it ('menu' start screen, 'pause' mid-run). nextRun: takes effect from the next run.
export const SECTIONS = ['Gameplay', 'Controls', 'Audio', 'Feedback', 'Display', 'Progress'];
export const SETTINGS = [
  { id: 'levelUp', section: 'Gameplay', label: 'Level-up picks', type: 'choice', def: 'quick',
    values: [['quick', 'Quick cards'], ['full', 'Full tree'], ['off', 'Off']],
    help: 'Quick cards let you pick an upgrade without pausing; the full tree pauses.' },
  { id: 'autoFire', section: 'Gameplay', label: 'Auto-fire', type: 'choice', def: 'auto',
    values: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']],
    help: 'Auto: on with touch controls, off with a mouse.' },
  { id: 'modsOn', section: 'Gameplay', label: 'Sector modifiers', type: 'toggle', def: true, nextRun: true,
    help: 'Choose a risk-for-reward modifier at the start of each sector. Daily runs always use them.' },
  { id: 'touch', section: 'Controls', label: 'Touch controls', type: 'choice', def: 'auto',
    values: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']],
    help: 'Auto follows whichever you use: touch or mouse.' },
  { id: 'deadzone', section: 'Controls', label: 'Move-stick deadzone', type: 'slider', def: 0.12, min: 0, max: 0.3, step: 0.02,
    fmt: v => Math.round(v * 100) + '%', help: 'How far the thumb moves before the tank does.' },
  { id: 'tapDash', section: 'Controls', label: 'Quick tap to dash', type: 'toggle', def: true,
    help: 'A quick, still tap on the right side of the screen dashes.' },
  { id: 'mute', section: 'Audio', label: 'Sound', type: 'toggle', def: false, invert: true },
  { id: 'volume', section: 'Audio', label: 'Volume', type: 'slider', def: 1, min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { id: 'heartbeat', section: 'Audio', label: 'Low-integrity heartbeat', type: 'toggle', def: true },
  { id: 'shake', section: 'Feedback', label: 'Screen shake', type: 'choice', def: env => env.reducedMotion ? 0.4 : 1,
    values: [[1, 'Full'], [0.4, 'Low'], [0, 'Off']] },
  { id: 'flash', section: 'Feedback', label: 'Screen flashes', type: 'choice', def: env => env.reducedMotion ? 0.5 : 1,
    values: [[1, 'Full'], [0.5, 'Low'], [0, 'Off']], help: 'Red and white flashes on big hits, pops and evolutions.' },
  { id: 'vibrate', section: 'Feedback', label: 'Vibration (Android)', type: 'toggle', def: true },
  { id: 'fullscreen', section: 'Display', label: 'Fullscreen + landscape', type: 'action', button: 'Toggle',
    help: 'Where the browser allows it (not iPhone Safari).' },
  { id: 'unlockAll', section: 'Progress', label: 'Sandbox: unlock all chassis', type: 'toggle', def: false },
  { id: 'resetProgress', section: 'Progress', label: 'Reset chassis progress', type: 'action', button: 'Reset', confirm: true, where: ['menu'],
    help: 'Locks the unlockable chassis again and clears the goals reached.' },
  { id: 'clearDaily', section: 'Progress', label: 'Clear daily-run bests', type: 'action', button: 'Clear', confirm: true, where: ['menu'] }
];
export const BY_ID = {};
for (const s of SETTINGS) BY_ID[s.id] = s;

let env = { coarse: false, reducedMotion: false };
let values = {};

export function defaultOf(id) { const s = BY_ID[id]; return typeof s.def === 'function' ? s.def(env) : s.def; }

// Clamp or reject a value for a setting; returns the value to store, or undefined if it isn't valid.
export function validate(id, v) {
  const s = BY_ID[id];
  if (!s || s.type === 'action') return undefined;
  if (s.type === 'toggle') return typeof v === 'boolean' ? v : undefined;
  if (s.type === 'choice') { for (const [val] of s.values) if (val === v) return val; return undefined; }
  if (s.type === 'slider') {
    const n = typeof v === 'number' ? v : parseFloat(v);
    if (!Number.isFinite(n)) return undefined;
    const k = Math.round((Math.min(s.max, Math.max(s.min, n)) - s.min) / s.step);
    return +(s.min + k * s.step).toFixed(4);
  }
  return undefined;
}

// Values saved by builds before the Settings screen, one key each. Read once, then removed.
const LEGACY = {
  levelUp: () => { const v = load('ff_levelup'); if (v === 'quick' || v === 'full' || v === 'off') return v; return load('ff_autoup') === '0' ? 'off' : undefined; },
  autoFire: () => { const v = load('ff_auto'); return v === '1' ? 'on' : v === '0' ? 'off' : undefined; },
  touch: () => { const v = load('ff_touch'); return v === '1' ? 'on' : v === '0' ? 'off' : undefined; },
  mute: () => { const v = load('ff_mute'); return v === '1' ? true : v === '0' ? false : undefined; },
  shake: () => { const v = load('ff_shake'); return v === null ? undefined : parseFloat(v); },
  vibrate: () => { const v = load('ff_vibrate'); return v === '0' ? false : v === '1' ? true : undefined; },
  unlockAll: () => { const v = load('ff_unlockall'); return v === '1' ? true : v === '0' ? false : undefined; }
};
export const LEGACY_KEYS = ['ff_levelup', 'ff_autoup', 'ff_auto', 'ff_touch', 'ff_mute', 'ff_shake', 'ff_vibrate', 'ff_unlockall'];

function save() { store(SETTINGS_KEY, JSON.stringify(values)); }

// Load saved settings (migrating old keys the first time), filling gaps with defaults.
export function initSettings(device) {
  env = Object.assign({ coarse: false, reducedMotion: false }, device || {});
  values = {};
  let saved = null;
  try { saved = JSON.parse(load(SETTINGS_KEY) || 'null'); } catch (e) { saved = null; }
  const migrating = !saved || typeof saved !== 'object';
  for (const s of SETTINGS) {
    if (s.type === 'action') continue;
    let v = migrating ? (LEGACY[s.id] ? LEGACY[s.id]() : undefined) : saved[s.id];
    v = validate(s.id, v);
    values[s.id] = v === undefined ? defaultOf(s.id) : v;
  }
  if (migrating) { for (const k of LEGACY_KEYS) remove(k); save(); }
  return values;
}

export function getSetting(id) { return values[id] !== undefined ? values[id] : defaultOf(id); }
// Returns false if the value isn't valid for that setting.
export function setSetting(id, v) {
  const ok = validate(id, v);
  if (ok === undefined) return false;
  const changed = values[id] !== ok;
  values[id] = ok;
  save();
  if (changed) emit('settingChanged', id, ok);
  return true;
}
// Back to defaults: every setting, or one section's.
export function resetSettings(section) {
  for (const s of SETTINGS) {
    if (s.type === 'action' || (section && s.section !== section)) continue;
    const d = defaultOf(s.id), changed = values[s.id] !== d;
    values[s.id] = d;
    if (changed) emit('settingChanged', s.id, d);
  }
  save();
}
export function isDefault(id) { return getSetting(id) === defaultOf(id); }
export function allSettings() { return Object.assign({}, values); }
