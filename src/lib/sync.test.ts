import { expect, it } from 'vitest';
import { addAnchor, beatAt, timeOf, videoId, type Anchor } from './sync';
import { parseTab, readSolo } from './tab';

it('follows a band that drifts, and keeps following after the last tap', () => {
  // The band plays 91 bpm, the song sheet says 89.
  const real = (beat: number) => 12 + (beat * 60) / 91;
  let a: Anchor[] = [{ t: real(0), beat: 0 }];
  expect(Math.abs(beatAt(real(16), a, 89) - 16)).toBeLessThan(0.5);
  for (const b of [16, 32]) a = addAnchor(a, { t: real(b), beat: b });
  expect(beatAt(real(24), a, 89)).toBeCloseTo(24, 5);
  expect(beatAt(real(96), a, 89)).toBeCloseTo(96, 5);
  for (const b of [-4, 0, 10, 40]) expect(beatAt(timeOf(b, a, 89), a, 89)).toBeCloseTo(b, 5);
});
it('jumps when a section is set by hand, instead of bending time', () => {
  const a = addAnchor([{ t: 10, beat: 0 }], { t: 40, beat: 96 }); // 30 s at 120 bpm would be beat 60
  expect(beatAt(20, a, 120)).toBeCloseTo(20); expect(beatAt(40, a, 120)).toBeCloseTo(96); expect(beatAt(41, a, 120)).toBeCloseTo(98);
});
it('drops anchors that a new one contradicts', () => {
  expect(addAnchor([{ t: 1, beat: 0 }, { t: 5, beat: 20 }], { t: 6, beat: 8 })).toEqual([{ t: 1, beat: 0 }, { t: 6, beat: 8 }]);
});
it('reads YouTube links', () => {
  for (const l of ['https://www.youtube.com/watch?v=G23iLGhh9lo&t=3s', 'https://youtu.be/G23iLGhh9lo?si=x', 'youtube.com/embed/G23iLGhh9lo', 'G23iLGhh9lo']) expect(videoId(l)).toBe('G23iLGhh9lo');
  expect(videoId('https://example.com')).toBeNull();
});
it('reads pasted tab in playing order, with two-digit frets and slides', () => {
  const tab = `Riff one, play twice\ne|-----------0--|\nB|---3h5--------|\nG|------------2-|\nD|--------------|\nA|-0-------10---|\nE|--------------|\n\ne|--7~--|\nB|------|\nG|------|\nD|------|\nA|------|\nE|-3--/5|`;
  expect(parseTab(tab).map((n) => `${n.string}:${n.fret}`)).toEqual(['5:0', '2:3', '2:5', '5:10', '1:0', '3:2', '6:3', '1:7', '6:5']);
  expect(readSolo('2:3 1:0:0.5').notes).toEqual([{ string: 2, fret: 3, beats: 1 }, { string: 1, fret: 0, beats: 0.5 }]);
  expect(readSolo('e|---3---|').error).toContain('six lines'); expect(readSolo('9:1').error).toContain('9:1');
});
