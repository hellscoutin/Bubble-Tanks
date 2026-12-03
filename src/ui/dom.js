// DOM lookups and the screen state shared by the UI modules and the main loop.
export function $(id) { return document.getElementById(id); }

export const el = {};
export function initDom() {
  const ids = ['hud', 'waveLbl', 'waveFill', 'hpFill', 'shFill', 'hpTxt', 'xpFill', 'buildName', 'lvlLbl', 'build2', 'btnUp', 'upBadge',
    'touchBtns', 'btnDash', 'btnAuto', 'sndWave', 'btnMute', 'ovStart', 'ovPause', 'ovUp', 'ovMut', 'ovOver',
    'upTabs', 'upNodes', 'upSide', 'upPts', 'mutGrid', 'chassisGrid', 'bestLine',
    'quick', 'quickCards', 'quickPts', 'btnMutReroll', 'odBar', 'odFill', 'odTxt', 'status', 'btnOD', 'btnODT',
    'ovMod', 'modGrid', 'modTitle', 'btnDaily', 'dailyLine', 'diffLine', 'ovCoop', 'coopSlots', 'btnCoopStart', 'coopCards', 'upWho', 'hpBar', 'onlineBody', 'localBody', 'coopTabs', 'ovNet', 'netTitle', 'netMsg', 'netLbl', 'btnInviteP', 'btnRestartP', 'ovSettings', 'setTabs', 'setBody', 'btnSetResetSec', 'btnSetResetAll'];
  for (const id of ids) el[id] = $(id);
}

// state: menu | lobby | play | paused | upgrade | mutate | modpick | settings | over
export const ui = {
  state: 'menu',
  renderDirty: true,   // outside play the scene is only redrawn when something changed
  resetClock: false,   // set when leaving a menu so the paused time isn't simulated
  quick: false,        // the level-up quick-pick tray is up
  settingsFrom: 'menu' // where the Settings screen returns to: 'menu' or 'paused'
};
