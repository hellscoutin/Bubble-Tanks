// Online co-op over the in-memory loopback (no browser): the codec (round trips, and malformed or hostile bytes
// never throw), the handshake (version mismatch, a full game), host-authoritative play under 100 ms latency, 20 ms
// jitter and 2% loss (the client's world converges on the host's, its own tank's prediction stays close), input
// ordering, difficulty stacking with party scaling (applied once, on the host, seen as-is by clients), late join at
// a wave break, a dropped player's 30 s ghost (and reconnecting into it), and the host leaving.
import { newGame, step } from '../src/sim/game.js';
import { G } from '../src/sim/state.js';
import { spawnEnemy } from '../src/sim/enemies/update.js';
import { killEnemy, hurtPlayer } from '../src/sim/combat.js';
import { chooseSectorMod, updateWave } from '../src/sim/waves.js';
import { defineEffect } from '../src/sim/hooks.js';
import { isUp, upCount, coopScale, GHOST_T } from '../src/sim/players.js';
import { difficultyRecord } from '../src/data/difficulty.js';
import { input, resetInput } from '../src/core/input.js';
import { clearAll } from '../src/core/events.js';
import { STEP } from '../src/data/constants.js';
import { createLoopback } from '../src/net/loopback.js';
import { Host } from '../src/net/host.js';
import { Client } from '../src/net/client.js';
import * as C from '../src/net/codec.js';

let fails = 0, count = 0;
function check(name, fn) {
  count++;
  let ok, detail;
  try { [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 4).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}
// The last player standing can't fall (so long runs finish); others go down for real.
const guard = { on: false };
defineEffect({ id: 'net-test-guard', onLethal(p) { if (!guard.on || upCount() > 1) return false; p.hp = p.s.maxHp; p.invuln = 1; return true; } });

const V = 'test-build';
// A host and n clients over one loopback; returns helpers that advance both sides together.
function setup(o) {
  clearAll(); resetInput(); guard.on = true;
  const net = createLoopback(Object.assign({ latency: 100, jitter: 20, loss: 0.02, seed: 5 }, o.net || {}));
  const host = new Host({ version: V, chassis: 'scout', now: () => net.now, diff: () => o.diff || difficultyRecord('standard') });
  const clients = [];
  const join = (chassis, token, version) => {
    const [h, c] = net.pair();
    host.accept(h);
    const cl = new Client({ ep: c, version: version || V, token: token || ('tok' + clients.length), chassis: chassis || 'gunner', now: () => net.now });
    clients.push(cl);
    return cl;
  };
  for (let i = 0; i < (o.clients === undefined ? 1 : o.clients); i++) join(o.chassis && o.chassis[i]);
  const hist = [];
  let frame = 0;
  // one host step (1/120 s); clients send input and draw at 60 Hz
  const tick = (bot) => {
    if (host.running && G && !G.dead) {
      if (G.waveState === 'modwait') chooseSectorMod(G.modOffer[0].id);
      step(STEP);
      hist.push({ t: G.time, e: new Map(G.enemies.map(e => [e.id & 0xffff, { x: e.x, y: e.y }])), p: G.players.map(p => ({ x: p.x, y: p.y })) });
      if (hist.length > 600) hist.shift();
    }
    host.update();
    if (frame++ % 2 === 0) for (const cl of clients) { if (bot) cl.sendInput(bot(cl), 1 / 60); cl.update(1 / 60); }
    net.advance(1000 / 120);
  };
  const run = (sec, bot) => { for (let i = 0; i < Math.round(sec * 120); i++) tick(bot); };
  return { net, host, clients, join, tick, run, hist };
}
// Host's player 0 fights with auto-aim (the global input record); clients circle and shoot.
function hostBot() {
  input.last = 'pad';
  let best = null, bd = Infinity;
  const p = G.players[0];
  for (const e of G.enemies) { const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d < bd) { bd = d; best = e; } }
  input.aim = best ? { vx: (best.x - p.x) / Math.sqrt(bd), vy: (best.y - p.y) / Math.sqrt(bd), mag: 1 } : null;
}
function clientBot(cl) {
  const W = cl.W, me = W && W.players[cl.me];
  const t = cl.net_t = (cl.net_t || 0) + 1 / 60;
  let aim = 0, best = null, bd = Infinity;
  if (me) for (const e of W.enemies) { const d = (e.x - me.x) ** 2 + (e.y - me.y) ** 2; if (d < bd) { bd = d; best = e; } }
  if (best) aim = Math.atan2(best.y - me.y, best.x - me.x);
  return { mx: Math.cos(t * 0.9), my: Math.sin(t * 1.3), mag: 1, aim, fire: !!best, dash: Math.floor(t * 0.5) !== Math.floor((t - 1 / 60) * 0.5), od: false };
}
function hostAt(hist, t) {               // the host's world at time t, interpolated between steps
  for (let i = hist.length - 1; i > 0; i--) {
    if (hist[i - 1].t <= t) {
      const a = hist[i - 1], b = hist[i], f = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1)));
      return { a, b, f };
    }
  }
  return null;
}

