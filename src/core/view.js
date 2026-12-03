// Viewport and camera state shared by the simulation (spawn distance, mouse aim) and the renderer.
// The browser fills it from window size (render/canvas.js); the headless test leaves the defaults.
export const view = {
  W: 1280, H: 720,  // CSS px
  DPR: 1,           // device pixel ratio actually used (capped at 2)
  VS: 1.125,        // world-to-screen scale: VS0 × zoom
  VS0: 1.125,       // the scale for this screen size
  zoom: 1,          // local co-op zooms out to keep every player in view (1 when playing alone)
  SAFE: { t: 0, r: 0, b: 0, l: 0 }, // safe-area insets, CSS px
  hudBottom: 90,    // screen y just below the HUD block
  cardsTop: 0,      // local co-op: screen y of the top of the player cards along the bottom (0: none)
  trayBottom: 0     // screen y below the quick-pick tray while it is open, else 0
};
export const cam = { x: 0, y: 0, px: 0, py: 0 };

export function setViewSize(w, h, dpr) {
  view.W = Math.max(1, w);
  view.H = Math.max(1, h);
  view.DPR = dpr;
  view.VS0 = Math.min(1.15, Math.max(0.6, Math.min(view.W, view.H) / 640));
  view.VS = view.VS0 * view.zoom;
}
export function setZoom(z) { view.zoom = z; view.VS = view.VS0 * z; }
export const ZOOM_MIN = 0.55;
// The zoom that fits a box of world size (bw, bh), centred on screen, between a band of `top` px at the top and
// `bottom` px at the bottom (the camera centres on the screen, so the larger band counts on both sides), with
// `pad` px to spare, between ZOOM_MIN and 1.
export function fitZoom(bw, bh, top, pad, bottom) {
  const band = Math.max(top, bottom || 0);
  const aw = Math.max(1, view.W - 2 * pad), ah = Math.max(1, view.H - 2 * band - 2 * pad);
  const z = Math.min(aw / Math.max(1, bw * view.VS0), ah / Math.max(1, bh * view.VS0));
  return Math.max(ZOOM_MIN, Math.min(1, z));
}
export function screenToWorldX(sx) { return (sx - view.W / 2) / view.VS + cam.x; }
export function screenToWorldY(sy) { return (sy - view.H / 2) / view.VS + cam.y; }
