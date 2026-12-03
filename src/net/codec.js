// Binary messages for online co-op. Every message is [type u8][protocol u8][body]. Writers grow as needed;
// readers check every read against the buffer and the limits below, so a truncated, oversized or malformed
// message decodes to null and never throws past decode().
//
// Ids that both sides already know (enemy types, nodes, mutations, chassis, affixes, overdrives, modifiers)
// travel as indices into tables built from the registries: the version handshake guarantees both sides run the
// same build. Free-form strings (enemy states, colours, banner text) go through a per-session string table that
// the host extends with DEFS messages on the reliable channel.
import { ENEMY } from '../sim/enemies/registry.js';
import { AFFIX_IDS } from '../sim/affixes.js';
import { NODE } from '../data/paths.js';
import { ALL_MUTS } from '../data/mutations.js';
import { CHASSIS } from '../data/chassis.js';
import { MODIFIERS } from '../data/modifiers.js';
import { OVERDRIVES } from '../sim/overdrive.js';
import { DIFF_FIELDS } from '../data/difficulty.js';

export const PROTOCOL = 1;
export const T = { HELLO: 1, WELCOME: 2, REJECT: 3, INPUT: 4, SNAP: 5, EVENTS: 6, ACTION: 7, PING: 8, PONG: 9, BUILD: 10, MUTOFFER: 11, BANNER: 12, DEFS: 13, BYE: 14, START: 15, LOBBY: 16 };
export const LIMITS = { str: 200, players: 4, enemies: 400, pickups: 600, bullets: 700, ebullets: 400, allies: 64, hazards: 220, ehazards: 120, events: 400, defs: 255, ups: 255, muts: 64, offer: 3, bytes: 262144 };
export const REJECT = { VERSION: 1, FULL: 2, PROTOCOL: 3, CLOSED: 4 };

/* ---------- tables ---------- */
let TB = null;
export function tables() {
  if (TB) return TB;
  const idx = arr => { const m = {}; arr.forEach((v, i) => { m[v] = i; }); return m; };
  const enemies = Object.keys(ENEMY), nodes = Object.keys(NODE), muts = ALL_MUTS.map(m => m.id), chassis = CHASSIS.map(c => c.id);
  const ods = Object.keys(OVERDRIVES), mods = MODIFIERS.map(m => m.id), waveStates = ['inter', 'spawn', 'modwait'];
  const hz = ['mine', 'pool', 'fire', 'wake', 'shell', 'lure'], ehz = ['blast', 'wave', 'lob'], pk = ['xp', 'heal', 'prism'];
  const bk = ['main', 'seek', 'ally', 'shard'], ak = ['drone', 'turret'];
  TB = { enemies, nodes, muts, chassis, ods, mods, waveStates, hz, ehz, pk, bk, ak, affixes: AFFIX_IDS,
    enemyI: idx(enemies), nodeI: idx(nodes), mutI: idx(muts), chassisI: idx(chassis), odI: idx(ods), modI: idx(mods), waveI: idx(waveStates),
    hzI: idx(hz), ehzI: idx(ehz), pkI: idx(pk), bkI: idx(bk), akI: idx(ak), affI: idx(AFFIX_IDS) };
  return TB;
}

