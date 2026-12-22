import type { Stroke } from './pluck';

/**
 * Finds the moment of each strum. It watches two bands: the body of the
 * guitar below 900 Hz and pick noise above 5 kHz. The metronome click sits
 * between them, so it is not mistaken for a strum.
 */
export class OnsetDetector {
  private hop: number;
  private low = [0, 0, 0, 0];
  private high = [0, 0, 0, 0];
  private aLow: number;
  private aHigh: number;
  private eLow = 0; private eHigh = 0; private count = 0;
  private pastLow: number[] = []; private pastHigh: number[] = [];
  private last = -1;

  constructor(private sampleRate: number) {
    this.hop = Math.round(sampleRate * 0.005);
    this.aLow = 1 - Math.exp((-2 * Math.PI * 900) / sampleRate);
    this.aHigh = 1 - Math.exp((-2 * Math.PI * 5000) / sampleRate);
  }

  /** `end` is the audio-clock time of the last sample. Returns onset times. */
  process(samples: Float32Array, end: number, gate: number): number[] {
    const found: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      let l = samples[i], h = samples[i];
      for (let k = 0; k < 4; k++) {
        l = this.low[k] += this.aLow * (l - this.low[k]);
        h -= this.high[k] += this.aHigh * (h - this.high[k]);
      }
      this.eLow += l * l; this.eHigh += h * h;
      if (++this.count < this.hop) continue;
      const lo = Math.sqrt(this.eLow / this.hop), hi = Math.sqrt(this.eHigh / this.hop);
      this.eLow = this.eHigh = this.count = 0;
      const t = end - (samples.length - 1 - i) / this.sampleRate - 0.005;
      if (this.pastLow.length >= 12) {
        const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
        const body = lo > gate && lo > Math.max(...this.pastLow) * 1.35;
        const pick = hi > gate * 0.12 && lo > gate * 0.5 && hi > mean(this.pastHigh) * 4 && hi > Math.max(...this.pastHigh) * 1.6;
        if ((body || pick) && t - this.last > 0.09) { this.last = t; found.push(t); }
        this.pastLow.shift(); this.pastHigh.shift();
      }
      this.pastLow.push(lo); this.pastHigh.push(hi);
    }
    return found;
  }
}

export interface Pattern {
  id: string; name: string; about: string; stepsPerBeat: 2 | 3 | 4; steps: { stroke: Stroke | null; accent: boolean }[]; bpm: number;
}
const p = (id: string, name: string, stepsPerBeat: 2 | 3 | 4, bpm: number, text: string, about: string): Pattern => ({
  id, name, stepsPerBeat, bpm, about,
  steps: text.split(' ').map((t) => ({ stroke: t[0] === '.' ? null : (t[0] as Stroke), accent: t.endsWith('!') })),
});
export const PATTERNS: Pattern[] = [
  p('downs', 'Four downs', 2, 70, 'D . D . D . D .', 'One down-strum on every beat. Use it to learn a new chord change.'),
  p('eighths', 'Down and up', 2, 70, 'D U D U D U D U', 'Your hand never stops. Down on the beat, up in between.'),
  p('campfire', 'Campfire', 2, 80, 'D . D U . U D U', 'Fits hundreds of songs. Your hand still goes down on beat 3, but misses the strings.'),
  p('accents', 'Accent 2 and 4', 2, 80, 'D U D! U D U D! U', 'Same strums, but hit beats 2 and 4 harder. This makes it groove.'),
  p('chuck', 'Bass and short strum', 2, 84, 'B . S! . B . S! .', 'Bass note on 1 and 3, short accented strum on 2 and 4. The laid-back feel of Banana Pancakes.'),
  p('muted', 'Strum with chucks', 2, 80, 'D . X! U . U X! U', 'Beats 2 and 4 are muted hits that sound like a snare drum.'),
  p('palm', 'Palm-muted eighths', 2, 84, 'P P P P P P P P', 'Low and tight. Good for a quiet verse before a loud chorus.'),
  p('sixteenths', 'Sixteenth groove', 4, 66, 'D . D U . U D U D . D U . U D U', 'The campfire shape at double speed. Start slowly.'),
  p('waltz', 'Waltz', 2, 90, 'D! . D U D U', 'Three beats in each bar, with the first one strongest.'),
  p('sway', 'Swaying six', 3, 62, 'D! D U D! D U', 'Six even counts in each bar, with 1 and 4 hit harder. The sway of In the Aeroplane Over the Sea.'),
  p('picked', 'Picked chord', 2, 65, 'B 3 2 1 2 3 2 3', 'One string at a time, letting every note ring into the next.'),
];
export const patternOf = (id: string) => PATTERNS.find((x) => x.id === id) ?? PATTERNS[0];
export const beatsIn = (x: Pattern) => x.steps.length / x.stepsPerBeat;

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
export interface TimingReport { expected: number; hit: number; extra: number; spreadMs: number; perStep: (number | null)[]; drift: 'faster' | 'slower' | null }

