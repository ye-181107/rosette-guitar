import { mod12 } from './notes';

/** The seven notes in both systems, and how many frets each one is above Do. */
export const NATURALS = [
  { letter: 'C', solfege: 'Do', up: 0 }, { letter: 'D', solfege: 'Ré', up: 2 }, { letter: 'E', solfege: 'Mi', up: 4 }, { letter: 'F', solfege: 'Fa', up: 5 },
  { letter: 'G', solfege: 'Sol', up: 7 }, { letter: 'A', solfege: 'La', up: 9 }, { letter: 'B', solfege: 'Si', up: 11 },
];
export type Kind = 'major' | 'minor';
/** Frets to count: from the root to the middle note, then on to the last one. */
export const COUNT: Record<Kind, [number, number]> = { major: [4, 3], minor: [3, 4] };
// Root names that keep the other two notes simple: no E#, Cb or double sharps.
const ROOTS: Record<Kind, string[]> = {
  major: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
  minor: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'],
};
export interface Tone { pc: number; name: string }
/** The three notes of a chord, spelled the way music books do: every other letter. */
export function triad(root: number, kind: Kind): Tone[] {
  const first = ROOTS[kind][mod12(root)], start = NATURALS.findIndex((n) => n.letter === first[0]);
  const [a, b] = COUNT[kind];
  return [0, a, a + b].map((up, i) => {
    const pc = mod12(root + up), natural = NATURALS[(start + i * 2) % 7], off = mod12(pc - natural.up + 6) - 6;
    return { pc, name: natural.letter + (off > 0 ? '#' : off < 0 ? 'b' : '') };
  });
}
/** The note `up` frets above, named with sharps, as when you count up a string. */
export const sharpName = (pc: number) => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][mod12(pc)];
export const toSolfege = (name: string) => NATURALS.find((n) => n.letter === name[0])!.solfege + name.slice(1);
