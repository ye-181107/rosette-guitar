import { expect, it } from 'vitest';
import { voicingNotes, voicings } from './chords';
import { mod12 } from './notes';
import { triad, toSolfege, type Kind } from './triads';

const names = (root: number, kind: Kind) => triad(root, kind).map((t) => t.name).join(' ');
it('spells chords the way music books do', () => {
  expect([names(0, 'major'), names(7, 'major'), names(4, 'major'), names(9, 'minor'), names(0, 'minor'), names(8, 'minor'), names(6, 'major'), names(1, 'major')])
    .toEqual(['C E G', 'G B D', 'E G# B', 'A C E', 'C Eb G', 'G# B D#', 'F# A# C#', 'Db F Ab']);
  expect(toSolfege('Eb')).toBe('Mib');
});
it('agrees with the shapes in the chord library, for all 24 chords', () => {
  for (const kind of ['major', 'minor'] as const) for (let root = 0; root < 12; root++) {
    const shape = new Set(voicingNotes(voicings({ root, quality: kind })[0]).map((n) => mod12(n.midi)));
    expect([...shape].sort(), names(root, kind)).toEqual(triad(root, kind).map((t) => t.pc).sort());
    expect(names(root, kind)).not.toMatch(/E#|B#|Cb|Fb/);
  }
});
