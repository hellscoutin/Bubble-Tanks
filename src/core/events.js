// Lightweight event bus. The simulation announces what happened (an enemy popped, the player was hurt, a
// sound should play); audio, particles, hit-stop, vibration and menus subscribe. The simulation never imports
// those listeners, which is what lets it run headless in Node.
const listeners = Object.create(null);

export function on(name, fn) {
  (listeners[name] || (listeners[name] = [])).push(fn);
  return () => off(name, fn);
}
export function off(name, fn) {
  const l = listeners[name];
  if (!l) return;
  const i = l.indexOf(fn);
  if (i >= 0) l.splice(i, 1);
}
export function emit(name, a, b, c, d, e) {
  const l = listeners[name];
  if (!l) return;
  for (let i = 0; i < l.length; i++) l[i](a, b, c, d, e);
}
export function clearAll() { for (const k in listeners) delete listeners[k]; }
