// The host side of an online run. The host runs the one real simulation (120 Hz) with its own player as player
// 0; each connected client is another player whose input record the host fills from INPUT messages. The host
// sends every client a snapshot SNAP_HZ times a second (with that client's last applied input, for prediction),
// forwards feedback events, banners, builds and mutation offers on the reliable channel, and owns every upgrade
// decision: clients only ask.
//
// Works on any transport endpoint (net/transport.js), so the tests drive it over the loopback.
import { G } from '../sim/state.js';
import { newGame } from '../sim/game.js';
import { newPlayer, buyNode, nodeState, offerMutations, takeMutation } from '../sim/progression.js';
import { addPlayer, ghostPlayer, rejoinPlayer } from '../sim/players.js';
import { chassisById } from '../data/chassis.js';
import { newInput, newOpt } from '../core/input.js';
import { on, off } from '../core/events.js';
import { T, EV, ACT, decode, encWelcome, encLobby, encReject, encSnap, encEvents, encBuild, encMutOffer, encBanner, encDefs, encPing, encPong, encBye, Strings } from './codec.js';
import { VERSION, SNAP_HZ, TIMEOUT_MS, MAX_ONLINE, PingTracker, checkHello } from './session.js';

export const MUT_T = 12;          // seconds a remote player's mutation offer waits before taking the first card

export class Host {
  // opts: { version, chassis (the host's), now: () => ms, diff: () => difficulty record, onChange }
  constructor(opts) {
    this.version = opts.version || VERSION;
    this.now = opts.now || (() => Date.now());
    this.hostChassis = opts.chassis || 'scout';
    this.diff = opts.diff;
    this.onChange = opts.onChange || (() => {});
    this.clients = [];                  // { ep, state, index, token, chassis, lastSeq, dashN, odN, ping, heard, sentStrings, offer, until }
    this.running = false;
    this.strings = new Strings();
    this.events = [];
    this.tick = 0;
    this.lastSnap = -1e9;
    this.lastBanner = null;
    this.listeners = [];
  }

  /* ---------- connections ---------- */
  accept(ep) {
    const c = { ep, state: 'hello', index: -1, token: '', chassis: 'scout', lastSeq: 0, dashN: -1, odN: -1, ping: new PingTracker(), heard: this.now(), sentStrings: 0, offer: null, until: 0 };
    this.clients.push(c);
    ep.onmessage = (bytes) => this.onMessage(c, bytes);
    ep.onclose = () => this.dropped(c);
    return c;
  }
  onMessage(c, bytes) {
    const m = decode(bytes);
    if (!m) return;                     // malformed: ignored
    c.heard = this.now();
    if (m.type === T.PING) { c.ep.send(encPong(m.t), false); return; }
    if (m.type === T.PONG) { c.ping.pong(this.now(), m.t); return; }
    if (c.state === 'hello') { if (m.type === T.HELLO) this.hello(c, m); return; }
    if (m.type === T.BYE) { c.ep.close('bye'); this.dropped(c); return; }
    if (c.state !== 'play') return;
    const p = G.players[c.index];
    if (!p) return;
    if (m.type === T.INPUT) this.input(c, p, m);
    else if (m.type === T.ACTION) this.action(c, p, m);
  }
  hello(c, m) {
    let ghost = null;
    if (this.running && m.token) ghost = G.players.find(p => p.ghost && p.netToken === m.token) || null;
    // room: before the run, lobby places beside the host; during it, slots not taken by a player still in the run
    const free = ghost ? 1 : this.running ? MAX_ONLINE - G.players.filter(q => !q.gone).length
      : MAX_ONLINE - 1 - this.clients.filter(q => q !== c && q.state === 'lobby').length;
    const bad = checkHello(m, this.version, free);
    if (bad) { c.ep.send(encReject(bad.reason, bad.detail), true); c.state = 'closed'; c.ep.close('rejected'); this.onChange(); return; }
    c.token = m.token; c.chassis = chassisById(m.chassis).id;
    if (!this.running) { c.state = 'lobby'; this.sendLobby(); this.onChange(); return; }
    // joining a run already under way: back into their own tank, or a new player at the team's level
    let p;
    if (ghost) { p = ghost; rejoinPlayer(p); }
    else {
      p = addPlayer(newPlayer(chassisById(c.chassis), G.players.length));
      if (!p) { c.ep.send(encReject(2, 'The game is full.'), true); c.state = 'closed'; c.ep.close('full'); return; }
      this.setupRemote(p, c);
    }
    c.index = p.i; c.state = 'play'; c.lastSeq = 0; c.dashN = -1; c.odN = -1;
    this.welcome(c, true);
    for (const q of G.players) this.broadcastBuild(q);
    this.events.push({ k: EV.JOIN, p: p.i });
    this.onChange();
  }
  setupRemote(p, c) {
    p.input = newInput(); p.opt = newOpt(); p.opt.deadzone = 0;   // the client applies its own deadzone
    p.netToken = c.token;
  }
  dropped(c) {
    if (c.state === 'closed') return;
    const was = c.state;
    c.state = 'closed';
    if (was === 'play' && this.running) {
      const p = G.players[c.index];
      if (p) { ghostPlayer(p); this.events.push({ k: EV.LEFT, p: p.i }); }
    }
    if (was === 'lobby') this.sendLobby();
    this.onChange();
  }
  lobbyPlayers() {
    return [{ chassis: this.hostChassis, flags: 1 }].concat(this.clients.filter(c => c.state === 'lobby').map(c => ({ chassis: c.chassis, flags: 0 })));
  }
  sendLobby() {
    const d = this.diff ? this.diff() : { name: 'Standard', score: 1 };
    const msg = encLobby({ diffName: d.name, diffScore: d.score, players: this.lobbyPlayers() });
    for (const c of this.clients) if (c.state === 'lobby') c.ep.send(msg, true);
  }
  setHostChassis(id) { this.hostChassis = chassisById(id).id; this.sendLobby(); }

