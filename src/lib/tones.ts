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
}

const BASE = { pickup: 'single', squeeze: 0.3, drive: 'clean', gain: 0.3, bass: 0, mid: 0, treble: 0, cab: 'open', mod: 'none', rate: 1, depth: 0.5, echo: 0, echoTime: 0.36, repeats: 0.3, space: 'spring', reverb: 0.15 } as const;
const LEVELS: Record<string, number> = { 'scar-clean': 0.207, 'scar-slide': 0.071, 'nutshell-lead': 0.073, 'nutshell-clean': 0.396, 'pancakes': 1.131, 'glass': 0.452, 'jazz': 0.898, 'funk': 0.610, 'country': 0.223, 'studio': 1.037, 'edge': 0.163, 'blues': 0.142, 'british': 0.074, 'garage': 0.062, 'classic': 0.067, 'grunge': 0.074, 'punk': 0.058, 'metal': 0.067, 'fuzz': 0.092, 'singing': 0.062, 'arena': 0.048, 'wah-lead': 0.038, 'chorus80': 0.313, 'tremolo': 0.208, 'phaser': 0.159, 'flanger': 0.065, 'rotary': 0.172, 'autowah': 0.278, 'ambient': 0.348, 'dotted': 0.189, 'shoegaze': 0.046, 'seasick': 0.217, 'radio': 0.059 };
const t = (group: string, id: string, name: string, about: string, x: Partial<Tone>): Tone => ({ ...BASE, ...x, id, name, group, about, level: LEVELS[id] ?? 1 });

