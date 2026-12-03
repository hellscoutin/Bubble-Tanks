// The client side of an online run. A client never steps the simulation: it keeps a world object (W) shaped like
// the host's G, filled from snapshots, so the ordinary renderer and HUD can draw it (the browser makes W the
// global G with setGame). Everything is drawn INTERP_MS in the past, between the two snapshots around that
// time; the client's own tank is predicted from its own inputs and reconciled against the host: on each snapshot
// it restarts from the host's position for the last input the host applied and replays the inputs since, and
// any jump that leaves is smoothed out over a few frames.
import { newPlayer, recalc, buildInfo } from '../sim/progression.js';
import { coopScale } from '../sim/players.js';
import { ENEMY } from '../sim/enemies/registry.js';
import { chassisById } from '../data/chassis.js';
import { COLORS } from '../sim/players.js';
import { modRecord } from '../data/modifiers.js';
import { ARENA_R } from '../data/constants.js';
import { emit } from '../core/events.js';
import { T, EV, ACT, decode, encHello, encInput, encAction, encPing, encPong, encBye, Strings } from './codec.js';
import { VERSION, INTERP_MS, PingTracker, TIMEOUT_MS, rejectText } from './session.js';

const SNAP_KEEP = 40;          // snapshots kept for interpolation (well over a second)

function blankEnemy() {
  return { id: 0, type: 'swarmer', x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, r: 10, hp: 1, spd: 0, touch: 0, xp: 0, mass: 1, fill: '#fff', line: '#fff',
    elite: false, dead: false, inside: true, boss: false, guardian: false, head: false, child: false, flash: 0, hitCd: 0, orbCd: 0, t: 0, side: 1,
    st: 'move', stT: 0, dir: 0, seq: 0, ring2: 0, bob: 0, spin: 1, aux: 0, aux2: 0, slowT: 0, slowAmt: 0, poisT: 0, poisDps: 0, frozT: 0, dotAcc: 0,
    fxAcc: 0, maxHp: 1, born: 0, shield: 0, shieldCap: 0, affShield: 0, wardBy: 0, lastHit: -99, affixes: null, shardA: undefined, token: false,
    dodgeT: 0, slotA: 0, sqK: 0, sqA: 0, sqT0: 0, tp: 0, lastBy: 0, lk: 0 };
}
function lerp(a, b, f) { return a + (b - a) * f; }
function lerpAng(a, b, f) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * f; }

// The world a client draws: the fields of the host's G that the renderer and HUD read.
export function makeWorld(w, me) {
  const W = {
    seed: w.seed, time: 0, wave: 0, sector: 1, waveState: 'inter', interT: 0, queue: [], spawnT: 0, waveTotal: 1, waveStart: 0,
    enemies: [], bullets: [], ebullets: [], pickups: [], parts: [], texts: [], allies: [], hazards: [], ehazards: [], shards: [], bosses: [],
    bossTitle: '', bossMax: 0, bossPhase: 0, bossGuardian: false, mod: modRecord(null), modId: '', modSector: 0, modOffer: null, modsOn: true,
    daily: '', diff: w.diff, warp: 1, warpT: 0, tokens: 0, slotSeq: 0, dirK: 1, spawnMul: 1, trauma: 0, kickX: 0, kickY: 0, hurtArcs: [],
    score: 0, kills: 0, shake: 0, shx: 0, shy: 0, flash: 0, banner: null, hitStop: 0, hitStopCd: 0, hitStopLast: 0, slowT: 0,
    dead: false, deadT: 0, overSent: false, players: [], team: { xp: 0, level: 1, xpNext: 13 }, coop: coopScale(w.players.length),
    spawnSeq: 0, build: null, shareScreen: false, online: true, client: true, nid: 0, menuT: 0, upWanted: false, remaining: 0
  };
  Object.defineProperty(W, 'player', { get() { return this.players[me]; }, enumerable: false });
  w.players.forEach((q, i) => {
    const p = newPlayer(chassisById(q.chassis), i);
    p.color = COLORS[i]; p.gone = !!(q.flags & 2);
    p.cx = 0; p.cy = 0; p.corrX = 0; p.corrY = 0;
    W.players.push(p);
  });
  W.build = buildInfo(W.players[me]);
  return W;
}

