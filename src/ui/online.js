// Online co-op in the browser: the ONLINE tab of the co-op screen (host or join with copy/paste codes, a join
// link and a QR code), the run on each side (the host's page steps the simulation and serves the clients; a
// client's page draws the world it receives and sends its player's input), the ping indicator, and the ends of
// a run (game over, the host leaving, a lost connection). Online play needs a connection and both sides on the
// same build; local co-op is unaffected by either.
import qrcode from 'qrcode-generator';
import { el, ui, $ } from './dom.js';
import { G, setGame } from '../sim/state.js';
import { Host } from '../net/host.js';
import { Client } from '../net/client.js';
import { createInvite, answerInvite, webrtcSupported, joinLink, codeFromHash } from '../net/webrtc.js';
import { VERSION, newToken, MAX_ONLINE } from '../net/session.js';
import { chosenDifficulty } from '../core/settings.js';
import { input, opt } from '../core/input.js';
import { cam, screenToWorldX, screenToWorldY } from '../core/view.js';
import { CHASSIS, chassisById } from '../data/chassis.js';
import { lerp } from '../core/math.js';
import { load, store } from '../core/storage.js';
import { chassisOpen } from './meta.js';
import { setNetTrays, initCards } from './coop.js';
import { sound } from '../sim/fx.js';

export const online = { mode: '', host: null, client: null, invites: [], join: { code: '', answer: '', state: '', error: '', chassis: '' }, inRun: false, overShown: false, W: null };
let deps = null;          // { chassisId, enterRun, toMenu, showOnly, setState, showOver, showNetEnd, resumeFromInvite }
let swWaiting = false;

