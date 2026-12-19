// Audio: synthesised sound effects and a procedural music sequencer that
// writes a different tune for every level in the style of its venue.
import { rng, clamp } from './util.js';
import { settings } from './store.js';

let ctx = null, master, musicBus, sfxBus, reverb, reverbSend, comp, noiseBuf;

export function audioReady() { return !!ctx; }
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC({ latencyHint: 'interactive' });
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = 0.9;
  comp.connect(master); master.connect(ctx.destination);
  musicBus = ctx.createGain(); sfxBus = ctx.createGain();
  musicBus.connect(comp); sfxBus.connect(comp);
  reverb = ctx.createConvolver(); reverb.buffer = impulse(2.4, 2.8);
  reverbSend = ctx.createGain(); reverbSend.gain.value = 0.32;
  reverbSend.connect(reverb); reverb.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
}
export function applyVolumes() {
  if (!ctx) return;
  const m = Math.pow(settings.music / 100, 1.6) * 0.55, s = Math.pow(settings.sfx / 100, 1.4);
  musicBus.gain.setTargetAtTime(m, ctx.currentTime, 0.05);
  sfxBus.gain.setTargetAtTime(s, ctx.currentTime, 0.05);
}
function impulse(sec, decay) {
  const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < 200 ? i / 200 : 1);
  }
  return b;
}

// ---- building blocks ------------------------------------------------------
function env(g, t, a, peak, d, sus, r, end) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setTargetAtTime(sus * peak, t + a, d / 3);
  g.gain.setTargetAtTime(0.0001, end, r / 3);
}
function noise(t, dur, { type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.002, out = sfxBus, rev = 0, sweep = 0 } = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(out);
  if (rev) { const s = ctx.createGain(); s.gain.value = rev; g.connect(s); s.connect(reverbSend); }
  src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
}
function tone(t, freq, dur, { type = 'sine', gain = 0.3, attack = 0.003, decay = 0.2, sustain = 0.4, release = 0.1, out = sfxBus, rev = 0, slide = 0, filter = 0, q = 0.7, detune = 0, vibrato = 0 } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  let node = o;
  if (vibrato) {
    const l = ctx.createOscillator(), lg = ctx.createGain();
    l.frequency.value = 5.5; lg.gain.value = freq * vibrato; l.connect(lg); lg.connect(o.frequency);
    l.start(t); l.stop(t + dur + release + 0.1);
  }
  if (filter) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = q;
    f.frequency.setValueAtTime(filter, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, filter * 0.25), t + dur + release);
    o.connect(f); node = f;
  }
  const g = ctx.createGain(); node.connect(g); g.connect(out);
  env(g, t, attack, gain, decay, sustain, release, t + dur);
  if (rev) { const s = ctx.createGain(); s.gain.value = rev; g.connect(s); s.connect(reverbSend); }
  o.start(t); o.stop(t + dur + release * 2 + 0.1);
}

