// The player's tank. Its silhouette is assembled from the build: barrels (ordnance), fins (thrusters), studs
// and shell rings (hull), seeker pods and orbit guards (utility), vials (alchemy), and auras.
import { gfx, circle, orb } from './gfx.js';
import { clamp, TAU } from '../core/math.js';

export function drawPlayer(G) {
  const ctx = gfx.ctx, p = G.player, s = p.s, u = p.up, x = p.x, y = p.y, r = p.r;
  const accent = G.build.color;
  const blink = p.invuln > 0 && p.dashT <= 0 && Math.sin(G.time * 50) > 0;

  // Overdrive: a pulsing gold aura while one runs; a slow shimmer when the meter is full
  if (p.odT > 0) {
    ctx.globalAlpha = 0.35 + 0.2 * Math.sin(G.time * 14); ctx.strokeStyle = p.odKind === 'hull' ? '#8dffc4' : '#ffe27a'; ctx.lineWidth = 5;
    circle(x, y, r + 26 + Math.sin(G.time * 9) * 3); ctx.stroke();
    ctx.globalAlpha = 0.12; ctx.fillStyle = ctx.strokeStyle; circle(x, y, r + 24); ctx.fill(); ctx.globalAlpha = 1;
  } else if (p.od >= 100) {
    ctx.globalAlpha = 0.3 + 0.25 * Math.sin(G.time * 5); ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2; ctx.setLineDash([4, 8]);
    ctx.lineDashOffset = -G.time * 30; circle(x, y, r + 30); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }

  // static field aura
  if (s.fieldR > 0) {
    ctx.globalAlpha = 0.07; ctx.fillStyle = '#fff06a'; circle(x, y, s.fieldR); ctx.fill();
    ctx.globalAlpha = 0.35; ctx.strokeStyle = '#fff06a'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 9]); ctx.lineDashOffset = G.time * 40;
    circle(x, y, s.fieldR); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  // phoenix ember aura
  if (p.phoenixReady) {
    ctx.globalAlpha = 0.25 + 0.15 * Math.sin(G.time * 7); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 4;
    circle(x, y, r + 18 + Math.sin(G.time * 5) * 2); ctx.stroke(); ctx.globalAlpha = 1;
  }
  // halo track
  if (s.halo) { ctx.globalAlpha = 0.18; ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2; circle(x, y, r + s.orbitR); ctx.stroke(); ctx.globalAlpha = 1; }
  // orbit guards
  for (let i = 0; i < s.orbitN; i++) {
    const a = p.orbitA + (i / s.orbitN) * TAU;
    orb(x + Math.cos(a) * (r + s.orbitR), y + Math.sin(a) * (r + s.orbitR), 8, s.halo ? '#e2ccff' : '#c79bff', '#f1e6ff', 0.85);
  }
  // nova charge ring
  if (s.novaCd > 0) {
    const nc = clamp(1 - p.novaCd / s.novaCd, 0, 1);
    ctx.globalAlpha = 0.25 + 0.35 * nc; ctx.strokeStyle = '#d9bcff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r + 22, -Math.PI / 2, -Math.PI / 2 + TAU * nc); ctx.stroke(); ctx.globalAlpha = 1;
  }
  // shield film
  if (s.maxShield > 0 && p.shield > 0.5) {
    ctx.globalAlpha = 0.18 + 0.5 * (p.shield / s.maxShield); ctx.strokeStyle = s.scrap ? '#dfe7ef' : '#bff3ff'; ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]); ctx.lineDashOffset = -G.time * 30; circle(x, y, r + 13); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  // dash charges
  if (p.charges < s.dashMax) {
    ctx.globalAlpha = 0.5; ctx.strokeStyle = '#8fd6ff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(1 - p.dashCd / s.dashCd, 0, 1)); ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (s.dashMax > 1) {
    for (let i = 0; i < s.dashMax; i++) {
      ctx.fillStyle = i < p.charges ? '#8fd6ff' : 'rgba(143,214,255,.25)';
      circle(x - 5 + i * 10, y + r + 12, 3); ctx.fill();
    }
  }

  ctx.save(); ctx.translate(x, y); ctx.rotate(p.aim);
  // thruster fins (mobility path)
  if (u.jets > 0 || u.blink > 0 || u.phase || u.slip) {
    ctx.fillStyle = u.phase ? '#6f6ad8' : '#2f7fb8'; ctx.strokeStyle = '#cfefff'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    const fins = 1 + Math.min(2, Math.ceil(u.jets / 2)) + (u.slip ? 1 : 0);
    for (let i = 0; i < fins; i++) {
      const fo = (i - (fins - 1) / 2) * 0.55, fl = r + 8 + u.jets * 2.2;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(fo - 0.24) * r * 0.9, Math.sin(fo - 0.24) * r * 0.9);
      ctx.lineTo(-Math.cos(fo) * fl, Math.sin(fo) * fl);
      ctx.lineTo(-Math.cos(fo + 0.24) * r * 0.9, Math.sin(fo + 0.24) * r * 0.9);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  // seeker pods
  for (let i = 0; i < s.seekN; i++) {
    const a = Math.PI + (i - (s.seekN - 1) / 2) * 0.55;
    ctx.fillStyle = '#8a5bd6'; ctx.strokeStyle = '#f1e6ff'; ctx.lineWidth = 1.5;
    circle(Math.cos(a) * (r + 2), Math.sin(a) * (r + 2), 5); ctx.fill(); ctx.stroke();
  }
  // barrels (ordnance path)
  const n = s.barrels, bw = 6 + u.heavy * 2.2, bl = r + 12 + u.heavy * 2 + (u.rail ? 12 : 0) + u.velo * 3 - p.recoil * 4;
  for (let i = 0; i < n; i++) {
    const off = (i - (n - 1) / 2) * 8 * (s.spread > 0.1 ? 1.3 : 1);
    ctx.fillStyle = u.rail ? '#2c4e7a' : '#1c5e78'; ctx.strokeStyle = '#d9f7ff'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.rect(r * 0.3, off - bw / 2, bl - r * 0.3, bw); ctx.fill(); ctx.stroke();
    if (u.cluster > 0) { ctx.fillStyle = '#ffb347'; ctx.fillRect(bl - 4 - u.cluster, off - bw / 2 - 1.5, 3 + u.cluster, bw + 3); }
    else if (u.heavy > 0) { ctx.fillStyle = '#d9f7ff'; ctx.fillRect(bl - 4, off - bw / 2 - 1.5, 3, bw + 3); }
  }
  if (u.gatling) { // rotating drum
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { const gy = Math.sin(G.time * 30 + i * 2.1) * bw * 0.6; ctx.beginPath(); ctx.moveTo(r * 0.6, gy); ctx.lineTo(bl - 2, gy); ctx.stroke(); }
  }
  if (s.rear) { ctx.fillStyle = '#1c5e78'; ctx.strokeStyle = '#d9f7ff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.rect(-r - 8, -3, 10, 6); ctx.fill(); ctx.stroke(); }
  ctx.restore();

  // ram plating studs
  if (u.ram > 0 || p.mut.titan) {
    ctx.fillStyle = '#2a9c6b'; ctx.strokeStyle = '#d5ffe9'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
    const studs = 4 + u.ram * 2 + (p.mut.titan ? 2 : 0);
    for (let i = 0; i < studs; i++) {
      const a = i * TAU / studs + G.time * 0.6;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a - 0.2) * r, y + Math.sin(a - 0.2) * r);
      ctx.lineTo(x + Math.cos(a) * (r + 7), y + Math.sin(a) * (r + 7));
      ctx.lineTo(x + Math.cos(a + 0.2) * r, y + Math.sin(a + 0.2) * r);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  // hull, tinted by chassis
  orb(x, y, r, blink ? '#ffffff' : (p.hurtFlash > 0 ? '#ff8a8a' : p.chassis.color), '#e6fbff', 0.62);
  for (let i = 0; i < u.shell; i++) {                                     // layered shell rings
    ctx.globalAlpha = 0.55; ctx.strokeStyle = '#a8f5d0'; ctx.lineWidth = 1.5;
    circle(x, y, r - 2.6 - i * 2.4); ctx.stroke();
  }
  if (u.fortress) { ctx.globalAlpha = 0.9; ctx.strokeStyle = '#1f7a52'; ctx.lineWidth = 4; circle(x, y, r + 1); ctx.stroke(); }
  // alchemy vials orbit close to the hull
  const vials = (u.frost ? 1 : 0) + (u.toxin ? 1 : 0) + (u.zero || u.plague ? 1 : 0);
  for (let i = 0; i < vials; i++) {
    const a = -G.time * 1.8 + i * TAU / Math.max(1, vials);
    const vc = i === 0 && u.frost ? '#bfe9ff' : (u.toxin && i <= 1 ? '#9dff6a' : '#ff7ad9');
    orb(x + Math.cos(a) * (r * 0.7), y + Math.sin(a) * (r * 0.7), 3.5, vc, '#ffffff', 0.9);
  }
  ctx.globalAlpha = 1;
  orb(x, y, Math.max(6, r * 0.42), accent, '#ffffff', 0.95);              // core tinted by dominant path
}