/* ---------- codec ---------- */
check('codec: every message type round-trips', () => {
  C.tables();
  const s = new C.Strings();
  const msgs = [
    C.encHello({ version: 'v1', token: 'abc', chassis: 'gunner', name: 'Pat' }), C.encReject(1, 'nope'), C.encPing(123.5), C.encPong(9), C.encBye('x'),
    C.encBanner('WAVE 3', 'sub'), C.encAction(C.ACT.BUY, 'twin'), C.encAction(C.ACT.MUT, 2), C.encLobby({ diffName: 'Veteran', diffScore: 1.5, players: [{ chassis: 'scout', flags: 1 }] }),
    C.encInput({ seq: 77, mx: 0.5, my: -0.25, mag: 0.6, aim: 2, fire: true, dashN: 4, odN: 250 }), C.encMutOffer(1, ['glass', 'rear'], 12.5),
    C.encEvents([{ k: C.EV.SFX, name: 'pop', size: 3, x: 10 }, { k: C.EV.KILL, id: 5, type: 'bruiser', x: 1, y: 2, r: 20, elite: true }, { k: C.EV.DIED }], s)
  ];
  const back = msgs.map(m => C.decode(m));
  const ok = back.every(Boolean) && back[0].chassis === 'gunner' && back[6].arg === 'twin' && back[9].seq === 77 && back[9].odN === 250 && Math.abs(back[9].aim - 2) < 1e-3 &&
    back[10].ids.join() === 'glass,rear' && back[11].list[1].type === 'bruiser' && back[11].list[1].elite && back[8].players[0].chassis === 'scout';
  return [ok, back.map(b => b && b.type).join(',')];
});
check('codec: truncated, oversized, foreign-protocol and random bytes decode to null without throwing', () => {
  newGame(['scout', 'gunner'], 3, { online: true });
  for (let i = 0; i < 30; i++) spawnEnemy('shooter', i * 20, 300, i % 3 === 0);
  const s = new C.Strings(), snap = C.encSnap(G, 1, s, { tick: 1 });
  let bad = 0;
  for (let n = 0; n < snap.length; n += 7) if (C.decode(snap.slice(0, n)) !== null) bad++;               // every truncation
  const foreign = snap.slice(); foreign[1] = 99;
  if (C.decode(foreign) !== null) bad++;
  const huge = C.encInput({ seq: 1, mx: 0, my: 0, mag: 0, aim: 0 }); if (C.decode(new Uint8Array(300000)) !== null) bad++;
  let s2 = 12345, threw = 0, accepted = 0;
  const r = () => (s2 = (s2 * 1103515245 + 12345) >>> 0) / 4294967296;
  for (let i = 0; i < 3000; i++) {
    const n = 2 + Math.floor(r() * 200), b = new Uint8Array(n);
    for (let k = 0; k < n; k++) b[k] = Math.floor(r() * 256);
    b[1] = C.PROTOCOL;
    try { if (C.decode(b) !== null) accepted++; } catch (e) { threw++; }
  }
  // a count field claiming far more entries than allowed
  const w = new C.Writer().u8(C.T.EVENTS).u8(C.PROTOCOL).u16(60000);
  if (C.decode(w.bytes()) !== null) bad++;
  return [bad === 0 && threw === 0 && C.decode(huge) !== null, `bad ${bad}, threw ${threw}, random accepted ${accepted}/3000`];
});
check('codec: a snapshot carries the world faithfully (positions to 1/8 px, the whole player)', () => {
  newGame(['scout', 'gunner'], 4, { online: true });
  const e = spawnEnemy('lancer', 123.456, -321.987, true);
  G.players[1].hp = 37.5; G.players[1].down = true;
  const s = new C.Strings(), d = C.decode(C.encSnap(G, 9, s, { tick: 3 }));
  const de = d.enemies.find(x => x.id === (e.id & 0xffff));
  return [d.ack === 9 && Math.abs(de.x - e.x) <= 1 / 8 && Math.abs(de.y - e.y) <= 1 / 8 && de.elite && de.type === 'lancer' && Math.abs(de.maxHp - e.maxHp) < 1e-3 && s.get(de.st) === e.st &&
    d.players[1].hp === 37.5 && d.players[1].down, `x ${de.x} vs ${e.x.toFixed(3)}, st ${s.get(de.st)}`];
});

