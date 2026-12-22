import { describe, expect, it } from 'vitest';
import { chroma, ChangeCounter, CHROMA_WINDOW } from './chroma';
import { CHANGE_PAIRS, NEXT_CHORDS, OPEN_CHORDS, parseChord, QUALITIES, voicingNotes, voicings } from './chords';
import { easiestPosition, freqToMidi, midiToFreq, STANDARD } from './notes';
import { createPitchFinder, NoteTracker, PITCH_WINDOW } from './pitch';
import { renderPluck, renderStrum } from './pluck';
import { CHECK_RANGE, newNote } from './stringCheck';

const SR = 48000;
const add = (a: Float32Array, b: Float32Array, at = 0) => { for (let i = 0; i < b.length && at + i < a.length; i++) a[at + i] += b[i]; return a; };
function noise(buf: Float32Array, amp: number) { let s = 99; for (let i = 0; i < buf.length; i++) { s = (s * 48271) % 2147483647; buf[i] += ((s / 2147483647) * 2 - 1) * amp; } return buf; }

/** Second, independent string model: stretched harmonics and a weak fundamental, like a laptop mic hears. */
function steelString(freq: number, seconds: number) {
  const out = new Float32Array(SR * seconds);
  const B = 0.00006;
  for (let h = 1; h <= 14; h++) {
    const f = freq * h * Math.sqrt(1 + B * h * h);
    const micRolloff = 1 / (1 + (150 / f) ** 2);
    const amp = (0.25 / h) * micRolloff;
    for (let i = 0; i < out.length; i++) out[i] += amp * Math.sin((2 * Math.PI * f * i) / SR + h) * Math.exp((-i / SR) * (1 + 0.25 * h));
  }
  return out;
}

describe('pitch detection', () => {
  const find = createPitchFinder();
  const window = (s: Float32Array, t: number) => s.slice(Math.floor(t * SR), Math.floor(t * SR) + PITCH_WINDOW);

  it('names every note from low D to fret 15 of the high string, on both string models', () => {
    for (const make of [(f: number) => renderPluck(f, SR, 1), (f: number) => steelString(f, 1)])
      for (let midi = 38; midi <= 79; midi++) {
        const f = find(noise(window(make(midiToFreq(midi)), 0.3), 0.001), SR, 0.002);
        expect(f, `midi ${midi}`).not.toBeNull();
        expect(Math.round(freqToMidi(f!)), `midi ${midi}`).toBe(midi);
      }
  });
  it('reads detuned strings within 2 cents', () => {
    for (const midi of STANDARD) for (const off of [-35, -12, -3, 4, 18, 40]) {
      const f = find(window(renderPluck(midiToFreq(midi + off / 100), SR, 1), 0.3), SR, 0.002)!;
      expect(Math.abs((freqToMidi(f) - midi) * 100 - off), `string ${midi} off ${off}`).toBeLessThan(2);
    }
  });
  it('keeps the right note wherever the string is plucked', () => {
    for (const midi of STANDARD) for (const pickAt of [0.07, 0.2, 0.35, 0.5]) for (const velocity of [0.4, 1])
      expect(freqToMidi(find(window(renderPluck(midiToFreq(midi), SR, 1, { pickAt, velocity, seed: 77 }), 0.3), SR, 0.002)!), `${midi} at ${pickAt}`).toBeCloseTo(midi, 1);
  });
  it('stays quiet for silence and noise', () => {
    expect(find(new Float32Array(PITCH_WINDOW), SR, 0.002)).toBeNull();
    expect(find(noise(new Float32Array(PITCH_WINDOW), 0.1), SR, 0.002)).toBeNull();
  });
});

describe('note tracker', () => {
  const run = (t: NoteTracker, f: number | null, level: number, n: number) => { for (let i = 0; i < n; i++) t.push(f, level, 16, 440); };
  it('ignores a single wrong frame and separates repeated plucks', () => {
    const t = new NoteTracker();
    run(t, 110, 0.1, 6);
    expect(t.note).toMatchObject({ midi: 45, id: 1, ringing: true });
    run(t, 220, 0.09, 1); run(t, 110, 0.08, 4);
    expect(t.note).toMatchObject({ midi: 45, id: 1 });
    run(t, 110, 0.02, 40); run(t, 110, 0.12, 4);
    expect(t.note).toMatchObject({ midi: 45, id: 2 });
    run(t, null, 0, 20);
    expect(t.note).toMatchObject({ midi: 45, ringing: false });
  });
});