/**
 * Compares strums with the pattern. Every computer adds its own fixed audio
 * delay (Bluetooth a lot of it), so the delay that explains the most strums
 * is found first and removed. What is left is how evenly you play.
 */
export class TimingJudge {
  private due: { step: number; at: number }[] = [];
  private onsets: number[] = [];
  private now = 0;
  constructor(private steps: number, private stepSeconds: number) {}
  expect(step: number, at: number) { this.due.push({ step, at }); if (this.due.length > 96) this.due.shift(); }
  heard(at: number) { this.onsets.push(at); if (this.onsets.length > 160) this.onsets.shift(); }
  /** Strokes older than this moment can be judged. */
  expire(now: number) { this.now = now; }

  private match(due: { step: number; at: number }[], lag: number) {
    const reach = Math.min(0.14, this.stepSeconds * 0.48);
    const free = [...this.onsets];
    const hits: { step: number; off: number }[] = [];
    for (const d of due) {
      let best = -1;
      free.forEach((t, i) => { const e = Math.abs(t - d.at - lag); if (e < reach && (best < 0 || e < Math.abs(free[best] - d.at - lag))) best = i; });
      if (best >= 0) hits.push({ step: d.step, off: free.splice(best, 1)[0] - d.at });
    }
    return hits;
  }

  report(): TimingReport {
    const due = this.due.filter((d) => d.at < this.now - 0.5);
    let hits: { step: number; off: number }[] = [], bestScore = -Infinity;
    for (let lag = -0.04; lag <= 0.4; lag += 0.02) {
      const h = this.match(due, lag);
      const error = h.reduce((a, x) => a + Math.abs(x.off - lag), 0);
      // Prefer many hits, then a close fit, then a short delay.
      const score = h.length - error * 4 - Math.abs(lag - 0.05) * due.length * 0.25;
      if (score > bestScore) { bestScore = score; hits = h; }
    }
    const lag = median(hits.map((h) => h.off));
    const off = hits.map((h) => ({ ...h, off: (h.off - lag) * 1000 }));
    const from = due[0]?.at ?? 0, to = due[due.length - 1]?.at ?? 0;
    const inRange = this.onsets.filter((t) => t - lag > from - 0.1 && t - lag < to + 0.1).length;
    const third = Math.floor(off.length / 3);
    const shift = third >= 4 ? median(off.slice(-third).map((h) => h.off)) - median(off.slice(0, third).map((h) => h.off)) : 0;
    return {
      expected: due.length, hit: hits.length, extra: Math.max(0, inRange - hits.length),
      spreadMs: median(off.map((h) => Math.abs(h.off))),
      perStep: Array.from({ length: this.steps }, (_, s) => { const own = off.filter((h) => h.step === s).map((h) => h.off); return own.length >= 2 ? median(own) : null; }),
      drift: shift < -30 ? 'faster' : shift > 30 ? 'slower' : null,
    };
  }
}
