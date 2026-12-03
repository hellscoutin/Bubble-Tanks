// What host and client agree on: the build version (both sides must run the same build), timing, the ping
// tracker behind the connection-quality dot, and the handshake check.
/* global __BUILD__ */
import { PROTOCOL, REJECT } from './codec.js';

// Stamped by build.mjs from a hash of the sources; 'dev' when running unbundled (tests).
export const VERSION = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
export const SNAP_HZ = 25;          // host → client snapshots per second
export const INPUT_HZ = 60;         // client → host inputs per second
export const INTERP_MS = 100;       // clients draw other things this far in the past, between two snapshots
export const PING_MS = 1000;        // a ping each way every second
export const TIMEOUT_MS = 6000;     // nothing heard for this long: the connection is treated as dropped
export const MAX_ONLINE = 4;        // players in an online run, host included

// Round-trip time, smoothed, and a quality grade from it and from unanswered pings.
export class PingTracker {
  constructor() { this.rtt = 0; this.samples = 0; this.waiting = 0; this.lastSent = -1e9; }
  due(now) { return now - this.lastSent >= PING_MS; }
  sent(now) { this.lastSent = now; this.waiting++; }
  pong(now, t) {
    const rtt = Math.max(0, now - t);
    this.rtt = this.samples ? this.rtt * 0.7 + rtt * 0.3 : rtt;
    this.samples++; this.waiting = 0;
  }
  get quality() { return this.waiting >= 3 ? 'poor' : !this.samples ? 'unknown' : this.rtt < 90 ? 'good' : this.rtt < 200 ? 'ok' : 'poor'; }
}

// The host's answer to a HELLO: null to accept, or { reason, detail } to refuse.
export function checkHello(m, version, slotsFree) {
  if (!m || m.badProtocol) return { reason: REJECT.PROTOCOL, detail: 'This page speaks a different network protocol (' + PROTOCOL + '). Reload both pages.' };
  if (m.version !== version) return { reason: REJECT.VERSION, detail: 'Different game versions (host ' + version + ', you ' + m.version + '). Reload the page on both sides to update.' };
  if (slotsFree <= 0) return { reason: REJECT.FULL, detail: 'The game is full (' + MAX_ONLINE + ' players).' };
  return null;
}
export function rejectText(reason, detail) {
  if (detail) return detail;
  return reason === REJECT.VERSION ? 'Different game versions: reload the page on both sides.' : reason === REJECT.FULL ? 'The game is full.' : 'The host refused the connection.';
}
// A token that survives a reload, so a dropped player can reconnect into their own tank.
export function newToken() {
  let t = '';
  for (let i = 0; i < 16; i++) t += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36));
  return t;
}