/* ---------- writer / reader ---------- */
const te = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, td = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
export class Writer {
  constructor(n) { this.buf = new ArrayBuffer(n || 1024); this.dv = new DataView(this.buf); this.o = 0; }
  need(n) {
    if (this.o + n <= this.buf.byteLength) return;
    let size = this.buf.byteLength * 2;
    while (size < this.o + n) size *= 2;
    const nb = new ArrayBuffer(size); new Uint8Array(nb).set(new Uint8Array(this.buf, 0, this.o));
    this.buf = nb; this.dv = new DataView(nb);
  }
  u8(v) { this.need(1); this.dv.setUint8(this.o, v & 255); this.o += 1; return this; }
  i8(v) { this.need(1); this.dv.setInt8(this.o, clampI(Math.round(v), -128, 127)); this.o += 1; return this; }
  u16(v) { this.need(2); this.dv.setUint16(this.o, clampI(Math.round(v), 0, 65535)); this.o += 2; return this; }
  i16(v) { this.need(2); this.dv.setInt16(this.o, clampI(Math.round(v), -32768, 32767)); this.o += 2; return this; }
  u32(v) { this.need(4); this.dv.setUint32(this.o, v >>> 0); this.o += 4; return this; }
  f32(v) { this.need(4); this.dv.setFloat32(this.o, Number.isFinite(v) ? v : 0); this.o += 4; return this; }
  f64(v) { this.need(8); this.dv.setFloat64(this.o, Number.isFinite(v) ? v : 0); this.o += 8; return this; }
  str(s) {
    let b = te.encode(String(s || '').slice(0, LIMITS.str));
    if (b.length > 255) b = b.subarray(0, 255);
    this.u8(b.length); this.need(b.length); new Uint8Array(this.buf, this.o, b.length).set(b); this.o += b.length; return this;
  }
  bytes() { return new Uint8Array(this.buf, 0, this.o).slice(); }
}
function clampI(v, a, b) { return v < a ? a : v > b ? b : (v | 0) === v ? v : Math.trunc(v); }
export class CodecError extends Error {}
export class Reader {
  constructor(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.dv = new DataView(u.buffer, u.byteOffset, u.byteLength); this.o = 0; this.n = u.byteLength; this.u = u;
  }
  need(k) { if (this.o + k > this.n) throw new CodecError('truncated'); }
  u8() { this.need(1); return this.dv.getUint8(this.o++); }
  i8() { this.need(1); return this.dv.getInt8(this.o++); }
  u16() { this.need(2); const v = this.dv.getUint16(this.o); this.o += 2; return v; }
  i16() { this.need(2); const v = this.dv.getInt16(this.o); this.o += 2; return v; }
  u32() { this.need(4); const v = this.dv.getUint32(this.o); this.o += 4; return v; }
  f32() { this.need(4); const v = this.dv.getFloat32(this.o); this.o += 4; if (!Number.isFinite(v)) throw new CodecError('not finite'); return v; }
  f64() { this.need(8); const v = this.dv.getFloat64(this.o); this.o += 8; if (!Number.isFinite(v)) throw new CodecError('not finite'); return v; }
  str() { const k = this.u8(); this.need(k); const s = td.decode(this.u.subarray(this.o, this.o + k)); this.o += k; return s; }
  count(max) { const k = this.u16(); if (k > max) throw new CodecError('too many'); return k; }
  index(table) { const i = this.u8(); if (i >= table.length) throw new CodecError('bad index'); return table[i]; }
  end() { if (this.o !== this.n) throw new CodecError('trailing bytes'); }
}

// Positions: ±4096 world px at 1/8 px. Angles: 0..2π in 65536 steps.
const P = 8, A = 65536 / (Math.PI * 2);
const wpos = (w, v) => w.i16(v * P), rpos = r => r.i16() / P;
const wang = (w, a) => w.u16(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * A), rang = r => r.u16() / A;
const frac = (v, max) => Math.max(0, Math.min(1, max > 0 ? v / max : 0));

/* ---------- the session string table ---------- */
export class Strings {
  constructor() { this.ids = new Map(); this.list = []; this.fresh = []; }
  id(s) {
    s = String(s === undefined || s === null ? '' : s);
    let i = this.ids.get(s);
    if (i === undefined) {
      if (this.list.length >= 65535) return 0;
      i = this.list.length; this.ids.set(s, i); this.list.push(s); this.fresh.push(i);
    }
    return i;
  }
  get(i) { return this.list[i] !== undefined ? this.list[i] : ''; }
  define(i, s) { if (i < 65535) { this.list[i] = s; this.ids.set(s, i); } }
}

