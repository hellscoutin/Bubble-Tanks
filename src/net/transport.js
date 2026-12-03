// The transport interface the host, client and session code talk through. Two implementations: WebRTC data
// channels (net/webrtc.js, the browser) and an in-memory loopback with simulated latency, jitter and loss
// (net/loopback.js, the tests). An endpoint:
//
//   ep.send(bytes, reliable)   queue a message: reliable (ordered, never lost: handshake, events, builds, menus)
//                              or not (may arrive late, out of order or not at all: inputs and snapshots)
//   ep.onmessage = (bytes, reliable) => {}
//   ep.onclose = (reason) => {}
//   ep.close(reason)           close both channels; the other side's onclose fires
//   ep.open                    true until closed
//
// makeEndpoint() returns that shape with no-op handlers; implementations fill in send / close.
export function makeEndpoint() {
  return { open: true, onmessage: null, onclose: null, send() {}, close() {} };
}
export function deliver(ep, bytes, reliable) { if (ep.open && ep.onmessage) ep.onmessage(bytes, reliable); }
export function closed(ep, reason) {
  if (!ep.open) return;
  ep.open = false;
  if (ep.onclose) ep.onclose(reason || 'closed');
}
