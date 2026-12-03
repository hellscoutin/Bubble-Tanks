// Screen-space overlay drawn on the canvas: off-screen pointers, damage vignette, guardian bar, banner and the
// virtual sticks. Everything keeps clear of the HUD block and the device safe areas.
import { gfx, circle } from './gfx.js';
import { drawVignette } from './background.js';
import { view, cam } from '../core/view.js';
import { input, opt, STICK_R } from '../core/input.js';
import { clamp } from '../core/math.js';
import { bossFrac } from '../sim/bosses.js';
import { ENEMY } from '../sim/enemies/registry.js';

// Co-op: a teammate off the screen gets an arrow at the edge in their colour, with their number.
function drawTeamArrows(G) {
  if (G.players.length < 2) return;
  const ctx = gfx.ctx, W = view.W, H = view.H, VS = view.VS, S = view.SAFE, m = 30;
  for (const p of G.players) {
    if (p.out) continue;
    const sx = (p.x - cam.x) * VS + W / 2, sy = (p.y - cam.y) * VS + H / 2;
    if (sx > -p.r && sx < W + p.r && sy > Math.max(-p.r, view.hudBottom - p.r) && sy < H + p.r) continue;
    const a = Math.atan2(sy - H / 2, sx - W / 2);
    const px = clamp(sx, m + S.l, W - m - S.r), py = clamp(sy, Math.max(m + S.t, view.hudBottom + 20), H - m - S.b);
    ctx.save(); ctx.translate(px, py);
    ctx.globalAlpha = 0.95; ctx.fillStyle = p.color; ctx.strokeStyle = '#04101a'; ctx.lineWidth = 2;
    ctx.save(); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(2, -11); ctx.lineTo(2, 11); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    circle(0, 0, 11); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#04101a'; ctx.font = '900 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(p.i + 1), 0, 1);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
function drawStick(st, hintX, col) {
  const ctx = gfx.ctx, hy = view.H - 110 - view.SAFE.b;
  if (!st) {
    if (input.last !== 'touch') return;
    ctx.globalAlpha = 0.14; ctx.strokeStyle = col; ctx.lineWidth = 2; circle(hintX, hy, STICK_R * 0.8); ctx.stroke(); ctx.globalAlpha = 1;
    return;
  }
  ctx.globalAlpha = 0.22; ctx.fillStyle = '#0a2a3a'; circle(st.ox, st.oy, STICK_R); ctx.fill();
  ctx.globalAlpha = 0.6; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
  ctx.globalAlpha = 0.75; ctx.fillStyle = col; circle(st.ox + st.vx * STICK_R, st.oy + st.vy * STICK_R, 22); ctx.fill();
  ctx.globalAlpha = 1;
}

export function drawOverlay(G, playing) {
  const ctx = gfx.ctx, W = view.W, H = view.H, VS = view.VS, S = view.SAFE, p = G.player;
  ctx.setTransform(view.DPR, 0, 0, view.DPR, 0, 0);

  // off-screen pointers when few enemies remain or a guardian is alive
  const bossUp = G.bosses.length > 0;
  if (G.enemies.length <= 6 || bossUp) {
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (G.enemies.length > 6 && !e.boss) continue;
      const sx = (e.x - cam.x) * VS + W / 2, sy = (e.y - cam.y) * VS + H / 2;
      if (sx > -e.r && sx < W + e.r && sy > -e.r && sy < H + e.r) continue;
      const a = Math.atan2(sy - H / 2, sx - W / 2), m = 26;
      const px = clamp(sx, m + S.l, W - m - S.r), py = clamp(sy, Math.max(m + S.t, view.hudBottom + 16), H - m - S.b);
      ctx.save(); ctx.translate(px, py); ctx.rotate(a);
      ctx.globalAlpha = 0.85; ctx.fillStyle = e.fill; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // telegraphed attacks winding up off-screen: a pulsing "!" at the edge, toward the threat
  const pulseA = 0.6 + 0.4 * Math.sin(G.time * 16);
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i], T = ENEMY[e.type];
    if (!T.warn || e.dead || !T.warn(e)) continue;
    const sx = (e.x - cam.x) * VS + W / 2, sy = (e.y - cam.y) * VS + H / 2;
    if (sx > -e.r && sx < W + e.r && sy > -e.r && sy < H + e.r) continue;
    const m = 34, px = clamp(sx, m + S.l, W - m - S.r), py = clamp(sy, Math.max(m + S.t, view.hudBottom + 22), H - m - S.b);
    ctx.globalAlpha = 0.9 * pulseA; ctx.fillStyle = '#ff3b4f'; circle(px, py, 13); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = '#ffe0e4'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '900 16px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', px, py + 1);
  }
  ctx.globalAlpha = 1;

  // damage direction: red arcs around the screen centre, pointing where recent hits came from
  if (G.hurtArcs.length) {
    const R = Math.min(W, H) * 0.42;
    ctx.lineCap = 'round';
    for (const h of G.hurtArcs) {
      ctx.globalAlpha = 0.85 * (h.t / h.max); ctx.strokeStyle = '#ff4a5e'; ctx.lineWidth = 6 + 8 * h.k;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, R, h.a - 0.34, h.a + 0.34); ctx.stroke();
    }
    ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
  }

  // Time Slow: a cool tint while the enemy side of the world runs slow
  if (G.warp < 1) { ctx.globalAlpha = 0.12; ctx.fillStyle = '#6cc7ff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }

  drawTeamArrows(G);

  // damage vignette / flash (co-op: the lowest player who is up)
  let hpF = p.hp / p.s.maxHp;
  if (G.players.length > 1) { hpF = 1; for (const q of G.players) if (!q.down && !q.out) hpF = Math.min(hpF, q.hp / q.s.maxHp); }
  const low = hpF < 0.3 && !G.dead ? 0.16 + 0.1 * Math.sin(G.time * 6) : 0;
  const v = Math.max(low, G.flash * 0.9 * opt.flashK);   // flashes scale with the Screen flashes setting
  if (v > 0.01) drawVignette(clamp(v, 0, 0.6));

  // boss bar: the whole group's health, its title, and phase marks at 66% / 33% for guardians
  if (bossUp) {
    const bw = Math.min(W * 0.5, 420), bx = (W - bw) / 2, by = H - 30 - S.b, f = clamp(bossFrac(), 0, 1);
    const col = G.bossGuardian ? '#ff4fa3' : '#ffb347';
    ctx.fillStyle = 'rgba(4,16,26,.75)'; ctx.fillRect(bx - 2, by - 2, bw + 4, 14);
    ctx.fillStyle = col; ctx.fillRect(bx, by, bw * f, 10);
    ctx.strokeStyle = 'rgba(255,211,234,.8)'; ctx.lineWidth = 1.5; ctx.strokeRect(bx - 2, by - 2, bw + 4, 14);
    if (G.bossGuardian) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (const m of [0.66, 0.33]) ctx.fillRect(bx + bw * m - 1, by - 4, 2, 18);
    }
    ctx.font = '800 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#ffd3ea';
    ctx.fillText(G.bossTitle + (G.bossGuardian ? ' · SECTOR ' + G.sector + (G.bossPhase ? ' · PHASE ' + (G.bossPhase + 1) : '') : ' · MINI-BOSS'), W / 2, by - 5);
  }

  // banner
  if (G.banner) {
    const b = G.banner, al = clamp(Math.min(b.t / 0.25, (b.dur - b.t) / 0.5), 0, 1);
    const size = clamp(W * 0.075, 24, 46), by = Math.max(H * 0.27, view.trayBottom + size * 0.8);
    ctx.globalAlpha = al; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = '900 ' + size + 'px system-ui, sans-serif';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,20,32,.65)'; ctx.strokeText(b.text, W / 2, by);
    ctx.fillStyle = '#eafcff'; ctx.fillText(b.text, W / 2, by);
    if (b.sub) {
      ctx.font = '700 ' + Math.max(12, size * 0.34) + 'px system-ui, sans-serif';
      ctx.lineWidth = 4; ctx.strokeText(b.sub, W / 2, by + size * 0.85);
      ctx.fillStyle = '#9fdcee'; ctx.fillText(b.sub, W / 2, by + size * 0.85);
    }
    ctx.globalAlpha = 1;
  }

  // virtual sticks
  if (opt.touchUI && playing && G.players.length < 2) {     // touch is single-player
    drawStick(input.move, W * 0.2, '#bfeaff');
    drawStick(input.aim, W * 0.8, '#ffd9a8');
  }
}
