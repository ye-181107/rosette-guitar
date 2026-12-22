import raw from '@tombatossals/chords-db/lib/guitar.json';
import { mod12, STANDARD } from './notes';

export interface Voicing {
  /** Fret per string, low to high; -1 means not played, 0 means open. */
  frets: number[];
  fingers: number[];
  barres: number[];
  /** First fret shown on the diagram. */
  baseFret: number;
}
export interface Quality { id: string; label: string; name: string; intervals: number[] }

export const QUALITIES: Quality[] = [
  { id: 'major', label: '', name: 'Major', intervals: [0, 4, 7] },
  { id: 'minor', label: 'm', name: 'Minor', intervals: [0, 3, 7] },
  { id: '7', label: '7', name: 'Seventh', intervals: [0, 4, 7, 10] },
  { id: 'm7', label: 'm7', name: 'Minor seventh', intervals: [0, 3, 7, 10] },
  { id: 'maj7', label: 'maj7', name: 'Major seventh', intervals: [0, 4, 7, 11] },
  { id: 'sus2', label: 'sus2', name: 'Suspended second', intervals: [0, 2, 7] },
  { id: 'sus4', label: 'sus4', name: 'Suspended fourth', intervals: [0, 5, 7] },
  { id: 'add9', label: 'add9', name: 'Added ninth', intervals: [0, 2, 4, 7] },
  { id: '6', label: '6', name: 'Sixth', intervals: [0, 4, 7, 9] },
  { id: 'm6', label: 'm6', name: 'Minor sixth', intervals: [0, 3, 7, 9] },
  { id: '9', label: '9', name: 'Ninth', intervals: [0, 2, 4, 7, 10] },
  { id: '69', label: '6/9', name: 'Six nine', intervals: [0, 2, 4, 7, 9] },
  { id: 'dim', label: 'dim', name: 'Diminished', intervals: [0, 3, 6] },
  { id: 'dim7', label: 'dim7', name: 'Diminished seventh', intervals: [0, 3, 6, 9] },
  { id: 'aug', label: 'aug', name: 'Augmented', intervals: [0, 4, 8] },
];
export const qualityOf = (id: string) => QUALITIES.find((q) => q.id === id) ?? QUALITIES[0];

const DB_KEYS = ['C', 'Csharp', 'D', 'Eb', 'E', 'F', 'Fsharp', 'G', 'Ab', 'A', 'Bb', 'B'];
interface RawPosition { frets: number[]; fingers: number[]; barres: number[]; baseFret: number }
const db = raw.chords as unknown as Record<string, { suffix: string; positions: RawPosition[] }[]>;

export interface ChordId { root: number; quality: string }
export const isChord = (c: ChordId) => Number.isInteger(c?.root) && c.root >= 0 && c.root < 12 && QUALITIES.some((q) => q.id === c.quality);
export const chordKey = (c: ChordId) => `${c.root}:${c.quality}`;

/** Notes a voicing sounds, low to high, with the string each one is on. */
export const voicingNotes = (v: Voicing) =>
  v.frets.flatMap((fret, string) => (fret < 0 ? [] : [{ string, fret, midi: STANDARD[string] + fret }]));

/** Every sounded note belongs to the chord, and its root and character notes are present. */
export function isCorrect(v: Voicing, root: number, q: Quality) {
  const heard = new Set(voicingNotes(v).map((n) => mod12(n.midi - root)));
  return [...heard].every((i) => q.intervals.includes(i))
    && q.intervals.every((i) => heard.has(i) || i === 7);
}

/** Well-known shapes the chord list does not have. They come first. */
const EXTRA: Record<string, Voicing[]> = {
  // The second chord of A Horse with No Name.
  '2:69': [{ frets: [2, 0, 0, 2, 0, 0], fingers: [2, 0, 0, 3, 0, 0], barres: [], baseFret: 1 }],
};
const memo = new Map<string, Voicing[]>();
export function voicings({ root, quality }: ChordId): Voicing[] {
  const key = `${root}:${quality}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const q = qualityOf(quality);
  const list = [...(EXTRA[key] ?? []), ...(db[DB_KEYS[root]].find((c) => c.suffix === q.id)?.positions ?? [])
    .map((p): Voicing => ({
      frets: p.frets.map((f) => (f > 0 ? f + p.baseFret - 1 : f)),
      fingers: p.fingers,
      barres: p.barres.map((b) => b + p.baseFret - 1),
      baseFret: p.baseFret,
    }))]
    // The open source chord list has a few mistakes, so each shape is checked by its notes.
    .filter((v) => isCorrect(v, root, q));
  memo.set(key, list);
  return list;
}

const ROOTS: Record<string, number> = {
  c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11,
  do: 0, 're': 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11,
};
const ALIASES: Record<string, string> = {
  '': 'major', maj: 'major', major: 'major', m: 'minor', min: 'minor', minor: 'minor', '-': 'minor',
  '7': '7', dom7: '7', m7: 'm7', min7: 'm7', maj7: 'maj7', sus2: 'sus2', sus4: 'sus4', sus: 'sus4',
  add9: 'add9', '6': '6', m6: 'm6', min6: 'm6', '9': '9', '6/9': '69', '69': '69', '6add9': '69', dim: 'dim', dim7: 'dim7', aug: 'aug', '+': 'aug',
};
/** Reads "Bm7", "F#", "sol m" and similar. */
export function parseChord(text: string): ChordId | null {
  const s = text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/♯/g, '#').replace(/♭/g, 'b');
  // "M7" and "m7" are different chords, so handle the capital before lowercasing.
  const t = s.replace(/M7$/, 'maj7').toLowerCase().replace(/\s+/g, '');
  for (const re of [/^(do|re|mi|fa|sol|la|si)(#|b)?(.*)$/, /^([a-g])(#|b)?(.*)$/]) {
    const m = t.match(re);
    if (!m) continue;
    const quality = ALIASES[m[3]];
    if (!quality) continue;
    return { root: mod12(ROOTS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)), quality };
  }
  return null;
}

const c = (root: number, quality = 'major'): ChordId => ({ root, quality });
export const OPEN_CHORDS: ChordId[] = [c(4, 'minor'), c(7), c(0), c(2), c(9, 'minor'), c(4), c(9), c(2, 'minor')];
export const NEXT_CHORDS: ChordId[] = [c(5), c(11, 'minor'), c(0, 'add9'), c(9, '7'), c(4, 'm7'), c(5, 'maj7')];
export const CHANGE_PAIRS: [ChordId, ChordId][] = [
  [c(4, 'minor'), c(0)], [c(7), c(2)], [c(9, 'minor'), c(0)], [c(0), c(7)], [c(2), c(9)], [c(0), c(5)],
];
