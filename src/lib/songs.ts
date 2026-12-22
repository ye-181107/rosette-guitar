import { parseChord, type ChordId } from './chords';

export interface SoloNote { string: number; fret: number; beats: number }
export interface Section { name: string; chords: { text: string; id: ChordId; beats: number }[]; repeat: number }
export interface Song { id: string; title: string; artist: string; key: string; bpm: number; pattern: string; shift: number; sections: Section[]; notes: string[]; own?: boolean; source?: string; tones?: string[]; video?: string }

/**
 * One section per line: "Verse x4: G7*2 D7*2 Am7*2 C7*2".
 * "*2" is the number of beats, 4 if left out. Bar lines are allowed and ignored.
 */
export function parseSections(text: string): { sections: Section[]; error: string | null } {
  const sections: Section[] = [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const m = line.match(/^([^:]+?)(?:\s+x(\d+))?\s*:\s*(.+)$/i);
    if (!m) return { sections, error: `"${line}" needs a name, a colon and then the chords, like "Verse: G D Am C".` };
    const chords: Section['chords'] = [];
    for (const token of m[3].split(/[\s|]+/).filter(Boolean)) {
      const [name, beats] = token.split('*');
      const id = parseChord(name);
      if (!id) return { sections, error: `"${name}" in ${m[1]} is not a chord this site knows.` };
      const n = beats === undefined ? 4 : Number(beats);
      if (!(Number.isInteger(n) && n >= 1 && n <= 32)) return { sections, error: `"${token}" in ${m[1]} needs a whole number of beats, like ${name}*2.` };
      chords.push({ text: name, id, beats: n });
    }
    if (!chords.length) return { sections, error: `${m[1]} has no chords yet.` };
    sections.push({ name: m[1].trim(), repeat: Math.min(16, Math.max(1, Number(m[2] ?? 1))), chords });
  }
  return sections.length ? { sections, error: null } : { sections, error: 'Add at least one section.' };
}
export const sectionBeats = (s: Section) => s.chords.reduce((n, c) => n + c.beats, 0) * s.repeat;

const song = (s: Omit<Song, 'sections'>, text: string): Song => ({ ...s, source: text, sections: parseSections(text).sections });

export const SONGS: Song[] = [
  song({
    id: 'banana', title: 'Banana Pancakes', artist: 'Jack Johnson', key: 'G major', bpm: 113, pattern: 'chuck', shift: 0, tones: ['pancakes'], video: 'YdgoG8hTMUw',
    notes: ['The verse changes chord every 2 beats, so start at half speed.', 'The bridge is missing because its chords could not be confirmed. Make your own copy to add it.'],
  }, `Intro: Am7*8 G7*8
Verse x4: G7*2 D7*2 Am7*2 C7*2
Chorus x2: Am7*8 G7*8
Last chorus x2: Am7*8 G7*8`),
  song({
    id: 'nutshell', title: 'Nutshell', artist: 'Alice in Chains', key: 'E minor shapes', bpm: 65, pattern: 'picked', shift: -1, tones: ['nutshell'], video: 'G23iLGhh9lo',
    notes: ['The recording is tuned half a step down. You can learn it in standard tuning and retune later to play along with the record.', 'Pick the strings one at a time and let them ring.'],
  }, `Intro x2: Em7*2 G*2 D*2 Cadd9*2
Verse 1 x4: Cadd9*2 Em7*2 G*2 D*2
Verse 2 x4: Cadd9*2 Em7*2 G*2 D*2
Solo 1 x2: Cadd9*2 Em7*2 G*2 D*2
Solo 2 x2: Cadd9*2 Em7*2 G*2 D*2
Ending: Cadd9*2 Em7*6`),
  song({
    id: 'aeroplane', title: 'In the Aeroplane Over the Sea', artist: 'Neutral Milk Hotel', key: 'G major', bpm: 62, pattern: 'sway', shift: 0, tones: ['studio'], video: 'r3DqBk9YNXA',
    notes: ['Four easy chords, and the same order almost all the way through: G, Em, C, D.', 'The strumming sways in sixes. Count "1 2 3 4 5 6" and hit 1 and 4 harder.', 'In the bridge and the instrumental the order changes to Em, C, G, D.'],
  }, `Intro x2: G*2 Em*2 C*2 D*2
Verse 1 x4: G*2 Em*2 C*2 D*2
Verse 2 x4: G*2 Em*2 C*2 D*2
Bridge x2: Em*2 C*2 G*2 D*2
Instrumental x2: Em*2 C*2 G*2 D*2
Verse 3 x4: G*2 Em*2 C*2 D*2
Verse 4 x4: G*2 Em*2 C*2 D*2
Ending: G*4`),
  song({
    id: 'horse', title: 'A Horse with No Name', artist: 'America', key: 'E minor', bpm: 123, pattern: 'accents', shift: 0, tones: ['studio'], video: 'na47wMFfQCo',
    notes: ['Only two chords, one bar each, for the whole song. That makes it a great first song.', 'D6/9 looks scary but takes two fingers: string 6 at fret 2 and string 3 at fret 2. Leave the other strings open.', 'From Em, your two fingers each move over by one string, in opposite directions.'],
  }, `Intro x4: Em D6/9
Verse 1 x8: Em D6/9
Chorus 1 x8: Em D6/9
Verse 2 x8: Em D6/9
Chorus 2 x8: Em D6/9
Solo x4: Em D6/9
Verse 3 x8: Em D6/9
Chorus 3 x8: Em D6/9
Ending x8: Em D6/9`),
];
