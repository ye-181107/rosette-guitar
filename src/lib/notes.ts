export type NoteNaming = 'letters' | 'solfege';

const LETTERS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SOLFEGE = ['Do', 'Do#', 'Ré', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
const ALSO_LETTERS: Record<number, string> = { 1: 'Db', 3: 'D#', 6: 'Gb', 8: 'G#', 10: 'A#' };
const ALSO_SOLFEGE: Record<number, string> = { 1: 'Réb', 3: 'Ré#', 6: 'Solb', 8: 'Sol#', 10: 'La#' };

export const mod12 = (n: number) => ((n % 12) + 12) % 12;
export const octaveOf = (midi: number) => Math.floor(midi / 12) - 1;

export const pcName = (pc: number, naming: NoteNaming) =>
  (naming === 'solfege' ? SOLFEGE : LETTERS)[mod12(pc)];

export const pcAlsoCalled = (pc: number, naming: NoteNaming): string | undefined =>
  (naming === 'solfege' ? ALSO_SOLFEGE : ALSO_LETTERS)[mod12(pc)];

export const midiToFreq = (midi: number, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
export const freqToMidi = (freq: number, a4 = 440) => 69 + 12 * Math.log2(freq / a4);

/** Open strings, lowest (string 6) to highest (string 1). */
export interface Tuning { id: string; name: string; midi: number[] }

export const TUNINGS: Tuning[] = [
  { id: 'standard', name: 'Standard', midi: [40, 45, 50, 55, 59, 64] },
  { id: 'drop-d', name: 'Drop D', midi: [38, 45, 50, 55, 59, 64] },
  { id: 'half-down', name: 'Half step down', midi: [39, 44, 49, 54, 58, 63] },
  { id: 'whole-down', name: 'Whole step down', midi: [38, 43, 48, 53, 57, 62] },
  { id: 'dadgad', name: 'DADGAD', midi: [38, 45, 50, 55, 57, 62] },
  { id: 'open-g', name: 'Open G', midi: [38, 43, 50, 55, 59, 62] },
  { id: 'open-d', name: 'Open D', midi: [38, 45, 50, 54, 57, 62] },
];
export const STANDARD = TUNINGS[0].midi;

/** Easiest place to play a note in standard tuning: the lowest fret available. */
export function easiestPosition(midi: number): { string: number; fret: number } | null {
  let best: { string: number; fret: number } | null = null;
  STANDARD.forEach((open, string) => {
    const fret = midi - open;
    if (fret >= 0 && fret <= 20 && (!best || fret < best.fret)) best = { string, fret };
  });
  return best;
}

export const nearestString = (midi: number, tuning: number[]) =>
  tuning.reduce((best, m, i) => (Math.abs(m - midi) < Math.abs(tuning[best] - midi) ? i : best), 0);
