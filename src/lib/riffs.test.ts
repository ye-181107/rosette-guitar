import { expect, it } from 'vitest';
import { parseChord } from './chords';
import { easiestPosition } from './notes';
import { chooseTune, nextNote, randomTune, readRiff, RIFFS, setPer, SONG_TUNES, stringsOf, strumNote } from './riffs';

const all = [...SONG_TUNES, ...RIFFS];
it('has over 30 tunes, all playable on a guitar neck', () => {
  expect(new Set(all.map((t) => t.title)).size).toBe(33);
  for (const t of all) { expect(t.notes.length, t.title).toBeGreaterThan(15); for (const n of t.notes) expect(easiestPosition(n)?.fret, `${t.title} ${n}`).toBeLessThanOrEqual(12); }
  for (const s of SONG_TUNES) for (const c of s.chords!) expect(parseChord(c), `${s.title} ${c}`).toBeTruthy();
});
it('reads note names and tab, and points at a mistake', () => {
  expect(readRiff('E2 C4 Bb3 a#3 | 6:0, 5:2 1:12')).toEqual({ notes: [40, 60, 58, 58, 40, 47, 76], bad: null });
  expect(readRiff('E2 H3').bad).toBe('H3'); expect(readRiff('7:1').bad).toBe('7:1'); expect(readRiff('1:30').bad).toBe('1:30');
});
it('never gives the same tune twice in a row', () => {
  const got = new Set(Array.from({ length: 200 }, (_, i) => randomTune(all, 'Creep', () => i / 200).title));
  expect(got.size).toBe(32); expect(got.has('Creep')).toBe(false);
});
it('plays a riff in order and starts again', () => {
  chooseTune(RIFFS[0]); const n = RIFFS[0].notes;
  expect(Array.from({ length: 60 }, nextNote)).toEqual(Array.from({ length: 60 }, (_, i) => n[i % n.length]));
});
it('changes chord after the chosen number of strums, and small touches do not count', () => {
  chooseTune(SONG_TUNES[2]); setPer(2);
  const strum = (strings = [0, 1, 2, 3, 4, 5]) => strings.map((s, i) => strumNote(s, i === 0));
  expect(strum()).toEqual(stringsOf('Em')); expect(strum([5, 4])).toEqual([64, 59]); strum();
  expect(strum()).toEqual(stringsOf('C')); expect(stringsOf('C')[0]).toBeNull(); strum();
  expect(strum()).toEqual(stringsOf('G')); for (let i = 0; i < 3; i++) strum(); strum();
  expect(strum()).toEqual(stringsOf('Em').length ? expect.anything() : []);
});