export class Client {
  // opts: { ep, version, token, chassis, now: () => ms, emitEvents (replay feedback on the bus), onChange }
  constructor(opts) {
    this.ep = opts.ep;
    this.version = opts.version || VERSION;
    this.token = opts.token || '';
    this.chassis = opts.chassis || 'scout';
    this.now = opts.now || (() => Date.now());
    this.emitEvents = !!opts.emitEvents;
    this.onChange = opts.onChange || (() => {});
    this.state = 'connecting';       // connecting | lobby | play | rejected | ended
    this.reason = '';
    this.lobby = null;
    this.W = null; this.me = -1;
    this.snaps = [];                 // newest last: decoded snapshots with arrival time
    this.strings = new Strings();
    this.seq = 0; this.history = [];  // inputs not yet acknowledged: { seq, it, dt }
    this.dashN = 0; this.odN = 0;
    this.ping = new PingTracker();
    this.heard = this.now();
    this.offer = null; this.offerUntil = 0;
    this.maps = { e: new Map(), b: new Map(), eb: new Map(), k: new Map(), a: new Map() };
    this.serverDt = 0;               // host time minus local time (ms), smoothed
    this.stats = { snaps: 0, maxErr: 0, errSum: 0, errN: 0 };
    this.ep.onmessage = (bytes) => this.onMessage(bytes);
    this.ep.onclose = (reason) => { if (this.state !== 'rejected' && this.state !== 'ended') { this.state = 'ended'; this.reason = reason === 'host left' || reason === 'bye' ? 'The host left. The run has ended.' : 'The connection to the host was lost.'; } this.onChange(); };
    this.ep.send(encHello({ version: this.version, token: this.token, chassis: this.chassis }), true);
  }
  onMessage(bytes) {
    const m = decode(bytes);
    if (!m) return;
    this.heard = this.now();
    switch (m.type) {
      case T.PING: this.ep.send(encPong(m.t), false); break;
      case T.PONG: this.ping.pong(this.now(), m.t); break;
      case T.REJECT: this.state = 'rejected'; this.reason = rejectText(m.reason, m.detail); this.onChange(); break;
      case T.BYE: this.state = 'ended'; this.reason = 'The host left. The run has ended.'; this.onChange(); break;
      case T.LOBBY: this.lobby = m; if (this.state === 'connecting') this.state = 'lobby'; this.onChange(); break;
      case T.WELCOME: case T.START: this.begin(m); break;
      case T.DEFS: for (const [i, s] of m.defs) this.strings.define(i, s); break;
      case T.SNAP: this.snapshot(m); break;
      case T.EVENTS: if (this.W) this.replay(m.list); break;
      case T.BUILD: this.build(m); break;
      case T.MUTOFFER: if (m.index === this.me) { this.offer = m.ids; this.offerUntil = m.until; this.onChange(); } break;
      case T.BANNER: if (this.W) this.W.banner = { text: m.text, sub: m.sub, t: 0, dur: 2.4 }; break;
      default: break;
    }
  }
  begin(m) {
    this.me = m.index;
    this.strings = new Strings();
    m.strings.forEach((s, i) => this.strings.define(i, s));
    this.W = makeWorld(m, m.index);
    this.snaps.length = 0; this.history.length = 0; this.seq = 0; this.offer = null;
    for (const k in this.maps) this.maps[k].clear();
    this.state = 'play';
    this.running = m.running;
    this.onChange();
  }
  build(m) {
    if (!this.W) return;
    let p = this.W.players[m.index];
    if (!p || p.chassis.id !== m.chassis) {          // a player joined (or took over a left player's slot)
      p = newPlayer(chassisById(m.chassis), m.index);
      p.color = COLORS[m.index]; p.cx = 0; p.cy = 0; p.corrX = 0; p.corrY = 0;
      this.W.players[m.index] = p;
      for (let i = 0; i < this.W.players.length; i++) if (!this.W.players[i]) { const q = newPlayer(chassisById('scout'), i); q.gone = true; q.out = true; q.color = COLORS[i]; this.W.players[i] = q; }
    }
    for (const k in p.up) p.up[k] = m.up[k] || 0;
    for (const k in p.mut) p.mut[k] = 0;
    for (const id of m.mut) p.mut[id] = 1;
    recalc(p);
    if (m.index === this.me) { this.W.build = buildInfo(p); if (this.offer && m.mut.some(id => this.offer.indexOf(id) >= 0)) this.offer = null; }
    this.onChange();
  }

