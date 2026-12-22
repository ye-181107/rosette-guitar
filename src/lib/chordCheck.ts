import { chordTemplate, chroma, similarity } from './chroma';
import { voicingNotes, voicings, type ChordId, type Voicing } from './chords';
import type { Frame } from './engine';
import { mod12, STANDARD } from './notes';

/** Chords a strum is compared with, to tell the right one from a similar one. */
const RIVALS = Array.from({ length: 12 }, (_, root) => ['major', 'minor', '7', 'm7', 'maj7', 'sus2', 'sus4'].map((quality) => {
  const id: ChordId = { root, quality }, notes = voicingNotes(voicings(id)[0]).map((n) => n.midi);
  return { id, pcs: chordTemplate(notes), set: [...new Set(notes.map(mod12))].sort((a, b) => a - b).join() };
})).flat();

export interface Verdict {
  fit: number; lead: number; rival: ChordId | null;
  /** Strongest note that is not in the chord, and the chord note that is weakest, each against what a clean strum gives. */
  extra: { pc: number; by: number }; missing: { pc: number; share: number };
}

/**
 * How well a strum matches one chord. A real guitar is rarely tuned perfectly,
 * so it tries a few small tuning offsets and keeps the clearest.
 */
export function compare(samples: Float32Array, sampleRate: number, voicing: Voicing, a4 = 440): Verdict {
  const notes = voicingNotes(voicing).map((n) => n.midi), want = chordTemplate(notes);
  const set = [...new Set(notes.map(mod12))].sort((a, b) => a - b).join();
  let best: Verdict = { fit: -1, lead: -1, rival: null, extra: { pc: 0, by: 0 }, missing: { pc: 0, share: 1 } };
  const inside = new Set(notes.map(mod12));
  let clearest = -1;
  for (const cents of [0, -15, 15, -30, 30]) {
    const heard = chroma(samples, sampleRate, a4 * 2 ** (cents / 1200));
    const fit = similarity(heard, want);
    let rival: ChordId | null = null, top = -1;
    for (const r of RIVALS) { if (r.set === set) continue; const s = similarity(heard, r.pcs); if (s > top) { top = s; rival = r.id; } }
    const clear = Math.max(fit, top);
    if (clear > clearest + 0.01) { clearest = clear; 
      const extra = { pc: 0, by: -1 }, missing = { pc: 0, share: 9 };
      for (let pc = 0; pc < 12; pc++) {
        if (inside.has(pc)) { const share = heard[pc] / want[pc]; if (share < missing.share) { missing.pc = pc; missing.share = share; } }
        else if (heard[pc] - want[pc] > extra.by) { extra.pc = pc; extra.by = heard[pc] - want[pc]; }
      }
      best = { fit, lead: fit - top, rival, extra, missing };
    }
  }
  return best;
}

/** Limits measured on simulated strums that were out of tune, uneven and noisy: about 99% of right chords pass. */
export const isRight = (v: Verdict) => v.fit > 0.76 && v.lead > -0.06 && v.extra.by < 0.28 && v.missing.share > 0.12;

export type Result = { kind: 'right' } | { kind: 'wrong'; verdict: Verdict } | { kind: 'unclear' };
/** Listens for a strum, waits until the old sound has left the window, then judges it while it rings. */
export class StrumJudge {
  private age = -1;
  private sinceStrum = 0;
  private next = 0;
  private good = 0;
  private last: Verdict | null = null;
  constructor(private voicing: Voicing) {}
  reset() { this.age = -1; }
  push(f: Pick<Frame, 'samples' | 'sampleRate' | 'loud' | 'muted' | 'dtMs' | 'onsets'>, a4 = 440): Result | null {
    if (f.muted) { this.reset(); return null; }
    if (f.onsets.length) {
      this.sinceStrum = 0;
      if (this.age < 0) { this.age = 0; this.next = 370; this.good = 0; this.last = null; return null; }
    }
    if (this.age < 0) return null;
    this.age += f.dtMs; this.sinceStrum += f.dtMs;
    if (f.loud && this.age >= this.next) {
      this.next += 90;
      this.last = compare(f.samples, f.sampleRate, this.voicing, a4);
      this.good = isRight(this.last) ? this.good + 1 : 0;
      if (this.good >= 2) { this.reset(); return { kind: 'right' }; }
    }
    // "Correct" can come at any time. "Wrong" waits until the strumming stops, or has gone on for a while.
    if (this.age < 4000 && (f.loud ? this.sinceStrum < 1300 : this.sinceStrum < 370)) return null;
    const v = this.last;
    this.reset();
    if (!v) return null;
    return Math.max(v.fit, v.fit - v.lead) < 0.72 ? { kind: 'unclear' } : { kind: 'wrong', verdict: v };
  }
}

export type Fault =
  | { kind: 'unwanted' | 'open' | 'high' | 'low'; string: number; pc: number }
  | { kind: 'extra'; pc: number } | { kind: 'missing'; pc: number; strings: number[] } | { kind: 'other'; id: ChordId } | { kind: 'close' };
/** The most useful thing to say about a strum that was not right. Strings count from the lowest, starting at 0. */
export function explain(v: Verdict, voicing: Voicing): Fault {
  if (v.lead < -0.12 && v.rival) return { kind: 'other', id: v.rival };
  if (v.extra.by >= 0.28) {
    const pc = v.extra.pc, at = (test: (fret: number, open: number) => boolean) => voicing.frets.findIndex((fret, s) => test(fret, STANDARD[s]));
    const tries: [Exclude<Fault['kind'], 'extra' | 'missing' | 'other' | 'close'>, number][] = [
      ['open', at((fret, open) => fret > 0 && mod12(open) === pc)], ['unwanted', at((fret, open) => fret < 0 && mod12(open) === pc)],
      ['high', at((fret, open) => fret > 0 && mod12(open + fret + 1) === pc)], ['low', at((fret, open) => fret > 1 && mod12(open + fret - 1) === pc)]];
    const hit = tries.find((t) => t[1] >= 0);
    return hit ? { kind: hit[0], string: hit[1], pc } : { kind: 'extra', pc };
  }
  if (v.missing.share < 0.3) return { kind: 'missing', pc: v.missing.pc, strings: voicing.frets.flatMap((fret, s) => (fret >= 0 && mod12(STANDARD[s] + fret) === v.missing.pc ? [s] : [])) };
  return v.lead < -0.06 && v.rival ? { kind: 'other', id: v.rival } : { kind: 'close' };
}
