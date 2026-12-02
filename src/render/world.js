// World-space layers: arena, hazards, pickups, particles, telegraphs, enemies, allies, shots, floating text.
// Everything outside the view (plus a margin) is skipped.
import { gfx, circle, orb } from './gfx.js';
import { sectorHue } from './background.js';
import { view, cam } from '../core/view.js';
import { clamp, TAU } from '../core/math.js';
import { ENEMY } from '../sim/enemies/registry.js';
import { ARENA_R } from '../data/constants.js';
import { AFFIX, shardPos, SHARD_N, SHARD_R } from '../sim/affixes.js';

const SP = { x: 0, y: 0 };

let VX0 = 0, VX1 = 0, VY0 = 0, VY1 = 0;
// Call once per frame before drawing: the visible world rectangle, padded by `m`.
export function setCull(m) {
  const hw = view.W / 2 / view.VS + m, hh = view.H / 2 / view.VS + m;
  VX0 = cam.x - hw; VX1 = cam.x + hw; VY0 = cam.y - hh; VY1 = cam.y + hh;
}
function vis(x, y, r) { return x + r > VX0 && x - r < VX1 && y + r > VY0 && y - r < VY1; }

export function drawArena(G) {
  const ctx = gfx.ctx, hue = sectorHue(G.sector);
  ctx.fillStyle = 'hsla(' + hue + ',80%,60%,0.05)';
  circle(0, 0, ARENA_R); ctx.fill();
  ctx.strokeStyle = 'hsla(' + hue + ',90%,75%,0.07)'; ctx.lineWidth = 2;
  for (let r = 210; r < ARENA_R; r += 210) { circle(0, 0, r); ctx.stroke(); }
  ctx.strokeStyle = 'hsla(' + hue + ',95%,78%,0.16)'; ctx.lineWidth = 26;
  circle(0, 0, ARENA_R + 13); ctx.stroke();
  ctx.strokeStyle = 'hsla(' + hue + ',95%,85%,0.75)'; ctx.lineWidth = 3;
  circle(0, 0, ARENA_R); ctx.stroke();
}

export function drawHazards(G) {
  const ctx = gfx.ctx, hs = G.hazards;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i];
    if (!vis(h.x, h.y, (h.kind === 'wake' ? Math.hypot(h.x2 - h.x, h.y2 - h.y) : (h.r || 30)) + 10)) continue;
    const t = clamp(h.life / h.max, 0, 1);
    if (h.kind === 'pool') {
      const fa = Math.min(1, t * 3);
      ctx.globalAlpha = 0.22 * fa; ctx.fillStyle = '#9dff6a'; circle(h.x, h.y, h.r); ctx.fill();
      ctx.globalAlpha = 0.45 * fa; ctx.strokeStyle = '#c8ff9e'; ctx.lineWidth = 2; ctx.stroke();
      for (let k = 0; k < 3; k++) { ctx.globalAlpha = 0.35 * fa; circle(h.x + Math.cos(k * 2.1 + h.life * 2) * h.r * 0.5, h.y + Math.sin(k * 2.1 + h.life * 2) * h.r * 0.5, 3 + k); ctx.stroke(); }
    } else if (h.kind === 'fire') {
      ctx.globalAlpha = 0.32 * t; ctx.fillStyle = '#ff9a3c'; circle(h.x, h.y, h.r * (0.6 + 0.4 * t)); ctx.fill();
      ctx.globalAlpha = 0.5 * t; ctx.fillStyle = '#ffe0a0'; circle(h.x, h.y, h.r * 0.35 * t); ctx.fill();
    } else if (h.kind === 'wake') {
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.25 * t; ctx.strokeStyle = '#9fd8ff'; ctx.lineWidth = h.r * 2.2;
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x2, h.y2); ctx.stroke();
      ctx.globalAlpha = 0.8 * t; ctx.strokeStyle = '#eafcff'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.lineCap = 'butt';
    } else if (h.kind === 'mine') {
      orb(h.x, h.y, 8, '#ff8a6b', '#ffe0d6', 0.9);
      if (h.delay <= 0 && Math.sin(h.t * 8) > 0) { ctx.fillStyle = '#ff2a2a'; circle(h.x, h.y, 2.8); ctx.fill(); }
    } else if (h.kind === 'shell') {
      ctx.globalAlpha = 0.12 + 0.2 * (1 - t); ctx.fillStyle = '#ff8a6b'; circle(h.x, h.y, h.r); ctx.fill();
      ctx.globalAlpha = 0.8; ctx.strokeStyle = '#ffb7a3'; ctx.lineWidth = 2; circle(h.x, h.y, h.r); ctx.stroke();
      circle(h.x, h.y, h.r * t); ctx.stroke();
    } else if (h.kind === 'lure') {
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(G.time * 8); ctx.strokeStyle = '#c79bff'; ctx.lineWidth = 2.5;
      circle(h.x, h.y, 24 + 6 * Math.sin(G.time * 5)); ctx.stroke(); ctx.globalAlpha = 1;
      orb(h.x, h.y, 16, '#c79bff', '#f1e6ff', 0.75);
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(h.x - 16, h.y - 26, 32, 4);
      ctx.fillStyle = '#e2ccff'; ctx.fillRect(h.x - 16, h.y - 26, 32 * clamp(h.hp / h.maxHp, 0, 1), 4);
    }
  }
  ctx.globalAlpha = 1;
}