const S = 'Your songs', C = 'Clean', B = 'Blues and crunch', H = 'Rock and heavy', L = 'Solo', M = 'Moving effects', A = 'Dreamy and strange';
export const TONES: Tone[] = [
  t(S, 'scar-clean', 'Scar Tissue clean', 'Bright single-coil sound, just starting to break up when you dig in.', { squeeze: 0.45, drive: 'tube', gain: 0.24, bass: -1, mid: 1, treble: 3, reverb: 0.12, space: 'room' }),
  t(S, 'scar-slide', 'Scar Tissue slide solo', 'Singing overdrive with long sustain for the solos.', { pickup: 'neck', squeeze: 0.75, drive: 'overdrive', gain: 0.5, mid: 4, treble: 2, reverb: 0.26, space: 'plate', echo: 0.12, echoTime: 0.34 }),
  t(S, 'nutshell-lead', 'Nutshell solo', 'Thick, sad and smooth, with echo behind it.', { pickup: 'humbucker', squeeze: 0.7, drive: 'overdrive', gain: 0.6, bass: 1, mid: 3, treble: -1, echo: 0.24, echoTime: 0.46, repeats: 0.38, reverb: 0.28, space: 'hall' }),
  t(S, 'nutshell-clean', 'Nutshell chorus clean', 'Wide, slightly watery clean sound for the picked chords.', { squeeze: 0.4, gain: 0.2, treble: 2, mod: 'chorus', rate: 0.7, depth: 0.5, reverb: 0.25, space: 'plate' }),
  t(S, 'pancakes', 'Banana Pancakes warm', 'Round and mellow. Keeps the acoustic feel but removes the boom.', { pickup: 'none', squeeze: 0.4, gain: 0.15, bass: 1, mid: -1, treble: 1, cab: 'none', reverb: 0.12, space: 'room' }),

  t(C, 'glass', 'Glass clean', 'Sparkling and clear, like a big American amp.', { squeeze: 0.35, gain: 0.15, bass: 2, mid: -3, treble: 4, reverb: 0.24 }),
  t(C, 'jazz', 'Jazz box', 'Dark and round. Good for seventh chords.', { pickup: 'neck', squeeze: 0.3, gain: 0.2, bass: 3, mid: 1, treble: -6, reverb: 0.12, space: 'room' }),
  t(C, 'funk', 'Tight funk', 'Snappy and squeezed. Try it with muted strums.', { squeeze: 0.95, gain: 0.2, bass: -4, mid: 1, treble: 5, reverb: 0.05, space: 'room' }),
  t(C, 'country', 'Country twang', 'Sharp attack with one quick echo.', { squeeze: 0.8, drive: 'tube', gain: 0.18, bass: -2, mid: 0, treble: 6, echo: 0.28, echoTime: 0.11, repeats: 0.08, reverb: 0.12 }),
  t(C, 'studio', 'Studio acoustic', 'Your real guitar, polished: less boom, more shine.', { pickup: 'none', squeeze: 0.45, gain: 0.1, bass: -1, mid: -2, treble: 4, cab: 'none', reverb: 0.18, space: 'plate' }),

  t(B, 'edge', 'Edge of breakup', 'Clean when you play softly, gritty when you play hard.', { drive: 'tube', gain: 0.36, mid: 2, treble: 2, reverb: 0.15 }),
  t(B, 'blues', 'Slow blues', 'Warm and vocal.', { pickup: 'neck', squeeze: 0.5, drive: 'tube', gain: 0.52, bass: 1, mid: 3, treble: 1, reverb: 0.22 }),
  t(B, 'british', 'British crunch', 'Bold middle and bite. Made for open chords.', { pickup: 'humbucker', drive: 'overdrive', gain: 0.42, bass: 1, mid: 4, treble: 3, cab: 'closed', space: 'room', reverb: 0.1 }),
  t(B, 'garage', 'Garage rock', 'Rough and a bit too loud on purpose.', { drive: 'overdrive', gain: 0.62, bass: -1, mid: 3, treble: 4, space: 'spring', reverb: 0.2 }),

  t(H, 'classic', 'Classic rock', 'Full distortion that still lets chords breathe.', { pickup: 'humbucker', drive: 'distortion', gain: 0.32, bass: 2, mid: 2, treble: 2, cab: 'closed', space: 'room', reverb: 0.1 }),
  t(H, 'grunge', 'Grunge', 'Thick and dirty, straight from the nineties.', { pickup: 'humbucker', drive: 'distortion', gain: 0.52, bass: 3, mid: 0, treble: 1, cab: 'closed', space: 'room', reverb: 0.08 }),
  t(H, 'punk', 'Punk', 'Fast, bright and angry.', { pickup: 'humbucker', drive: 'distortion', gain: 0.45, bass: -1, mid: 3, treble: 4, cab: 'closed', space: 'room', reverb: 0.05 }),
  t(H, 'metal', 'Metal', 'Tight lows and a scooped middle. Works best with palm mutes.', { pickup: 'humbucker', squeeze: 0.4, drive: 'distortion', gain: 0.75, bass: 5, mid: -5, treble: 4, cab: 'closed', space: 'room', reverb: 0.05 }),
  t(H, 'fuzz', 'Sixties fuzz', 'Buzzing and wild. Best with one or two notes at a time.', { drive: 'fuzz', gain: 0.55, bass: 2, mid: 1, treble: 0, reverb: 0.12 }),

  t(L, 'singing', 'Singing lead', 'Notes hold on and on.', { pickup: 'humbucker', squeeze: 0.85, drive: 'overdrive', gain: 0.75, mid: 5, treble: 1, cab: 'closed', echo: 0.2, echoTime: 0.38, repeats: 0.3, reverb: 0.18, space: 'plate' }),
  t(L, 'arena', 'Arena solo', 'Huge, with long echoes.', { pickup: 'humbucker', squeeze: 0.7, drive: 'distortion', gain: 0.55, mid: 4, treble: 2, cab: 'closed', echo: 0.32, echoTime: 0.48, repeats: 0.42, reverb: 0.3, space: 'hall' }),
  t(L, 'wah-lead', 'Wah lead', 'The tone opens and closes in time, like a foot on a wah pedal.', { squeeze: 0.6, drive: 'overdrive', gain: 0.6, mid: 2, treble: 3, mod: 'wah', rate: 0.9, depth: 0.8, echo: 0.12, reverb: 0.14 }),

  t(M, 'chorus80', 'Eighties chorus', 'Shimmering and wide.', { squeeze: 0.6, gain: 0.12, bass: -1, mid: -2, treble: 5, mod: 'chorus', rate: 0.9, depth: 0.85, echo: 0.14, reverb: 0.25, space: 'plate' }),
  t(M, 'tremolo', 'Surf tremolo', 'The volume pulses, with plenty of spring reverb.', { gain: 0.2, bass: 1, treble: 4, mod: 'tremolo', rate: 5.2, depth: 0.75, reverb: 0.42 }),
  t(M, 'phaser', 'Slow phaser', 'A gentle sweep through the sound.', { squeeze: 0.5, drive: 'tube', gain: 0.26, mid: 1, treble: 2, mod: 'phaser', rate: 0.35, depth: 0.8, reverb: 0.15 }),
  t(M, 'flanger', 'Jet flanger', 'A metallic whoosh, like a passing plane.', { pickup: 'humbucker', drive: 'overdrive', gain: 0.4, treble: 3, mod: 'flanger', rate: 0.2, depth: 0.8, reverb: 0.12, space: 'room' }),
  t(M, 'rotary', 'Spinning organ speaker', 'Swirls like a church organ.', { pickup: 'neck', squeeze: 0.6, drive: 'tube', gain: 0.32, mid: 2, mod: 'rotary', rate: 5.6, depth: 0.7, reverb: 0.2, space: 'room' }),
  t(M, 'autowah', 'Funky auto-wah', 'Says "wow" on every pluck. The harder you play, the more it opens.', { squeeze: 0.3, gain: 0.25, bass: -1, treble: 3, mod: 'autowah', depth: 0.8, reverb: 0.06, space: 'room' }),

  t(A, 'ambient', 'Ambient wash', 'Every note melts into the next.', { pickup: 'neck', squeeze: 0.7, gain: 0.15, treble: 2, mod: 'chorus', rate: 0.3, depth: 0.5, echo: 0.42, echoTime: 0.55, repeats: 0.6, reverb: 0.6, space: 'hall' }),
  t(A, 'dotted', 'Bouncing echo', 'Play simple notes and let the echo fill the gaps.', { squeeze: 0.6, drive: 'tube', gain: 0.2, bass: -2, treble: 4, echo: 0.55, echoTime: 0.375, repeats: 0.42, reverb: 0.2, space: 'plate' }),
  t(A, 'shoegaze', 'Wall of sound', 'Fuzz drowned in reverb.', { pickup: 'humbucker', squeeze: 0.6, drive: 'fuzz', gain: 0.4, treble: -1, mod: 'chorus', rate: 0.5, depth: 0.7, echo: 0.25, echoTime: 0.4, repeats: 0.45, reverb: 0.55, space: 'hall' }),
  t(A, 'seasick', 'Old tape', 'Wobbly and faded, like a worn cassette.', { pickup: 'neck', squeeze: 0.6, drive: 'tube', gain: 0.35, bass: -2, treble: -4, mod: 'vibrato', rate: 0.8, depth: 0.55, reverb: 0.15, space: 'room' }),
  t(A, 'radio', 'Old radio', 'Tiny speaker, no bass, lots of character.', { squeeze: 0.8, drive: 'overdrive', gain: 0.45, mid: 3, cab: 'radio', reverb: 0.05, space: 'room' }),
];
/** Checks a tone of your own that was saved earlier. Words must be ones the built-in tones use, and numbers real numbers. */
export const isTone = (x: Tone) => [x.id, x.name, x.about].every((v) => typeof v === 'string') && x.group === 'My tones' && Number.isFinite(x.level)
  && (Object.keys(BASE) as (keyof typeof BASE)[]).every((k) => (typeof BASE[k] === 'number' ? Number.isFinite(x[k]) : TONES.some((b) => b[k] === x[k])));
export const GROUPS = [S, C, B, H, L, M, A];
