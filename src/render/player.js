// The player's tank. Its silhouette is assembled from the build: barrels (ordnance), fins (thrusters), studs
// and shell rings (hull), seeker pods and orbit guards (utility), vials (alchemy), and auras.
import { gfx, circle, orb } from './gfx.js';
import { clamp, TAU } from '../core/math.js';
import { PATHS } from '../data/paths.js';

// Co-op: a ring in the player's colour under the tank and their number below it.
export function drawTag(G, p) {
  if (G.players.length < 2) return;
  const ctx = gfx.ctx, x = p.x, y = p.y, r = p.r;
  ctx.globalAlpha = p.down ? 0.5 : 0.85; ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
  circle(x, y, r + 5); ctx.stroke();
  ctx.globalAlpha = 1; ctx.fillStyle = p.color; ctx.font = '900 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.strokeStyle = 'rgba(4,16,26,.85)'; ctx.lineWidth = 3;
  ctx.strokeText('P' + (p.i + 1), x, y + r + 9); ctx.fillText('P' + (p.i + 1), x, y + r + 9);
}
// Online: a disconnected player's tank, idle and faded while they have time to reconnect.
export function drawGhost(G, p) {
  const ctx = gfx.ctx;
  ctx.globalAlpha = 0.22 + 0.06 * Math.sin(G.time * 3);
  orb(p.x, p.y, p.r, p.chassis.color, '#ffffff', 0.4);
  ctx.globalAlpha = 0.7; ctx.fillStyle = '#cfe8ff'; ctx.font = '800 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('P' + (p.i + 1) + ' · RECONNECTING', p.x, p.y - p.r - 14);
  ctx.globalAlpha = 1;
}
// A co-op player who is down: a faint bubble with the revive ring filling and the bubble's own timer.
export function drawDowned(G, p) {
  const ctx = gfx.ctx, x = p.x, y = p.y, r = p.r;
  ctx.globalAlpha = 0.35 + 0.1 * Math.sin(G.time * 6);
  orb(x, y, r, p.chassis.color, '#ffffff', 0.5);
  ctx.globalAlpha = 0.6; ctx.strokeStyle = '#ff8a8a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r + 8, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p.downT / 15, 0, 1)); ctx.stroke();
  ctx.globalAlpha = 0.9; ctx.fillStyle = '#ffd0d0'; ctx.font = '800 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(p.revT > 0 ? 'REVIVING' : 'HELP', x, y - r - 16);
  if (p.revT > 0) {
    ctx.globalAlpha = 0.95; ctx.strokeStyle = '#8dffc4'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r + 14, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p.revT / 2, 0, 1)); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
export function drawPlayer(G, p) {
  p = p || G.player;
  const ctx = gfx.ctx, s = p.s, u = p.up, x = p.x, y = p.y, r = p.r;
  const accent = p === G.player ? G.build.color : p.chassis.color;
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
  drawEvolutions(G, p, x, y, r);
  orb(x, y, Math.max(6, r * 0.42), accent, '#ffffff', 0.95);              // core tinted by dominant path
}

