import { expect, it } from 'vitest';
import { CHROMA_WINDOW } from './chroma';
import { explain, StrumJudge, type Result } from './chordCheck';
import { NEXT_CHORDS, OPEN_CHORDS, voicingNotes, voicings, type ChordId, type Voicing } from './chords';
import { midiToFreq } from './notes';
import { renderStrum } from './pluck';

const SR = 48000, STEP = 1200;
/** Strums `midi` slightly out of tune with some noise, and feeds it to the judge the way the mic does. */
function play(judge: StrumJudge, midi: number[], seed: number, every = 0): Result | null {
  let r = seed * 991 + 3; const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const one = renderStrum(midi.map((m) => midiToFreq(m) * 2 ** (((rnd() - 0.5) * 24) / 1200)), SR, 1.7, 0.02, seed);
  // With `every`, the same chord is strummed again and again, that many samples apart.
  const sound = every ? new Float32Array(SR * 5) : one;
  if (every) for (let at = 0; at < sound.length; at += every) for (let i = 0; i < one.length && at + i < sound.length; i++) sound[at + i] = sound[at + i] * (i < every ? 0.6 : 1) + (i < every ? one[i] : 0);
  const s = new Float32Array(CHROMA_WINDOW + sound.length);
  sound.forEach((v, i) => { s[CHROMA_WINDOW + i] = v + (rnd() - 0.5) * 0.004; });
  for (let end = CHROMA_WINDOW + STEP; end <= s.length; end += STEP) {
    const got = judge.push({ samples: s.subarray(end - CHROMA_WINDOW, end), sampleRate: SR, loud: true, muted: false, dtMs: 25, onsets: (every ? (end - CHROMA_WINDOW - STEP) % every === 0 : end === CHROMA_WINDOW + STEP) ? [0] : [] });
    if (got) return got;
  }
  return null;
}
const midis = (v: Voicing) => voicingNotes(v).map((n) => n.midi), shape = (c: ChordId) => voicings(c)[0];

it('says correct for every beginner chord, again and again', () => {
  const missed: string[] = [];
  for (const c of [...OPEN_CHORDS, ...NEXT_CHORDS, { root: 2, quality: '69' }]) { const j = new StrumJudge(shape(c)); for (const seed of [1, 2, 3, 4]) if (play(j, midis(shape(c)), seed)?.kind !== 'right') missed.push(`${c.root}${c.quality} ${seed}`); }
  expect(missed.length, missed.join(', ')).toBeLessThanOrEqual(1);
}, 20000);
it('answers while you keep strumming without a pause', () => {
  const em = shape({ root: 4, quality: 'minor' }), am = shape({ root: 9, quality: 'minor' });
  expect(play(new StrumJudge(em), midis(em), 3, STEP * 12)?.kind).toBe('right');
  expect(play(new StrumJudge(em), midis(am), 3, STEP * 12)?.kind).toBe('wrong');
});
it('says wrong for a different chord', () => {
  const passed: string[] = [];
  for (const a of OPEN_CHORDS) for (const b of OPEN_CHORDS) if (a !== b && play(new StrumJudge(shape(a)), midis(shape(b)), 5)?.kind === 'right') passed.push(`${b.root}${b.quality} as ${a.root}${a.quality}`);
  expect(passed, passed.join(', ')).toEqual([]);
}, 20000);
it('hears the change between the two chords of A Horse with No Name', () => {
  const em = shape({ root: 4, quality: 'minor' }), d = shape({ root: 2, quality: '69' });
  expect(d.frets).toEqual([2, 0, 0, 2, 0, 0]);
  for (const seed of [1, 2, 3]) { expect(play(new StrumJudge(d), midis(em), seed)?.kind).toBe('wrong'); expect(play(new StrumJudge(em), midis(d), seed)?.kind).toBe('wrong'); }
});
it('explains a string left open and a different chord', () => {
  const c = shape({ root: 0, quality: 'major' }), open = [...midis(c)]; open[3] = 59; // B string of C not pressed
  const r = play(new StrumJudge(c), open, 6);
  expect(r?.kind).toBe('wrong');
  const other = play(new StrumJudge(c), midis(shape({ root: 2, quality: 'major' })), 7);
  expect(other?.kind === 'wrong' && explain(other.verdict, c)).toEqual({ kind: 'other', id: { root: 2, quality: 'major' } });
});
