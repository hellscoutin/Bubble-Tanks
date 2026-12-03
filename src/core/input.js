// Input and option state. The browser input layer (ui/input.js) writes it; the simulation reads it; the
// headless test's bot writes it directly. `input` and `opt` belong to the local player (player 0); every other
// player gets their own record of the same shape from newInput() / newOpt(), written by whatever drives them
// (a bot, and later a gamepad or the network). Their `last` is 'pad': aim comes from `aim`, firing from `fire`.
export const MOVE_DZ = 0.12;             // move-stick deadzone, fraction of stick travel
export const TAP_MS = 180, TAP_PX = 14;  // a quick, still tap on the aim side is a dash
export const STICK_R = 54;               // virtual stick travel, CSS px

// levelUp: what a level-up shows: 'quick' (three cards, the fight goes on) | 'full' (the whole tree, paused) | 'off'
// shakeK: screen-shake intensity (1 full, 0.4 low, 0 off); reduced motion defaults to low
// The values below are the defaults; the Settings screen (core/settings.js) overwrites them in the browser.
export const opt = { touchUI: false, auto: false, levelUp: 'quick', vibrate: true, shakeK: 1, flashK: 1,
  deadzone: MOVE_DZ, tapDash: true, heartbeat: true, modsOn: true };

export const input = {
  keys: {}, mouseX: 640, mouseY: 360, mouseDown: false, last: 'mouse',
  move: null, aim: null, dashQueued: false, odQueued: false
};
export function newInput() {
  return { keys: {}, mouseX: 0, mouseY: 0, mouseDown: false, last: 'pad', move: null, aim: null, look: null, fire: false, dashQueued: false, odQueued: false };
}
export function newOpt() { return { touchUI: false, auto: false, deadzone: MOVE_DZ }; }
export function resetInput() {
  input.keys = {}; input.mouseDown = false; input.move = null; input.aim = null; input.dashQueued = false; input.odQueued = false;
}
