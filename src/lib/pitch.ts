import { PitchDetector } from 'pitchy';
import { freqToMidi } from './notes';

export const PITCH_WINDOW = 4096;
const MIN_FREQ = 60, MAX_FREQ = 1400, MIN_CLARITY = 0.9;

export const rms = (buf: Float32Array) => {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
};

/** Takes away hiss and the highest overtones. Small phone mics are quiet, and hiss hides the pitch first. */
function smooth(buf: Float32Array, out: Float32Array, sampleRate: number) {
  const w = (2 * Math.PI * 1200) / sampleRate, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
  const b0 = (1 - c) / 2 / a0, b1 = 2 * b0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i], y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y;
  }
  return out;
}

/**
 * How loud a sound must be to count. The normal limit suits a laptop. Phones
 * often deliver a much quieter signal, so in a quiet recording the limit comes
 * down to just above the noise of the room. It never goes above the normal one.
 */
export class NoiseGate {
  /** Quietest moment of each of the last 12 seconds. */
  private quietest: number[] = [];
  private inSecond = Infinity;
  private ms = 0;
  push(level: number, dtMs: number, normal: number) {
    // Exact silence is a mic that is still starting, not a quiet room.
    if (level > 1e-6) this.inSecond = Math.min(this.inSecond, level);
    this.ms += dtMs;
    if (this.ms >= 1000) { if (this.inSecond < Infinity) this.quietest = [...this.quietest, this.inSecond].slice(-12); this.ms = 0; this.inSecond = Infinity; }
    const floor = Math.min(this.inSecond, ...this.quietest), limit = (times: number) => Math.min(normal, Math.max(normal / 10, floor * times));
    // A pitch also has to be clear, so it may be closer to the noise than a strum.
    return { sound: limit(4), pitch: limit(1.5) };
  }
}

export function createPitchFinder(size = PITCH_WINDOW) {
  const detector = PitchDetector.forFloat32Array(size), smoothed = new Float32Array(size);
  return (buf: Float32Array, sampleRate: number, gate: number): number | null => {
    if (rms(buf) < gate) return null;
    const [freq, clarity] = detector.findPitch(smooth(buf, smoothed, sampleRate), sampleRate);
    return clarity >= MIN_CLARITY && freq >= MIN_FREQ && freq <= MAX_FREQ ? freq : null;
  };
}

export interface HeardNote {
  /** Increases by one on every new pluck, so repeated notes can be told apart. */
  id: number;
  midi: number;
  freq: number;
  /** Distance from the nearest note, -50 to 50. */
  cents: number;
  /** False once the string has died away; the last note stays on screen. */
  ringing: boolean;
}

/**
 * Turns raw frame-by-frame pitches into steady notes. A pitch must hold for a
 * few frames before it counts, and the reading is a median, so one bad frame
 * never makes the display jump.
 */
export class NoteTracker {
  note: HeardNote | null = null;
  private recent: number[] = [];
  private candidate = -1;
  private candidateFrames = 0;
  private silentMs = 0;
  private lastLevel = 0;
  private sinceStart = 0;
  private sinceAttack = 0;
  private sinceHeard = 0;

  push(freq: number | null, level: number, dtMs: number, a4: number): HeardNote | null {
    this.sinceStart += dtMs; this.sinceAttack += dtMs; this.sinceHeard += dtMs;
    const attack = level > this.lastLevel * 1.6 && level > 0.0006;
    if (level > this.lastLevel * 1.2) this.sinceAttack = 0;
    // While a note fades, other strings that ring along can make it look exactly one or two octaves away. Without a new pluck, that is not a new note.
    if (freq !== null && this.note && this.sinceAttack > 350 && this.sinceHeard < 2500) {
      const apart = Math.abs(freqToMidi(freq, a4) - this.note.midi);
      if ([12, 19, 24].some((o) => Math.abs(apart - o) < 0.5)) freq = null;
    }
    // Follow peaks at once and forget them slowly.
    this.lastLevel = Math.max(level, this.lastLevel * Math.exp(-dtMs / 120));

    if (freq === null) {
      this.silentMs += dtMs;
      if (this.silentMs > 180 && this.note?.ringing) this.note = { ...this.note, ringing: false };
      if (this.silentMs > 180) { this.recent = []; this.candidate = -1; this.candidateFrames = 0; }
      return this.note;
    }
    this.silentMs = 0;
    const exact = freqToMidi(freq, a4);
    const current = this.note?.ringing ? this.note : null;
    // Hysteresis: a sounding note keeps its name until the pitch is clearly past halfway.
    const midi = current && Math.abs(exact - current.midi) < 0.6 ? current.midi : Math.round(exact);

    if (midi === this.candidate) this.candidateFrames++;
    else { this.candidate = midi; this.candidateFrames = 1; if (!current || midi !== current.midi) this.recent = []; }
    this.recent.push(exact);
    if (this.recent.length > 9) this.recent.shift();
    if (this.candidateFrames < 3) return this.note;

    const sorted = [...this.recent].sort((a, b) => a - b);
    const mid = sorted[sorted.length >> 1];
    const isNew = !current || current.midi !== midi || (attack && this.sinceStart > 150);
    if (isNew) this.sinceStart = 0;
    this.sinceHeard = 0;
    this.note = {
      id: (this.note?.id ?? 0) + (isNew ? 1 : 0),
      midi, freq: a4 * 2 ** ((mid - 69) / 12), cents: (mid - midi) * 100, ringing: true,
    };
    return this.note;
  }

  reset() {
    this.note = null; this.recent = []; this.candidate = -1; this.candidateFrames = 0;
    this.silentMs = 0; this.lastLevel = 0; this.sinceAttack = this.sinceHeard = 0;
  }
}
