// Music, sound effects and vibration. Everything is synthesised, and one button switches it all.
import { read, write } from './storage.js';

const KEY = 'truedle.sound';
const BAR = 12; // seconds per chord
// Am, Bb over a held A, Fm, E: the half steps between them keep the tension unresolved.
// Pad voices first, then the notes a lone piano may pick from.
const CHORDS = [
  { pad: [55, 110, 130.81, 164.81], notes: [220, 261.63, 329.63] },
  { pad: [55, 116.54, 146.83, 174.61], notes: [233.08, 293.66, 349.23] },
  { pad: [43.65, 103.83, 130.81, 174.61], notes: [207.65, 261.63, 349.23] },
  { pad: [41.2, 82.41, 123.47, 164.81], notes: [207.65, 246.94, 329.63] },
];

let enabled = read(KEY, true);
let ctx;
let out;
let padFilter;
let room;
let nextBar = 0;
let bar = 0;

export const isOn = () => enabled;

export function toggle() {
  enabled = !enabled;
  write(KEY, enabled);
  if (enabled) unlock();
  else ctx?.suspend();
  return enabled;
}

/** Browsers only allow sound after a tap, so call this from a click handler. */
export function unlock() {
  if (!enabled) return;
  if (!ctx) build();
  ctx.resume();
}

function build() {
  ctx = new AudioContext();
  out = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 6 });
  out.connect(ctx.destination);
  room = new ConvolverNode(ctx, { buffer: hall() });
  room.connect(new GainNode(ctx, { gain: 0.5 })).connect(out);
  padFilter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 290, Q: 0.6 });
  padFilter.connect(out);
  padFilter.connect(room);
  // The pad slowly opens and closes
  const breath = new OscillatorNode(ctx, { frequency: 0.045 });
  breath.connect(new GainNode(ctx, { gain: 110 })).connect(padFilter.frequency);
  breath.start();
  nextBar = ctx.currentTime + 0.1;
  setInterval(() => {
    if (ctx.state === 'running' && ctx.currentTime > nextBar - 1.5) playBar();
  }, 500);
  playBar();
}

// Echo of a bare concrete room
function hall() {
  const length = ctx.sampleRate * 3.5;
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      smooth += (Math.random() * 2 - 1 - smooth) * 0.25;
      data[i] = smooth * (1 - i / length) ** 3;
    }
  }
  return buffer;
}

function playBar() {
  const start = Math.max(nextBar, ctx.currentTime);
  const { pad, notes } = CHORDS[bar % CHORDS.length];
  for (const frequency of pad) {
    for (const detune of [-5, 5]) {
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.045, start + 4);
      gain.gain.setValueAtTime(0.045, start + BAR - 1);
      gain.gain.linearRampToValueAtTime(0, start + BAR + 4);
      const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency, detune });
      osc.connect(gain).connect(padFilter);
      osc.start(start);
      osc.stop(start + BAR + 4);
    }
  }
  for (const beat of [2.5, 8]) {
    if (Math.random() < 0.65) piano(notes[Math.floor(Math.random() * notes.length)], start + beat + Math.random() * 0.3, 0.07, 5);
  }
  // A slow, distant heartbeat
  for (let beat = 0; beat < BAR; beat += 3) {
    tone(68, start + beat, 0.13, 0.3, out, 'triangle');
    tone(60, start + beat + 0.32, 0.09, 0.35, out, 'triangle');
  }
  bar++;
  nextBar = start + BAR;
}

function tone(frequency, at, volume, length, output, type = 'sine') {
  const gain = new GainNode(ctx, { gain: 0 });
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  const osc = new OscillatorNode(ctx, { type, frequency });
  osc.connect(gain).connect(output);
  osc.start(at);
  osc.stop(at + length);
  return osc;
}

function piano(frequency, at, volume, length) {
  for (const output of [out, room]) {
    tone(frequency, at, volume, length, output);
    tone(frequency * 2, at, volume * 0.3, length * 0.5, output);
    tone(frequency * 3, at, volume * 0.12, length * 0.25, output);
  }
}

function thump(from, to, volume, length) {
  tone(from, ctx.currentTime, volume, length, out).frequency.exponentialRampToValueAtTime(to, ctx.currentTime + length);
}

const audible = () => enabled && ctx;

export function click() {
  if (audible()) thump(260, 90, 0.3, 0.07);
}

export function stamp() {
  if (!audible()) return;
  thump(150, 42, 0.6, 0.24);
  thump(620, 120, 0.25, 0.05);
}

// Two clear rising notes
export function right() {
  if (!audible()) return;
  piano(659.25, ctx.currentTime, 0.16, 0.9);
  piano(880, ctx.currentTime + 0.13, 0.18, 1.6);
}

// Two low notes a semitone apart, falling
export function wrong() {
  if (enabled) navigator.vibrate?.([70, 40, 110]);
  if (!audible()) return;
  for (const [frequency, delay] of [[155.56, 0], [146.83, 0], [110, 0.2], [103.83, 0.2]]) {
    tone(frequency, ctx.currentTime + delay, 0.16, 1.1, out, 'triangle');
    tone(frequency * 2, ctx.currentTime + delay, 0.07, 0.9, room, 'triangle');
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) ctx?.suspend();
  else if (enabled) ctx?.resume();
});