/* ---------- small messages ---------- */
function head(type, n) { return new Writer(n || 64).u8(type).u8(PROTOCOL); }
export function encHello(m) { return head(T.HELLO).str(m.version).str(m.token).str(m.chassis).str(m.name || '').bytes(); }
export function encReject(reason, detail) { return head(T.REJECT).u8(reason).str(detail || '').bytes(); }
export function encPing(t) { return head(T.PING).f64(t).bytes(); }
export function encPong(t) { return head(T.PONG).f64(t).bytes(); }
export function encBye(reason) { return head(T.BYE).str(reason || '').bytes(); }
export function encBanner(text, sub) { return head(T.BANNER).str(text).str(sub).bytes(); }
// ACTION: kind 1 buy a node, 2 take mutation k, 3 pick sector modifier, 4 start (host lobby → clients via START)
export const ACT = { BUY: 1, MUT: 2, MOD: 3 };
export function encAction(kind, arg) {
  const w = head(T.ACTION).u8(kind), tb = tables();
  if (kind === ACT.BUY) w.u8(tb.nodeI[arg]); else w.u8(arg | 0);
  return w.bytes();
}
export function encDefs(strings, ids) {
  const w = head(T.DEFS, 256).u16(ids.length);
  for (const i of ids) w.u16(i).str(strings.get(i));
  return w.bytes();
}
// The lobby before a run: the roster and the difficulty, so joiners see what they're in for.
export function encLobby(m) {
  const w = head(T.LOBBY).str(m.diffName).f32(m.diffScore).u8(m.players.length);
  for (const p of m.players) w.u8(tables().chassisI[p.chassis] || 0).u8(p.flags || 0);
  return w.bytes();
}
// WELCOME / START carry what a client needs to build its world: its index, the seed, the difficulty record,
// the roster, the run state and the string table so far.
function wDiff(w, d) {
  w.str(d.id).str(d.name).f32(d.score);
  for (const f of DIFF_FIELDS) w.f32(d[f.key]);
}
function rDiff(r) {
  const d = { id: r.str(), name: r.str(), score: r.f32() };
  for (const f of DIFF_FIELDS) d[f.key] = r.f32();
  return d;
}
export function encWelcome(m, type) {
  const tb = tables(), w = head(type || T.WELCOME, 512).u8(m.index).u32(m.seed).u8(m.running ? 1 : 0).str(m.version);
  wDiff(w, m.diff);
  w.u8(m.players.length);
  for (const p of m.players) w.u8(tb.chassisI[p.chassis] || 0).u8(p.flags || 0);
  w.u16(m.strings.length);
  for (let i = 0; i < m.strings.length; i++) w.str(m.strings[i]);
  return w.bytes();
}
// BUILD: a player's chassis, upgrade levels and mutations (sent whenever they change, to late joiners, and to
// everyone when a player joins, which is how clients learn of a new player).
export function encBuild(i, p) {
  const tb = tables(), w = head(T.BUILD, 256).u8(i).u8(tb.chassisI[p.chassis.id] || 0);
  const ups = []; for (const k of tb.nodes) if (p.up[k]) ups.push([tb.nodeI[k], p.up[k]]);
  w.u8(ups.length); for (const [k, v] of ups) w.u8(k).u8(v);
  const ms = tb.muts.filter(m => p.mut[m]);
  w.u8(ms.length); for (const m of ms) w.u8(tb.mutI[m]);
  return w.bytes();
}
export function encMutOffer(i, ids, until) {
  const tb = tables(), w = head(T.MUTOFFER).u8(i).f32(until).u8(ids.length);
  for (const id of ids) w.u8(tb.mutI[id]);
  return w.bytes();
}
// INPUT: seq, the move vector, the aim angle and flags (bit0 fire, bit1 aim held), and dash / Overdrive press
// counters (a press survives a lost packet: the next input still carries the higher count).
export function encInput(m) {
  const w = head(T.INPUT).u32(m.seq).i8(m.mx * 127).i8(m.my * 127).u8(Math.max(0, Math.min(1, m.mag)) * 255);
  wang(w, m.aim || 0);
  return w.u8((m.fire ? 1 : 0) | (m.aiming ? 2 : 0)).u8(m.dashN & 255).u8(m.odN & 255).bytes();
}
// EVENTS: feedback the client replays through its own effects and audio layers.
export const EV = { SFX: 1, HIT: 2, KILL: 3, HURT: 4, DIED: 5, LEVEL: 6, GUARD: 7, MINI: 8, PHASE: 9, SHIELD: 10, EVOLVE: 11, ODREADY: 12, OD: 13, DASH: 14, CLEAR: 15, PHOENIX: 16, DOWN: 17, REVIVE: 18, JOIN: 19, LEFT: 20 };
export function encEvents(list, strings) {
  const tb = tables(), w = head(T.EVENTS, 512).u16(Math.min(list.length, LIMITS.events));
  for (let k = 0; k < list.length && k < LIMITS.events; k++) {
    const e = list[k];
    w.u8(e.k);
    switch (e.k) {
      case EV.SFX: w.u16(strings.id(e.name)).f32(e.size || 0); wpos(w, e.x === undefined ? 1e9 : e.x); break;
      case EV.HIT: w.u16(e.id & 0xffff).f32(e.dmg).u8((e.crit ? 1 : 0) | (e.shielded ? 2 : 0)); break;
      case EV.KILL: w.u16(e.id & 0xffff).u8(tb.enemyI[e.type] || 0); wpos(w, e.x); wpos(w, e.y); w.u16(e.r * 10).u8((e.elite ? 1 : 0) | (e.boss ? 2 : 0)); break;
      case EV.HURT: w.u8(e.p).f32(e.taken).f32(e.dmg).f32(e.absorbed); wpos(w, e.sx === undefined ? 1e9 : e.sx); wpos(w, e.sy === undefined ? 1e9 : e.sy); break;
      case EV.GUARD: case EV.MINI: wpos(w, e.x); wpos(w, e.y); break;
      case EV.SHIELD: w.u16(e.id & 0xffff); break;
      case EV.EVOLVE: w.u8(e.p).u8(tb.nodeI[e.node] || 0); break;
      case EV.ODREADY: case EV.OD: case EV.DASH: case EV.PHOENIX: case EV.DOWN: case EV.REVIVE: case EV.JOIN: case EV.LEFT: w.u8(e.p); break;
      default: break;     // DIED, LEVEL, PHASE, CLEAR: no body
    }
  }
  return w.bytes();
}

