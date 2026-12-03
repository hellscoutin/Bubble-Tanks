// Local co-op: 2-4 players on one device. The lobby (press to join, a chassis each, Start), routing each player's
// device into their own input record every frame (ui/sources.js), per-player HUD cards with their own upgrade
// tray (quick picks and mutations, without pausing the shared world), and the zoom that keeps everyone in view.
// Touch controls stay single-player: joining needs a keyboard or a gamepad.
import { el, ui, $ } from './dom.js';
import { G } from '../sim/state.js';
import { COLORS, MAX_PLAYERS, REVIVE_T } from '../sim/players.js';
import { buyNode, buildInfo, offerMutations, takeMutation } from '../sim/progression.js';
import { quickPicks } from '../sim/preview.js';
import { odPath, OVERDRIVES } from '../sim/overdrive.js';
import { NODE } from '../data/paths.js';
import { MUT_BY_ID as ALL_MUT } from '../data/mutations.js';
import { CHASSIS, chassisById } from '../data/chassis.js';
import { input } from '../core/input.js';
import { view, setZoom, fitZoom, screenToWorldX, screenToWorldY } from '../core/view.js';
import { getSetting } from '../core/settings.js';
import { clamp } from '../core/math.js';
import { addText, ring, sound } from '../sim/fx.js';
import { chassisOpen } from './meta.js';
import { markHudLayout } from './hud.js';
import { SRC_NAMES, PICK_HINTS, keyAction, readKbm, readKb2, readPad, padPresses } from './sources.js';
import { renderOnline, isHost } from './online.js';

export const MUT_T = 12;           // seconds a co-op mutation offer waits before taking the first card
export const coop = {
  slots: [],                       // lobby: { src: 'kbm' | 'kb2' | 'pad', pad: gamepad index or -1, ch: chassis id }
  active: false,                   // a local co-op run is on
  last: null                       // the slots of the last co-op run, for DIVE AGAIN
};
let deps = null;                   // { startGame, showOnly, setState, pauseGame, resumeGame, openUpgrades, toMenu, pickSectorMod, modOffer, restart }
const padPrev = {};                // gamepad index -> button mask at the last poll
const padStickX = {};              // gamepad index -> last left-stick x (lobby: flicks cycle the chassis)
const trays = [];                  // per player: { mode, key, ids, mut, until, html }

