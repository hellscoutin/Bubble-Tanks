// Viewport and camera state shared by the simulation (spawn distance, mouse aim) and the renderer.
// The browser fills it from window size (render/canvas.js); the headless test leaves the defaults.
export const view = {
  W: 1280, H: 720,  // CSS px
  DPR: 1,           // device pixel ratio actually used (capped at 2)
  VS: 1.125,        // world-to-screen zoom
  SAFE: { t: 0, r: 0, b: 0, l: 0 }, // safe-area insets, CSS px
  hudBottom: 90,    // screen y just below the HUD block
  trayBottom: 0     // screen y below the quick-pick tray while it is open, else 0
};
export const cam = { x: 0, y: 0, px: 0, py: 0 };

export function setViewSize(w, h, dpr) {
  view.W = Math.max(1, w);
  view.H = Math.max(1, h);
  view.DPR = dpr;
  view.VS = Math.min(1.15, Math.max(0.6, Math.min(view.W, view.H) / 640));
}
export function screenToWorldX(sx) { return (sx - view.W / 2) / view.VS + cam.x; }
export function screenToWorldY(sy) { return (sy - view.H / 2) / view.VS + cam.y; }