  /* ---------- the run ---------- */
  // Start (or restart) the run with the host and everyone in the lobby (or still connected).
  start(seed) {
    const joined = this.clients.filter(c => c.state === 'lobby' || c.state === 'play');
    if (!joined.length) return false;
    const chassis = [this.hostChassis].concat(joined.map(c => c.chassis));
    newGame(chassis, seed, { diff: this.diff ? this.diff() : undefined, online: true });
    joined.forEach((c, k) => { c.index = k + 1; c.state = 'play'; c.lastSeq = 0; c.dashN = -1; c.odN = -1; c.offer = null; this.setupRemote(G.players[c.index], c); });
    this.running = true;
    this.strings = new Strings();
    for (const c of joined) c.sentStrings = 0;
    this.events.length = 0; this.lastBanner = null; this.lastSnap = -1e9;
    for (const c of joined) this.welcome(c, false);
    this.attach();
    this.onChange();
    return true;
  }
  welcome(c, running) {
    const roster = G.players.map(p => ({ chassis: p.chassis.id, flags: p.gone ? 2 : 0 }));
    c.ep.send(encWelcome({ index: c.index, seed: G.seed, running, version: this.version, diff: G.diff, players: roster, strings: this.strings.list }, running ? T.WELCOME : T.START), true);
    c.sentStrings = this.strings.list.length;
    for (const q of G.players) c.ep.send(encBuild(q.i, q), true);
  }
  // Remote players' inputs: newer sequence numbers only (late, duplicate and out-of-order packets are dropped);
  // a dash or Overdrive press is a counter step, so one lost packet can't lose it.
  input(c, p, m) {
    if (m.seq <= c.lastSeq) return;
    c.lastSeq = m.seq;
    const inp = p.input;
    inp.last = 'pad';
    const mv = inp.move || (inp.move = { vx: 0, vy: 0, mag: 0 });
    const l = Math.hypot(m.mx, m.my);
    mv.vx = l > 1 ? m.mx / l : m.mx; mv.vy = l > 1 ? m.my / l : m.my; mv.mag = Math.min(1, m.mag);
    const lk = inp.look || (inp.look = { vx: 1, vy: 0 });
    lk.vx = Math.cos(m.aim); lk.vy = Math.sin(m.aim);
    inp.aim = null; inp.fire = m.fire;
    if (c.dashN >= 0 && m.dashN !== c.dashN) inp.dashQueued = true;
    if (c.odN >= 0 && m.odN !== c.odN) inp.odQueued = true;
    c.dashN = m.dashN; c.odN = m.odN;
  }
  action(c, p, m) {
    if (m.kind === ACT.BUY) {
      if (nodeState(p, m.arg) === 'ok' && buyNode(p, m.arg)) this.broadcastBuild(p);
    } else if (m.kind === ACT.MUT) {
      if (c.offer && c.offer[m.arg]) this.takeOffer(c, p, m.arg);
    }
  }
  takeOffer(c, p, k) {
    takeMutation(p, c.offer[k]);
    p.pendingMut = Math.max(0, p.pendingMut - 1);
    c.offer = null;
    this.broadcastBuild(p);
  }
  broadcastBuild(p) {
    const msg = encBuild(p.i, p);
    for (const c of this.clients) if (c.state === 'play') c.ep.send(msg, true);
  }

