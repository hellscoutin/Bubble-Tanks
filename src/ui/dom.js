// DOM lookups and the screen state shared by the UI modules and the main loop.
export function $(id) { return document.getElementById(id); }

export const el = {};
export function initDom() {
  const ids = ['hud', 'waveLbl', 'waveFill', 'hpFill', 'shFill', 'hpTxt', 'xpFill', 'buildName', 'lvlLbl', 'build2', 'btnUp', 'upBadge',
    'touchBtns', 'btnDash', 'btnAuto', 'sndWave', 'btnMute', 'ovStart', 'ovPause', 'ovUp', 'ovMut', 'ovOver',
    'upTabs', 'upNodes', 'upSide', 'upPts', 'mutGrid', 'chassisGrid', 'bestLine',
    'optSound', 'optTouch', 'optAuto', 'optAutoUp', 'optVibrate',
    'quick', 'quickCards', 'quickPts', 'btnMutReroll', 'odBar', 'odFill', 'odTxt', 'status', 'btnOD', 'btnODT', 'optShake', 'optFull',
    'ovMod', 'modGrid', 'modTitle', 'btnDaily', 'dailyLine', 'optUnlockAll', 'optUnlockAllP'];
  for (const id of ids) el[id] = $(id);
}

// state: menu | play | paused | upgrade | mutate | over
export const ui = {
  state: 'menu',
  renderDirty: true,   // outside play the scene is only redrawn when something changed
  resetClock: false,   // set when leaving a menu so the paused time isn't simulated
  quick: false         // the level-up quick-pick tray is up
};