/* ---------- the snapshot ---------- */
// Everything a client draws: the run state, the players (whole), and every enemy, pickup, shot, enemy shot,
// ally and hazard (quantised), each with a network id so the client can interpolate between snapshots.
export function encSnap(G, ack, strings, extra) {
  const tb = tables(), w = head(T.SNAP, 8192);
  let remaining = G.enemies.length;
  for (let i = 0; i < G.queue.length; i++) remaining += G.queue[i].n;
  w.u32(extra.tick).f32(G.time).u32(ack).f32(extra.ping || 0);
  w.u16(G.wave).u8(G.sector).u8(tb.waveI[G.waveState] || 0).u16(G.waveTotal).u16(remaining).u32(G.score).u32(G.kills);
  w.f32(G.team.xp).u16(G.team.level).f32(G.team.xpNext);
  w.u8((G.dead ? 1 : 0) | (G.bossGuardian ? 2 : 0) | (G.waveState === 'modwait' ? 4 : 0)).f32(G.bossMax).u8(G.bossPhase).u16(strings.id(G.bossTitle));
  w.f32(G.warpT).f32(G.deadT).f32(G.coop.n).u8(G.modId ? (tb.modI[G.modId] + 1) : 0);
  // players
  w.u8(G.players.length);
  for (const p of G.players) {
    w.f32(p.x).f32(p.y).i16(p.vx * 4).i16(p.vy * 4); wang(w, p.aim);
    w.f32(p.hp).f32(p.shield).u8(Math.min(100, Math.max(0, p.od))).u16(p.odT * 100).u8(p.odKind ? tb.odI[p.odKind] + 1 : 0);
    w.u8(p.charges).u16(Math.max(0, p.dashT) * 1000).f32(p.dashCd).u8(Math.min(255, p.invuln * 50)).u8(Math.min(255, p.hurtFlash * 400));
    w.u8(Math.min(255, p.points)).u8(Math.min(255, p.pendingMut));
    w.u16((p.down ? 1 : 0) | (p.out ? 2 : 0) | (p.ghost ? 4 : 0) | (p.gone ? 8 : 0) | (p.phoenixReady ? 16 : 0) | (p.firing ? 32 : 0) | (p.slipOn ? 64 : 0) | (p.adrenOn ? 128 : 0) | (p.joining ? 256 : 0));
    w.u16(p.downT * 100).u8(Math.min(255, p.revT * 100)).u8(Math.min(255, p.blood)).u8(Math.min(255, p.recoil * 255)).u8(Math.min(255, Math.ceil(p.ghostT || 0)));
    w.f32(p.orbitA).u8(Math.min(255, (p.spin || 0) * 255)).f32(p.novaCd).u8(Math.min(255, p.sqK * 255)); wang(w, p.sqA || 0);
    w.f32(p.dashX).f32(p.dashY).f32(p.tetherK).f32(p.dynS);
  }
  // enemies
  w.u16(Math.min(G.enemies.length, LIMITS.enemies));
  for (let k = 0; k < G.enemies.length && k < LIMITS.enemies; k++) {
    const e = G.enemies[k];
    let aff = 0;
    if (e.affixes) for (const a of e.affixes) aff |= 1 << tb.affI[a];
    w.u16(e.id & 0xffff).u8(tb.enemyI[e.type] || 0);
    w.u16((e.elite ? 1 : 0) | (e.boss ? 2 : 0) | (e.guardian ? 4 : 0) | (e.head ? 8 : 0) | (e.child ? 16 : 0) | (e.inside ? 32 : 0) | (e.token ? 64 : 0) | (e.shardA !== undefined ? 128 : 0));
    wpos(w, e.x); wpos(w, e.y); w.i16(e.vx * 4).i16(e.vy * 4).u16(e.r * 10);
    w.f32(e.hp).f32(e.maxHp).u16(strings.id(e.st)).f32(e.stT).f32(e.aux).f32(e.aux2).f32(e.dir).f32(e.t);
    w.u8(Math.min(255, Math.max(0, e.flash) * 2000)).f32(e.shield).f32(e.shieldCap).u8(aff).f32(e.shardA || 0);
    w.i8(e.spin).i8(e.side).u8(e.seq & 255).u8(Math.min(255, e.sqK * 255)); wang(w, e.sqA || 0);
    w.u8(Math.min(255, Math.max(0, e.frozT) * 50)).u8(Math.min(255, Math.max(0, e.slowT) * 50)).u8(Math.min(255, Math.max(0, e.poisT) * 50)).f32(e.bob).f32(e.ring2 || 0);
  }
  // pickups
  w.u16(Math.min(G.pickups.length, LIMITS.pickups));
  for (let k = 0; k < G.pickups.length && k < LIMITS.pickups; k++) {
    const q = G.pickups[k];
    w.u16(q.nid || 0).u8(tb.pkI[q.kind] || 0); wpos(w, q.x); wpos(w, q.y); w.f32(q.val).f32(q.t);
  }
  // shots (the newest first, if there are ever too many)
  const bs = G.bullets, nb = Math.min(bs.length, LIMITS.bullets);
  w.u16(nb);
  for (let k = bs.length - nb; k < bs.length; k++) {
    const b = bs[k];
    w.u16(b.nid || 0).u8(tb.bkI[b.kind] !== undefined ? tb.bkI[b.kind] : 3).u8(b.owner); wpos(w, b.x); wpos(w, b.y);
    w.i16(b.vx).i16(b.vy).u16(b.r * 20).u16(strings.id(b.col)).u8((b.rail ? 1 : 0) | (b.surge ? 2 : 0) | (b.barb ? 4 : 0));
  }
  const es = G.ebullets, ne = Math.min(es.length, LIMITS.ebullets);
  w.u16(ne);
  for (let k = es.length - ne; k < es.length; k++) {
    const b = es[k];
    w.u16(b.nid || 0); wpos(w, b.x); wpos(w, b.y); w.i16(b.vx).i16(b.vy).u16(b.r * 20).u8(b.heavy ? 1 : 0);
  }
  // allies
  w.u16(Math.min(G.allies.length, LIMITS.allies));
  for (let k = 0; k < G.allies.length && k < LIMITS.allies; k++) {
    const a = G.allies[k];
    w.u16(a.nid || 0).u8(tb.akI[a.kind] || 0).u8(a.owner || 0); wpos(w, a.x); wpos(w, a.y); wang(w, a.aim); w.f32(a.life).f32(a.max).u8(a.slot || 0);
  }
  // hazards
  w.u16(Math.min(G.hazards.length, LIMITS.hazards));
  for (let k = 0; k < G.hazards.length && k < LIMITS.hazards; k++) {
    const h = G.hazards[k];
    w.u16(h.nid || 0).u8(tb.hzI[h.kind] || 0).u8(h.owner || 0); wpos(w, h.x); wpos(w, h.y); wpos(w, h.x2 || 0); wpos(w, h.y2 || 0);
    w.f32(h.r).f32(h.life).f32(h.max).f32(h.hp || 0).f32(h.maxHp || 0).f32(h.t || 0).f32(h.delay || 0);
  }
  w.u16(Math.min(G.ehazards.length, LIMITS.ehazards));
  for (let k = 0; k < G.ehazards.length && k < LIMITS.ehazards; k++) {
    const h = G.ehazards[k];
    w.u16(h.nid || 0).u8(tb.ehzI[h.kind] || 0); wpos(w, h.x); wpos(w, h.y); wpos(w, h.sx || 0); wpos(w, h.sy || 0);
    w.f32(h.r || 0).f32(h.t).f32(h.flight || 0).f32(h.delay || 0).f32(h.rad || 0).f32(h.w || 0).f32(h.speed || 0).f32(h.maxR || 0);
  }
  return w.bytes();
}

