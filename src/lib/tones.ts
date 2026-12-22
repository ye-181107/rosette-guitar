export type Pickup = 'single' | 'humbucker' | 'neck' | 'none';
export type Drive = 'clean' | 'tube' | 'overdrive' | 'distortion' | 'fuzz';
export type Cab = 'open' | 'closed' | 'radio' | 'none';
export type Mod = 'none' | 'chorus' | 'phaser' | 'tremolo' | 'vibrato' | 'flanger' | 'rotary' | 'wah' | 'autowah';
export type Space = 'room' | 'spring' | 'plate' | 'hall';

export interface Tone {
  id: string; name: string; group: string; about: string;
  pickup: Pickup; squeeze: number; drive: Drive; gain: number;
  bass: number; mid: number; treble: number; cab: Cab;
  mod: Mod; rate: number; depth: number;
  echo: number; echoTime: number; repeats: number;
  space: Space; reverb: number;
  /** Makes all tones equally loud. Measured, not guessed: see LEVELS. */
  level: number; own?: boolean;
  /** Which version of the amp `level` was measured with. */
  amp?: number;
}

const BASE = { pickup: 'single', squeeze: 0.3, drive: 'clean', gain: 0.3, bass: 0, mid: 0, treble: 0, cab: 'open', mod: 'none', rate: 1, depth: 0.5, echo: 0, echoTime: 0.36, repeats: 0.3, space: 'spring', reverb: 0.15 } as const;
const LEVELS: Record<string, number> = { 'scar': 0.549, 'nutshell': 1.237, 'pancakes': 2.014, 'studio': 1.899, 'glass': 1.345, 'jazz': 1.573, 'edge': 0.353, 'blues': 0.179, 'classic': 0.125, 'grunge': 0.133, 'metal': 0.134, 'singing': 0.131, 'chorus80': 1.229, 'tremolo': 0.650, 'dotted': 0.633, 'ambient': 0.897 };
const t = (group: string, id: string, name: string, about: string, x: Partial<Tone>): Tone => ({ ...BASE, ...x, id, name, group, about, level: LEVELS[id] ?? 1 });

