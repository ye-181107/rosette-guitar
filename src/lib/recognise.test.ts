import { expect, it } from 'vitest';
import { CHROMA_WINDOW } from './chroma';
import { OPEN_CHORDS, voicingNotes, voicings, type ChordId } from './chords';
import { midiToFreq } from './notes';
import { renderStrum } from './pluck';
import { recogniseChord, shapeOf } from './recognise';

const SR = 48000;
const strum = (id: ChordId, i: number, seed: number) => {
  const v = voicings(id)[i];
  const s = renderStrum(voicingNotes(v).map((n) => midiToFreq(n.midi)), SR, 1.2, 0.02, seed);
  let r = seed * 77 + 5;
  for (let k = 0; k < s.length; k++) { r = (r * 48271) % 2147483647; s[k] += (r / 2147483647 - 0.5) * 0.002; }
  return recogniseChord(s.subarray(9000, 9000 + CHROMA_WINDOW), SR);
};
const barres = Array.from({ length: 12 }, (_, root) => ['major', 'minor', '7', 'm7'].map((quality) => ({ root, quality }))).flat()
  .flatMap((id) => voicings(id).flatMap((v, i) => (shapeOf(v) === 'Barre chord' ? [{ id, i }] : [])));

it('names open chords and barre chords', () => {
  const miss: string[] = [];
  let shape = 0, n = 0;
  const cases = [...OPEN_CHORDS.map((id) => ({ id, i: 0 })), ...barres];
  for (const { id, i } of cases) for (const seed of [1, 5]) {
    n++;
    const r = strum(id, i, seed);
    if (r?.id.root !== id.root || r.id.quality !== id.quality) miss.push(`${id.root}${id.quality}#${i} -> ${r?.id.root}${r?.id.quality}`);
    else if (r.shape === shapeOf(voicings(id)[i])) shape++;
  }
  const report = `named ${n - miss.length}/${n}, right shape ${shape}/${n}, barres ${barres.length}; ${miss.slice(0, 12).join(' | ')}`;
  expect(miss.length / n, report).toBeLessThan(0.06);
  expect(shape / n, report).toBeGreaterThan(0.85);
});
it('hears nothing in silence', () => expect(recogniseChord(new Float32Array(CHROMA_WINDOW), SR)).toBeNull());