export function isHost() { return online.mode === 'host' && !!online.host && online.host.running; }
export function isClient() { return online.mode === 'join' && !!online.client && !!online.client.W && online.client.state === 'play'; }
export function onlineRun() { return isHost() || isClient(); }
function now() { return performance.now(); }
function token() { let t = load('ff_net_token'); if (!t) { t = newToken(); store('ff_net_token', t); } return t; }
function isOffline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- the panel ---------- */
const PRIVACY = 'Online co-op connects your browser straight to the other players, so they can see your IP address and you can see theirs. Only play with people you trust.';
function diffLine() { const d = chosenDifficulty(); return 'Difficulty: <b>' + d.name + '</b>' + (d.id === 'standard' ? '' : ' · score ×' + d.score) + ' <span class="dim">(set in Settings)</span>'; }
function qrHtml(text, id) { return '<canvas class="qr" id="' + id + '" data-qr="' + esc(text) + '" width="180" height="180" aria-label="QR code"></canvas>'; }
function drawQrs() {
  for (const c of el.onlineBody.querySelectorAll('canvas[data-qr]')) {
    const q = qrcode(0, 'L');
    q.addData(c.dataset.qr); q.make();
    const n = q.getModuleCount(), px = Math.max(1, Math.floor(180 / (n + 4))), size = px * (n + 4);
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); ctx.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) ctx.fillRect((x + 2) * px, (y + 2) * px, px, px);
  }
}
function codeBox(code, id, linkToo) {
  const http = /^https?:/.test(location.protocol);
  const link = linkToo && http ? joinLink(code) : '';
  return '<textarea class="code" readonly id="' + id + '" rows="3">' + esc(code) + '</textarea>' +
    '<div class="nrow"><button class="btn alt sm" data-copy="' + id + '">COPY CODE</button>' + (link ? '<button class="btn alt sm" data-copytext="' + esc(link) + '">COPY JOIN LINK</button>' : '') + '</div>' +
    '<div class="qrw">' + qrHtml(link || code, id + 'Q') + '<span>' + (link ? 'Scan to open the join link.' : 'Scan the code with the other device, or copy and send it.') + '</span></div>';
}
function rosterHtml(players) {
  return '<div class="nroster">' + players.map((p, i) => '<span class="np" style="--pc:' + ['#6cf0ff', '#ffb347', '#8dffc4', '#ff8ad8'][i] + '"><b>P' + (i + 1) + '</b> ' + esc(chassisById(p.chassis).name) + (p.note ? ' <i>' + esc(p.note) + '</i>' : '') + '</span>').join('') + '</div>';
}
export function renderOnline() {
  if (!el.onlineBody) return;
  let h = '';
  const blocked = !webrtcSupported() ? 'This browser can\'t make direct connections (WebRTC), so online play isn\'t available here. Local co-op still works.'
    : isOffline() ? 'Online play needs a connection. Local co-op works offline.'
    : swWaiting ? 'An update is ready. Reload the page before playing online: everyone needs the same version.' : '';
  if (!online.mode) {
    h += '<div class="sub">Play with friends on other devices. One of you hosts; the others join with a code. ' + diffLine() + '</div>';
    if (blocked) h += '<div class="nwarn">' + blocked + (swWaiting ? ' <button class="btn alt sm" data-act="reload">RELOAD</button>' : '') + '</div>';
    h += '<div class="nchoice"><button class="btn" data-act="host"' + (blocked ? ' disabled' : '') + '>HOST A GAME</button><button class="btn alt" data-act="join"' + (blocked ? ' disabled' : '') + '>JOIN A GAME</button></div>';
  } else if (online.mode === 'host') {
    const H = online.host, inLobby = H.clients.filter(c => c.state === 'lobby'), playing = H.clients.filter(c => c.state === 'play');
    const roster = [{ chassis: deps.chassisId(), note: 'you, hosting' }].concat((H.running ? playing : inLobby).map(c => ({ chassis: c.chassis, note: c.ping.samples ? Math.round(c.ping.rtt) + ' ms' : 'connected' })));
    h += '<div class="sub">' + (H.running ? 'Hosting a run in progress. New players join at the next wave break.' : 'Hosting. ' + diffLine()) +
      ' Keep this game in front while you host: your page runs the run for everyone, and a hidden tab stops it.</div>' + rosterHtml(roster);
    online.invites.forEach((v, k) => {
      h += '<div class="ninv"><div class="nh">INVITE ' + (k + 1) + ' · ' + esc(v.label) + '</div>';
      if (v.state === 'waiting') {
        h += '<div class="nstep">1. Send this invite code (or link / QR) to your friend</div>' + codeBox(v.code, 'inv' + k, true) +
          '<div class="nstep">2. Paste the answer code they send back</div><textarea class="code" rows="2" id="ans' + k + '" placeholder="FF1…">' + esc(v.answer || '') + '</textarea>' +
          '<div class="nrow"><button class="btn sm" data-act="accept" data-k="' + k + '">CONNECT</button><button class="btn alt sm" data-act="cancel" data-k="' + k + '">CANCEL</button></div>';
      }
      if (v.error) h += '<div class="nwarn">' + esc(v.error) + '</div>';
      h += '</div>';
    });
    const slots = MAX_ONLINE - 1 - H.clients.filter(c => c.state === 'lobby' || c.state === 'play').length - online.invites.filter(v => v.state !== 'done').length;
    h += '<div class="nrow">' + (slots > 0 && !blocked ? '<button class="btn alt" data-act="invite">INVITE A PLAYER</button>' : '') +
      (H.running ? '<button class="btn" data-act="back">BACK TO THE RUN</button>' : '<button class="btn" data-act="start"' + (inLobby.length ? '' : ' disabled') + '>' + (inLobby.length ? 'START · ' + (inLobby.length + 1) + ' PLAYERS' : 'START (WAITING FOR PLAYERS)') + '</button>') +
      '<button class="btn alt" data-act="leave">' + (H.running ? 'END THE RUN' : 'STOP HOSTING') + '</button></div>';
  } else {
    const J = online.join, cl = online.client;
    if (J.state === '' || J.state === 'error') {
      const open = CHASSIS.filter(c => chassisOpen(c.id));
      if (!J.chassis) J.chassis = deps.chassisId();
      h += '<div class="sub">Paste the invite code from the host (a join link fills it in for you), choose your chassis, then make your answer code.</div>' +
        '<textarea class="code" rows="3" id="joinCode" placeholder="FF1…">' + esc(J.code) + '</textarea>' +
        '<div class="nrow nch">' + open.map(c => '<button class="chip2' + (c.id === J.chassis ? ' on' : '') + '" data-ch="' + c.id + '"><i style="background:' + c.color + '"></i>' + c.name + '</button>').join('') + '</div>' +
        (J.error ? '<div class="nwarn">' + esc(J.error) + '</div>' : '') +
        '<div class="nrow"><button class="btn" data-act="answer"' + (blocked ? ' disabled' : '') + '>MAKE MY ANSWER CODE</button><button class="btn alt" data-act="leave">BACK</button></div>';
    } else if (J.state === 'making') {
      h += '<div class="sub">Making your answer code…</div>';
    } else if (J.state === 'answer') {
      h += '<div class="nstep">Send this answer code back to the host. You\'ll connect when they paste it.</div>' + codeBox(J.answer, 'ansOut', false) +
        '<div class="nrow"><button class="btn alt" data-act="leave">CANCEL</button></div>';
    } else if (J.state === 'lobby' && cl) {
      const L = cl.lobby;
      h += '<div class="sub">Connected' + (cl.ping.samples ? ' · ' + Math.round(cl.rtt) + ' ms' : '') + '. Waiting for the host to start.' +
        (L ? ' Difficulty: <b>' + esc(L.diffName) + '</b>' + (L.diffScore !== 1 ? ' · score ×' + L.diffScore : '') : '') + '</div>' +
        (L ? rosterHtml(L.players.map((p, i) => ({ chassis: p.chassis, note: i === 0 ? 'host' : '' }))) : '') +
        '<div class="nrow"><button class="btn alt" data-act="leave">LEAVE</button></div>';
    } else if (J.state === 'ended') {
      h += '<div class="nwarn">' + esc(J.error || 'Disconnected.') + '</div><div class="nrow"><button class="btn alt" data-act="leave">BACK</button></div>';
    }
  }
  h += '<div class="nprivacy">' + PRIVACY + '</div>';
  el.onlineBody.innerHTML = h;
  drawQrs();
}