function rSnap(r) {
  const tb = tables();
  const s = { tick: r.u32(), time: r.f32(), ack: r.u32(), ping: r.f32() };
  s.wave = r.u16(); s.sector = r.u8(); s.waveState = r.index(tb.waveStates); s.waveTotal = r.u16(); s.remaining = r.u16(); s.score = r.u32(); s.kills = r.u32();
  s.teamXp = r.f32(); s.teamLevel = r.u16(); s.teamXpNext = r.f32();
  const gf = r.u8(); s.dead = !!(gf & 1); s.bossGuardian = !!(gf & 2); s.modwait = !!(gf & 4);
  s.bossMax = r.f32(); s.bossPhase = r.u8(); s.bossTitle = r.u16();
  s.warpT = r.f32(); s.deadT = r.f32(); s.coopN = r.f32();
  const mi = r.u8(); if (mi > tb.mods.length) throw new CodecError('bad modifier'); s.modId = mi ? tb.mods[mi - 1] : '';
  const np = r.u8(); if (np > LIMITS.players) throw new CodecError('too many players');
  s.players = [];
  for (let k = 0; k < np; k++) {
    const p = { x: r.f32(), y: r.f32(), vx: r.i16() / 4, vy: r.i16() / 4, aim: rang(r), hp: r.f32(), shield: r.f32(), od: r.u8(), odT: r.u16() / 100 };
    const ok = r.u8(); if (ok > tb.ods.length) throw new CodecError('bad overdrive'); p.odKind = ok ? tb.ods[ok - 1] : '';
    p.charges = r.u8(); p.dashT = r.u16() / 1000; p.dashCd = r.f32(); p.invuln = r.u8() / 50; p.hurtFlash = r.u8() / 400;
    p.points = r.u8(); p.pendingMut = r.u8();
    const f = r.u16();
    p.down = !!(f & 1); p.out = !!(f & 2); p.ghost = !!(f & 4); p.gone = !!(f & 8); p.phoenixReady = !!(f & 16); p.firing = !!(f & 32); p.slipOn = !!(f & 64); p.adrenOn = !!(f & 128); p.joining = !!(f & 256);
    p.downT = r.u16() / 100; p.revT = r.u8() / 100; p.blood = r.u8(); p.recoil = r.u8() / 255; p.ghostT = r.u8();
    p.orbitA = r.f32(); p.spin = r.u8() / 255; p.novaCd = r.f32(); p.sqK = r.u8() / 255; p.sqA = rang(r);
    p.dashX = r.f32(); p.dashY = r.f32(); p.tetherK = r.f32(); p.dynS = r.f32();
    s.players.push(p);
  }
  const ne = r.count(LIMITS.enemies);
  s.enemies = [];
  for (let k = 0; k < ne; k++) {
    const e = { id: r.u16(), type: r.index(tb.enemies) };
    const f = r.u16();
    e.elite = !!(f & 1); e.boss = !!(f & 2); e.guardian = !!(f & 4); e.head = !!(f & 8); e.child = !!(f & 16); e.inside = !!(f & 32); e.token = !!(f & 64);
    e.x = rpos(r); e.y = rpos(r); e.vx = r.i16() / 4; e.vy = r.i16() / 4; e.r = r.u16() / 10;
    e.hp = r.f32(); e.maxHp = r.f32(); e.st = r.u16(); e.stT = r.f32(); e.aux = r.f32(); e.aux2 = r.f32(); e.dir = r.f32(); e.t = r.f32();
    e.flash = r.u8() / 2000; e.shield = r.f32(); e.shieldCap = r.f32();
    const aff = r.u8(); e.affixes = null;
    if (aff) { e.affixes = []; for (let a = 0; a < tb.affixes.length; a++) if (aff & (1 << a)) e.affixes.push(tb.affixes[a]); }
    const sa = r.f32(); e.shardA = f & 128 ? sa : undefined;
    e.spin = r.i8(); e.side = r.i8(); e.seq = r.u8(); e.sqK = r.u8() / 255; e.sqA = rang(r);
    e.frozT = r.u8() / 50; e.slowT = r.u8() / 50; e.poisT = r.u8() / 50; e.bob = r.f32(); e.ring2 = r.f32();
    s.enemies.push(e);
  }
  const nk = r.count(LIMITS.pickups);
  s.pickups = [];
  for (let k = 0; k < nk; k++) s.pickups.push({ nid: r.u16(), kind: r.index(tb.pk), x: rpos(r), y: rpos(r), val: r.f32(), t: r.f32() });
  const nb = r.count(LIMITS.bullets);
  s.bullets = [];
  for (let k = 0; k < nb; k++) {
    const b = { nid: r.u16(), kind: r.index(tb.bk), owner: r.u8(), x: rpos(r), y: rpos(r), vx: r.i16(), vy: r.i16(), r: r.u16() / 20, col: r.u16() };
    const f = r.u8(); b.rail = !!(f & 1); b.surge = !!(f & 2); b.barb = !!(f & 4);
    s.bullets.push(b);
  }
  const ne2 = r.count(LIMITS.ebullets);
  s.ebullets = [];
  for (let k = 0; k < ne2; k++) s.ebullets.push({ nid: r.u16(), x: rpos(r), y: rpos(r), vx: r.i16(), vy: r.i16(), r: r.u16() / 20, heavy: !!r.u8() });
  const na = r.count(LIMITS.allies);
  s.allies = [];
  for (let k = 0; k < na; k++) s.allies.push({ nid: r.u16(), kind: r.index(tb.ak), owner: r.u8(), x: rpos(r), y: rpos(r), aim: rang(r), life: r.f32(), max: r.f32(), slot: r.u8() });
  const nh = r.count(LIMITS.hazards);
  s.hazards = [];
  for (let k = 0; k < nh; k++) {
    s.hazards.push({ nid: r.u16(), kind: r.index(tb.hz), owner: r.u8(), x: rpos(r), y: rpos(r), x2: rpos(r), y2: rpos(r),
      r: r.f32(), life: r.f32(), max: r.f32(), hp: r.f32(), maxHp: r.f32(), t: r.f32(), delay: r.f32() });
  }
  const neh = r.count(LIMITS.ehazards);
  s.ehazards = [];
  for (let k = 0; k < neh; k++) {
    s.ehazards.push({ nid: r.u16(), kind: r.index(tb.ehz), x: rpos(r), y: rpos(r), sx: rpos(r), sy: rpos(r),
      r: r.f32(), t: r.f32(), flight: r.f32(), delay: r.f32(), rad: r.f32(), w: r.f32(), speed: r.f32(), maxR: r.f32() });
  }
  return s;
}