/* ---------- handshake ---------- */
check('a different build version is refused with a clear reason', () => {
  const t = setup({ clients: 0 });
  const cl = t.join('gunner', 'x', 'other-build');
  t.run(0.5);
  return [cl.state === 'rejected' && /version/i.test(cl.reason) && t.host.connected().length === 0, cl.reason];
});
check('lobby: joiners see the roster and the host\'s difficulty; a fourth joiner is refused (game full)', () => {
  const t = setup({ clients: 3, diff: difficultyRecord('veteran') });
  t.run(0.5);
  const extra = t.join('scout', 'late');
  t.run(0.5);
  const lob = t.clients[0].lobby;
  return [t.clients.slice(0, 3).every(c => c.state === 'lobby') && lob.players.length === 4 && lob.diffName === 'Veteran' && lob.diffScore === 1.5 && extra.state === 'rejected' && /full/.test(extra.reason),
    `${lob.players.length} in the lobby, ${lob.diffName} ×${lob.diffScore}; extra: ${extra.reason}`];
});

/* ---------- a run under latency, jitter and loss ---------- */
check('under 100 ms latency, 20 ms jitter and 2% loss the client\'s world converges on the host\'s, and its own tank\'s prediction stays close', () => {
  const t = setup({ clients: 1 });
  t.run(0.5);
  t.host.start(2024);
  const cl = t.clients[0];
  let errs = [], counts = 0, samples = 0, pErr = [];
  for (let i = 0; i < 120 * 40; i++) {
    hostBot();
    t.tick(clientBot);
    if (i > 240 && i % 30 === 0 && cl.W) {
      const h = hostAt(t.hist, cl.W.time);
      if (!h) continue;
      samples++;
      let n = 0;
      for (const e of cl.W.enemies) {
        const a = h.a.e.get(e.id), b = h.b.e.get(e.id);
        if (!a || !b) continue;
        errs.push(Math.hypot(e.x - (a.x + (b.x - a.x) * h.f), e.y - (a.y + (b.y - a.y) * h.f))); n++;
      }
      if (Math.abs(cl.W.enemies.length - h.b.e.size) <= 3) counts++;
      const hp = G.players[0], cp = cl.W.players[0];
      const hpa = h.a.p[0], hpb = h.b.p[0];
      pErr.push(Math.hypot(cp.x - (hpa.x + (hpb.x - hpa.x) * h.f), cp.y - (hpa.y + (hpb.y - hpa.y) * h.f)));
    }
  }
  errs.sort((a, b) => a - b); pErr.sort((a, b) => a - b);
  const med = errs[Math.floor(errs.length / 2)], p95 = errs[Math.floor(errs.length * 0.95)], pe = cl.predictionError();
  const remote = pErr[Math.floor(pErr.length * 0.95)];
  return [errs.length > 500 && med < 3 && p95 < 25 && counts / samples > 0.9 && remote < 30 && pe.mean < 25 && cl.stats.snaps > 700 && G.wave >= 2,
    `${errs.length} enemy samples: median ${med.toFixed(2)} px, p95 ${p95.toFixed(1)} px; counts agree ${(counts / samples * 100).toFixed(0)}%; host tank p95 ${remote.toFixed(1)} px; own-tank prediction error mean ${pe.mean.toFixed(1)}, max ${pe.max.toFixed(0)} px; ${cl.stats.snaps} snapshots, wave ${G.wave}, loss ${t.net.stats.lost}/${t.net.stats.sent}`];
});
check('the client\'s inputs move its own tank on the host; dash and Overdrive presses survive a lost packet', () => {
  const t = setup({ clients: 1, net: { latency: 60, jitter: 10, loss: 0 } });
  t.run(0.3); t.host.start(77);
  const cl = t.clients[0];
  t.run(0.5, () => ({ mx: 0, my: 0, mag: 0, aim: 0, fire: false }));
  const p = G.players[1], x0 = p.x;
  t.run(1.0, () => ({ mx: 1, my: 0, mag: 1, aim: 0, fire: false }));
  const moved = p.x - x0;
  // a dash press whose packet is lost: the next packet still carries the new count
  t.net.set({ loss: 1 });
  cl.sendInput({ mx: 0, my: 0, mag: 0, aim: 0, fire: false, dash: true }, 1 / 60);
  t.net.set({ loss: 0 });
  const c0 = p.charges;
  t.run(0.2, () => ({ mx: 0, my: 0, mag: 0, aim: 0, fire: false }));
  return [moved > 150 && (p.charges < c0 || p.dashT > 0 || p.dashCd > 0), `moved ${moved.toFixed(0)} px; charges ${c0} → ${p.charges}`];
});
check('inputs: older and duplicate sequence numbers are ignored; a repeated press count does not re-trigger', () => {
  const t = setup({ clients: 1, net: { latency: 0, jitter: 0, loss: 0 } });
  t.run(0.1); t.host.start(5);
  const c = t.host.clients[0], p = G.players[1];
  const send = (m) => t.host.onMessage(c, C.encInput(Object.assign({ mx: 0, my: 0, mag: 0, aim: 0, fire: false, dashN: 0, odN: 0 }, m)));
  send({ seq: 10, mx: 1, mag: 1 });
  send({ seq: 8, mx: -1, mag: 1 });              // older: ignored
  const a = p.input.move.vx;
  send({ seq: 10, my: 1, mag: 1 });              // duplicate: ignored
  const b = p.input.move.vy;
  send({ seq: 11, dashN: 1 }); const d1 = p.input.dashQueued; p.input.dashQueued = false;
  send({ seq: 12, dashN: 1 }); const d2 = p.input.dashQueued;
  return [a === 1 && b === 0 && c.lastSeq === 12 && d1 && !d2, `vx ${a}, vy ${b}, ack ${c.lastSeq}, dash ${d1}/${d2}`];
});