  /* ---------- feedback events from the host's bus ---------- */
  attach() {
    this.detach();
    const L = (name, fn) => { on(name, fn); this.listeners.push([name, fn]); };
    const E = this.events;
    L('sfx', (name, size, x) => E.push({ k: EV.SFX, name, size, x }));
    L('enemyHit', (e, dmg, crit, shielded) => E.push({ k: EV.HIT, id: e.id, dmg, crit, shielded }));
    L('enemyKilled', (e) => E.push({ k: EV.KILL, id: e.id, type: e.type, x: e.x, y: e.y, r: e.r, elite: e.elite, boss: e.boss }));
    L('playerHurt', (taken, dmg, absorbed, sx, sy) => E.push({ k: EV.HURT, p: G.lastHurt ? G.lastHurt.i : 0, taken, dmg, absorbed, sx, sy }));
    L('playerDied', () => E.push({ k: EV.DIED }));
    L('levelUp', () => E.push({ k: EV.LEVEL }));
    L('guardianDown', (e) => E.push({ k: EV.GUARD, x: e.x, y: e.y }));
    L('miniBossDown', (e) => E.push({ k: EV.MINI, x: e.x, y: e.y }));
    L('bossPhase', () => E.push({ k: EV.PHASE }));
    L('enemyShieldBreak', (e) => E.push({ k: EV.SHIELD, id: e.id }));
    L('evolve', (id, p) => E.push({ k: EV.EVOLVE, p: p ? p.i : 0, node: id }));
    L('odReady', (p) => E.push({ k: EV.ODREADY, p: p ? p.i : 0 }));
    L('overdrive', (kind, p) => E.push({ k: EV.OD, p: p ? p.i : 0 }));
    L('dash', (p) => E.push({ k: EV.DASH, p: p ? p.i : 0 }));
    L('waveCleared', () => E.push({ k: EV.CLEAR }));
    L('phoenix', (p) => E.push({ k: EV.PHOENIX, p: p ? p.i : 0 }));
    L('playerDowned', (p) => E.push({ k: EV.DOWN, p: p.i }));
    L('playerRevived', (p) => E.push({ k: EV.REVIVE, p: p.i }));
  }
  detach() { for (const [n, f] of this.listeners) off(n, f); this.listeners.length = 0; }

  /* ---------- per frame, after the simulation steps ---------- */
  update() {
    const now = this.now();
    if (!this.running && this.diff) {           // the lobby shows the host's current difficulty
      const d = this.diff(), key = d.name + d.score;
      if (key !== this.lastDiffKey) { this.lastDiffKey = key; this.sendLobby(); }
    }
    for (const c of this.clients) {
      if (c.state === 'closed') continue;
      if (now - c.heard > TIMEOUT_MS) { c.ep.close('timeout'); this.dropped(c); continue; }
      if (c.ping.due(now)) { c.ping.sent(now); c.ep.send(encPing(now), false); }
    }
    if (!this.running || !G) return;
    // remote players' mutation offers are drawn here, on the host, and sent to that player
    for (const c of this.clients) {
      if (c.state !== 'play') continue;
      const p = G.players[c.index];
      if (!p) continue;
      if (p.pendingMut > 0 && !c.offer) {
        const offer = offerMutations(p).map(m => m.id);
        if (!offer.length) { p.pendingMut--; p.points++; continue; }
        c.offer = offer; c.until = G.time + MUT_T;
        c.ep.send(encMutOffer(p.i, offer, c.until), true);
      } else if (c.offer && G.time >= c.until) this.takeOffer(c, p, 0);
    }
    if (G.banner !== this.lastBanner) {
      this.lastBanner = G.banner;
      if (G.banner) this.reliable(encBanner(G.banner.text, G.banner.sub));
    }
    if (now - this.lastSnap >= 1000 / SNAP_HZ) {
      this.lastSnap = now;
      this.tick++;
      const ev = this.events.length ? encEvents(this.events, this.strings) : null;
      this.events.length = 0;
      for (const c of this.clients) {
        if (c.state !== 'play') continue;
        const snap = encSnap(G, c.lastSeq, this.strings, { tick: this.tick, ping: c.ping.rtt });
        if (this.strings.list.length > c.sentStrings) {
          const ids = []; for (let i = c.sentStrings; i < this.strings.list.length; i++) ids.push(i);
          c.ep.send(encDefs(this.strings, ids), true);
          c.sentStrings = this.strings.list.length;
        }
        if (ev) c.ep.send(ev, true);
        c.ep.send(snap, false);
      }
    }
  }
  reliable(bytes) { for (const c of this.clients) if (c.state === 'play') c.ep.send(bytes, true); }
  // The ping tracker of the client playing player i (null for the host's own player).
  playerPing(i) { const c = this.clients.find(q => q.index === i && q.state === 'play'); return c ? c.ping : null; }
  close(reason) {
    for (const c of this.clients) if (c.state !== 'closed') { c.ep.send(encBye(reason || 'host left'), true); c.ep.close('host left'); c.state = 'closed'; }
    this.detach();
    this.running = false;
  }
  connected() { return this.clients.filter(c => c.state === 'lobby' || c.state === 'play'); }
}