const S = 'Your songs', C = 'Clean', B = 'A little dirty', H = 'Loud and heavy', M = 'With an effect';
export const TONES: Tone[] = [
  t(S, 'scar', 'Scar Tissue', 'Clean and bright, and just starting to break up when you dig in.', { squeeze: 0.45, drive: 'tube', gain: 0.3, bass: 0, mid: 1, treble: 2, reverb: 0.12, space: 'room' }),
  t(S, 'nutshell', 'Nutshell', 'Wide and slightly watery, for the picked chords.', { squeeze: 0.35, gain: 0.2, bass: 1, treble: 0, mod: 'chorus', rate: 0.6, depth: 0.35, reverb: 0.2, space: 'plate' }),
  t(S, 'pancakes', 'Banana Pancakes', 'Round and mellow. Your acoustic without the boom.', { pickup: 'none', squeeze: 0.35, gain: 0.15, bass: 0, mid: 0, treble: -1, cab: 'none', reverb: 0.1, space: 'room' }),

  t(C, 'studio', 'Studio acoustic', 'Your real guitar, polished: less boom, more shine.', { pickup: 'none', squeeze: 0.4, gain: 0.1, bass: -2, mid: -1, treble: 2, cab: 'none', reverb: 0.16, space: 'plate' }),
  t(C, 'glass', 'Sparkling clean', 'Clear and open, like a big American amp.', { squeeze: 0.3, gain: 0.15, bass: 2, mid: -2, treble: 2, reverb: 0.2 }),
  t(C, 'jazz', 'Warm jazz', 'Dark and round. Good for seventh chords.', { pickup: 'neck', squeeze: 0.3, gain: 0.2, bass: 2, mid: 1, treble: -2, reverb: 0.12, space: 'room' }),

  t(B, 'edge', 'Edge of breakup', 'Clean when you play softly, gritty when you play hard.', { squeeze: 0.2, drive: 'tube', gain: 0.55, mid: 2, treble: 0, reverb: 0.14 }),
  t(B, 'blues', 'Slow blues', 'Warm and vocal. Made for single notes.', { pickup: 'neck', squeeze: 0.4, drive: 'overdrive', gain: 0.5, bass: 1, mid: 2, treble: 3, reverb: 0.2 }),
  t(B, 'classic', 'Classic rock', 'Bold and crunchy, and chords stay clear.', { pickup: 'humbucker', drive: 'overdrive', gain: 0.8, bass: 1, mid: 2, treble: 2, cab: 'closed', space: 'room', reverb: 0.1 }),

  t(H, 'grunge', 'Grunge', 'Thick and dirty, straight from the nineties.', { pickup: 'humbucker', squeeze: 0.25, drive: 'distortion', gain: 0.75, bass: 2, mid: 0, treble: 2, cab: 'closed', space: 'room', reverb: 0.08 }),
  t(H, 'metal', 'Heavy', 'Tight and powerful. Best with two or three strings at a time.', { pickup: 'humbucker', squeeze: 0.3, drive: 'distortion', gain: 0.95, bass: 3, mid: -2, treble: 2, cab: 'closed', space: 'room', reverb: 0.06 }),
  t(H, 'singing', 'Singing lead', 'Long, smooth notes with a little echo. Play one string at a time.', { pickup: 'humbucker', squeeze: 0.45, drive: 'distortion', gain: 0.5, mid: 2, treble: 1, cab: 'closed', echo: 0.2, echoTime: 0.38, repeats: 0.3, reverb: 0.18, space: 'plate' }),

  t(M, 'chorus80', 'Eighties chorus', 'Shimmering and wide.', { squeeze: 0.45, gain: 0.12, mid: -1, treble: 2, mod: 'chorus', rate: 0.8, depth: 0.45, reverb: 0.2, space: 'plate' }),
  t(M, 'tremolo', 'Surf tremolo', 'The volume pulses gently, with plenty of reverb.', { gain: 0.2, bass: 1, treble: 1, mod: 'tremolo', rate: 4.6, depth: 0.55, reverb: 0.32 }),
  t(M, 'dotted', 'Bouncing echo', 'Play simple notes and let the echo fill the gaps.', { squeeze: 0.4, drive: 'tube', gain: 0.2, bass: -1, treble: 1, echo: 0.45, echoTime: 0.375, repeats: 0.38, reverb: 0.16, space: 'plate' }),
  t(M, 'ambient', 'Dreamy', 'Every note melts into the next.', { pickup: 'neck', squeeze: 0.5, gain: 0.15, treble: 1, mod: 'chorus', rate: 0.3, depth: 0.35, echo: 0.34, echoTime: 0.55, repeats: 0.5, reverb: 0.45, space: 'hall' }),
];
/** Goes up when the amp changes. Tones of your own from before then get their volume measured again. */
export const AMP = 2;
/** Every choice the amp still knows, also the ones that only older tones of your own use. */
const WORDS: Record<string, string[]> = {
  pickup: ['single', 'humbucker', 'neck', 'none'], drive: ['clean', 'tube', 'overdrive', 'distortion', 'fuzz'], cab: ['open', 'closed', 'radio', 'none'],
  mod: ['none', 'chorus', 'phaser', 'tremolo', 'vibrato', 'flanger', 'rotary', 'wah', 'autowah'], space: ['room', 'spring', 'plate', 'hall'],
};
/** Checks a tone of your own that was saved earlier. Words must be ones the amp knows, and numbers real numbers. */
export const isTone = (x: Tone) => [x.id, x.name, x.about].every((v) => typeof v === 'string') && x.group === 'My tones' && Number.isFinite(x.level)
  && (Object.keys(BASE) as (keyof typeof BASE)[]).every((k) => (typeof BASE[k] === 'number' ? Number.isFinite(x[k]) : WORDS[k].includes(x[k] as string)));
export const GROUPS = [S, C, B, H, M];