  /* ---------- sending ---------- */
  // it: { mx, my, mag, aim, fire, dash, od } from the local devices, after the local deadzone.
  sendInput(it, dt) {
    if (this.state !== 'play') return;
    if (it.dash) this.dashN = (this.dashN + 1) & 255;
    if (it.od) this.odN = (this.odN + 1) & 255;
    this.seq++;
    const msg = { seq: this.seq, mx: it.mx, my: it.my, mag: it.mag, aim: it.aim, fire: it.fire, aiming: false, dashN: this.dashN, odN: this.odN };
    this.ep.send(encInput(msg), false);
    this.history.push({ seq: this.seq, it, dt });
    if (this.history.length > 240) this.history.shift();
    const p = this.W && this.W.players[this.me];
    if (p && this.snaps.length && !p.down && !p.out) predict(p, it, dt, true);
  }
  buy(id) { this.ep.send(encAction(ACT.BUY, id), true); }
  takeMutation(k) { this.ep.send(encAction(ACT.MUT, k), true); }
  leave() { if (this.ep.open) { this.ep.send(encBye('left'), true); this.ep.close('left'); } this.state = 'ended'; this.reason = 'You left the run.'; }

  /* ---------- snapshots ---------- */
  snapshot(s) {
    if (!this.W) return;
    const last = this.snaps[this.snaps.length - 1];
    if (last && s.tick <= last.tick) return;              // late or duplicate: dropped
    s.at = this.now();
    this.snaps.push(s);
    if (this.snaps.length > SNAP_KEEP) this.snaps.shift();
    this.stats.snaps++;
    const off = s.time * 1000 - s.at;
    this.serverDt = this.snaps.length === 1 ? off : this.serverDt * 0.9 + off * 0.1;
    this.reconcile(s);
  }
  // The host applied our inputs up to s.ack: start from its position then and replay what came after.
  reconcile(s) {
    const p = this.W.players[this.me], a = s.players[this.me];
    if (!p || !a) return;
    const ox = p.cx, oy = p.cy, had = this.stats.snaps > 1;
    p.cx = a.x; p.cy = a.y; p.vx = a.vx; p.vy = a.vy; p.dashT = a.dashT; p.dashX = a.dashX; p.dashY = a.dashY;
    p.dynS = a.dynS; p.tetherK = a.tetherK; p.charges = a.charges;
    while (this.history.length && this.history[0].seq <= s.ack) this.history.shift();
    if (!a.down && !a.out) for (const h of this.history) predict(p, h.it, h.dt, false);
    if (had) {
      const ex = ox - p.cx, ey = oy - p.cy, err = Math.hypot(ex, ey);
      this.stats.maxErr = Math.max(this.stats.maxErr, err); this.stats.errSum += err; this.stats.errN++;
      if (err < 150) { p.corrX += ex; p.corrY += ey; } else { p.corrX = 0; p.corrY = 0; }   // big jumps (knockback, revive) snap
    }
  }