/* ---------- host ---------- */
function startHosting() {
  online.mode = 'host';
  online.host = new Host({ version: VERSION, chassis: deps.chassisId(), now, diff: chosenDifficulty, onChange: () => { renderOnline(); } });
  online.invites = [];
  renderOnline();
}
async function invite() {
  const v = { state: 'making', label: 'making a code…', code: '', answer: '', error: '', inv: null };
  online.invites.push(v); renderOnline();
  try {
    v.inv = await createInvite();
    v.code = v.inv.code; v.state = 'waiting'; v.label = 'waiting for their answer';
  } catch (e) { v.state = 'error'; v.error = 'Could not make an invite: ' + e.message; }
  renderOnline();
}
async function accept(k) {
  const v = online.invites[k];
  const box = $('ans' + k);
  v.answer = box ? box.value : v.answer;
  v.error = ''; v.label = 'connecting…'; renderOnline();
  try {
    const ep = await withTimeout(v.inv.accept(v.answer), 20000, 'No connection after 20 s. Their network may block direct connections, or the code was for another invite.');
    online.host.accept(ep);
    v.state = 'done'; v.label = 'connected';
    online.invites = online.invites.filter(x => x.state !== 'done');
    sound('pick');
  } catch (e) { v.error = e.message; v.label = 'waiting for their answer'; }
  renderOnline();
}
function withTimeout(pr, ms, msg) { return Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]); }
function hostStart() {
  if (!online.host.start((Math.random() * 4294967296) >>> 0)) return;
  enterHostRun();
}
function enterHostRun() {
  const H = online.host;
  setNetTrays({ local: i => i === 0, direct: true, offer: () => null, take() {}, buy() {}, ping: i => H.playerPing(i) });
  online.inRun = true;
  deps.enterRun();
  initCards();
}
export function restartOnline() { if (isHost() || (online.mode === 'host' && online.host)) { hostStart(); return true; } return false; }

