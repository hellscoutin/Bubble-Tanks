// Canvas sizing: CSS-pixel viewport, device pixel ratio capped at 2 (above that the fill cost outweighs the
// sharpness on phones), safe-area insets read from a hidden element that uses env().
import { gfx } from './gfx.js';
import { view, setViewSize } from '../core/view.js';
import { clamp } from '../core/math.js';

let canvas = null;
const listeners = [];
export function onResize(fn) { listeners.push(fn); }

function readSafeArea() {
  const n = document.getElementById('safe');
  if (!n || !window.getComputedStyle) return;
  const cs = getComputedStyle(n), S = view.SAFE;
  S.t = parseFloat(cs.paddingTop) || 0; S.r = parseFloat(cs.paddingRight) || 0;
  S.b = parseFloat(cs.paddingBottom) || 0; S.l = parseFloat(cs.paddingLeft) || 0;
}
export function resize() {
  setViewSize(window.innerWidth, window.innerHeight, clamp(window.devicePixelRatio || 1, 1, 2));
  canvas.width = Math.round(view.W * view.DPR);
  canvas.height = Math.round(view.H * view.DPR);
  readSafeArea();
  for (const fn of listeners) fn();
}
export function initCanvas(el) {
  canvas = el;
  gfx.ctx = el.getContext('2d');
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();
  return el;
}
