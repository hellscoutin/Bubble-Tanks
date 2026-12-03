// An in-memory transport for tests: endpoint pairs joined through a shared virtual clock, with latency, jitter
// and (unreliable channel only) loss. Reliable messages keep their order and always arrive; unreliable ones can
// overtake each other or vanish. Nothing happens until the test advances the clock, so runs are repeatable.
//   const net = createLoopback({ latency: 100, jitter: 20, loss: 0.02, seed: 7 });
//   const [a, b] = net.pair();   ...   net.advance(16.7);   // ms
import { makeEndpoint, deliver, closed } from './transport.js';

function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function createLoopback(opts) {
  const o = Object.assign({ latency: 0, jitter: 0, loss: 0, seed: 1 }, opts || {});
  const rnd = mulberry(o.seed);
  const queue = [];               // { at, seq, to, bytes, reliable, close }
  let now = 0, seq = 0;
  const stats = { sent: 0, lost: 0, delivered: 0 };
  function delay() { return Math.max(0, o.latency + (rnd() * 2 - 1) * o.jitter); }
  function push(item) { item.seq = seq++; queue.push(item); }

  function pair() {
    const a = makeEndpoint(), b = makeEndpoint();
    const link = (from, to) => {
      let lastReliable = 0;
      from.send = (bytes, reliable) => {
        if (!from.open) return;
        stats.sent++;
        const copy = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes).slice();
        if (!reliable && rnd() < o.loss) { stats.lost++; return; }
        let at = now + delay();
        if (reliable) { at = Math.max(at, lastReliable); lastReliable = at; }   // reliable: in order
        push({ at, to, bytes: copy, reliable: !!reliable });
      };
      from.close = (reason) => {
        if (!from.open) return;
        closed(from, reason || 'closed');
        // a close follows whatever reliable messages are still on their way (as on a real reliable channel)
        push({ at: Math.max(now + delay(), lastReliable), to, close: reason || 'closed' });
      };
    };
    link(a, b); link(b, a);
    return [a, b];
  }
  // Move the clock forward, delivering everything due, in time order.
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      let best = -1;
      for (let i = 0; i < queue.length; i++) {
        const q = queue[i];
        if (q.at <= end && (best < 0 || q.at < queue[best].at || (q.at === queue[best].at && q.seq < queue[best].seq))) best = i;
      }
      if (best < 0) break;
      const q = queue.splice(best, 1)[0];
      now = Math.max(now, q.at);
      if (q.close) closed(q.to, q.close);
      else { stats.delivered++; deliver(q.to, q.bytes, q.reliable); }
    }
    now = end;
  }
  return { pair, advance, get now() { return now; }, stats, set(opts2) { Object.assign(o, opts2); } };
}
