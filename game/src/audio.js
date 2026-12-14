// Stillwater Ledger — all sound is synthesized with WebAudio; no assets.
// A tiny synth: plucks, splashes (filtered noise), reel clicks, a catch
// arpeggio, and a soft ambient bed of water + occasional birdsong.

let ctx = null;
let master = null;
let muted = false;
let ambientOn = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    startAmbient();
  } catch (e) { ctx = null; }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.55;
  return muted;
}
export const isMuted = () => muted;

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noise(dur, vol, filterFreq, type = 'lowpass', delay = 0, sweepTo = null) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, (dur * ctx.sampleRate) | 0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(filterFreq, t0);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  cast()   { noise(0.35, 0.10, 900, 'bandpass', 0, 2400); },
  splash(big = false) { noise(big ? 0.5 : 0.28, big ? 0.30 : 0.16, 1400, 'lowpass'); tone(220, 0.18, 'sine', 0.06, 90); },
  plip()   { tone(660, 0.09, 'sine', 0.10, 330); },
  nibble() { tone(880, 0.06, 'triangle', 0.08, 620); },
  bite()   { tone(1180, 0.14, 'triangle', 0.20); tone(1560, 0.18, 'triangle', 0.16, null, 0.09); noise(0.2, 0.14, 1600); },
  hook()   { noise(0.25, 0.22, 1800); tone(340, 0.2, 'sawtooth', 0.05, 520); },
  reelTick(){ tone(1900 + Math.random() * 500, 0.03, 'square', 0.035); },
  surge()  { noise(0.45, 0.18, 700, 'bandpass', 0, 1800); },
  snap()   { tone(1400, 0.12, 'square', 0.14, 200); noise(0.2, 0.2, 3000, 'highpass'); },
  escape() { tone(520, 0.35, 'sine', 0.12, 210); noise(0.4, 0.14, 1100); },
  coin()   { tone(1320, 0.08, 'square', 0.07); tone(1760, 0.14, 'square', 0.07, null, 0.07); },
  buy()    { tone(880, 0.09, 'triangle', 0.14); tone(1174, 0.09, 'triangle', 0.14, null, 0.08); tone(1568, 0.16, 'triangle', 0.14, null, 0.16); },
  deny()   { tone(220, 0.16, 'square', 0.08); tone(185, 0.2, 'square', 0.08, null, 0.12); },
  ui()     { tone(740, 0.05, 'triangle', 0.07); },
  catchFanfare(rarity = 0) {
    const base = [523, 659, 784, 1046, 1318];
    const n = 3 + Math.min(2, rarity);
    for (let i = 0; i < n; i++) tone(base[i], 0.34, 'triangle', 0.16, null, i * 0.11);
    if (rarity >= 3) { tone(1568, 0.6, 'sine', 0.14, null, n * 0.11); noise(0.7, 0.05, 6000, 'highpass', n * 0.11); }
  },
  quest()  { [784, 988, 1174].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, null, i * 0.09)); },
  dayEnd() { [392, 330, 262].forEach((f, i) => tone(f, 0.5, 'sine', 0.12, null, i * 0.22)); },
};

function startAmbient() {
  if (!ctx || ambientOn) return;
  ambientOn = true;
  // Water bed: looped brown-ish noise through a slow LFO filter.
  const len = ctx.sampleRate * 3;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 480;
  const g = ctx.createGain(); g.gain.value = 0.05;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
  const lfoG = ctx.createGain(); lfoG.gain.value = 180;
  lfo.connect(lfoG).connect(f.frequency);
  src.connect(f).connect(g).connect(master);
  src.start(); lfo.start();
  // Occasional birdsong / frog croak, scheduled loosely.
  const chirp = () => {
    if (!ctx) return;
    if (!muted && Math.random() < 0.75) {
      const f0 = 2100 + Math.random() * 1400;
      tone(f0, 0.09, 'sine', 0.035, f0 * 1.25);
      tone(f0 * 1.1, 0.08, 'sine', 0.03, f0 * 0.9, 0.13);
    }
    setTimeout(chirp, 3500 + Math.random() * 7000);
  };
  setTimeout(chirp, 1800);
}