/* ---------- decode ---------- */
// Any message from the other side: { type, ...fields }, or null if it is malformed, too big, from another
// protocol, or of an unknown type.
export function decode(bytes) {
  try {
    if (!bytes || bytes.byteLength === undefined || bytes.byteLength < 2 || bytes.byteLength > LIMITS.bytes) return null;
    const r = new Reader(bytes), tb = tables(), type = r.u8(), proto = r.u8();
    if (proto !== PROTOCOL) return type === T.HELLO ? { type: T.HELLO, badProtocol: true } : null;
    let m;
    switch (type) {
      case T.HELLO: m = { version: r.str(), token: r.str(), chassis: r.str(), name: r.str() }; break;
      case T.REJECT: m = { reason: r.u8(), detail: r.str() }; break;
      case T.PING: case T.PONG: m = { t: r.f64() }; break;
      case T.BYE: m = { reason: r.str() }; break;
      case T.BANNER: m = { text: r.str(), sub: r.str() }; break;
      case T.ACTION: { const kind = r.u8(); m = { kind, arg: kind === ACT.BUY ? r.index(tb.nodes) : r.u8() }; break; }
      case T.DEFS: { const n = r.count(4096); m = { defs: [] }; for (let k = 0; k < n; k++) m.defs.push([r.u16(), r.str()]); break; }
      case T.LOBBY: {
        m = { diffName: r.str(), diffScore: r.f32(), players: [] };
        const n = r.u8(); if (n > LIMITS.players) throw new CodecError('too many players');
        for (let k = 0; k < n; k++) m.players.push({ chassis: r.index(tb.chassis), flags: r.u8() });
        break;
      }
      case T.WELCOME: case T.START: {
        m = { index: r.u8(), seed: r.u32(), running: !!r.u8(), version: r.str(), diff: rDiff(r), players: [] };
        const n = r.u8(); if (n > LIMITS.players || m.index >= LIMITS.players) throw new CodecError('bad roster');
        for (let k = 0; k < n; k++) m.players.push({ chassis: r.index(tb.chassis), flags: r.u8() });
        const ns = r.u16(); m.strings = [];
        for (let k = 0; k < ns; k++) m.strings.push(r.str());
        break;
      }
      case T.BUILD: {
        m = { index: r.u8(), chassis: r.index(tb.chassis), up: {}, mut: [] };
        if (m.index >= LIMITS.players) throw new CodecError('bad player');
        const nu = r.u8(); for (let k = 0; k < nu; k++) { const id = r.index(tb.nodes); m.up[id] = r.u8(); }
        const nm = r.u8(); for (let k = 0; k < nm; k++) m.mut.push(r.index(tb.muts));
        break;
      }
      case T.MUTOFFER: {
        m = { index: r.u8(), until: r.f32(), ids: [] };
        const n = r.u8(); if (n > LIMITS.offer) throw new CodecError('offer too big');
        for (let k = 0; k < n; k++) m.ids.push(r.index(tb.muts));
        break;
      }
      case T.INPUT: {
        m = { seq: r.u32(), mx: r.i8() / 127, my: r.i8() / 127, mag: r.u8() / 255, aim: rang(r) };
        const f = r.u8(); m.fire = !!(f & 1); m.aiming = !!(f & 2); m.dashN = r.u8(); m.odN = r.u8();
        break;
      }
      case T.EVENTS: {
        const n = r.count(LIMITS.events); m = { list: [] };
        for (let k = 0; k < n; k++) {
          const e = { k: r.u8() };
          switch (e.k) {
            case EV.SFX: e.name = r.u16(); e.size = r.f32(); e.x = rpos(r); if (e.x > 4000) e.x = undefined; break;
            case EV.HIT: { e.id = r.u16(); e.dmg = r.f32(); const f = r.u8(); e.crit = !!(f & 1); e.shielded = !!(f & 2); break; }
            case EV.KILL: { e.id = r.u16(); e.type = r.index(tb.enemies); e.x = rpos(r); e.y = rpos(r); e.r = r.u16() / 10; const f = r.u8(); e.elite = !!(f & 1); e.boss = !!(f & 2); break; }
            case EV.HURT: e.p = r.u8(); e.taken = r.f32(); e.dmg = r.f32(); e.absorbed = r.f32(); e.sx = rpos(r); e.sy = rpos(r); if (e.sx > 4000) { e.sx = undefined; e.sy = undefined; } break;
            case EV.GUARD: case EV.MINI: e.x = rpos(r); e.y = rpos(r); break;
            case EV.SHIELD: e.id = r.u16(); break;
            case EV.EVOLVE: e.p = r.u8(); e.node = r.index(tb.nodes); break;
            case EV.ODREADY: case EV.OD: case EV.DASH: case EV.PHOENIX: case EV.DOWN: case EV.REVIVE: case EV.JOIN: case EV.LEFT: e.p = r.u8(); break;
            case EV.DIED: case EV.LEVEL: case EV.PHASE: case EV.CLEAR: break;
            default: throw new CodecError('bad event');
          }
          m.list.push(e);
        }
        break;
      }
      case T.SNAP: m = rSnap(r); break;
      default: return null;
    }
    r.end();
    m.type = type;
    return m;
  } catch (e) {
    if (e instanceof CodecError || e instanceof RangeError) return null;
    throw e;
  }
}
