// localStorage that never throws (private windows, blocked storage, Node).
export function store(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } }
export function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
