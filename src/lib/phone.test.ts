import { expect, it } from 'vitest';
import { freqToMidi, midiToFreq, TUNINGS } from './notes';
import { createPitchFinder, NoiseGate, NoteTracker, PITCH_WINDOW, rms } from './pitch';
import { renderPluck } from './pluck';

const SR = 48000, NORMAL = 0.002;
it('comes down to the noise of a quiet mic, and never goes above the normal limit', () => {
  const quiet = new NoiseGate(), noisy = new NoiseGate(), starting = new NoiseGate();
  let q = { sound: 0, pitch: 0 }, n = q, s = q;
  for (let i = 0; i < 90; i++) { q = quiet.push(0.0002, 33, NORMAL); n = noisy.push(0.01, 33, NORMAL); s = starting.push(0, 33, NORMAL); }
  expect(q.sound).toBeCloseTo(0.0008); expect(q.pitch).toBeCloseTo(0.0003); expect(0.0002).toBeLessThan(q.pitch);
  expect(n).toEqual({ sound: NORMAL, pitch: NORMAL }); expect(s).toEqual({ sound: NORMAL, pitch: NORMAL });
  // A long loud note does not make it forget how quiet the room is.
  for (let i = 0; i < 180; i++) q = quiet.push(0.004, 33, NORMAL);
  expect(q.sound).toBeCloseTo(0.0008);
});
it('hears every string of every tuning at a tenth of the usual loudness', () => {
  let seed = 7; const noise = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 0.0006;
  for (const tuning of TUNINGS) for (const midi of tuning.midi) {
    const find = createPitchFinder(), gate = new NoiseGate(), tracker = new NoteTracker();
    for (let i = 0; i < 40; i++) gate.push(0.00018, 33, NORMAL);
    const s = renderPluck(midiToFreq(midi), SR, 1, { velocity: 0.03 }).map((v) => v + noise()); let heard = 0, all = 0;
    for (let i = PITCH_WINDOW; i < SR * 0.8; i += 1600) { const b = s.slice(i - PITCH_WINDOW, i), l = rms(b), r = tracker.push(find(b, SR, gate.push(l, 33, NORMAL).pitch), l, 33, 440); all++; if (r?.ringing) { heard++; expect(Math.abs(freqToMidi(r.freq) - midi), `${tuning.id} ${midi}`).toBeLessThan(0.08); } }
    expect(heard / all, `${tuning.id} ${midi}`).toBeGreaterThan(0.6);
  }
});
it('ignores an octave jump while a note fades, but believes it after a new pluck', () => {
  const t = new NoteTracker(), push = (f: number, level: number, times: number) => { for (let i = 0; i < times; i++) t.push(f, level, 33, 440); };
  push(midiToFreq(59), 0.05, 20); push(midiToFreq(40), 0.03, 20); expect(t.note).toMatchObject({ midi: 59 });
  push(midiToFreq(47), 0.09, 8); expect(t.note).toMatchObject({ midi: 47, ringing: true });
});
