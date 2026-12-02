// Background: a sector-tinted radial gradient (cached to an offscreen canvas, rebuilt only when the size or
// sector changes) plus parallax bubbles. Also the cached damage vignette.
import { gfx, circle } from './gfx.js';
import { view, cam } from '../core/view.js';
import { crand } from '../core/math.js';

const bgBubbles = [];
for (let i = 0; i < 46; i++) bgBubbles.push({ x: Math.random(), y: Math.random(), r: crand(6, 46), d: crand(0.08, 0.5), a: crand(0.03, 0.10) });

let bgCache = null, bgKey = '';
function gradientCanvas(w, h, hue) {
  // gradients are smooth, so half resolution scaled up is indistinguishable and cheaper to build
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w / 2)); c.height = Math.max(1, Math.round(h / 2));
  const x = c.getContext('2d');
  x.scale(0.5, 0.5);
  const g = x.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h / 2, Math.max(w, h) * 0.8);
  g.addColorStop(0, 'hsl(' + hue + ',62%,19%)');
  g.addColorStop(1, 'hsl(' + ((hue + 18) % 360) + ',70%,6%)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  return c;
}
export function sectorHue(sector) { return (196 + (sector - 1) * 47) % 360; }

export function drawBackground(G) {
  const ctx = gfx.ctx, W = view.W, H = view.H, VS = view.VS, hue = sectorHue(G.sector);
  ctx.setTransform(view.DPR, 0, 0, view.DPR, 0, 0);
  const key = W + 'x' + H + ':' + hue;
  if (key !== bgKey) { bgKey = key; bgCache = gradientCanvas(W, H, hue); }
  ctx.drawImage(bgCache, 0, 0, W, H);
  ctx.fillStyle = '#fff';
  for (let i = 0; i < bgBubbles.length; i++) {
    const b = bgBubbles[i];
    const x = ((b.x * (W + 120) - cam.x * b.d * VS) % (W + 120) + (W + 120)) % (W + 120) - 60;
    const y = ((b.y * (H + 120) - cam.y * b.d * VS - G.time * 9 * b.d) % (H + 120) + (H + 120)) % (H + 120) - 60;
    ctx.globalAlpha = b.a; circle(x, y, b.r * VS); ctx.fill();
    ctx.globalAlpha = b.a * 1.6; circle(x - b.r * VS * 0.35, y - b.r * VS * 0.38, b.r * VS * 0.16); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

let vigCache = null, vigKey = '';
// Red edge vignette at strength v (0..0.6), drawn in screen space.
export function drawVignette(v) {
  const ctx = gfx.ctx, W = view.W, H = view.H, key = W + 'x' + H;
  if (key !== vigKey) {
    vigKey = key;
    vigCache = document.createElement('canvas');
    vigCache.width = Math.max(1, Math.round(W / 2)); vigCache.height = Math.max(1, Math.round(H / 2));
    const x = vigCache.getContext('2d');
    x.scale(0.5, 0.5);
    const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
    g.addColorStop(0, 'rgba(255,40,60,0)'); g.addColorStop(1, 'rgba(255,40,60,1)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
  }
  ctx.globalAlpha = v;
  ctx.drawImage(vigCache, 0, 0, W, H);
  ctx.globalAlpha = 1;
}