/* ---------- join ---------- */
async function makeAnswer() {
  const J = online.join, box = $('joinCode');
  J.code = box ? box.value.trim() : J.code;
  J.error = ''; J.state = 'making'; renderOnline();
  try {
    const a = await answerInvite(J.code);
    J.answer = a.code; J.state = 'answer'; online.pending = a;
    renderOnline();
    const ep = await withTimeout(a.opened, 120000, 'The host didn\'t connect within 2 minutes. Ask them to paste your answer code, or start again.');
    online.client = new Client({ ep, version: VERSION, token: token(), chassis: J.chassis, now, emitEvents: true, onChange: clientChanged });
    J.state = 'lobby';
  } catch (e) { J.state = 'error'; J.error = e.message; }
  renderOnline();
}
// The client's state moved: into the lobby, into a (new) run, or out.
function clientChanged() {
  const cl = online.client, J = online.join;
  if (!cl) return;
  if (cl.state === 'lobby') { J.state = 'lobby'; if (ui.state === 'lobby') renderOnline(); return; }
  if (cl.state === 'play' && cl.W && cl.W !== online.W) {
    online.W = cl.W; online.overShown = false;
    setGame(cl.W);
    setNetTrays({ local: i => i === cl.me, offer: i => (i === cl.me && cl.offer ? { ids: cl.offer, until: cl.offerUntil } : null),
      take: (i, k) => cl.takeMutation(k), buy: (i, id) => cl.buy(id), ping: i => (i === 0 ? { rtt: cl.rtt, quality: cl.quality } : null) });
    online.inRun = true;
    deps.enterRun();
    initCards();
    return;
  }
  if (cl.state === 'rejected' || cl.state === 'ended') {
    J.state = 'ended'; J.error = cl.reason;
    if (online.inRun) { online.inRun = false; deps.showNetEnd(cl.state === 'rejected' ? 'REFUSED' : 'DISCONNECTED', cl.reason); }
    else renderOnline();
  }
}

/* ---------- per frame ---------- */
// The host: serve the clients after the simulation has stepped (and keep the lobby's pings going).
export function hostFrame() { if (online.mode === 'host' && online.host) online.host.update(); }
// A client: send this frame's input, place the world, follow our tank, notice the end of the run.
export function clientFrame(dt) {
  const cl = online.client;
  if (!cl) return;
  if (!cl.W || cl.state !== 'play') { cl.update(dt); return; }
  const W = cl.W, me = W.players[cl.me];
  const it = ui.state === 'play' && me && !me.down && !me.out ? localIntent(W, me) : { mx: 0, my: 0, mag: 0, aim: me ? me.aim : 0, fire: false };
  cl.localAim = it.aim;
  cl.sendInput(it, dt);
  cl.update(dt);
  if (me) { cam.px = cam.x; cam.py = cam.y; cam.x = lerp(cam.x, me.x, Math.min(1, 6 * dt)); cam.y = lerp(cam.y, me.y, Math.min(1, 6 * dt)); }
  W.flash = Math.max(0, W.flash - dt);
  W.trauma = Math.max(0, W.trauma - 1.4 * dt);
  const amp = 22 * opt.shakeK * W.trauma * W.trauma, t = W.time;
  W.shx = amp * Math.sin(t * 37.1); W.shy = amp * Math.sin(t * 31.3 + 2.1);
  for (let i = W.hurtArcs.length - 1; i >= 0; i--) { W.hurtArcs[i].t -= dt; if (W.hurtArcs[i].t <= 0) W.hurtArcs.splice(i, 1); }
  for (const q of W.parts) { q.life -= dt; if (q.kind === 'dot' || q.kind === 'bub') { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.max(0, 1 - 3 * dt); q.vy *= Math.max(0, 1 - 3 * dt); } }
  W.parts = W.parts.filter(q => q.life > 0);
  for (const q of W.texts) { q.life -= dt; q.y -= 34 * dt; }
  W.texts = W.texts.filter(q => q.life > 0);
  if (W.dead && W.deadT <= 0.05 && !online.overShown && ui.state === 'play') { online.overShown = true; deps.showOver(); }
}
// This device's player's intent, from the same devices and options as solo play.
function q8(v) { return Math.round(Math.max(-1, Math.min(1, v)) * 127) / 127; }
function localIntent(W, p) {
  const k = input.keys;
  let ix = 0, iy = 0;
  if (k.KeyA || k.ArrowLeft) ix -= 1;
  if (k.KeyD || k.ArrowRight) ix += 1;
  if (k.KeyW || k.ArrowUp) iy -= 1;
  if (k.KeyS || k.ArrowDown) iy += 1;
  const dz = opt.deadzone;
  if (input.move && input.move.mag > dz) { const mk = (input.move.mag - dz) / (1 - dz) / input.move.mag; ix += input.move.vx * mk; iy += input.move.vy * mk; }
  const il = Math.hypot(ix, iy);
  if (il > 1) { ix /= il; iy /= il; }
  let aim = p.aim, fire = false;
  if (input.aim && input.aim.mag > 0.18) { aim = Math.atan2(input.aim.vy, input.aim.vx); fire = true; }
  else if (input.last === 'touch' && opt.touchUI) {
    if (opt.auto) {
      let best = null, bd = 640 * 640;
      for (const e of W.enemies) { const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d < bd) { bd = d; best = e; } }
      if (best) { aim = Math.atan2(best.y - p.y, best.x - p.x); fire = true; }
    }
  } else { aim = Math.atan2(screenToWorldY(input.mouseY) - p.y, screenToWorldX(input.mouseX) - p.x); fire = input.mouseDown || opt.auto; }
  const dash = input.dashQueued, od = input.odQueued;
  input.dashQueued = false; input.odQueued = false;
  const mx = q8(ix), my = q8(iy);
  return { mx, my, mag: Math.round(Math.min(1, Math.hypot(mx, my)) * 255) / 255, aim, fire, dash, od };
}
// The HUD line: who you are online and how the connection is doing.
export function netLabel() {
  if (isHost()) {
    const cs = online.host.clients.filter(c => c.state === 'play');
    return { text: 'ONLINE · HOSTING · ' + cs.length + ' JOINED', q: cs.some(c => c.ping.quality === 'poor') ? 'poor' : cs.some(c => c.ping.quality === 'ok') ? 'ok' : 'good' };
  }
  if (isClient()) { const cl = online.client; return { text: 'ONLINE · ' + (cl.ping.samples ? Math.round(cl.rtt) + ' MS' : '…'), q: cl.quality }; }
  return null;
}

