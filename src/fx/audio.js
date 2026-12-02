// Synthesised Web Audio sound effects. Listens for 'sfx' events on the bus; safe if audio is unsupported,
// blocked or muted. Rate-limited per sound so dense fights don't stack hundreds of oscillators.
import { on } from '../core/events.js';
import { store, load } from '../core/storage.js';
import { clamp, crand } from '../core/math.js';
import { view, cam } from '../core/view.js';

// Stereo position for a sound at world x: -0.75 (left edge of the screen) .. 0.75 (right edge).
export function panFor(x) {
  if (x === undefined || x === null) return 0;
  return clamp((x - cam.x) * view.VS / (view.W / 2), -1, 1) * 0.75;
}
let OUT = null;          // where the sound being built connects (a stereo panner, or the master bus)
let lastPop = 0, combo = 0;
// Pops in quick succession climb in pitch, up to +50% after a dozen.
export function comboStep(now) {
  combo = now - lastPop < 600 ? Math.min(14, combo + 1) : 0;
  lastPop = now;
  return 1 + 0.035 * combo;
}

const Snd = { ac: null, master: null, noiseBuf: null, muted: false, vol: 1, last: {} };
function gainValue() { return Snd.muted ? 0 : 0.5 * Snd.vol; }
export function isMuted() { return Snd.muted; }

export function initAudio() {
  try {
    if (!Snd.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      Snd.ac = new AC();
      Snd.master = Snd.ac.createGain();
      Snd.master.gain.value = gainValue();
      // a limiter-style compressor keeps chain reactions from stacking into clipping
      const comp = Snd.ac.createDynamicsCompressor ? Snd.ac.createDynamicsCompressor() : null;
      if (comp) {
        comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 12;
        comp.attack.value = 0.003; comp.release.value = 0.18;
        Snd.master.connect(comp); comp.connect(Snd.ac.destination);
      } else Snd.master.connect(Snd.ac.destination);
      const len = Math.floor(Snd.ac.sampleRate * 0.5);
      Snd.noiseBuf = Snd.ac.createBuffer(1, len, Snd.ac.sampleRate);
      const d = Snd.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (Snd.ac.state === 'suspended' && Snd.ac.resume) {
      const p = Snd.ac.resume();
      if (p && p.catch) p.catch(() => {});
    }
  } catch (e) { Snd.ac = null; }
}
// Mute and volume are stored by the Settings screen; these just apply them.
export function setMuted(m) {
  Snd.muted = !!m;
  try { if (Snd.master) Snd.master.gain.value = gainValue(); } catch (e) { /* ignore */ }
}
export function setVolume(v) {
  Snd.vol = Math.max(0, Math.min(1, v));
  try { if (Snd.master) Snd.master.gain.value = gainValue(); } catch (e) { /* ignore */ }
}

function tone(type, f0, f1, dur, vol, delay) {
  const ac = Snd.ac, t = ac.currentTime + (delay || 0);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(20, f0), t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(OUT || Snd.master);
  o.start(t); o.stop(t + dur + 0.03);
}
function noise(dur, vol, freq, delay) {
  const ac = Snd.ac, t = ac.currentTime + (delay || 0);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = Snd.noiseBuf;
  f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.25), t + dur);
  g.gain.setValueAtTime(Math.max(0.0002, vol), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(OUT || Snd.master);
  s.start(t); s.stop(t + dur + 0.03);
}

const GAP = { heart: 300,  shoot: 55, hit: 45, pop: 40, pick: 45, boom: 90, hurt: 120, eshoot: 90, zap: 70, freeze: 90, mine: 160 };
export function sfx(name, size, x) {
  if (!Snd.ac || Snd.muted || Snd.ac.state !== 'running') return;
  const now = performance.now();
  if (now - (Snd.last[name] || 0) < (GAP[name] || 30)) return;
  Snd.last[name] = now;
  try {
    const pan = panFor(x);
    OUT = null;
    if (pan !== 0 && Snd.ac.createStereoPanner) { OUT = Snd.ac.createStereoPanner(); OUT.pan.value = pan; OUT.connect(Snd.master); }
    switch (name) {
      case 'shoot': tone('triangle', crand(560, 640), 260, 0.07, 0.10); break;
      case 'eshoot': tone('square', 300, 150, 0.10, 0.05); break;
      case 'hit': tone('sine', crand(300, 380), 180, 0.05, 0.10); break;
      case 'pop': { // small bubbles pop high, big ones low
        const pf = clamp(980 - (size || 14) * 16, 300, 860) * crand(0.92, 1.08) * comboStep(now);
        tone('sine', pf, pf * 1.9, 0.07, 0.16); noise(0.05, 0.10, clamp(pf * 4, 1400, 3600)); break;
      }
      case 'pick': tone('sine', crand(900, 1200), 1700, 0.06, 0.06); break;
      case 'boom': noise(0.32, 0.40, 900); tone('sine', 130, 40, 0.30, 0.35); break;
      case 'bigboom': noise(0.8, 0.55, 1200); tone('sine', 110, 28, 0.75, 0.5); break;
      case 'hurt': tone('sawtooth', 210, 70, 0.18, 0.18); noise(0.10, 0.16, 700); break;
      case 'dash': noise(0.16, 0.14, 2600); tone('sine', 320, 760, 0.12, 0.07); break;
      case 'nova': tone('sine', 190, 760, 0.28, 0.2); noise(0.3, 0.16, 1800); break;
      case 'zap': tone('square', crand(900, 1300), 220, 0.07, 0.05); noise(0.06, 0.07, 6000); break;
      case 'freeze': tone('sine', 1500, 700, 0.14, 0.08); break;
      case 'mine': tone('square', 880, 860, 0.04, 0.035); break;
      case 'level': tone('triangle', 523, 523, 0.11, 0.17); tone('triangle', 659, 659, 0.11, 0.17, 0.09); tone('triangle', 784, 784, 0.22, 0.17, 0.18); break;
      case 'mut': tone('sine', 392, 392, 0.12, 0.14); tone('sine', 523, 523, 0.12, 0.14, 0.1); tone('sine', 784, 784, 0.12, 0.14, 0.2); tone('triangle', 1046, 1046, 0.3, 0.12, 0.3); break;
      case 'buy': tone('triangle', 660, 660, 0.08, 0.16); tone('triangle', 990, 990, 0.16, 0.16, 0.07); break;
      case 'deny': tone('square', 160, 120, 0.10, 0.07); break;
      case 'wave': tone('sine', 392, 392, 0.14, 0.13); tone('sine', 587, 587, 0.24, 0.13, 0.12); break;
      case 'warn': tone('sawtooth', 110, 104, 0.4, 0.14); tone('sawtooth', 110, 104, 0.4, 0.14, 0.5); break;
      case 'charge': tone('sawtooth', 240, 620, 0.3, 0.06); break;
      case 'over': tone('sawtooth', 330, 55, 0.9, 0.22); noise(0.6, 0.3, 800); break;
      case 'heart': tone('sine', 78, 48, 0.14, 0.32); tone('sine', 70, 44, 0.16, 0.24, 0.17); break;
      case 'ready': tone('triangle', 784, 784, 0.08, 0.12); tone('triangle', 1175, 1175, 0.16, 0.12, 0.07); break;
      case 'overdrive': noise(0.4, 0.3, 2400); tone('sawtooth', 160, 640, 0.35, 0.12); tone('triangle', 523, 1046, 0.4, 0.14, 0.05); break;
      default: break;
    }
  } catch (e) { /* never let audio break the game */ }
  OUT = null;
}

export function attachAudio() { on('sfx', sfx); }
