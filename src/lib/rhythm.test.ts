import { expect, it } from 'vitest';
import { voicingNotes, voicings, parseChord } from './chords';
import { midiToFreq } from './notes';
import { renderStroke } from './pluck';
import { streak } from './practice';
import { OnsetDetector, PATTERNS, patternOf, TimingJudge } from './rhythm';
import { CHANNELS } from './channels';
import { parseSections, SONGS } from './songs';

const SR = 48000;
const cache = new Map<string, Float32Array>();
/** A take of a pattern as a mic would hear it, with the metronome click leaking in. */
function take(id: string, bpm: number, bars: number, lateMs: (n: number) => number, delay = 0.05) {
  const pat = patternOf(id), step = 60 / bpm / pat.stepsPerBeat;
  const notes = voicingNotes(voicings(parseChord('G')!)[0]);
  const s = new Float32Array(Math.ceil((bars * pat.steps.length * step + 1) * SR));
  const due: { step: number; at: number }[] = [];
  let n = 0;
  for (let k = 0; k < bars * pat.steps.length; k++) {
    const at = 0.3 + k * step, st = pat.steps[k % pat.steps.length];
    if (k % pat.stepsPerBeat === 0) for (let i = 0; i < 2600; i++) s[Math.floor(at * SR) + i] += 0.05 * Math.min(1, i / 190) * Math.exp(-i / 500) * Math.sin((2 * Math.PI * 1900 * i) / SR);
    if (!st.stroke) continue;
    due.push({ step: k % pat.steps.length, at });
    const from = Math.floor((at + delay + lateMs(n++) / 1000) * SR);
    for (let i = from; i < Math.min(s.length, from + 200000); i++) s[i] *= Math.exp(-(i - from) / 500);
    const key = `${st.stroke}${st.accent}`;
    const b = cache.get(key) ?? renderStroke(notes, st.stroke, st.accent, SR, (m) => midiToFreq(m));
    cache.set(key, b);
    for (let i = 0; i < b.length && from + i < s.length; i++) s[from + i] += b[i] * 0.4;
  }
  let r = 7; for (let i = 0; i < s.length; i++) { r = (r * 48271) % 2147483647; s[i] += (r / 2147483647 - 0.5) * 0.002; }
  const det = new OnsetDetector(SR), judge = new TimingJudge(pat.steps.length, step);
  due.forEach((d) => judge.expect(d.step, d.at));
  for (let a = 0; a < s.length; a += 1200) for (const t of det.process(s.subarray(a, a + 1200), Math.min(s.length, a + 1200) / SR, 0.006)) judge.heard(t);
  judge.expire(1e9);
  return judge.report();
}
it.each(PATTERNS.map((x) => [x.name, x] as const))('hears the strokes of %s and ignores the click', (_, pat) => {
    const r = take(pat.id, pat.bpm, 6, () => 0);
    const msg = `${pat.id} ${JSON.stringify(r)}`;
    expect(r.hit / r.expected, msg).toBeGreaterThan(0.9);
    expect(r.extra, msg).toBeLessThan(3);
    expect(r.spreadMs, msg).toBeLessThan(10);
});
it('copes with the long delay of Bluetooth sound', () => {
  for (const id of ['downs', 'campfire']) { const r = take(id, 80, 6, () => 0, 0.24); expect(r.hit / r.expected, `${id} ${JSON.stringify(r)}`).toBeGreaterThan(0.9); expect(r.spreadMs).toBeLessThan(10); }
});
it('tells steady playing from uneven playing', () => {
  const uneven = take('eighths', 70, 6, (n) => (n % 2 ? 45 : 0));
  expect(uneven.spreadMs).toBeGreaterThan(15);
  expect((uneven.perStep[1] ?? 0) - (uneven.perStep[0] ?? 0)).toBeGreaterThan(30);
});
it('songs use known chords and have a recording', () => {
  for (const s of SONGS) {
    expect(s.sections.length).toBe(s.source!.split('\n').length);
    expect(s.video, s.title).toMatch(/^[\w-]{11}$/);
    for (const sec of s.sections) {
      for (const c of sec.chords) expect(voicings(c.id).length, c.text).toBeGreaterThan(0);
    }
  }
});
it('has the right songs, and YouTube channels with proper addresses', () => {
  expect(SONGS.map((s) => s.title)).toEqual(['Banana Pancakes', 'Nutshell', 'In the Aeroplane Over the Sea', 'A Horse with No Name']);
  const all = CHANNELS.flatMap((g) => g.list);
  expect(new Set(all.map((c) => c.at)).size).toBe(all.length); for (const c of all) expect(c.at).toMatch(/^[\w.-]+$/);
});
it('explains mistakes in a typed song', () => {
  expect(parseSections('Verse x2: G*2 | Em').sections[0]).toMatchObject({ name: 'Verse', repeat: 2 });
  expect(parseSections('Verse G D').error).toContain('colon');
  expect(parseSections('Verse: G Hx').error).toContain('Hx');
  expect(parseSections('Verse: G*0').error).toContain('beats');
});
it('counts a practice streak', () => {
  const now = new Date(2026, 11, 22);
  expect(streak(now, { '2026-12-21': 120000, '2026-12-20': 90000, '2026-12-18': 90000 })).toBe(2);
});