/* ---------- leaving ---------- */
export function leaveOnline() {
  if (online.host) online.host.close('host left');
  for (const v of online.invites) if (v.inv) v.inv.cancel();
  if (online.pending) online.pending.cancel();
  if (online.client) online.client.leave();
  online.mode = ''; online.host = null; online.client = null; online.invites = []; online.pending = null; online.W = null; online.inRun = false;
  online.join = { code: '', answer: '', state: '', error: '', chassis: '' };
}
export function checkForUpdate() {
  try {
    if (!('serviceWorker' in navigator) || !/^https?:/.test(location.protocol)) return;
    navigator.serviceWorker.getRegistration().then(r => {
      swWaiting = !!(r && r.waiting);
      if (r) r.addEventListener('updatefound', () => { const w = r.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { swWaiting = true; renderOnline(); } }); });
      renderOnline();
    }).catch(() => {});
  } catch (e) { /* no service worker */ }
}

export function initOnline(d) {
  deps = d;
  el.onlineBody.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('button') : null;
    if (!b || b.disabled) return;
    if (b.dataset.copy) { const t = $(b.dataset.copy); copy(t ? t.value : ''); b.textContent = 'COPIED'; return; }
    if (b.dataset.copytext) { copy(b.dataset.copytext); b.textContent = 'COPIED'; return; }
    if (b.dataset.ch) { const box = $('joinCode'); if (box) online.join.code = box.value; online.join.chassis = b.dataset.ch; renderOnline(); return; }
    const a = b.dataset.act, k = +b.dataset.k;
    if (a === 'host') startHosting();
    else if (a === 'join') { online.mode = 'join'; renderOnline(); }
    else if (a === 'invite') invite();
    else if (a === 'accept') accept(k);
    else if (a === 'cancel') { const v = online.invites[k]; if (v && v.inv) v.inv.cancel(); online.invites.splice(k, 1); renderOnline(); }
    else if (a === 'start') hostStart();
    else if (a === 'answer') makeAnswer();
    else if (a === 'back') d.resumeFromInvite();
    else if (a === 'leave') { const was = online.inRun; leaveOnline(); if (was) d.toMenu(); else renderOnline(); }
    else if (a === 'reload') location.reload();
  });
  window.addEventListener('online', renderOnline);
  window.addEventListener('offline', renderOnline);
  checkForUpdate();
  const code = codeFromHash();
  if (code) { online.mode = 'join'; online.join.code = code; return true; }
  return false;
}
function copy(text) {
  try { navigator.clipboard.writeText(text); } catch (e) {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch (e2) { /* nothing more to try */ }
    t.remove();
  }
}
