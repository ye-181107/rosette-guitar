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
    id: 'scar', title: 'Scar Tissue', artist: 'Red Hot Chili Peppers', key: 'F major', bpm: 89, pattern: 'campfire', shift: 0, tones: ['scar-clean', 'scar-slide'], video: 'U7k2qv8KTDI',
    notes: ['F is the hard one here. Try the small four-string F first if the barre buzzes.', 'The solos are played with a slide. Without one, let each long note ring.'],
  }, `Intro: F C Dm C F C Dm Dm
Verse 1 x2: F C Dm C
Chorus 1 x2: F C Dm C
Solo 1: F C Dm C
Verse 2 x2: F C Dm C
Chorus 2 x2: F C Dm C
Solo 2: F C Dm C
Chorus 3 x2: F C Dm C
Outro solo: F C Dm C`),
  song({
    id: 'nutshell', title: 'Nutshell', artist: 'Alice in Chains', key: 'E minor shapes', bpm: 65, pattern: 'picked', shift: -1, tones: ['nutshell-clean', 'nutshell-lead'], video: 'G23iLGhh9lo',
    notes: ['The recording is tuned half a step down. You can learn it in standard tuning and retune later to play along with the record.', 'Pick the strings one at a time and let them ring.'],
  }, `Intro x2: Em7*2 G*2 D*2 Cadd9*2
Verse 1 x4: Cadd9*2 Em7*2 G*2 D*2
Verse 2 x4: Cadd9*2 Em7*2 G*2 D*2
Solo 1 x2: Cadd9*2 Em7*2 G*2 D*2
Solo 2 x2: Cadd9*2 Em7*2 G*2 D*2
Ending: Cadd9*2 Em7*6`),
];