// Each evolution changes the hull's silhouette; an ascension adds a slow double ring in its path's colour.
function poly(ctx, cx, cy, rad, n, rot) {
  ctx.beginPath();
  for (let i = 0; i <= n; i++) { const a = rot + i * TAU / n; ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
}
function drawEvolutions(G, p, x, y, r) {
  const ctx = gfx.ctx, u = p.up, t = G.time, back = p.aim + Math.PI;
  ctx.lineJoin = 'round';
  if (u.fortress) {                                   // hex plating
    ctx.fillStyle = '#1f7a52'; ctx.strokeStyle = '#b8ffd9'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3; poly(ctx, x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, r * 0.26, 6, a); ctx.fill(); ctx.stroke(); }
  }
  if (u.phoenix) {                                    // ember wings trailing behind
    for (let i = -2; i <= 2; i++) {
      const a = back + i * 0.32, l = r * (1.25 + 0.15 * Math.sin(t * 9 + i));
      ctx.globalAlpha = 0.75; ctx.fillStyle = i % 2 ? '#ff8a3c' : '#ffd28a';
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a - 0.18) * r * 0.8, y + Math.sin(a - 0.18) * r * 0.8);
      ctx.lineTo(x + Math.cos(a) * (r + l), y + Math.sin(a) * (r + l)); ctx.lineTo(x + Math.cos(a + 0.18) * r * 0.8, y + Math.sin(a + 0.18) * r * 0.8); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (u.phase) {                                      // translucent phase hulls lagging behind
    for (let k = 1; k <= 2; k++) {
      ctx.globalAlpha = 0.22 / k; ctx.strokeStyle = '#b9a4ff'; ctx.lineWidth = 2;
      circle(x + Math.cos(back) * k * 7, y + Math.sin(back) * k * 7, r + 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (u.slip) {                                       // streamlines
    ctx.strokeStyle = '#cfefff'; ctx.lineWidth = 1.5;
    for (let i = -1; i <= 1; i++) {
      const a = back + i * 0.5, l = r * (1.6 + 0.4 * Math.sin(t * 12 + i));
      ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.lineTo(x + Math.cos(back + i * 0.2) * (r + l), y + Math.sin(back + i * 0.2) * (r + l)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (u.halo) {                                       // a gold halo above the hull
    ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(x, y - r * 1.15, r * 0.7, r * 0.22, 0, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (u.hive) {                                       // a ring of drone pods
    ctx.fillStyle = '#6d3fb8'; ctx.strokeStyle = '#e2ccff'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) { const a = -t * 0.8 + i * TAU / 6; poly(ctx, x + Math.cos(a) * (r + 9), y + Math.sin(a) * (r + 9), 4.5, 6, a); ctx.fill(); ctx.stroke(); }
  }
  if (u.storm) {                                      // voltaic coil
    ctx.strokeStyle = '#fff06a'; ctx.lineWidth = 1.8; ctx.globalAlpha = 0.85; ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const a = t * 1.5 + i * TAU / 24, rr = r + 5 + (i % 2 ? 4 : 0); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (u.tesla) {                                      // three tesla prongs with charged tips
    for (let i = 0; i < 3; i++) {
      const a = t * 0.6 + i * TAU / 3, tx = x + Math.cos(a) * (r + 11), ty = y + Math.sin(a) * (r + 11);
      ctx.strokeStyle = '#d9cf5a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); ctx.lineTo(tx, ty); ctx.stroke();
      orb(tx, ty, 3.6, Math.sin(t * 20 + i) > 0 ? '#ffffff' : '#fff06a', '#ffffff', 0.95);
    }
  }
  if (u.zero) {                                       // ice crystals
    ctx.fillStyle = '#d8f4ff'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + 0.5, l = r + 9;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a - 0.14) * r * 0.9, y + Math.sin(a - 0.14) * r * 0.9); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.lineTo(x + Math.cos(a + 0.14) * r * 0.9, y + Math.sin(a + 0.14) * r * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  if (u.plague) {                                     // drifting spores
    for (let i = 0; i < 5; i++) {
      const a = t * 0.9 + i * TAU / 5, rr = r + 8 + Math.sin(t * 3 + i) * 3;
      orb(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 3 + (i % 2), '#9dff6a', '#e6ffd6', 0.8);
    }
  }
  if (u.carrier) {                                    // hangar bays
    ctx.fillStyle = '#7a3324'; ctx.strokeStyle = '#ffb7a3'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + Math.PI / 4;
      ctx.save(); ctx.translate(x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3)); ctx.rotate(a);
      ctx.fillRect(-3, -6, 7, 12); ctx.strokeRect(-3, -6, 7, 12); ctx.restore();
    }
  }
  if (u.siege) {                                      // mortar tubes on the back
    for (const s of [-1, 1]) {
      const a = back + s * 0.45;
      ctx.save(); ctx.translate(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); ctx.rotate(a);
      ctx.fillStyle = '#5a2c25'; ctx.strokeStyle = '#ffb7a3'; ctx.lineWidth = 1.5; ctx.fillRect(0, -5, 12, 10); ctx.strokeRect(0, -5, 12, 10); ctx.restore();
    }
  }
  if (u.midas) {                                      // a gold rim that glints
    ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3; ctx.globalAlpha = 0.9; circle(x, y, r + 1.5); ctx.stroke();
    const g = t * 2 % TAU; ctx.globalAlpha = 1; ctx.fillStyle = '#fffbe6'; circle(x + Math.cos(g) * (r + 1.5), y + Math.sin(g) * (r + 1.5), 2.6); ctx.fill();
  }
  if (u.scrap) {                                      // bolted-on scrap plates
    ctx.fillStyle = '#7b8794'; ctx.strokeStyle = '#dfe7ef'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + 0.2; poly(ctx, x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92, r * 0.2, 4, a + i); ctx.fill(); ctx.stroke(); }
  }
  if (u.rail) {                                       // charge rings along the rail
    const ca = Math.cos(p.aim), sa = Math.sin(p.aim);
    ctx.strokeStyle = '#9fd8ff'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) { const d = r + 6 + i * 7 + (t * 30 % 7); ctx.globalAlpha = 0.6; circle(x + ca * d, y + sa * d, 5); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  if (u.gatling && p.spin > 0.05) {                    // spun-up rotor glows
    ctx.globalAlpha = 0.3 + 0.5 * p.spin; ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3; circle(x, y, r + 4); ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const P of PATHS) {                            // ascension: a slow double ring in the path's colour
    if (!P.asc.some(a => u[a.id])) continue;
    ctx.strokeStyle = P.color; ctx.lineWidth = 1.5; ctx.setLineDash([2, 6]); ctx.lineDashOffset = -t * 20;
    ctx.globalAlpha = 0.8; circle(x, y, r + 34); ctx.stroke(); circle(x, y, r + 38); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
}
