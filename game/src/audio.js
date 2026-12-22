// audio.js — every sound is synthesised with WebAudio: engine hum that tracks
// the player's speed, countdown beeps, item jingles, a boost whoosh, soap
// slips, bumps and the finish fanfare. No audio files, no network.

let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

// Browsers only allow audio after a user gesture, so the context is created
// lazily on the first start / key press and resumed if it was suspended.
export function ensureAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    // The engine is a sawtooth through a low-pass filter, always running
    // while racing; its pitch follows the player's speed.
    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 700;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(master);
    engineOsc.start();
  }
  if (ctx.state === "suspended") ctx.resume();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}
export function isMuted() { return muted; }

// speed01: 0..1 of top speed. Called every frame while racing.
export function engineSound(speed01, racing) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(70 + speed01 * 190, t, 0.05);
  engineGain.gain.setTargetAtTime(racing ? 0.035 + speed01 * 0.05 : 0, t, 0.08);
}

function tone(freq, dur, type = "sine", vol = 0.18, delay = 0, slideTo = null) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, filterFreq, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  countdown(final) { tone(final ? 880 : 440, final ? 0.45 : 0.18, "square", 0.12); },
  pickup() { tone(660, 0.1, "triangle", 0.16); tone(990, 0.14, "triangle", 0.16, 0.07); },
  boost() { noiseBurst(0.5, 0.22, 900); tone(220, 0.45, "sawtooth", 0.07, 0, 660); },
  soapDrop() { tone(520, 0.16, "sine", 0.14, 0, 240); },
  slip() { tone(900, 0.4, "sine", 0.15, 0, 180); noiseBurst(0.25, 0.08, 2400); },
  shield() { tone(520, 0.25, "sine", 0.13); tone(780, 0.3, "sine", 0.11, 0.08); },
  bump() { noiseBurst(0.12, 0.2, 300); tone(90, 0.14, "sine", 0.2); },
  lap() { tone(784, 0.12, "triangle", 0.16); tone(1046, 0.2, "triangle", 0.16, 0.1); },
  finish(win) {
    const notes = win ? [523, 659, 784, 1046, 784, 1046] : [392, 440, 523, 440];
    notes.forEach((f, i) => tone(f, 0.28, "triangle", 0.18, i * 0.16));
  },
};