describe('chord library', () => {
  it('has a correct shape for every chord on offer', () => {
    for (let root = 0; root < 12; root++) for (const q of QUALITIES)
      expect(voicings({ root, quality: q.id }).length, `${root} ${q.id}`).toBeGreaterThan(0);
  });
  it('puts the familiar open shapes first', () => {
    const first = (s: string) => voicings(parseChord(s)!)[0].frets.map((f) => (f < 0 ? 'x' : f)).join('');
    expect(['Em', 'G', 'C', 'D', 'Am', 'E', 'A', 'Dm'].map(first))
      .toEqual(['022000', '320003', 'x32010', 'xx0232', 'x02210', '022100', 'x02220', 'xx0231']);
  });
  it('reads chord names people type', () => {
    expect(parseChord('Bm7')).toEqual({ root: 11, quality: 'm7' });
    expect(parseChord('CM7')).toEqual({ root: 0, quality: 'maj7' });
    expect(parseChord('Fa# m')).toEqual({ root: 6, quality: 'minor' });
    expect(parseChord('Ré')).toEqual({ root: 2, quality: 'major' });
    expect(parseChord('Dm')).toEqual({ root: 2, quality: 'minor' });
    expect(parseChord('Dadd9')).toEqual({ root: 2, quality: 'add9' });
    expect(parseChord('hello')).toBeNull();
  });
  it('finds the lowest fret for a note', () => {
    expect(easiestPosition(60)).toEqual({ string: 4, fret: 1 });
    expect(easiestPosition(39)).toBeNull();
  });
});

describe('checking a chord string by string while it rings', () => {
  const W = 8192;
  const pluckAll = (notes: number[]) => {
    const s = new Float32Array(SR * (notes.length * 0.9 + 1));
    notes.forEach((m, i) => add(s, renderPluck(midiToFreq(m), SR, 3, { velocity: 0.6, seed: i + 3 }), Math.floor((0.3 + i * 0.9) * SR)));
    return noise(s, 0.0008);
  };
  const heard = (s: Float32Array, i: number) => {
    const on = Math.floor((0.3 + i * 0.9) * SR);
    return newNote(s.slice(Math.max(0, on - W), Math.max(W, on)), s.slice(on + 700, on + 700 + W), SR, CHECK_RANGE)?.midi;
  };
  it('accepts the right notes and names wrong ones', () => {
    let right = 0, wrong = 0, fooled = 0, total = 0;
    const shapes = [...OPEN_CHORDS, ...NEXT_CHORDS].flatMap((id) => voicings(id).slice(0, 2));
    for (const v of shapes) {
      const notes = voicingNotes(v).map((n) => n.midi);
      const good = pluckAll(notes), bad = pluckAll(notes.map((m, i) => m + (i % 2 ? 1 : -1)));
      notes.forEach((m, i) => { total++; if (heard(good, i) === m) right++; const h = heard(bad, i); if (h === m + (i % 2 ? 1 : -1)) wrong++; if (h === m) fooled++; });
    }
    const report = `right ${right}/${total}, wrong named ${wrong}/${total}, wrong accepted ${fooled}`;
    expect(right / total, report).toBeGreaterThan(0.95);
    expect(fooled, report).toBe(0);
    expect(wrong / total, report).toBeGreaterThan(0.75);
  });
});

describe('counting chord changes', () => {
  it('counts every suggested pair, with the metronome-sized gaps of real practice', () => {
    const failures: string[] = [];
    for (const pair of CHANGE_PAIRS) {
      const midi = pair.map((id) => voicingNotes(voicings(id)[0]).map((n) => n.midi));
      const every = 1.5, count = 6;
      const s = new Float32Array(SR * every * count);
      for (let k = 0; k < count; k++) {
        const strum = renderStrum(midi[k % 2].map((m) => midiToFreq(m)), SR, every, 0.03, k + 1);
        // The fretting hand lifts and damps the old chord just before the change.
        for (let i = 0; i < 6000; i++) strum[strum.length - 1 - i] *= i / 6000;
        add(s, strum, Math.floor(k * every * SR));
      }
      noise(s, 0.001);
      const counter = new ChangeCounter(midi[0], midi[1]);
      for (let end = CHROMA_WINDOW; end < s.length; end += 1600) counter.push(chroma(s.subarray(end - CHROMA_WINDOW, end), SR), 33);
      if (counter.changes !== count - 1) failures.push(`${pair.map((p) => p.root + p.quality)}: ${counter.changes}`);
    }
    expect(failures).toEqual([]);
  });
});
