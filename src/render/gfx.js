// Shared 2D drawing helpers. `gfx.ctx` is set once the canvas exists; nothing here touches the DOM at import
// time, so simulation modules that also carry draw functions (enemy types) still load in Node.
import { TAU } from '../core/math.js';

export const gfx = { ctx: null };

export function circle(x, y, r) { const c = gfx.ctx; c.beginPath(); c.arc(x, y, r, 0, TAU); }

// A glossy bubble: shadow, fill, inner glow, rim and specular highlights.
export function orb(x, y, r, fill, line, alpha) {
  const ctx = gfx.ctx;
  ctx.globalAlpha = 0.2; ctx.fillStyle = '#000';
  circle(x + r * 0.1, y + r * 0.2 + 2, r * 1.03); ctx.fill();          // soft drop shadow
  ctx.globalAlpha = alpha; ctx.fillStyle = fill;
  circle(x, y, r); ctx.fill();
  ctx.globalAlpha = alpha * 0.28; ctx.fillStyle = '#fff';
  circle(x - r * 0.12, y - r * 0.14, r * 0.68); ctx.fill();            // inner glow layer
  ctx.globalAlpha = 1; ctx.strokeStyle = line; ctx.lineWidth = Math.max(1.5, r * 0.085);
  circle(x, y, r); ctx.stroke();
  ctx.globalAlpha = 0.62; ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(x - r * 0.36, y - r * 0.42, r * 0.3, r * 0.17, -0.65, 0, TAU); ctx.fill(); // specular
  ctx.globalAlpha = 0.3;
  circle(x + r * 0.42, y + r * 0.46, r * 0.09); ctx.fill();
  ctx.globalAlpha = 1;
}
