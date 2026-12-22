import { chordTemplate, magnitudes, similarity } from './chroma';
import { qualityOf, voicingNotes, voicings, type ChordId, type Voicing } from './chords';
import { midiToFreq, mod12 } from './notes';

export type Shape = 'Open chord' | 'Barre chord' | 'Moveable shape';
export interface Recognised { id: ChordId; voicing: Voicing; shape: Shape; index: number; confidence: number }

const LOOK_FOR = ['major', 'minor', '7', 'm7', 'maj7', 'sus2', 'sus4'];

/** A barre is one finger across several strings, so the shape has no open strings. */
export function shapeOf(v: Voicing): Shape {
  const flat = v.barres.some((b) => v.frets.filter((f) => f === b).length >= 2 && v.frets.every((f) => f < 0 || f >= b));
  const wide = v.barres.some((b) => { const on = v.frets.flatMap((f, i) => (f === b ? [i] : [])); return on.length > 1 && on[on.length - 1] - on[0] >= 3; });
  return flat && wide ? 'Barre chord' : v.frets.includes(0) ? 'Open chord' : 'Moveable shape';
}

interface Candidate extends Omit<Recognised, 'confidence'> { notes: number[]; pcs: Float32Array }
let candidates: Candidate[] | null = null;
function all(): Candidate[] {
  return (candidates ??= Array.from({ length: 12 }, (_, root) => LOOK_FOR.flatMap((quality) =>
    voicings({ root, quality }).map((voicing, index) => {
      const notes = voicingNotes(voicing).map((n) => n.midi);
      return { id: { root, quality }, voicing, index, shape: shapeOf(voicing), notes, pcs: chordTemplate(notes) };
    }))).flat());
}

/** Scoring weights, chosen by measuring every barre shape in the library. */
const TUNE = { overtones: [0.7, 0.5, 0.4, 0.25, 0.15, 0.1], bass: 0.1, bassAt: 0.2, simple: 0.03, chroma: 1 };
const LOW = 38, HIGH = 88;
/** Loudness of every semitone. Half steps blur together in the bass, so neighbours of a peak are cleared. */
function salience(buf: Float32Array, sampleRate: number, a4: number): Float32Array {
  const mags = magnitudes(buf), hz = sampleRate / buf.length;
  const s = new Float32Array(HIGH - LOW + 1);
  for (let m = LOW; m <= HIGH; m++) {
    const f = midiToFreq(m, a4);
    const lo = Math.max(1, Math.floor((f * 2 ** (-0.4 / 12)) / hz)), hi = Math.ceil((f * 2 ** (0.4 / 12)) / hz);
    let p = 0;
    for (let b = lo; b <= hi; b++) if (mags[b] >= mags[b - 1] && mags[b] >= mags[b + 1]) p = Math.max(p, mags[b]);
    s[m - LOW] = Math.sqrt(p);
  }
  return s;
}
const unit = (v: Float32Array) => { const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1; return v.map((x) => x / n); };
const expected = new Map<Candidate, Float32Array>();
function pattern(c: Candidate) {
  let e = expected.get(c);
  if (!e) {
    const p = new Float32Array(HIGH - LOW + 1);
    for (const m of c.notes) [0, 12, 19, 24, 28, 31, 34].forEach((up, k) => { if (m + up <= HIGH) p[m + up - LOW] += k ? TUNE.overtones[k - 1] : 1; });
    e = unit(p.map(Math.sqrt)); expected.set(c, e);
  }
  return e;
}

/**
 * Names the strummed chord and the shape that fits best. It compares the
 * sound with every shape in the library, note by note, so an open G and a
 * barred G come out different: they contain different octaves.
 */
export function recogniseChord(buf: Float32Array, sampleRate: number, a4 = 440): Recognised | null {
  const s = salience(buf, sampleRate, a4);
  const top = Math.max(...s);
  if (!top) return null;
  // The lowest clearly sounding note is nearly always the bass string of the shape.
  let bass = LOW;
  while (bass < HIGH && s[bass - LOW] < top * TUNE.bassAt) bass++;
  const heard = unit(s);
  const pcs = new Float32Array(12);
  s.forEach((v, i) => { pcs[mod12(i + LOW)] += v; });
  const floor = Math.min(...pcs);
  const pc = unit(pcs.map((v) => v - floor));

  let best: Candidate | null = null, bestScore = -1;
  for (const c of all()) {
    const simple = c.id.quality === 'major' || c.id.quality === 'minor' ? TUNE.simple : 0;
    const low = Math.min(...c.notes) === bass ? TUNE.bass : 0;
    const score = similarity(heard, pattern(c)) + TUNE.chroma * similarity(pc, c.pcs) + low + simple;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  if (!best) return null;
  const confidence = similarity(pc, best.pcs);
  return confidence < 0.72 ? null : { id: best.id, voicing: best.voicing, index: best.index, shape: best.shape, confidence };
}

export const chordName = (id: ChordId, root: string) => root + qualityOf(id.quality).label;