export function drawPickups(G) {
  const ctx = gfx.ctx, ps = G.pickups;
  for (let i = 0; i < ps.length; i++) {
    const k = ps[i];
    if (!vis(k.x, k.y, 20)) continue;
    if (k.life < 3 && Math.sin(k.life * 18) < 0) continue; // blink before expiring
    if (k.kind === 'xp') {
      const r = 3.5 + Math.min(4, k.val * 0.5) + Math.sin(k.t * 6) * 0.6;
      ctx.globalAlpha = 0.25; ctx.fillStyle = '#b9a4ff'; circle(k.x, k.y, r * 2.1); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = '#d8ccff'; circle(k.x, k.y, r); ctx.fill();
      ctx.fillStyle = '#fff'; circle(k.x - r * 0.3, k.y - r * 0.3, r * 0.35); ctx.fill();
    } else if (k.kind === 'prism') {
      ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.t * 2);
      ctx.globalAlpha = 0.3; ctx.fillStyle = '#fff6c8'; circle(0, 0, 18); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff1a8'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 0); ctx.lineTo(0, 11); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    } else {
      const r = 9 + Math.sin(k.t * 4) * 1;
      orb(k.x, k.y, r, '#3fdc97', '#d5ffe9', 0.75);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4; ctx.beginPath();
      ctx.moveTo(k.x - 4, k.y); ctx.lineTo(k.x + 4, k.y); ctx.moveTo(k.x, k.y - 4); ctx.lineTo(k.x, k.y + 4); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawParts(G) {
  const ctx = gfx.ctx, ps = G.parts;
  for (let i = 0; i < ps.length; i++) {
    const q = ps[i], t = clamp(q.life / q.max, 0, 1);
    if (q.kind === 'bolt') {
      const dx = q.vx - q.x, dy = q.vy - q.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      ctx.globalAlpha = t; ctx.strokeStyle = q.color; ctx.lineWidth = 1 + 2.5 * t; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(q.x, q.y);
      for (let k = 1; k < 6; k++) {
        const hsh = Math.sin(q.seed * 9301 + k * 49.297) * 43758.5453, f = k / 6;
        const jt = ((hsh - Math.floor(hsh)) * 2 - 1) * Math.min(18, len * 0.12);
        ctx.lineTo(q.x + dx * f + nx * jt, q.y + dy * f + ny * jt);
      }
      ctx.lineTo(q.vx, q.vy); ctx.stroke();
      continue;
    }
    if (!vis(q.x, q.y, q.r * 1.5 + 4)) continue;
    if (q.kind === 'ring') {
      ctx.globalAlpha = t * 0.85; ctx.strokeStyle = q.color; ctx.lineWidth = 1.5 + 5 * t;
      circle(q.x, q.y, q.r * (1 - t * t * 0.85)); ctx.stroke();
    } else if (q.kind === 'ghost') {
      ctx.globalAlpha = t * 0.28; ctx.fillStyle = q.color; circle(q.x, q.y, q.r); ctx.fill();
    } else if (q.kind === 'bub') {
      ctx.globalAlpha = t * 0.6; ctx.strokeStyle = q.color; ctx.lineWidth = 1.3; circle(q.x, q.y, q.r * (1.4 - t * 0.4)); ctx.stroke();
    } else {
      ctx.globalAlpha = t; ctx.fillStyle = q.color; circle(q.x, q.y, q.r * (0.4 + t * 0.6)); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawTelegraphs(G) {
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) {
    const e = es[i], T = ENEMY[e.type];
    if (e.frozT > 0 || !T.telegraph) continue;
    T.telegraph(e);
  }
  gfx.ctx.globalAlpha = 1;
}

function drawEnemy(G, e) {
  const ctx = gfx.ctx, x = e.x, y = e.y, r = e.r;
  const fill = e.flash > 0 ? '#ffffff' : e.fill;
  const toP = Math.atan2(G.player.y - y, G.player.x - x);
  if (e.elite) {
    ctx.globalAlpha = 0.5 + 0.25 * Math.sin(G.time * 6 + e.bob); ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 6]); circle(x, y, r + 7); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  // squash along the last knockback, then a decaying membrane wobble
  const sq = e.sqK > 0.01 ? e.sqK * Math.cos((G.time - e.sqT0) * 24) : 0;
  if (sq) squashAround(ctx, x, y, e.sqA, sq);
  ENEMY[e.type].draw(e, fill, toP);
  if (sq) ctx.restore();
  // shield film (Shielded affix, Warden): a hexagon whose brightness follows what is left of it
  if (e.shield > 0.5) {
    const k = clamp(e.shield / (e.shieldCap || e.shield), 0, 1), rr = r + 8;
    ctx.globalAlpha = 0.25 + 0.55 * k; ctx.strokeStyle = '#9fe8ff'; ctx.lineWidth = 2.5; ctx.beginPath();
    for (let i = 0; i <= 6; i++) { const a = i * TAU / 6 + G.time * 0.6; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.stroke(); ctx.globalAlpha = 0.08 + 0.1 * k; ctx.fillStyle = '#9fe8ff'; ctx.fill(); ctx.globalAlpha = 1;
  }
  // orbiting shards
  if (e.shardA !== undefined) {
    for (let k = 0; k < SHARD_N; k++) {
      shardPos(e, k, SP);
      ctx.save(); ctx.translate(SP.x, SP.y); ctx.rotate(G.time * 5 + k);
      ctx.fillStyle = '#ff9ce0'; ctx.strokeStyle = '#fff0fa'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(SHARD_R + 2, 0); ctx.lineTo(0, SHARD_R - 1); ctx.lineTo(-SHARD_R - 2, 0); ctx.lineTo(0, -SHARD_R + 1); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
    }
  }
  // status overlays
  if (e.frozT > 0) {
    ctx.globalAlpha = 0.5; ctx.fillStyle = '#d8f4ff'; circle(x, y, r + 3); ctx.fill();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
  } else if (e.slowT > 0) {
    ctx.globalAlpha = 0.85; ctx.strokeStyle = '#bfe9ff'; ctx.lineWidth = 2; circle(x, y, r + 3); ctx.stroke();
  }
  if (e.poisT > 0) {
    ctx.globalAlpha = 0.65; ctx.strokeStyle = '#9dff6a'; ctx.lineWidth = 2; ctx.setLineDash([4, 5]);
    circle(x, y, r + 6); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
  if (!e.boss && e.maxHp >= 30 && e.hp < e.maxHp) {
    const w = r * 1.7, f = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - w / 2, y - r - 13, w, 4);
    ctx.fillStyle = e.elite ? '#ffe27a' : '#ff8fa6'; ctx.fillRect(x - w / 2, y - r - 13, w * f, 4);
  }
  // affix pips, one coloured dot per affix above the elite
  if (e.affixes !== null && e.affixes.length) {
    const n = e.affixes.length, py = y - r - 21;
    for (let i = 0; i < n; i++) {
      const px = x + (i - (n - 1) / 2) * 11;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; circle(px, py, 5); ctx.fill();
      ctx.fillStyle = AFFIX[e.affixes[i]].color; circle(px, py, 3.6); ctx.fill();
    }
  }
}
export function squashAround(ctx, x, y, a, sq) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(1 - sq, 1 + sq * 0.8); ctx.rotate(-a); ctx.translate(-x, -y);
}
export function drawEnemies(G) {
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (vis(e.x, e.y, e.r + 120)) drawEnemy(G, e);
  }
}

// Enemy hazards: a Volatile blast fills in toward detonation; a shockwave ring expands.
export function drawEHazards(G) {
  const ctx = gfx.ctx, hs = G.ehazards;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i];
    if (h.kind === 'blast') {
      const k = clamp(h.t / h.delay, 0, 1);
      ctx.globalAlpha = 0.1 + 0.25 * k; ctx.fillStyle = '#ff7a3c'; circle(h.x, h.y, h.r); ctx.fill();
      ctx.globalAlpha = 0.85; ctx.strokeStyle = '#ffb27a'; ctx.lineWidth = 2.5; circle(h.x, h.y, h.r); ctx.stroke();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fff1e0'; ctx.lineWidth = 2; circle(h.x, h.y, h.r * k); ctx.stroke();
    } else if (h.kind === 'lob') {
      // landing circle shrinks to the blast radius as the shell falls; the shell arcs overhead
      const k = clamp(h.t / h.flight, 0, 1);
      ctx.globalAlpha = 0.12 + 0.2 * k; ctx.fillStyle = '#ffb347'; circle(h.x, h.y, h.r); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffe0a0'; ctx.lineWidth = 2; circle(h.x, h.y, h.r * (1.7 - 0.7 * k)); ctx.stroke();
      ctx.globalAlpha = 0.5; circle(h.x, h.y, h.r); ctx.stroke();
      const sx = h.sx + (h.x - h.sx) * k, sy = h.sy + (h.y - h.sy) * k - Math.sin(Math.PI * k) * 140;
      ctx.globalAlpha = 0.25; ctx.fillStyle = '#000'; circle(h.sx + (h.x - h.sx) * k, h.sy + (h.y - h.sy) * k, 6); ctx.fill();
      ctx.globalAlpha = 1; orb(sx, sy, 7, '#ffb347', '#fff0c8', 0.95);
    } else if (h.kind === 'wave' && h.rad > 0) {
      const k = 1 - h.rad / h.maxR;
      ctx.globalAlpha = 0.25 * k; ctx.strokeStyle = '#aab6ff'; ctx.lineWidth = h.w * 2.4; circle(h.x, h.y, h.rad); ctx.stroke();
      ctx.globalAlpha = 0.9 * k + 0.1; ctx.strokeStyle = '#eef0ff'; ctx.lineWidth = 3; ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawAllies(G) {
  const ctx = gfx.ctx, as = G.allies;
  for (let i = 0; i < as.length; i++) {
    const a = as[i];
    if (a.kind === 'drone') {
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.aim);
      ctx.fillStyle = '#c4503c'; ctx.strokeStyle = '#ffe0d6'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-7, -9); ctx.lineTo(-3, 0); ctx.lineTo(-7, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      orb(a.x, a.y, 6, '#ff8a6b', '#ffe0d6', 0.9);
    } else {
      ctx.save(); ctx.translate(a.x, a.y);
      ctx.fillStyle = '#5a2c25'; ctx.strokeStyle = '#ffb7a3'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) { const ha = k * TAU / 6; ctx.lineTo(Math.cos(ha) * 14, Math.sin(ha) * 14); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.rotate(a.aim); ctx.fillStyle = '#ff8a6b'; ctx.fillRect(2, -3.5, 16, 7); ctx.strokeRect(2, -3.5, 16, 7);
      ctx.restore();
      orb(a.x, a.y, 7, '#ff8a6b', '#ffe0d6', 0.9);
      ctx.globalAlpha = 0.6; ctx.strokeStyle = '#ffb7a3'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(a.x, a.y, 19, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(a.life / a.max, 0, 1)); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
}

export function drawBullets(G) {
  const ctx = gfx.ctx;
  let bs = G.ebullets;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (!vis(b.x, b.y, b.r * 2 + 30)) continue;
    if (b.heavy) {   // Lancer bolt: a long white-hot streak
      const sp = Math.hypot(b.vx, b.vy) || 1, tx = b.x - b.vx / sp * 34, ty = b.y - b.vy / sp * 34;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.35; ctx.strokeStyle = '#ff6b8a'; ctx.lineWidth = b.r * 3.2; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = b.r * 1.2; ctx.stroke();
      ctx.lineCap = 'butt';
      continue;
    }
    ctx.globalAlpha = 0.28; ctx.fillStyle = '#ff5a3c'; circle(b.x, b.y, b.r * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = '#ff7a59'; circle(b.x, b.y, b.r); ctx.fill();
    ctx.strokeStyle = '#ffe1d6'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff'; circle(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.3); ctx.fill();
  }
  bs = G.bullets;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (!vis(b.x, b.y, b.r * 2.4)) continue;
    ctx.globalAlpha = b.surge ? 0.4 : 0.25; ctx.fillStyle = b.col; circle(b.x, b.y, b.r * (b.surge ? 2.4 : 1.9)); ctx.fill();
    ctx.globalAlpha = 0.9; circle(b.x, b.y, b.r); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.fillStyle = '#fff'; circle(b.x - b.r * 0.3, b.y - b.r * 0.32, b.r * 0.32); ctx.fill();
  }
}

export function drawTexts(G) {
  const ctx = gfx.ctx, ts = G.texts;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  let font = '';
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    if (!vis(t.x, t.y, 60)) continue;
    ctx.globalAlpha = clamp(t.life / t.max * 1.6, 0, 1);
    const f = '800 ' + t.size + 'px system-ui, sans-serif';
    if (f !== font) { font = f; ctx.font = f; }   // setting ctx.font re-parses it; skip repeats
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,20,30,.75)'; ctx.strokeText(t.txt, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}
