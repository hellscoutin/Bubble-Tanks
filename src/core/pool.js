// Free-list object pool. Short-lived objects (shots, particles, floating text) are recycled instead of
// allocated every frame, which removes most garbage-collection hitches on phones.
export class Pool {
  constructor(make) { this.make = make; this.free = []; }
  get() { return this.free.length ? this.free.pop() : this.make(); }
  put(o) { this.free.push(o); }
}

// Keep the entries that pass `keep`, in order, and return the rest to `pool` (if given).
export function compact(arr, keep, pool) {
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i];
    if (keep(o)) arr[w++] = o;
    else if (pool) pool.put(o);
  }
  arr.length = w;
}