// ---- sound effects ----------------------------------------------------------
const SFX = {
  click: (t) => { tone(t, 1400, 0.03, { type: 'triangle', gain: 0.15, decay: 0.03, sustain: 0 }); },
  hover: (t) => { tone(t, 900, 0.02, { type: 'sine', gain: 0.06, decay: 0.02, sustain: 0 }); },
  whoosh: (t, p = 1) => { noise(t, 0.28, { type: 'bandpass', freq: 700 * p, q: 1.2, gain: 0.35, attack: 0.08, sweep: 3 }); },
  spin: (t) => { for (let i = 0; i < 4; i++) noise(t + i * 0.09, 0.08, { type: 'bandpass', freq: 500 + i * 120, q: 2, gain: 0.25, attack: 0.03 }); },
  dartHit: (t) => { noise(t, 0.07, { type: 'bandpass', freq: 2400, q: 1.5, gain: 0.6 }); tone(t, 180, 0.08, { type: 'triangle', gain: 0.35, decay: 0.06, sustain: 0, slide: 0.6 }); },
  woodThunk: (t, big = 1) => {
    tone(t, 110 / big, 0.22, { type: 'sine', gain: 0.8, decay: 0.15, sustain: 0, slide: 0.55, rev: 0.25 });
    tone(t, 340, 0.1, { type: 'triangle', gain: 0.35, decay: 0.08, sustain: 0, slide: 0.7 });
    noise(t, 0.16, { type: 'lowpass', freq: 1800, gain: 0.7, rev: 0.2 });
  },
  clang: (t) => { [520, 1310, 2210, 3170].forEach((f, i) => tone(t, f, 0.5, { type: 'sine', gain: 0.18 / (i + 1), decay: 0.4, sustain: 0, rev: 0.4 })); noise(t, 0.05, { type: 'highpass', freq: 3000, gain: 0.4 }); },
  thud: (t) => { tone(t, 70, 0.25, { type: 'sine', gain: 0.6, decay: 0.2, sustain: 0, slide: 0.5 }); noise(t, 0.12, { type: 'lowpass', freq: 600, gain: 0.5 }); },
  twang: (t) => { tone(t, 196, 0.35, { type: 'sawtooth', gain: 0.25, decay: 0.25, sustain: 0, filter: 2400, vibrato: 0.01 }); noise(t, 0.04, { type: 'highpass', freq: 2500, gain: 0.3 }); },
  creak: (t) => { tone(t, 90, 0.6, { type: 'sawtooth', gain: 0.06, attack: 0.3, decay: 0.3, sustain: 0.8, filter: 700, slide: 1.4 }); },
  pop: (t) => { noise(t, 0.12, { type: 'highpass', freq: 900, gain: 0.9, rev: 0.25 }); tone(t, 600, 0.05, { type: 'square', gain: 0.15, decay: 0.04, sustain: 0, slide: 0.3 }); },
  can: (t) => { [880, 1730, 2650].forEach((f) => tone(t + Math.random() * 0.03, f * (0.9 + Math.random() * 0.2), 0.25, { type: 'triangle', gain: 0.12, decay: 0.2, sustain: 0, rev: 0.2 })); noise(t, 0.08, { type: 'bandpass', freq: 3000, q: 2, gain: 0.4 }); },
  ballIn: (t) => { tone(t, 220, 0.12, { type: 'sine', gain: 0.4, decay: 0.1, sustain: 0 }); [523, 659, 784].forEach((f, i) => tone(t + 0.08 + i * 0.07, f, 0.1, { type: 'triangle', gain: 0.18, decay: 0.1, sustain: 0.2, rev: 0.3 })); },
  rim: (t) => { tone(t, 420, 0.12, { type: 'triangle', gain: 0.3, decay: 0.08, sustain: 0 }); noise(t, 0.05, { type: 'bandpass', freq: 1500, gain: 0.3 }); },
  bounce: (t) => { tone(t, 160, 0.1, { type: 'sine', gain: 0.35, decay: 0.08, sustain: 0, slide: 0.8 }); },
  miss: (t) => { tone(t, 330, 0.22, { type: 'triangle', gain: 0.2, sustain: 0.3, slide: 0.5 }); },
  bull: (t) => { [784, 988, 1175, 1568].forEach((f, i) => tone(t + i * 0.06, f, 0.18, { type: 'square', gain: 0.08, decay: 0.12, sustain: 0.3, filter: 4000, rev: 0.35 })); },
  score: (t) => { tone(t, 988, 0.08, { type: 'triangle', gain: 0.15, decay: 0.06, sustain: 0.2 }); tone(t + 0.07, 1319, 0.12, { type: 'triangle', gain: 0.15, decay: 0.1, sustain: 0.2, rev: 0.2 }); },
  bust: (t) => { tone(t, 220, 0.35, { type: 'sawtooth', gain: 0.18, filter: 900, slide: 0.6 }); tone(t + 0.15, 165, 0.45, { type: 'sawtooth', gain: 0.18, filter: 900, slide: 0.6 }); },
  cheer: (t, amt = 1) => {
    noise(t, 1.6 * amt, { type: 'bandpass', freq: 1300, q: 0.6, gain: 0.32 * amt, attack: 0.25, rev: 0.4 });
    noise(t + 0.1, 1.3 * amt, { type: 'bandpass', freq: 2600, q: 0.8, gain: 0.16 * amt, attack: 0.3, rev: 0.4 });
    for (let i = 0; i < 10 * amt; i++) noise(t + Math.random() * 1.2, 0.03, { type: 'bandpass', freq: 1500 + Math.random() * 1500, q: 4, gain: 0.2 }); // claps
  },
  groan: (t) => { noise(t, 1.0, { type: 'bandpass', freq: 500, q: 1.5, gain: 0.25, attack: 0.15, sweep: 0.6, rev: 0.3 }); },
  levelUp: (t) => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(t + i * 0.09, f, 0.25, { type: 'square', gain: 0.07, decay: 0.2, sustain: 0.5, filter: 5000, rev: 0.4 })); },
  fanfare: (t) => {
    const n = [[392, 0], [523, 0.16], [659, 0.32], [784, 0.48], [659, 0.72], [784, 0.86]];
    n.forEach(([f, d]) => { tone(t + d, f, 0.3, { type: 'sawtooth', gain: 0.1, filter: 3000, vibrato: 0.006, rev: 0.4 }); tone(t + d, f / 2, 0.3, { type: 'triangle', gain: 0.1 }); });
  },
  defeat: (t) => { [392, 370, 349, 330].forEach((f, i) => tone(t + i * 0.32, f, 0.32, { type: 'sawtooth', gain: 0.1, filter: 1400, vibrato: 0.008, rev: 0.4 })); },
  boom: (t) => { tone(t, 55, 1.2, { type: 'sine', gain: 0.9, decay: 0.8, sustain: 0, slide: 0.4, rev: 0.5 }); noise(t, 1.0, { type: 'lowpass', freq: 400, gain: 0.8, rev: 0.6, sweep: 0.3 }); },
  sting: (t) => { [220, 261, 311, 370].forEach((f) => tone(t, f, 1.3, { type: 'sawtooth', gain: 0.07, attack: 0.02, decay: 1, sustain: 0.3, filter: 2500, rev: 0.6 })); SFX.boom(t); },
  type: (t) => { tone(t, 1900 + Math.random() * 300, 0.015, { type: 'square', gain: 0.025, decay: 0.01, sustain: 0, filter: 3000 }); },
  step: (t) => { noise(t, 0.06, { type: 'lowpass', freq: 500, gain: 0.25 }); },
  wind: (t) => { noise(t, 2.2, { type: 'bandpass', freq: 400, q: 0.5, gain: 0.12, attack: 0.8, sweep: 1.8 }); },
  charge: (t) => { tone(t, 220, 0.9, { type: 'sine', gain: 0.05, attack: 0.1, sustain: 1, slide: 2.5 }); },
};
export function sfx(name, ...args) {
  if (!ctx || !SFX[name]) return;
  try { SFX[name](ctx.currentTime + 0.01, ...args); } catch { /* ignore */ }
}