export function isLocalCoop() { return coop.active && G && G.players.length > 1; }
// Online runs use the same cards and trays: `net` says which players are on this device and how their tray
// choices travel (null: everything local, straight into the simulation).
//   { local(i), direct, offer(i) → { ids, until } | null, take(i, k), buy(i, id), ping(i) → { rtt, quality } | null }
// direct (the host): local players' trays act on the simulation as in local co-op; a client asks the host.
let net = null;
export function setNetTrays(b) { net = b; }
export function multiHud() { return !!(G && G.players.length > 1 && (coop.active || net)); }
function isLocal(i) { return net ? net.local(i) : true; }
function pads() { try { return navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch (e) { return []; } }

/* ---------- lobby ---------- */
export let lobbyTab = 'local';           // 'local' (this screen) or 'online' (net/)
export function setLobbyTab(t) {
  lobbyTab = t === 'online' ? 'online' : 'local';
  for (const b of el.coopTabs.querySelectorAll('[data-ct]')) { const on = b.dataset.ct === lobbyTab; b.classList.toggle('sel', on); b.setAttribute('aria-selected', on); }
  el.localBody.classList.toggle('hidden', lobbyTab !== 'local');
  el.onlineBody.classList.toggle('hidden', lobbyTab !== 'online');
  if (lobbyTab === 'online') renderOnline(); else renderLobby();
}
export function openLobby(tab) {
  if (!coop.slots.length && coop.last) coop.slots = coop.last.map(s => Object.assign({}, s));
  setLobbyTab(typeof tab === 'string' ? tab : lobbyTab);
  deps.showOnly('coop'); deps.setState('lobby');
}
// Back: to the menu; a host inviting mid-run goes back to the run instead.
export function closeLobby() { if (isHost()) deps.resumeFromInvite(); else deps.toMenu(); }
function freeChassis(prefer) {
  const open = CHASSIS.filter(c => chassisOpen(c.id)).map(c => c.id);
  if (prefer && open.indexOf(prefer) >= 0 && !coop.slots.some(s => s.ch === prefer)) return prefer;
  return open.find(id => !coop.slots.some(s => s.ch === id)) || open[0];
}
export function joinSlot(src, pad) {
  if (coop.slots.length >= MAX_PLAYERS) return false;
  if (coop.slots.some(s => s.src === src && (src !== 'pad' || s.pad === pad))) return false;
  coop.slots.push({ src, pad: src === 'pad' ? pad : -1, ch: freeChassis(coop.slots.length ? null : deps.chassisId()) });
  sound('pick'); renderLobby();
  return true;
}
export function leaveSlot(i) {
  if (!coop.slots[i]) return;
  coop.slots.splice(i, 1); sound('deny'); renderLobby();
}
export function cycleSlot(i, d) {
  const s = coop.slots[i];
  if (!s) return;
  const open = CHASSIS.filter(c => chassisOpen(c.id)).map(c => c.id);
  let k = open.indexOf(s.ch);
  for (let n = 0; n < open.length; n++) { k = (k + d + open.length) % open.length; if (!coop.slots.some((o, j) => j !== i && o.ch === open[k])) break; }
  s.ch = open[k]; sound('pick'); renderLobby();
}
export function canStart() { return coop.slots.length >= 2; }
export function startCoop() {
  if (!canStart()) { sound('deny'); return false; }
  coop.last = coop.slots.map(s => Object.assign({}, s));
  coop.active = true;
  deps.startGame(undefined, null, coop.slots.map(s => s.ch));
  const dz = getSetting('deadzone');
  G.players.forEach((p, i) => { p.src = coop.slots[i].src; p.pad = coop.slots[i].pad; p.opt.deadzone = dz; });
  trays.length = 0;
  initCards();
  return true;
}
// Leaving a co-op run (to the menu, or into a solo one).
export function endCoop() {
  coop.active = false;
  net = null;
  document.body.classList.remove('coop');
  if (el.coopCards) el.coopCards.innerHTML = '';
  view.cardsTop = 0;
  setZoom(1);
}
function slotHint(s) {
  if (s.src === 'kbm') return 'A / D change · Backspace leave · Enter start';
  if (s.src === 'kb2') return '← / → change · Numpad . leave · Numpad Enter start';
  return 'Stick or D-pad change · B leave · Start begins';
}
export function renderLobby() {
  let html = '';
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const s = coop.slots[i], col = COLORS[i];
    if (s) {
      const C = chassisById(s.ch);
      html += '<div class="cslot on" style="--pc:' + col + '"><div class="csh"><b>P' + (i + 1) + '</b><span>' + SRC_NAMES[s.src] + (s.src === 'pad' ? ' ' + (s.pad + 1) : '') + '</span>' +
        '<button class="csx" data-leave="' + i + '" aria-label="Leave">&times;</button></div>' +
        '<div class="csc"><button class="cca" data-cyc="' + i + ',-1" aria-label="Previous chassis">&#9664;</button>' +
        '<div class="ccn"><i style="background:' + C.color + '"></i>' + C.name.toUpperCase() + '<small>' + C.desc + '</small></div>' +
        '<button class="cca" data-cyc="' + i + ',1" aria-label="Next chassis">&#9654;</button></div>' +
        '<div class="csk">' + slotHint(s) + '</div></div>';
    } else {
      const kbm = coop.slots.some(o => o.src === 'kbm'), kb2 = coop.slots.some(o => o.src === 'kb2');
      html += '<div class="cslot" style="--pc:' + col + '"><div class="csh"><b>P' + (i + 1) + '</b><span>Press to join</span></div>' +
        '<div class="cjoin">' + (kbm ? '' : '<button data-join="kbm">Keyboard + mouse <kbd>Space</kbd></button>') +
        (kb2 ? '' : '<button data-join="kb2">Second keyboard <kbd>Right Ctrl</kbd></button>') +
        '<span>Gamepad: press <b>A</b></span></div></div>';
    }
  }
  el.coopSlots.innerHTML = html;
  el.btnCoopStart.disabled = !canStart();
  el.btnCoopStart.textContent = canStart() ? 'START · ' + coop.slots.length + ' PLAYERS' : 'START (2+ PLAYERS)';
}

