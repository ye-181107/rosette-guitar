import FFT from 'fft.js';
import { midiToFreq, mod12 } from './notes';

export const CHROMA_WINDOW = 16384;

const cache = new Map<number, { fft: FFT; win: Float32Array; out: number[]; input: Float32Array }>();
function tools(size: number) {
  let t = cache.get(size);
  if (!t) {
    const fft = new FFT(size);
    const win = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    t = { fft, win, out: fft.createComplexArray(), input: new Float32Array(size) };
    cache.set(size, t);
  }
  return t;
}

export function magnitudes(buf: Float32Array): Float32Array {
  const { fft, win, out, input } = tools(buf.length);
  for (let i = 0; i < buf.length; i++) input[i] = buf[i] * win[i];
  fft.realTransform(out, input);
  const mags = new Float32Array(buf.length / 2);
  for (let i = 0; i < mags.length; i++) mags[i] = Math.hypot(out[2 * i], out[2 * i + 1]) / buf.length;
  return mags;
}

/** How strongly each of the 12 notes is present, normalised to length 1. */
export function chroma(buf: Float32Array, sampleRate: number, a4 = 440): Float32Array {
  const mags = magnitudes(buf);
  const hz = sampleRate / buf.length;
  const c = new Float32Array(12);
  for (let midi = 40; midi <= 79; midi++) {
    const f = midiToFreq(midi, a4);
    const lo = Math.max(1, Math.floor((f * 2 ** (-0.35 / 12)) / hz));
    const hi = Math.ceil((f * 2 ** (0.35 / 12)) / hz);
    let peak = 0;
    for (let b = lo; b <= hi; b++) peak = Math.max(peak, mags[b]);
    c[mod12(midi)] += Math.sqrt(peak);
  }
  const min = Math.min(...c);
  let norm = 0;
  for (let i = 0; i < 12; i++) { c[i] -= min; norm += c[i] * c[i]; }
  norm = Math.sqrt(norm) || 1;
  return c.map((v) => v / norm);
}

/** Expected chroma of a voicing, including the first overtones of each string. */
export function chordTemplate(midi: number[]): Float32Array {
  const c = new Float32Array(12);
  const overtones: [number, number][] = [[0, 1], [12, 0.6], [19, 0.4], [24, 0.3], [28, 0.2]];
  for (const m of midi) for (const [up, w] of overtones) if (m + up <= 79) c[mod12(m + up)] += w;
  const s = c.map(Math.sqrt);
  const min = Math.min(...s);
  const d = s.map((v) => v - min);
  const norm = Math.sqrt(d.reduce((a, v) => a + v * v, 0)) || 1;
  return d.map((v) => v / norm);
}

export const similarity = (a: Float32Array, b: Float32Array) => a.reduce((s, v, i) => s + v * b[i], 0);

/**
 * Decides which of two chords is sounding and reports when it switches.
 * Comparing only two candidates is far more dependable than naming any chord.
 */
export class ChangeCounter {
  current: 0 | 1 | null = null;
  changes = 0;
  private pending: 0 | 1 | null = null;
  private pendingMs = 0;
  private templates: [Float32Array, Float32Array];

  constructor(a: number[], b: number[]) { this.templates = [chordTemplate(a), chordTemplate(b)]; }

  push(c: Float32Array | null, dtMs: number): boolean {
    if (!c) { this.pending = null; this.pendingMs = 0; return false; }
    const a = similarity(c, this.templates[0]), b = similarity(c, this.templates[1]);
    const lead: 0 | 1 | null = Math.max(a, b) > 0.7 && Math.abs(a - b) > 0.04 ? (a > b ? 0 : 1) : null;
    if (lead === null || lead === this.current) { this.pending = null; this.pendingMs = 0; return false; }
    if (lead !== this.pending) { this.pending = lead; this.pendingMs = 0; return false; }
    this.pendingMs += dtMs;
    if (this.pendingMs < 90) return false;
    const changed = this.current !== null;
    this.current = lead; this.pending = null; this.pendingMs = 0;
    if (changed) this.changes++;
    return changed;
  }
}

/** Waits for one particular chord, so a song can move on when you have played it. */
export class ChordFollower {
  private heldMs = 0;
  private target: Float32Array;
  private previous: Float32Array | null;
  constructor(target: number[], previous: number[] | null) { this.target = chordTemplate(target); this.previous = previous && chordTemplate(previous); }
  push(c: Float32Array | null, dtMs: number): boolean {
    const fit = c ? similarity(c, this.target) : 0;
    const ok = c !== null && fit > 0.74 && (!this.previous || fit > similarity(c, this.previous) + 0.04);
    this.heldMs = ok ? this.heldMs + dtMs : 0;
    return this.heldMs > 110;
  }
}
