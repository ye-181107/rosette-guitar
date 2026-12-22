import { magnitudes } from './chroma';
import { midiToFreq } from './notes';

/** Every note a chord in the library can ask for, so a pluck on the wrong string is named too. */
export const CHECK_RANGE = Array.from({ length: 41 }, (_, i) => 38 + i);

/**
 * Which note was just plucked, even while the strings plucked before it still
 * ring? Compares the spectrum before and after the pluck and scores each
 * candidate note only on what is new.
 */
export function newNote(
  before: Float32Array, after: Float32Array, sampleRate: number, candidates: number[], a4 = 440,
): { midi: number; score: number } | null {
  const a = magnitudes(before), b = magnitudes(after);
  const hz = sampleRate / before.length;
  const peak = (m: Float32Array, f: number) => {
    const mid = f / hz;
    let p = 0;
    for (let i = Math.max(1, Math.floor(mid - 1.5)); i <= Math.ceil(mid + 1.5); i++) p = Math.max(p, m[i] ?? 0);
    return p;
  };
  const scored = candidates.map((midi) => {
    const f = midiToFreq(midi, a4);
    let score = 0;
    const base = Math.max(0, peak(b, f) - peak(a, f));
    for (let h = 1; h <= 6; h++) {
      const gained = Math.max(0, peak(b, f * h) - peak(a, f * h));
      score += Math.sqrt(gained) / h ** 0.5;
    }
    // Energy halfway between harmonics means the real note is an octave lower.
    for (const h of [0.5, 1.5, 2.5]) score -= 0.6 * Math.sqrt(Math.max(0, peak(b, f * h) - peak(a, f * h)));
    return { midi, score, base };
  });
  scored.sort((x, y) => y.score - x.score);
  const top = scored[0];
  if (!top || top.score <= 0) return null;
  // Ringing strings can hide the overtones of a new low note and make it look one or two octaves
  // higher. If the lower note's own fundamental has just appeared, it is the real one.
  const strongest = Math.max(...scored.map((s) => s.base));
  const lower = scored.filter((s) => [12, 19, 24].includes(top.midi - s.midi) && s.score > top.score * 0.45 && s.base > strongest * 0.3);
  return lower.sort((x, y) => x.midi - y.midi)[0] ?? top;
}
