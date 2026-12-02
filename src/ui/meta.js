// Progress kept across runs (chassis unlocks) and the run-level bookkeeping that feeds it.
import { load, store } from '../core/storage.js';
import { on } from '../core/events.js';
import { newProgress, evaluate, isUnlocked } from '../meta/unlocks.js';
import { getSetting, setSetting } from '../core/settings.js';
import { G } from '../sim/state.js';
import { mutCount } from '../sim/progression.js';
import { addText, sound } from '../sim/fx.js';
import { chassisById } from '../data/chassis.js';

function loadProg() {
  try {
    const p = JSON.parse(load('ff_prog') || 'null');
    if (p && Array.isArray(p.unlocked)) return Object.assign(newProgress(), p);
  } catch (e) { /* corrupt or missing: start fresh */ }
  return newProgress();
}
export const meta = { prog: loadProg(), base: null, guardians: 0, fresh: [] };
function save() { store('ff_prog', JSON.stringify(meta.prog)); }

export function unlockAll() { return getSetting('unlockAll'); }
export function setUnlockAll(v) { setSetting('unlockAll', !!v); }
export function resetProgress() { meta.prog = newProgress(); save(); }
export function chassisOpen(id) { return isUnlocked(meta.prog, id, unlockAll()); }

export function startRunMeta() {
  meta.base = JSON.parse(JSON.stringify(meta.prog));
  meta.guardians = 0;
  meta.fresh.length = 0;
}
// Fold the run so far into progress; announce anything newly unlocked.
export function checkUnlocks() {
  if (!meta.base || !G) return [];
  const got = evaluate(meta.prog, meta.base, { kills: G.kills, wave: G.wave, guardians: meta.guardians, mutations: mutCount(G.player) });
  save();
  const p = G.player;
  for (const id of got) {
    meta.fresh.push(id);
    addText(p.x, p.y - p.r - 44, 'CHASSIS UNLOCKED: ' + chassisById(id).name.toUpperCase(), '#ffe27a', 16);
    sound('ready');
  }
  return got;
}
export function initMeta() {
  on('waveCleared', checkUnlocks);
  on('guardianDown', () => { meta.guardians++; checkUnlocks(); });
}