  /* ---------- per frame: interpolate into the world ---------- */
  update(dt) {
    const W = this.W;
    if (!W || this.state !== 'play') return;
    const now = this.now();
    if (now - this.heard > TIMEOUT_MS && this.ep.open) { this.ep.close('timeout'); return; }
    if (this.ping.due(now)) { this.ping.sent(now); this.ep.send(encPing(now), false); }
    if (!this.snaps.length) return;
    const rt = now + this.serverDt - INTERP_MS;           // host time (ms) to draw
    let a = this.snaps[0], b = this.snaps[0];
    for (let i = this.snaps.length - 1; i >= 0; i--) { if (this.snaps[i].time * 1000 <= rt) { a = this.snaps[i]; b = this.snaps[Math.min(i + 1, this.snaps.length - 1)]; break; } }
    const span = b.time - a.time, f = span > 0 ? Math.max(0, Math.min(1, (rt / 1000 - a.time) / span)) : 1;
    this.apply(a, b, f, dt);
  }
  apply(a, b, f, dt) {
    const W = this.W, L = this.snaps[this.snaps.length - 1];
    W.time = lerp(a.time, b.time, f);
    W.wave = L.wave; W.sector = L.sector; W.waveState = L.waveState; W.waveTotal = L.waveTotal; W.remaining = L.remaining;
    W.queue.length = 0; if (L.remaining > W.enemies.length) W.queue.push({ n: L.remaining - b.enemies.length });
    W.score = L.score; W.kills = L.kills;
    W.team.xp = L.teamXp; W.team.level = L.teamLevel; W.team.xpNext = L.teamXpNext;
    W.dead = L.dead; W.deadT = L.deadT; W.bossGuardian = L.bossGuardian; W.bossMax = L.bossMax; W.bossPhase = L.bossPhase;
    W.bossTitle = this.strings.get(L.bossTitle); W.warpT = L.warpT; W.warp = L.warpT > 0 ? 0.35 : 1; W.coop = coopScale(L.coopN, W.players.length);
    if (W.modId !== L.modId) { W.modId = L.modId; W.mod = modRecord(L.modId || null); }
    if (W.banner) { W.banner.t += dt; if (W.banner.t > W.banner.dur) W.banner = null; }
    // players: the others interpolated, ours predicted (plus a decaying correction); state from the latest
    for (let i = 0; i < W.players.length && i < L.players.length; i++) {
      const p = W.players[i], s = L.players[i], pa = a.players[i] || s, pb = b.players[i] || s;
      p.hp = s.hp; p.shield = s.shield; p.od = s.od; p.odT = s.odT; p.odKind = s.odKind; p.invuln = s.invuln; p.hurtFlash = s.hurtFlash;
      p.points = s.points; p.pendingMut = s.pendingMut; p.down = s.down; p.out = s.out; p.ghost = s.ghost; p.gone = s.gone; p.joining = s.joining;
      p.phoenixReady = s.phoenixReady; p.firing = s.firing; p.slipOn = s.slipOn; p.adrenOn = s.adrenOn; p.downT = s.downT; p.revT = s.revT;
      p.blood = s.blood; p.recoil = s.recoil; p.ghostT = s.ghostT; p.orbitA = s.orbitA; p.spin = s.spin; p.novaCd = s.novaCd; p.sqK = s.sqK; p.sqA = s.sqA; p.dashCd = s.dashCd;
      p.xp = L.teamXp; p.level = L.teamLevel; p.xpNext = L.teamXpNext;
      if (i === this.me && !s.down && !s.out) {
        const k = Math.exp(-dt * 12);
        p.corrX *= k; p.corrY *= k;
        p.x = p.cx + p.corrX; p.y = p.cy + p.corrY;
        p.aim = this.localAim !== undefined ? this.localAim : s.aim;
      } else {
        p.x = lerp(pa.x, pb.x, f); p.y = lerp(pa.y, pb.y, f); p.vx = pb.vx; p.vy = pb.vy; p.aim = lerpAng(pa.aim, pb.aim, f);
        p.dashT = pb.dashT; p.charges = s.charges;
        if (i === this.me) { p.cx = s.x; p.cy = s.y; p.corrX = 0; p.corrY = 0; }
      }
      p.px = p.x; p.py = p.y;
    }
    // entities, matched by id between the two snapshots
    W.enemies = this.lerpSet(this.maps.e, a.enemies, b.enemies, f, 'id', (o, s) => {
      Object.assign(o, s);
      o.st = this.strings.get(s.st) || 'move';
      const d = ENEMY[s.type];
      if (d) { o.fill = d.fill; o.line = d.line; }
      o.dead = false;
    }, blankEnemy);
    W.bosses = W.enemies.filter(e => e.boss);
    W.pickups = this.lerpSet(this.maps.k, a.pickups, b.pickups, f, 'nid', (o, s) => { Object.assign(o, s); o.life = 99; o.dead = false; }, () => ({}));
    W.bullets = this.lerpSet(this.maps.b, a.bullets, b.bullets, f, 'nid', (o, s) => { Object.assign(o, s); o.col = this.strings.get(s.col) || '#7fe9ff'; o.life = 1; o.dead = false; o.hit = []; }, () => ({}));
    W.ebullets = this.lerpSet(this.maps.eb, a.ebullets, b.ebullets, f, 'nid', (o, s) => { Object.assign(o, s); o.life = 1; o.dead = false; }, () => ({}));
    W.allies = this.lerpSet(this.maps.a, a.allies, b.allies, f, 'nid', (o, s) => { Object.assign(o, s); o.dead = false; }, () => ({}));
    W.hazards = L.hazards.map(h => Object.assign({ dead: false }, h));
    W.ehazards = L.ehazards.map(h => Object.assign({ dead: false, hit: false, hitM: 0 }, h));
    W.shards.length = 0;
  }
  // Rebuild one kind of entity: each one in the newer snapshot, placed between its two positions; objects are
  // reused by id so the renderer's per-object state survives.
  lerpSet(map, A, B, f, key, fill, make) {
    const prev = new Map();
    for (const s of A) prev.set(s[key], s);
    const out = [], seen = new Set();
    for (const s of B) {
      const id = s[key];
      let o = map.get(id);
      if (!o) { o = make(); map.set(id, o); }
      fill(o, s);
      const q = prev.get(id);
      if (q && Math.abs(q.x - s.x) < 400 && Math.abs(q.y - s.y) < 400) { o.x = lerp(q.x, s.x, f); o.y = lerp(q.y, s.y, f); }
      o.px = o.x; o.py = o.y;
      out.push(o); seen.add(id);
    }
    for (const id of map.keys()) if (!seen.has(id)) map.delete(id);
    return out;
  }