/* ---------- difficulty and party scaling ---------- */
check('difficulty and party scaling stack once, on the host: Veteran × 2 players gives enemy HP ×1.3×1.6, boss HP ×1.25×1.75; clients see those numbers as-is', () => {
  const t = setup({ clients: 1, diff: difficultyRecord('veteran'), net: { latency: 30, jitter: 0, loss: 0 } });
  t.run(0.3); t.host.start(91);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = 5;
  const e = spawnEnemy('bruiser', 400, 0, false), b = spawnEnemy('guardian', -400, 0, false);
  t.run(0.5);
  const cl = t.clients[0], ce = cl.W.enemies.find(x => x.id === (e.id & 0xffff));
  // the same spawns in a solo Standard run
  const hpV = e.maxHp, bossV = b.maxHp;
  newGame('scout', 91); G.waveState = 'inter'; G.wave = 5;
  const e0 = spawnEnemy('bruiser', 400, 0, false), b0 = spawnEnemy('guardian', -400, 0, false);
  const kE = hpV / e0.maxHp, kB = bossV / b0.maxHp;
  const sameDiff = ['xp', 'enemyHp', 'enemyDmg', 'enemySpd', 'spawn', 'budget', 'bossHp', 'score'].every(k => Math.abs(cl.W.diff[k] - difficultyRecord('veteran')[k]) < 1e-6);
  return [Math.abs(kE - 1.3 * 1.6) < 1e-9 && Math.abs(kB - 1.25 * 1.75) < 1e-9 && ce && Math.abs(ce.maxHp - hpV) < 1e-2 && sameDiff && cl.W.diff.id === 'veteran',
    `enemy ×${kE.toFixed(4)}, boss ×${kB.toFixed(4)}, client sees maxHp ${ce && ce.maxHp.toFixed(1)} (host ${hpV.toFixed(1)}), client difficulty ${cl.W.diff.name}`];
});
check('party scaling follows who is in play: a downed player counts half, a disconnected one not at all; the score multiplier is the difficulty\'s alone', () => {
  const t = setup({ clients: 2, diff: difficultyRecord('veteran'), net: { latency: 20, jitter: 0, loss: 0 } });
  t.run(0.3); t.host.start(12);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = 4;
  const k = () => spawnEnemy('bruiser', 500, 0, false).maxHp;
  newGame('scout', 12); G.waveState = 'inter'; G.wave = 4;
  const solo = spawnEnemy('bruiser', 500, 0, false).maxHp;   // Standard, alone
  t.run(0.01);
  // back to the online run
  const t2 = setup({ clients: 2, diff: difficultyRecord('veteran'), net: { latency: 20, jitter: 0, loss: 0 } });
  t2.run(0.3); t2.host.start(12);
  G.waveState = 'inter'; G.interT = 1e9; G.wave = 4;
  const n3 = G.coop.n, h3 = k();
  G.players[2].mercy = 0; hurtPlayer(1e6, 0, 0, G.players[2]);
  const n25 = G.coop.n, h25 = k();
  t2.clients[0].leave(); t2.run(0.3);
  const n15 = G.coop.n, h15 = k();
  const s0 = G.score, e = spawnEnemy('shooter', 300, 300, false); killEnemy(e, G.players[0]);
  const scoreK = (G.score - s0) / (e.xp * 10);
  return [n3 === 3 && n25 === 2.5 && n15 === 1.5 && Math.abs(h3 / solo - 1.3 * coopScale(3).hp) < 1e-9 && Math.abs(h25 / solo - 1.3 * coopScale(2.5).hp) < 1e-9 && Math.abs(h15 / solo - 1.3 * coopScale(1.5).hp) < 1e-9 && Math.abs(scoreK - 1.5) < 0.02,
    `n ${n3} → ${n25} (down) → ${n15} (left); HP ×${(h3 / solo).toFixed(3)} / ×${(h25 / solo).toFixed(3)} / ×${(h15 / solo).toFixed(3)}; score ×${scoreK.toFixed(2)}`];
});

