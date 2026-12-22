import { PitchDetector } from 'pitchy';
import { freqToMidi } from './notes';

export const PITCH_WINDOW = 4096;
const MIN_FREQ = 60, MAX_FREQ = 1400, MIN_CLARITY = 0.9;

export const rms = (buf: Float32Array) => {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
};

export function createPitchFinder(size = PITCH_WINDOW) {
  const detector = PitchDetector.forFloat32Array(size);
  return (buf: Float32Array, sampleRate: number, gate: number): number | null => {
    if (rms(buf) < gate) return null;
    const [freq, clarity] = detector.findPitch(buf, sampleRate);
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

  push(freq: number | null, level: number, dtMs: number, a4: number): HeardNote | null {
    this.sinceStart += dtMs;
    const attack = level > this.lastLevel * 1.6 && level > 0.004;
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
    this.note = {
      id: (this.note?.id ?? 0) + (isNew ? 1 : 0),
      midi, freq: a4 * 2 ** ((mid - 69) / 12), cents: (mid - midi) * 100, ringing: true,
    };
    return this.note;
  }

  reset() {
    this.note = null; this.recent = []; this.candidate = -1; this.candidateFrames = 0;
    this.silentMs = 0; this.lastLevel = 0;
  }
}