  /* ---------- feedback ---------- */
  replay(list) {
    if (!this.emitEvents) return;
    const W = this.W;
    const enemy = id => this.maps.e.get(id) || null;
    for (const e of list) {
      switch (e.k) {
        case EV.SFX: emit('sfx', this.strings.get(e.name), e.size, e.x); break;
        case EV.HIT: { const o = enemy(e.id); if (o) emit('enemyHit', o, e.dmg, e.crit, e.shielded); break; }
        case EV.KILL: { const d = ENEMY[e.type] || {}; emit('enemyKilled', { x: e.x, y: e.y, r: e.r, fill: d.fill || '#fff', line: d.line || '#fff', elite: e.elite, boss: e.boss }); break; }
        case EV.HURT: W.lastHurt = W.players[e.p]; emit('playerHurt', e.taken, e.dmg, e.absorbed, e.sx, e.sy); break;
        case EV.DIED: emit('playerDied'); break;
        case EV.LEVEL: emit('levelUp'); break;
        case EV.GUARD: emit('guardianDown', { x: e.x, y: e.y }); break;
        case EV.MINI: emit('miniBossDown', { x: e.x, y: e.y }); break;
        case EV.PHASE: emit('bossPhase'); break;
        case EV.SHIELD: { const o = enemy(e.id); if (o) emit('enemyShieldBreak', o); break; }
        case EV.EVOLVE: emit('evolve', e.node, W.players[e.p]); break;
        case EV.ODREADY: emit('odReady', W.players[e.p]); break;
        case EV.OD: emit('overdrive', '', W.players[e.p]); break;
        case EV.DASH: if (W.players[e.p]) emit('dash', W.players[e.p]); break;
        case EV.CLEAR: emit('waveCleared'); break;
        case EV.PHOENIX: if (W.players[e.p]) emit('phoenix', W.players[e.p]); break;
        default: break;
      }
    }
  }
  get rtt() { return this.ping.rtt; }
  get quality() { return this.ping.quality; }
  predictionError() { return this.stats.errN ? { mean: this.stats.errSum / this.stats.errN, max: this.stats.maxErr } : { mean: 0, max: 0 }; }
}

// The client's own tank between snapshots: the movement half of sim/player.js updatePlayer (no firing, effects
// or collisions; the host decides those). `fresh`: a newly pressed dash starts here too.
export function predict(p, it, dt, fresh) {
  const s = p.s;
  if (it.dash && p.charges > 0 && p.dashT <= 0) {
    let ix = it.mx, iy = it.my, l = Math.hypot(ix, iy);
    if (l < 0.2) { ix = Math.cos(it.aim); iy = Math.sin(it.aim); l = 1; }
    p.dashX = ix / l; p.dashY = iy / l; p.dashT = s.dashTime;
    if (fresh) p.charges--;
  }
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.vx = p.dashX * 760; p.vy = p.dashY * 760;
  } else {
    const top = s.speed * (p.dynS || 1) * (p.tetherK || 1), t = Math.min(1, s.accel * dt);
    let ix = it.mx * it.mag, iy = it.my * it.mag;
    const il = Math.hypot(it.mx, it.my);
    if (il > 0) { ix = it.mx / il * it.mag; iy = it.my / il * it.mag; }
    p.vx += (ix * top - p.vx) * t;
    p.vy += (iy * top - p.vy) * t;
  }
  p.cx += p.vx * dt; p.cy += p.vy * dt;
  const d = Math.hypot(p.cx, p.cy), lim = ARENA_R - p.r;
  if (d > lim) { p.cx *= lim / d; p.cy *= lim / d; }
}