/* ---------- lifecycle ---------- */
check('late join: a player joining mid-run waits out the wave, then arrives whole with the team\'s points', () => {
  const t = setup({ clients: 1, net: { latency: 40, jitter: 5, loss: 0 } });
  t.run(0.3); t.host.start(33);
  for (let i = 0; i < 120 * 20; i++) { hostBot(); t.tick(clientBot); }
  const lvl = G.team.level;
  const late = t.join('skimmer', 'late-1');
  t.run(0.5);
  const p = G.players[2], waiting = p && p.out && p.joining && late.state === 'play' && late.me === 2 && late.W.players.length === 3;
  const pts = p ? p.points : -1;
  G.enemies.length = 0; G.queue.length = 0; G.waveState = 'spawn'; G.waveStart = G.time;
  t.run(0.3);
  return [waiting && isUp(p) && p.hp === p.s.maxHp && pts >= lvl - 1 && late.W.players[2] && !late.W.players[2].out,
    `team level ${lvl}, joiner waited ${waiting}, points ${pts}, then up with ${p && p.hp}/${p && p.s.maxHp}`];
});
check('a dropped player becomes a 30 s ghost (not targeted, not counted), can reconnect into the same tank, else is gone', () => {
  const t = setup({ clients: 2, net: { latency: 30, jitter: 0, loss: 0 } });
  t.run(0.3); t.host.start(8);
  G.waveState = 'inter'; G.interT = 1e9;
  const p = G.players[1];
  p.hp = 60;
  t.clients[0].ep.close('pulled the cable');
  t.run(0.3);
  const ghost = p.ghost && !isUp(p) && G.coop.n === 2;
  // reconnect with the same token
  const back = t.join('gunner', 'tok0');
  t.run(0.5);
  const resumed = back.state === 'play' && back.me === 1 && !p.ghost && isUp(p) && p.hp >= 60 && p.hp < 70;   // (it regenerates a little since)
  // drop again and wait it out
  back.ep.close('gone again');
  t.run(GHOST_T + 1);
  return [ghost && resumed && p.gone && !p.ghost && G.coop.n === 2 && G.coop.roster === 2, `ghost ${ghost}, resumed ${resumed}, gone ${p.gone}, n ${G.coop.n}`];
});
check('when the host leaves, clients see the run end with a clear reason', () => {
  const t = setup({ clients: 1, net: { latency: 30, jitter: 0, loss: 0 } });
  t.run(0.3); t.host.start(9); t.run(0.5);
  t.host.close('host left');
  t.run(0.5);
  const cl = t.clients[0];
  return [cl.state === 'ended' && /host left/i.test(cl.reason), cl.reason];
});
check('remote players\' mutation offers are drawn on the host; the client\'s pick (or the 12 s timeout) is applied there', () => {
  const t = setup({ clients: 1, net: { latency: 40, jitter: 0, loss: 0 } });
  t.run(0.3); t.host.start(10);
  G.waveState = 'inter'; G.interT = 1e9;
  const p = G.players[1];
  p.pendingMut = 2;
  t.run(0.4);
  const cl = t.clients[0], offer = cl.offer && cl.offer.slice();
  cl.takeMutation(1);
  t.run(0.4);
  const took = offer && p.mut[offer[1]] === 1 && p.pendingMut === 1 && cl.W.players[1].mut[offer[1]] === 1;
  const offer2 = cl.offer && cl.offer.slice();
  t.run(12.5);
  const auto = offer2 && p.mut[offer2[0]] === 1 && p.pendingMut === 0;
  return [took && auto, `offer ${offer}, took ${took}; second ${offer2}, timed out to the first ${auto}`];
});

console.log(`\nnet: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);