// ---- music ------------------------------------------------------------------
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  mixo: [0, 2, 4, 5, 7, 9, 10], harm: [0, 2, 3, 5, 7, 8, 11], penta: [0, 2, 4, 7, 9, 12, 14],
};
// Each style: tempo, beats/bar, subdivision, scale, progressions (scale degrees), instruments, drum pattern.
const STYLES = {
  pub: { bpm: [112, 128], beats: 6, sub: 2, scale: ['mixo', 'dorian', 'major'], prog: [[0, 0, 6, 6], [0, 4, 6, 4], [0, 3, 0, 4], [5, 3, 0, 4]], lead: 'fiddle', comp: 'guitar', bass: 'acoustic', drums: 'bodhran', pad: 0, swing: 0 },
  tivoli: { bpm: [150, 172], beats: 3, sub: 2, scale: ['major'], prog: [[0, 0, 4, 4], [3, 0, 4, 0], [0, 5, 1, 4]], lead: 'calliope', comp: 'organ', bass: 'tuba', drums: 'waltz', pad: 0, swing: 0 },
  park: { bpm: [124, 140], beats: 4, sub: 2, scale: ['major', 'mixo'], prog: [[0, 4, 5, 3], [0, 3, 4, 4], [5, 3, 0, 4]], lead: 'chip', comp: 'chipArp', bass: 'chipBass', drums: 'pop', pad: 0, swing: 0.08 },
  club: { bpm: [120, 128], beats: 4, sub: 4, scale: ['minor', 'dorian'], prog: [[0, 5, 2, 6], [0, 0, 5, 6], [0, 3, 5, 4]], lead: 'synth', comp: 'stab', bass: 'synthBass', drums: 'house', pad: 1, swing: 0 },
  barn: { bpm: [128, 150], beats: 4, sub: 2, scale: ['major', 'mixo'], prog: [[0, 0, 3, 0], [0, 4, 0, 4], [0, 3, 4, 0]], lead: 'banjo', comp: 'guitar', bass: 'walking', drums: 'brush', pad: 0, swing: 0.12 },
  range: { bpm: [96, 112], beats: 4, sub: 2, scale: ['major', 'dorian'], prog: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 4, 5, 3]], lead: 'horn', comp: 'strings', bass: 'cello', drums: 'march', pad: 1, swing: 0 },
  boss: { bpm: [138, 150], beats: 4, sub: 4, scale: ['harm', 'minor'], prog: [[0, 5, 3, 4], [0, 0, 5, 4], [0, 6, 5, 4]], lead: 'synthLead', comp: 'strings', bass: 'synthBass', drums: 'rock', pad: 1, swing: 0 },
  mega: { bpm: [100, 108], beats: 6, sub: 2, scale: ['harm'], prog: [[0, 5, 3, 4], [0, 6, 5, 4]], lead: 'horn', comp: 'strings', bass: 'cello', drums: 'epic', pad: 1, swing: 0 },
  title: { bpm: [104, 112], beats: 4, sub: 2, scale: ['dorian', 'mixo'], prog: [[0, 6, 3, 0], [0, 4, 6, 3]], lead: 'fiddle', comp: 'guitar', bass: 'acoustic', drums: 'bodhran', pad: 1, swing: 0.1 },
  calm: { bpm: [84, 92], beats: 4, sub: 2, scale: ['major'], prog: [[0, 5, 3, 4]], lead: 'calliope', comp: 'organ', bass: 'acoustic', drums: 'none', pad: 1, swing: 0 },
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function inst(name, t, midi, dur, vel, out) {
  const f = mtof(midi), o = { out, rev: 0.25 };
  switch (name) {
    case 'fiddle': tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.09 * vel, attack: 0.04, decay: 0.2, sustain: 0.7, release: 0.12, filter: 3200, vibrato: 0.007 }); break;
    case 'calliope': tone(t, f, dur, { ...o, type: 'square', gain: 0.05 * vel, attack: 0.01, sustain: 0.8, filter: 2600, vibrato: 0.01 }); tone(t, f * 2, dur, { ...o, type: 'sine', gain: 0.04 * vel, sustain: 0.8 }); break;
    case 'chip': tone(t, f, dur * 0.9, { ...o, type: 'square', gain: 0.055 * vel, attack: 0.002, sustain: 0.6, release: 0.03, rev: 0.15 }); break;
    case 'synth': tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.06 * vel, attack: 0.01, sustain: 0.6, filter: 2800, q: 4, detune: 7 }); tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.04 * vel, detune: -7, filter: 2000 }); break;
    case 'synthLead': tone(t, f, dur, { ...o, type: 'square', gain: 0.06 * vel, attack: 0.01, sustain: 0.7, filter: 3500, q: 3, vibrato: 0.004 }); break;
    case 'banjo': tone(t, f, 0.3, { ...o, type: 'triangle', gain: 0.12 * vel, attack: 0.001, decay: 0.15, sustain: 0.05, release: 0.1, filter: 4500 }); tone(t, f * 2, 0.1, { ...o, type: 'square', gain: 0.02 * vel, decay: 0.05, sustain: 0 }); break;
    case 'horn': tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.07 * vel, attack: 0.06, decay: 0.3, sustain: 0.8, filter: 1500, q: 1, vibrato: 0.004, rev: 0.45 }); break;
    case 'guitar': tone(t, f, 0.4, { ...o, type: 'triangle', gain: 0.07 * vel, attack: 0.002, decay: 0.25, sustain: 0.1, filter: 2500 }); break;
    case 'organ': tone(t, f, dur, { ...o, type: 'sine', gain: 0.045 * vel, attack: 0.01, sustain: 0.9 }); tone(t, f * 2, dur, { ...o, type: 'sine', gain: 0.025 * vel, sustain: 0.9 }); tone(t, f * 3, dur, { ...o, type: 'sine', gain: 0.012 * vel, sustain: 0.9 }); break;
    case 'chipArp': tone(t, f, dur * 0.5, { ...o, type: 'square', gain: 0.025 * vel, sustain: 0.4, rev: 0.1 }); break;
    case 'stab': tone(t, f, 0.12, { ...o, type: 'sawtooth', gain: 0.045 * vel, attack: 0.002, decay: 0.1, sustain: 0, filter: 3000, q: 6 }); break;
    case 'strings': tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.03 * vel, attack: 0.25, decay: 0.3, sustain: 0.9, release: 0.4, filter: 1800, vibrato: 0.005, rev: 0.5 }); break;
    case 'acoustic': tone(t, f, dur * 0.8, { ...o, type: 'triangle', gain: 0.2 * vel, attack: 0.005, decay: 0.2, sustain: 0.3, rev: 0.1 }); break;
    case 'walking': tone(t, f, dur * 0.9, { ...o, type: 'triangle', gain: 0.2 * vel, attack: 0.005, decay: 0.15, sustain: 0.4, rev: 0.05 }); break;
    case 'tuba': tone(t, f, dur * 0.7, { ...o, type: 'sawtooth', gain: 0.09 * vel, attack: 0.02, sustain: 0.6, filter: 600, rev: 0.15 }); break;
    case 'chipBass': tone(t, f, dur * 0.8, { ...o, type: 'triangle', gain: 0.18 * vel, sustain: 0.7, rev: 0 }); break;
    case 'synthBass': tone(t, f, dur * 0.9, { ...o, type: 'sawtooth', gain: 0.1 * vel, attack: 0.003, decay: 0.15, sustain: 0.5, filter: 900, q: 5, rev: 0 }); tone(t, f / 2, dur, { ...o, type: 'sine', gain: 0.15 * vel, rev: 0 }); break;
    case 'cello': tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.07 * vel, attack: 0.05, sustain: 0.8, filter: 900, vibrato: 0.004, rev: 0.35 }); break;
    case 'pad': tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.018 * vel, attack: 0.6, decay: 0.5, sustain: 0.9, release: 0.8, filter: 1200, detune: 9, rev: 0.6 }); tone(t, f, dur, { ...o, type: 'sawtooth', gain: 0.018 * vel, attack: 0.6, sustain: 0.9, release: 0.8, filter: 1200, detune: -9, rev: 0.6 }); break;
    default: break;
  }
}
function drum(kind, t, vel, out) {
  const o = { out };
  switch (kind) {
    case 'kick': tone(t, 140, 0.18, { ...o, type: 'sine', gain: 0.55 * vel, decay: 0.15, sustain: 0, slide: 0.3 }); break;
    case 'snare': noise(t, 0.16, { ...o, type: 'highpass', freq: 1500, gain: 0.25 * vel, rev: 0.2 }); tone(t, 200, 0.08, { ...o, type: 'triangle', gain: 0.15 * vel, decay: 0.06, sustain: 0 }); break;
    case 'hat': noise(t, 0.04, { ...o, type: 'highpass', freq: 7000, gain: 0.1 * vel }); break;
    case 'ohat': noise(t, 0.2, { ...o, type: 'highpass', freq: 6000, gain: 0.08 * vel }); break;
    case 'clap': for (let i = 0; i < 3; i++) noise(t + i * 0.012, 0.09, { ...o, type: 'bandpass', freq: 1400, q: 1.2, gain: 0.2 * vel, rev: 0.25 }); break;
    case 'bodhran': tone(t, 90, 0.2, { ...o, type: 'sine', gain: 0.4 * vel, decay: 0.15, sustain: 0, slide: 0.7 }); noise(t, 0.05, { ...o, type: 'lowpass', freq: 900, gain: 0.15 * vel }); break;
    case 'brush': noise(t, 0.12, { ...o, type: 'bandpass', freq: 4000, q: 0.5, gain: 0.06 * vel, attack: 0.03 }); break;
    case 'tom': tone(t, 110, 0.4, { ...o, type: 'sine', gain: 0.45 * vel, decay: 0.3, sustain: 0, slide: 0.6, rev: 0.4 }); break;
    case 'cym': noise(t, 1.2, { ...o, type: 'highpass', freq: 5000, gain: 0.08 * vel, rev: 0.4 }); break;
    default: break;
  }
}
// Drum patterns: per subdivision step within a bar.
function drumStep(style, step, stepsPerBar, sub, bar, out) {
  const beat = step / sub, onBeat = step % sub === 0, t = out.t;
  const k = style.drums;
  const D = (n, v = 1) => drum(n, t, v, out.bus);
  if (k === 'none') return;
  if (k === 'house') { if (onBeat) D('kick'); if (step % sub === sub / 2) D('ohat', 0.8); else D('hat', 0.5); if (onBeat && (beat === 1 || beat === 3)) D('clap', 0.9); }
  else if (k === 'rock') { if (beat === 0 || beat === 2 || step === 5) D('kick'); if (onBeat && (beat === 1 || beat === 3)) D('snare'); if (step % 2 === 0) D('hat', 0.6); if (step === 0 && bar % 4 === 0) D('cym'); }
  else if (k === 'pop') { if (beat === 0 || beat === 2) D('kick'); if (onBeat && (beat === 1 || beat === 3)) D('snare', 0.8); D('hat', onBeat ? 0.5 : 0.3); }
  else if (k === 'waltz') { if (step === 0) D('kick', 0.7); else if (onBeat) D('brush', 1.2); }
  else if (k === 'bodhran') { if (step === 0 || step === 3 * sub / 2 * 2 / 2 * 2) D('bodhran', 1); else D('bodhran', onBeat ? 0.5 : 0.25); }
  else if (k === 'brush') { if (beat === 0 || beat === 2) D('kick', 0.5); if (onBeat && (beat === 1 || beat === 3)) D('snare', 0.4); D('brush'); }
  else if (k === 'march') { if (onBeat) D('snare', beat % 2 ? 0.35 : 0.5); if (beat === 0) D('kick', 0.6); if (step === stepsPerBar - 1) D('snare', 0.3); }
  else if (k === 'epic') { if (step === 0 || step === 6) D('tom', 1); if (step === 3 || step === 9) D('tom', 0.6); if (step === 0 && bar % 2 === 0) D('cym'); if (onBeat) D('hat', 0.3); }
}

