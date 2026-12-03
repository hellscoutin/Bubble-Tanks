// WebRTC transport for online co-op, with no server of our own: the host makes an offer code, the joiner turns
// it into an answer code, and the host pastes that back (a join link carries the offer in the page's #fragment,
// so it never reaches any server). Public STUN servers only help each side find its address; there is no relay,
// so some strict networks (some offices, some mobile carriers) won't connect.
//
// Two data channels per peer: 'rel' (ordered, reliable: handshake, events, builds) and 'fast' (unordered, no
// retransmits: inputs and snapshots). An open connection is an endpoint as described in net/transport.js.
import { makeEndpoint, deliver, closed } from './transport.js';

export const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const GATHER_MS = 4000;          // stop waiting for more address candidates after this long
export const CODE_PREFIX = 'FF1';

export function webrtcSupported() { return typeof RTCPeerConnection !== 'undefined'; }

/* ---------- codes ---------- */
function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}
// kind: 'o' (offer) or 'a' (answer). Compressed where the browser can (CompressionStream), plain otherwise.
export async function encodeCode(kind, sdp) {
  const json = new TextEncoder().encode(JSON.stringify({ k: kind, s: sdp }));
  if (typeof CompressionStream !== 'undefined') {
    try { return CODE_PREFIX + 'z.' + b64url(await pipe(json, new CompressionStream('deflate-raw'))); } catch (e) { /* fall through */ }
  }
  return CODE_PREFIX + 'p.' + b64url(json);
}
export async function decodeCode(code) {
  const c = String(code || '').trim().replace(/\s+/g, '');
  const m = /^FF1([zp])\.([A-Za-z0-9_-]+)$/.exec(c);
  if (!m) throw new Error('That is not a Fizz Frontier code.');
  let bytes = unb64url(m[2]);
  if (m[1] === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read compressed codes.');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  }
  const o = JSON.parse(new TextDecoder().decode(bytes));
  if (!o || (o.k !== 'o' && o.k !== 'a') || typeof o.s !== 'string') throw new Error('That code is damaged.');
  return { kind: o.k, sdp: o.s };
}
// A link that opens the game with the join screen and this offer filled in.
export function joinLink(code) {
  const base = location.href.split('#')[0];
  return base + '#join=' + code;
}
export function codeFromHash() {
  const m = /[#&]join=([^&]+)/.exec(location.hash || '');
  return m ? decodeURIComponent(m[1]) : '';
}

/* ---------- connections ---------- */
function waitGathered(pc) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') { resolve(); return; }
    const t = setTimeout(resolve, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); } });
  });
}
// The endpoint over a peer connection's two channels; resolves once both are open.
function endpointFor(pc, chans) {
  const ep = makeEndpoint();
  let ready = 0, settle;
  const opened = new Promise((res) => { settle = res; });
  const hook = (ch) => {
    ch.binaryType = 'arraybuffer';
    ch.onopen = () => { if (++ready === 2) settle(ep); };
    ch.onmessage = (ev) => deliver(ep, new Uint8Array(ev.data), ch.label === 'rel');
    ch.onclose = () => closed(ep, 'channel closed');
  };
  for (const k in chans) if (chans[k]) hook(chans[k]);
  ep.send = (bytes, reliable) => {
    const ch = reliable ? chans.rel : chans.fast;
    if (ep.open && ch && ch.readyState === 'open') { try { ch.send(bytes); } catch (e) { /* buffer full: dropped */ } }
  };
  ep.close = (reason) => { closed(ep, reason); try { pc.close(); } catch (e) { /* already closed */ } };
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') closed(ep, 'connection ' + pc.connectionState); });
  return { ep, opened, hook, chans };
}

// Host: one of these per invited player. Gives the offer code; accept(answerCode) resolves to the endpoint.
export async function createInvite() {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const chans = { rel: pc.createDataChannel('rel', { ordered: true }), fast: pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }) };
  const link = endpointFor(pc, chans);
  await pc.setLocalDescription(await pc.createOffer());
  await waitGathered(pc);
  const code = await encodeCode('o', pc.localDescription.sdp);
  return {
    pc, code,
    async accept(answer) {
      const a = await decodeCode(answer);
      if (a.kind !== 'a') throw new Error('That is an invite code. Paste the answer code your friend sends back.');
      await pc.setRemoteDescription({ type: 'answer', sdp: a.sdp });
      return link.opened;
    },
    cancel() { try { pc.close(); } catch (e) { /* closed */ } }
  };
}
// Joiner: from the host's offer code to an answer code; `opened` resolves when the host accepts it.
export async function answerInvite(offer) {
  const o = await decodeCode(offer);
  if (o.kind !== 'o') throw new Error('That is an answer code. Paste the invite code from the host.');
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const chans = { rel: null, fast: null };
  const link = endpointFor(pc, chans);
  pc.ondatachannel = (ev) => { chans[ev.channel.label === 'rel' ? 'rel' : 'fast'] = ev.channel; link.hook(ev.channel); };
  await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await waitGathered(pc);
  const code = await encodeCode('a', pc.localDescription.sdp);
  return { pc, code, opened: link.opened, cancel() { try { pc.close(); } catch (e) { /* closed */ } } };
}
