import { useSyncExternalStore } from 'react';
import { parseChord, voicingNotes, voicings } from './chords';
import { STANDARD } from './notes';
import { load, loadList, save } from './settings';

/**
 * Musical mode. Pulling a string plays the next note of a tune; with the pick,
 * each strum plays the current chord of a song.
 * Songs hold only their chords, in easy keys. The riffs were written for this site.
 */
export interface Tune { title: string; by: string; notes: number[]; chords?: string[]; own?: boolean }

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** Reads "E2 G2 A#3" or tab written as string:fret, like "6:0 6:3 5:2". Returns the first word it cannot read. */
export function readRiff(text: string): { notes: number[]; bad: string | null } {
  const notes: number[] = [];
  for (const word of text.trim().split(/[\s,|]+/).filter(Boolean)) {
    const tab = /^([1-6]):(\d{1,2})$/.exec(word), name = /^([A-Ga-g])([#b]?)([1-6])$/.exec(word);
    const midi = tab && +tab[2] <= 24 ? STANDARD[6 - +tab[1]] + +tab[2]
      : name ? 12 * (+name[3] + 1) + STEP[name[1].toUpperCase()] + (name[2] === '#' ? 1 : name[2] === 'b' ? -1 : 0) : 0;
    if (midi < 38 || midi > 88) return { notes, bad: word };
    notes.push(midi);
  }
  return { notes, bad: null };
}
const riff = (title: string, by: string, text: string): Tune => ({ title, by, notes: readRiff(text).notes });

const shapes = new Map<string, (number | null)[]>();
/** The note each string gives in a chord, low string first. Null is a string that is not played. */
export function stringsOf(chord: string): (number | null)[] {
  let s = shapes.get(chord);
  if (!s) { s = Array(6).fill(null); for (const n of voicingNotes(voicings(parseChord(chord)!)[0])) s[n.string] = n.midi; shapes.set(chord, s); }
  return s;
}
/** A plain picking pattern: the bass note, then up and down the three highest strings. */
const picked = (chord: string) => { const n = stringsOf(chord).filter((x) => x !== null), k = n.length; return [n[0], n[k - 3], n[k - 2], n[k - 1], n[k - 2], n[k - 3]]; };
const song = (title: string, by: string, text: string): Tune => { const chords = text.split(' '); return { title, by, chords, notes: chords.flatMap(picked) }; };

export const SONG_TUNES: Tune[] = [
  song('Wonderwall', 'Oasis', 'Em7 G Dsus4 Asus4'),
  song('Creep', 'Radiohead', 'G B C Cm'),
  song('Zombie', 'The Cranberries', 'Em C G D'),
  song('Smells Like Teen Spirit', 'Nirvana', 'F Bb Ab Db'),
  song('Scar Tissue', 'Red Hot Chili Peppers', 'F C Dm C'),
  song('Otherside', 'Red Hot Chili Peppers', 'Am F C G'),
  song('Nutshell', 'Alice in Chains', 'Em7 G D Cadd9'),
  song('Banana Pancakes', 'Jack Johnson', 'G7 D7 Am7 C7'),
  song('Hotel California', 'Eagles', 'Bm F# A E G D Em F#'),
  song('All Along the Watchtower', 'Bob Dylan, Jimi Hendrix', 'Am G F G'),
  song('Boulevard of Broken Dreams', 'Green Day', 'Em G D A'),
  song('Riptide', 'Vance Joy', 'Am G C C'),
  song("I'm Yours", 'Jason Mraz', 'G D Em C'),
  song('Hey There Delilah', "Plain White T's", 'D F#m D F#m Bm G A Bm'),
  song('Viva la Vida', 'Coldplay', 'C D G Em'),
  song('The Scientist', 'Coldplay', 'Dm Bb F F'),
  song('Radioactive', 'Imagine Dragons', 'Am C G D'),
  song('Counting Stars', 'OneRepublic', 'Am C G F'),
  song('Let Her Go', 'Passenger', 'F C G Am F C G G'),
  song('Someone Like You', 'Adele', 'A E F#m D'),
  song('Shape of You', 'Ed Sheeran', 'Am Dm F G'),
  song('Perfect', 'Ed Sheeran', 'G Em C D'),
  song('Blinding Lights', 'The Weeknd', 'Fm Cm Eb Bb'),
  song('Someone You Loved', 'Lewis Capaldi', 'C G Am F'),
];
export const RIFFS: Tune[] = [
  riff('Midnight Highway', 'Hard rock riff', 'E2 E3 D3 B2 E2 G2 A2 Bb2 A2 G2 E2 D3 B2 A2 G2 E2 E3 G3 E3 D3 B2 A2 Bb2 B2'),
  riff('Broken Amp', 'Grunge riff', 'E2 E2 G2 Bb2 A2 E2 E2 C3 B2 G2 E2 E2 G2 Bb2 A2 F2 F#2 G2 C3 B2 E2'),
  riff('Neon Rain', 'Eighties solo', 'E4 G4 B4 E5 D5 B4 G4 B4 C4 E4 G4 C5 B4 G4 E4 G4 A4 C5 E5 D5 C5 A4 B4 D#5 F#4 B4 D#5 E5'),
  riff('Desert Snake', 'Spanish metal', 'E3 F3 G#3 A3 B3 C4 B3 A3 G#3 F3 G#3 E3 B3 C4 D4 E4 D4 C4 B3 A3 G#3 F3 E3'),
  riff('Thunder Run', 'Metal gallop', 'E2 E2 B2 E2 E2 C3 E2 E2 D3 C3 B2 G2 E2 E2 B2 E2 E2 E3 D3 C3 B2 A2 G2 F#2'),
  riff('Blue Engine', 'Blues riff', 'A2 C3 D3 Eb3 D3 C3 A2 G2 A2 C3 E3 G3 F#3 E3 C3 A2 D3 F3 G3 Ab3 G3 F3 D3 C3 E3 D3 C3 A2'),
  riff('Hot Pavement', 'Funk line', 'E3 G3 A3 E3 D4 B3 D4 E4 E3 G3 Bb3 A3 G3 E3 D3 E3 B3 D4 E4 G4 E4 D4 B3 A3 G3 E3'),
  riff('Falling Stars', 'Sweeping solo', 'A3 C4 E4 A4 C5 E5 C5 A4 E4 C4 F3 A3 C4 F4 A4 C5 A4 F4 C4 A3 G3 B3 D4 G4 B4 D5 B4 G4 D4 B3 E3 G#3 B3 E4 G#4 B4 E5 A4'),
  riff('Last Lap', 'Tapping solo', 'E5 B4 G4 E5 B4 G4 D5 A4 F#4 D5 A4 F#4 C5 G4 E4 C5 G4 E4 B4 F#4 D#4 B4 D#5 E5'),
];

interface Music {
  on: boolean; pick: boolean; tune: Tune; own: Tune[];
  /** Notes played so far. */
  step: number;
  /** Which chord the pick is on, strums played on it, and how many it gets. */
  chord: number; strums: number; per: number;
}
export const poolOf = (m: Pick<Music, 'pick' | 'own'>) => (m.pick ? SONG_TUNES : [...m.own, ...RIFFS, ...SONG_TUNES]);
/** Any tune except the one named, so the same one never comes twice in a row. */
export function randomTune(pool: Tune[], not: string, random = Math.random): Tune {
  const others = pool.filter((x) => x.title !== not);
  return others[Math.floor(random() * others.length)];
}
const own = loadList<Tune>('riffs', (t) => typeof t.title === 'string' && typeof t.by === 'string' && !t.chords && t.notes.length > 0 && t.notes.every((n) => Number.isInteger(n) && n >= 38 && n <= 88));
const start = { step: 0, chord: 0, strums: 0 };
// Runs once when the site loads, so every visit starts with a different tune.
let music: Music = { on: load('musical', false), pick: false, own, tune: randomTune(poolOf({ pick: false, own }), load('riff', '')), per: load('strumsPerChord', 4, (n) => [1, 2, 4, 8].includes(n)), ...start };
save('riff', music.tune.title);
const listeners = new Set<() => void>();
const set = (patch: Partial<Music>) => { music = { ...music, ...patch }; listeners.forEach((l) => l()); };
export const chooseTune = (tune: Tune) => { save('riff', tune.title); set({ tune, ...start }); };
export const anotherTune = () => chooseTune(randomTune(poolOf(music), music.tune.title));
export const setMusical = (on: boolean) => { save('musical', on); set({ on, ...start }); };
/** Not remembered between visits: browsers stay silent until the first click, so a pick that is already on would do nothing. */
export const setPick = (pick: boolean) => { set({ pick, ...start }); if (pick && !music.tune.chords) anotherTune(); };
export const setPer = (per: number) => { save('strumsPerChord', per); set({ per, strums: 0 }); };
export function addRiff(title: string, notes: number[]) {
  const tune: Tune = { title, by: 'Your riff', notes, own: true }, list = [...music.own.filter((x) => x.title !== title), tune];
  save('riffs', list); set({ own: list }); chooseTune(tune);
}
export function removeRiff(title: string) { const list = music.own.filter((x) => x.title !== title); save('riffs', list); set({ own: list }); anotherTune(); }

/** The note to play now. After the last note the tune starts again. */
export function nextNote(): number {
  const { tune, step } = music, at = step % tune.notes.length;
  set({ step: at + 1 });
  return tune.notes[at];
}
let crossed = 0;
/**
 * The pick touched a string: which note does it give? `fresh` is true for the
 * first string of a new strum. A strum counts once it has crossed three strings.
 */
export function strumNote(string: number, fresh: boolean): number | null {
  const chords = music.tune.chords!;
  if (fresh) {
    crossed = 0;
    if (music.strums >= music.per) set({ chord: (music.chord + 1) % chords.length, strums: 0 });
  }
  if (++crossed === 3) set({ strums: music.strums + 1 });
  return stringsOf(chords[music.chord])[string];
}
export const useMusic = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => music);