class Song {
  constructor(styleName, seed) {
    const r = rng(seed * 7919 + 13);
    const st = STYLES[styleName] || STYLES.pub;
    this.st = st; this.r = r;
    this.bpm = r.range(st.bpm[0], st.bpm[1]);
    this.scale = SCALES[r.pick(st.scale)];
    this.root = 50 + r.int(0, 9); // D3 .. B3
    this.prog = r.pick(st.prog);
    this.prog2 = r.pick(st.prog);
    this.beats = st.beats; this.sub = st.sub;
    this.stepsPerBar = this.beats * this.sub;
    // Motif: rhythm + contour for 2 bars, then varied.
    const mk = () => {
      const n = [];
      for (let s = 0; s < this.stepsPerBar * 2; s++) {
        const strong = s % this.sub === 0;
        if (r.chance(strong ? 0.78 : 0.38)) n.push({ s, deg: r.int(-2, 6), len: r.chance(0.3) ? 2 : 1 });
      }
      return n;
    };
    this.motifA = mk(); this.motifB = mk();
  }
  deg(d, oct = 0) { const sc = this.scale, n = sc.length; const o = Math.floor(d / n); const i = ((d % n) + n) % n; return this.root + sc[i] + 12 * (o + oct); }
}

let song = null, timer = null, nextT = 0, step = 0, musicOut = null, curKey = '';
export function playMusic(style, seed = 1) {
  if (!ctx) return;
  const key = style + ':' + seed;
  if (key === curKey && timer) return;
  stopMusic(0.6);
  curKey = key;
  song = new Song(style, seed);
  musicOut = ctx.createGain(); musicOut.gain.value = 0.0001; musicOut.connect(musicBus);
  musicOut.gain.setTargetAtTime(1, ctx.currentTime + 0.1, 0.4);
  nextT = ctx.currentTime + 0.15; step = 0;
  const out = musicOut;
  timer = setInterval(() => schedule(out), 30);
}
export function stopMusic(fade = 0.5) {
  if (timer) clearInterval(timer);
  timer = null; curKey = '';
  if (musicOut && ctx) { const g = musicOut; g.gain.setTargetAtTime(0.0001, ctx.currentTime, fade / 3); setTimeout(() => g.disconnect(), fade * 1000 + 600); }
  musicOut = null;
}
function schedule(out) {
  if (!song || out !== musicOut) return;
  const st = song.st;
  const stepDur = 60 / song.bpm / song.sub;
  while (nextT < ctx.currentTime + 0.2) {
    const bar = Math.floor(step / song.stepsPerBar), s = step % song.stepsPerBar;
    const section = Math.floor(bar / 8) % 4; // A A B A
    const prog = section === 2 ? song.prog2 : song.prog;
    const chordDeg = prog[Math.floor(bar / 2) % prog.length] ?? prog[bar % prog.length];
    const swing = (s % 2 === 1) ? st.swing * stepDur : 0;
    const t = nextT + swing;
    const vel = s === 0 ? 1 : (s % song.sub === 0 ? 0.85 : 0.7);
    // melody
    const motif = section === 2 ? song.motifB : song.motifA;
    const ms = s + (bar % 2) * song.stepsPerBar;
    if (!(section === 3 && bar % 8 === 7)) {
      for (const n of motif) if (n.s === ms) {
        let d = n.deg + chordDeg;
        if (s % song.sub === 0) d = chordDeg + [0, 2, 4][Math.abs(n.deg) % 3]; // chord tone on strong steps
        if (bar % 8 >= 4) d += (section === 1 ? 2 : 0);
        inst(st.lead, t, song.deg(d, 1), stepDur * n.len * 0.95, vel, out);
      }
    }
    // comp / chords
    const tri = [0, 2, 4].map((x) => song.deg(chordDeg + x, 0));
    if (st.comp === 'organ' || st.comp === 'strings') {
      if (s === 0) tri.forEach((m) => inst(st.comp, t, m, stepDur * song.stepsPerBar * 0.95, 0.8, out));
      if (st.drums === 'waltz' && s % song.sub === 0 && s > 0) tri.forEach((m) => inst('organ', t, m + 12, stepDur * 0.8, 0.5, out));
    } else if (st.comp === 'chipArp') {
      inst('chipArp', t, tri[s % 3] + 12, stepDur, 0.8, out);
    } else if (st.comp === 'stab') {
      if (s % 4 === 2 || s === 7 || s === 14) tri.forEach((m) => inst('stab', t, m + 12, stepDur, 0.9, out));
    } else if (st.comp === 'guitar') {
      if (s % song.sub === 0) { tri.forEach((m, i) => inst('guitar', t + i * 0.012, m, stepDur * 2, 0.7, out)); }
    }
    if (st.pad && s === 0 && bar % 2 === 0) tri.forEach((m) => inst('pad', t, m + 12, stepDur * song.stepsPerBar * 2, 1, out));
    // bass
    const root = song.deg(chordDeg, -1);
    const b = st.bass;
    if (b === 'synthBass') { if (s % 2 === 0) inst(b, t, root + (s % 8 === 6 ? 12 : 0), stepDur * 1.6, vel, out); }
    else if (b === 'walking') { if (s % song.sub === 0) { const w = [0, 2, 4, 5][(s / song.sub) % 4]; inst(b, t, song.deg(chordDeg + w, -1), stepDur * song.sub, vel, out); } }
    else if (b === 'tuba') { if (s === 0) inst(b, t, root, stepDur * 2, 1, out); }
    else if (b === 'chipBass') { if (s % song.sub === 0) inst(b, t, root + ((s / song.sub) % 2 ? 7 : 0), stepDur * song.sub, vel, out); }
    else { if (s === 0 || (s === song.stepsPerBar / 2)) inst(b, t, s === 0 ? root : root + 7, stepDur * song.sub * 1.5, vel, out); }
    drumStep(st, s, song.stepsPerBar, song.sub, bar, { t, bus: out });
    nextT += stepDur; step++;
  }
}
export function musicStyleForVenue(venue, boss) {
  if (boss === 'mega') return 'mega';
  if (boss) return 'boss';
  return { pub: 'pub', tivoli: 'tivoli', park: 'park', club: 'club', barn: 'barn', range: 'range', arena: 'mega' }[venue] || 'pub';
}
export function vibrate(ms) { if (settings.vibrate && navigator.vibrate) try { navigator.vibrate(ms); } catch { /* ignore */ } }
export { clamp };
