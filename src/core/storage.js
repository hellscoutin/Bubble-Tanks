// localStorage that never throws (private windows, blocked storage, Node).
export function store(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } }
export function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
export function remove(k) { try { localStorage.removeItem(k); } catch (e) { /* storage unavailable */ } }
// Every stored key starting with `prefix`.
export function keys(prefix) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(prefix) === 0) out.push(k); }
  } catch (e) { /* storage unavailable */ }
  return out;
}