/* ---------- keyboard routing ---------- */
// A key press while co-op is on screen. Returns true if it was a co-op action.
export function coopKey(code) {
  if (ui.state === 'lobby') {
    if (code === 'Escape') { closeLobby(); return true; }
    if (lobbyTab !== 'local') return false;
    for (const src of ['kbm', 'kb2']) {
      const a = keyAction(src, code, true);
      if (!a) continue;
      const i = coop.slots.findIndex(s => s.src === src);
      if (a === 'join' && i < 0) { joinSlot(src); return true; }
      if (a === 'start' && i >= 0) { startCoop(); return true; }
      if (i < 0) continue;
      if (a === 'prev') { cycleSlot(i, -1); return true; }
      if (a === 'next') { cycleSlot(i, 1); return true; }
      if (a === 'leave') { leaveSlot(i); return true; }
    }
    return false;
  }
  if (!isLocalCoop()) return false;
  const world = ui.state === 'play' || (ui.state === 'upgrade' && worldRuns());
  if (ui.state === 'modpick') {
    for (const src of ['kb2']) { const a = keyAction(src, code); if (a && a.indexOf('pick') === 0) { const m = deps.modOffer()[+a.slice(4)]; if (m) deps.pickSectorMod(m.id, true); return true; } }
    return false;
  }
  if (!world) return false;
  for (let i = 0; i < G.players.length; i++) {
    const p = G.players[i], a = keyAction(p.src, code);
    if (!a) continue;
    // with the tree open, keyboard + mouse's number keys and E belong to the tree (tabs, close)
    if (ui.state === 'upgrade' && p.src === 'kbm' && (a.indexOf('pick') === 0 || a === 'tree')) return false;
    if (a === 'dash') { p.input.dashQueued = true; return true; }
    if (a === 'od') { p.input.odQueued = true; return true; }
    if (a.indexOf('pick') === 0) { trayPick(i, +a.slice(4)); return true; }
    if (a === 'tree' && ui.state === 'play') { deps.openUpgrades(i); return true; }
  }
  return false;
}
// The world keeps running while someone browses the upgrade tree, unless the setting says to pause.
export function worldRuns() { return isLocalCoop() && !getSetting('coopPause'); }

