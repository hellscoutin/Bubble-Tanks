// Frame rendering. The simulation runs in fixed 1/120 s steps; `alpha` (0..1) is how far the real clock has
// moved past the last step, and moving things are drawn interpolated between their previous and current
// positions so motion stays smooth on 60, 90, 144 Hz screens alike.
import { gfx } from './gfx.js';
import { drawBackground } from './background.js';
import { setCull, drawArena, drawHazards, drawPickups, drawParts, drawTelegraphs, drawEnemies, drawAllies, drawBullets, drawTexts, drawEHazards, squashAround } from './world.js';
import { drawPlayer, drawDowned, drawTag, drawGhost } from './player.js';
import { drawOverlay } from './overlay.js';
import { view, cam } from '../core/view.js';

const saved = [];   // flat [obj, x, y, obj, x, y, ...] of positions to restore after drawing
function lerpArr(arr, a) {
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i];
    if (o.px === undefined) continue;
    saved.push(o, o.x, o.y);
    o.x = o.px + (o.x - o.px) * a;
    o.y = o.py + (o.y - o.py) * a;
  }
}
function beginInterp(G, a) {
  saved.length = 0;
  lerpArr(G.enemies, a); lerpArr(G.bullets, a); lerpArr(G.ebullets, a); lerpArr(G.pickups, a); lerpArr(G.allies, a);
  if (!G.dead) for (const p of G.players) { if (p.out) continue; saved.push(p, p.x, p.y); p.x = p.px + (p.x - p.px) * a; p.y = p.py + (p.y - p.py) * a; }
  saved.push(cam, cam.x, cam.y);
  cam.x = cam.px + (cam.x - cam.px) * a; cam.y = cam.py + (cam.y - cam.py) * a;
}
function endInterp() {
  for (let i = 0; i < saved.length; i += 3) { saved[i].x = saved[i + 1]; saved[i].y = saved[i + 2]; }
  saved.length = 0;
}

export function render(G, alpha, playing) {
  const ctx = gfx.ctx;
  beginInterp(G, alpha);
  try {
    drawBackground(G);
    ctx.setTransform(view.DPR * view.VS, 0, 0, view.DPR * view.VS,
      view.DPR * (view.W / 2 - cam.x * view.VS + G.shx), view.DPR * (view.H / 2 - cam.y * view.VS + G.shy));
    setCull(0);
    drawArena(G);
    drawHazards(G);
    drawEHazards(G);
    drawPickups(G);
    drawParts(G);
    drawTelegraphs(G);
    drawEnemies(G);
    drawAllies(G);
    drawBullets(G);
    if (!G.dead) {
      for (const p of G.players) {
        if (p.ghost) { drawGhost(G, p); continue; }
        if (p.out) continue;
        drawTag(G, p);
        if (p.down) { drawDowned(G, p); continue; }
        const sq = p.sqK > 0.01 ? p.sqK * Math.cos((G.time - p.sqT0) * 22) : 0;
        if (sq) squashAround(ctx, p.x, p.y, p.sqA, sq);
        drawPlayer(G, p);
        if (sq) ctx.restore();
      }
    }
    drawTexts(G);
    drawOverlay(G, playing);
  } finally {
    endInterp();
  }
}