/* ---------- per frame: devices into input records ---------- */
export function pollCoop(dt) {
  const list = pads();
  const presses = {};
  for (const gp of list) {
    if (!gp) continue;
    const r = padPresses(gp, padPrev[gp.index] || 0);
    padPrev[gp.index] = r.mask;
    presses[gp.index] = r.presses;
  }
  if (ui.state === 'menu') {
    for (const k in presses) if (presses[k].indexOf('A') >= 0 || presses[k].indexOf('START') >= 0) { openLobby('local'); joinSlot('pad', +k); return; }
    return;
  }
  if (ui.state === 'lobby') {
    if (lobbyTab !== 'local') return;
    for (const gp of list) {
      if (!gp) continue;
      const pr = presses[gp.index] || [], i = coop.slots.findIndex(s => s.src === 'pad' && s.pad === gp.index);
      if (i < 0) { if (pr.indexOf('A') >= 0 || pr.indexOf('START') >= 0) joinSlot('pad', gp.index); continue; }
      if (pr.indexOf('B') >= 0) { leaveSlot(i); continue; }
      if (pr.indexOf('START') >= 0) { startCoop(); return; }
      const x = (gp.axes && gp.axes[0]) || 0, px = padStickX[gp.index] || 0;
      padStickX[gp.index] = x;
      if (pr.indexOf('LEFT') >= 0 || (x < -0.6 && px >= -0.6)) cycleSlot(i, -1);
      else if (pr.indexOf('RIGHT') >= 0 || (x > 0.6 && px <= 0.6)) cycleSlot(i, 1);
    }
    return;
  }
  if (!isLocalCoop()) return;
  const padOf = i => list.find(g => g && g.index === G.players[i].pad);
  if (ui.state === 'paused') {
    G.players.forEach((p, i) => { if (p.src === 'pad' && (presses[p.pad] || []).indexOf('START') >= 0) deps.resumeGame(); });
    return;
  }
  if (ui.state === 'over') {
    G.players.forEach(p => { const pr = presses[p.pad] || []; if (p.src === 'pad' && (pr.indexOf('START') >= 0 || pr.indexOf('A') >= 0)) deps.restart(); });
    return;
  }
  if (ui.state === 'modpick') {
    G.players.forEach(p => {
      if (p.src !== 'pad') return;
      const pr = presses[p.pad] || [], k = pr.indexOf('LEFT') >= 0 ? 0 : pr.indexOf('UP') >= 0 ? 1 : pr.indexOf('RIGHT') >= 0 ? 2 : -1;
      const m = k >= 0 ? deps.modOffer()[k] : null;
      if (m) deps.pickSectorMod(m.id, true);
    });
    return;
  }
  const world = ui.state === 'play' || (ui.state === 'upgrade' && worldRuns());
  const autoFire = getSetting('autoFire') === 'on';
  for (let i = 0; i < G.players.length; i++) {
    const p = G.players[i], inp = p.input;
    if (!world) { inp.move = null; inp.aim = null; inp.fire = false; continue; }
    if (p.src === 'kbm') readKbm(input.keys, inp, p, screenToWorldX(input.mouseX), screenToWorldY(input.mouseY), input.mouseDown || autoFire);
    else if (p.src === 'kb2') readKb2(input.keys, inp);
    else {
      readPad(padOf(i), inp);
      for (const b of presses[p.pad] || []) {
        if (b === 'RB') inp.dashQueued = true;
        else if (b === 'Y') inp.odQueued = true;
        else if (b === 'LEFT') trayPick(i, 0);
        else if (b === 'UP') trayPick(i, 1);
        else if (b === 'RIGHT') trayPick(i, 2);
        else if (b === 'START' && ui.state === 'play') { deps.pauseGame(); return; }
        else if (b === 'BACK' && ui.state === 'play') { deps.openUpgrades(i); return; }
      }
    }
  }
  updateZoom(dt);
}

/* ---------- camera zoom: keep every player who is up in view ---------- */
export function updateZoom(dt) {
  if (!isLocalCoop()) return;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
  for (const p of G.players) {
    if (p.out) continue;
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); n++;
  }
  if (!n) return;
  const margin = 170;                         // world px kept around the outermost players
  view.cardsTop = el.coopCards.getBoundingClientRect().top;
  const z = fitZoom(x1 - x0 + 2 * margin, y1 - y0 + 2 * margin, view.hudBottom, 16, view.H - view.cardsTop);
  setZoom(view.zoom + (z - view.zoom) * Math.min(1, 3 * dt));
}

/* ---------- per-player HUD cards and upgrade trays ---------- */
export function initCards() {
  let html = '';
  G.players.forEach((p, i) => {
    html += '<div class="pc" data-pi="' + i + '" style="--pc:' + p.color + '"><div class="pch"><b>P' + (i + 1) + '</b><span class="pcn"></span><span class="pcp"></span></div>' +
      '<div class="bar pcb"><i class="pchp"></i><i class="pcsh"></i></div><div class="bar pco"><i></i></div><div class="pcs"></div><div class="pct"></div></div>';
    trays[i] = { mode: '', key: '', ids: [], mut: null, until: 0, html: '' };
  });
  el.coopCards.innerHTML = html;
  document.body.classList.add('coop');
  markHudLayout();
  const nodes = el.coopCards.querySelectorAll('.pc');
  G.players.forEach((p, i) => {
    const c = nodes[i];
    trays[i].dom = { card: c, name: c.querySelector('.pcn'), pts: c.querySelector('.pcp'), hp: c.querySelector('.pchp'), sh: c.querySelector('.pcsh'),
      od: c.querySelector('.pco i'), st: c.querySelector('.pcs'), tray: c.querySelector('.pct'), cache: {} };
  });
}
function put(d, k, node, v, prop) {
  if (d.cache[k] === v) return;
  d.cache[k] = v;
  if (prop) node.style[prop] = v; else node.textContent = v;
}
function pct(v) { return (Math.round(clamp(v, 0, 1) * 1000) / 10) + '%'; }

function trayState(p, t) {
  if (!isLocal(p.i)) return '';
  if (net && !net.direct) {                   // online client: the host draws mutation offers; quick picks are local
    const o = net.offer(p.i);
    if (o) {
      if (!t.mut || t.mut.map(m => m.id).join() !== o.ids.join()) t.mut = o.ids.map(id => ALL_MUT[id]).filter(Boolean);
      t.until = o.until;
      return 'mut';
    }
    t.mut = null;
    return p.points > 0 ? 'pick' : '';
  }
  if (p.pendingMut > 0) {
    if (!t.mut) {
      t.mut = offerMutations(p);
      t.until = G.time + MUT_T;
      if (!t.mut.length) { t.mut = null; p.pendingMut--; p.points++; return trayState(p, t); }
    }
    return 'mut';
  }
  return p.points > 0 ? 'pick' : '';
}
export function trayPick(i, k) {
  const p = G.players[i], t = trays[i];
  if (!p || !t) return false;
  if (net && !net.direct) {                   // online client: ask the host
    if (t.mode === 'mut' && t.mut && t.mut[k]) { net.take(i, k); sound('buy'); t.key = ''; return true; }
    if (t.mode === 'pick' && t.ids[k]) { net.buy(i, t.ids[k]); sound('buy'); t.key = ''; return true; }
    return false;
  }
  if (t.mode === 'mut' && t.mut && t.mut[k]) {
    const m = t.mut[k];
    takeMutation(p, m.id);
    p.pendingMut = Math.max(0, p.pendingMut - 1); t.mut = null; t.key = '';
    addText(p.x, p.y - p.r - 26, m.name.toUpperCase(), '#ffe27a', 16); ring(p.x, p.y, 90, p.color, 0.45); sound('buy');
  } else if (t.mode === 'pick' && t.ids[k]) {
    const id = t.ids[k];
    if (!buyNode(p, id)) { sound('deny'); return false; }
    sound(NODE[id].cap ? 'mut' : 'buy'); ring(p.x, p.y, p.r + 26, NODE[id].path.color, 0.35);
    t.key = '';
  } else return false;
  if (i === 0) G.build = buildInfo(p);
  ui.renderDirty = true;
  return true;
}
function renderTray(i, p, t, mode) {
  const hints = PICK_HINTS[p.src] || PICK_HINTS.kbm;
  let html = '';
  if (mode === 'mut') {
    html = '<div class="pth">MUTATION <span class="ptt"></span></div>' + t.mut.map((m, k) =>
      '<button class="ptc mut" data-pp="' + i + ',' + k + '"><kbd>' + hints[k] + '</kbd>' + m.name + '</button>').join('');
  } else if (mode === 'pick') {
    t.ids = quickPicks(p, 3);
    if (!t.ids.length) return '';
    html = '<div class="pth">LEVEL UP</div>' + t.ids.map((id, k) => {
      const N = NODE[id], tier = N.cap ? 'EVOLVE' : N.asc ? 'ASCEND' : (p.up[id] + 1) + '/' + N.def.max;
      return '<button class="ptc" data-pp="' + i + ',' + k + '" style="color:' + N.path.color + '"><kbd>' + hints[k] + '</kbd>' + N.def.name + '<i>' + tier + '</i></button>';
    }).join('');
  }
  return html;
}
export function updateCoopHud() {
  if (!multiHud() || !el.coopCards) return;
  if (trays.length !== G.players.length) initCards();      // someone joined mid-run
  G.players.forEach((p, i) => {
    const t = trays[i], d = t && t.dom;
    if (!d) return;
    const s = p.s;
    put(d, 'name', d.name, buildInfo(p).title);
    const pg = net && net.ping(i);
    put(d, 'pts', d.pts, (p.points > 0 ? '+' + p.points : '') + (pg && pg.rtt ? ' · ' + Math.round(pg.rtt) + ' ms' : ''));
    put(d, 'hp', d.hp, pct(p.hp / s.maxHp), 'width');
    put(d, 'sh', d.sh, s.maxShield > 0 ? pct(p.shield / s.maxShield) : '0%', 'width');
    const act = p.odT > 0;
    put(d, 'od', d.od, act ? pct(p.odT / OVERDRIVES[p.odKind].dur) : pct(p.od / 100), 'width');
    const odKey = p.src === 'kbm' ? 'Q' : p.src === 'kb2' ? 'Num Enter' : 'Y';
    const st = p.gone ? 'LEFT THE RUN' : p.ghost ? 'DISCONNECTED · ' + Math.ceil(p.ghostT || 0) + 's to reconnect' : p.joining ? 'JOINING · arrives after this wave'
      : p.out ? 'OUT · back after this wave' : p.down ? 'DOWN · ' + Math.ceil(p.downT) + 's' + (p.revT > 0 ? ' · reviving ' + Math.round(p.revT / REVIVE_T * 100) + '%' : ' · get a teammate close')
      : act ? OVERDRIVES[p.odKind].name : p.od >= 100 ? OVERDRIVES[odPath(p)].name + ' READY · ' + odKey : '';
    put(d, 'st', d.st, st);
    const cls = (p.down ? ' down' : '') + (p.out ? ' out' : '') + (isLocal(i) ? ' mine' : '') + (p.od >= 100 && !act ? ' odr' : '');
    if (d.cache.cls !== cls) { d.cache.cls = cls; d.card.className = 'pc' + cls; }
    // the tray: a mutation offer first (with its countdown), else quick picks while points are unspent
    const mode = trayState(p, t);
    if (mode === 'mut' && (!net || net.direct) && G.time >= t.until) { t.mode = mode; trayPick(i, 0); return; }   // time's up: the first card (online, the host decides)
    let spent = 0;
    for (const k in p.up) spent += p.up[k];
    const key = mode + ':' + p.points + ':' + spent + ':' + (t.mut ? t.mut.map(m => m.id).join() : '');
    if (key !== t.key) {
      t.key = key; t.mode = mode;
      const html = mode ? renderTray(i, p, t, mode) : '';
      if (html !== t.html) { t.html = html; d.tray.innerHTML = html; markHudLayout(); }
    }
    if (mode === 'mut') { const tt = d.tray.querySelector('.ptt'); if (tt) tt.textContent = Math.max(0, Math.ceil(t.until - G.time)) + 's'; }
  });
}
// Online: keys 1-3 pick from this device's own player's tray.
export function localTrayPick(k) {
  if (!net || !G) return false;
  for (let i = 0; i < G.players.length; i++) if (net.local(i)) return trayPick(i, k);
  return false;
}
export function trayInfo(i) { const t = trays[i]; return t ? { mode: t.mode, ids: t.ids.slice(), mut: t.mut ? t.mut.map(m => m.id) : null, until: t.until } : null; }

export function initCoop(d) {
  deps = d;
  el.coopSlots.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('button') : null;
    if (!b) return;
    if (b.dataset.join) joinSlot(b.dataset.join);
    else if (b.dataset.leave !== undefined) leaveSlot(+b.dataset.leave);
    else if (b.dataset.cyc) { const [i, dd] = b.dataset.cyc.split(','); cycleSlot(+i, +dd); }
  });
  el.coopCards.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-pp]') : null;
    if (!b) return;
    const [i, k] = b.dataset.pp.split(',');
    trayPick(+i, +k);
  });
  $('btnCoopStart').addEventListener('click', (e) => { e.preventDefault(); startCoop(); });
  el.coopTabs.addEventListener('click', (e) => { const b = e.target.closest ? e.target.closest('[data-ct]') : null; if (b && !isHost()) setLobbyTab(b.dataset.ct); });
  $('btnCoopBack').addEventListener('click', (e) => { e.preventDefault(); closeLobby(); });
}
