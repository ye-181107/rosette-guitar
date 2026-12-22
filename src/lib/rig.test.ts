import { expect, it } from 'vitest';
import { driveCurve, encodeWav, measure, roomSound, trim } from './rig';
import { SONGS } from './songs';
import { GROUPS, TONES } from './tones';

const SR = 48000;
it('every amp curve stays in range, passes silence and never folds back', () => {
  for (const k of ['clean', 'tube', 'overdrive', 'distortion', 'fuzz'] as const) {
    const c = driveCurve(k);
    expect(Math.abs(c[2048])).toBeLessThan(1e-6);
    c.forEach((v, i) => { expect(Math.abs(v)).toBeLessThanOrEqual(1.0001); if (i) expect(v).toBeGreaterThanOrEqual(c[i - 1] - 1e-6); });
  }
});
it('rooms fade out and differ between the ears', () => {
  for (const s of ['room', 'spring', 'plate', 'hall'] as const) {
    const l = roomSound(s, SR, 0), r = roomSound(s, SR, 1), e = (a: Float32Array) => a.reduce((x, v) => x + v * v, 0);
    expect(e(l)).toBeCloseTo(1, 3);
    expect(e(l.slice(-l.length / 5))).toBeLessThan(0.01);
    expect(Math.abs(l.reduce((x, v, i) => x + v * r[i], 0))).toBeLessThan(0.5);
  }
});
it('evens out quiet and loud takes and trims the silence', () => {
  const take = (g: number) => Float32Array.from({ length: SR * 4 }, (_, i) => (i > SR && i < SR * 3 ? g * Math.sin(i / 30) : 0.0001 * Math.sin(i * 7)));
  for (const g of [0.02, 0.5]) { const m = measure(take(g), SR); expect(m.loud * m.inputGain).toBeCloseTo(0.12, 2); }
  const len = trim(take(0.3), SR).length / SR;
  expect(len).toBeGreaterThan(2); expect(len).toBeLessThan(3);
});
it('writes a valid WAV', async () => {
  const v = new DataView(await encodeWav([new Float32Array([0, 2, -2]), new Float32Array(3)], SR).arrayBuffer());
  expect([v.byteLength, v.getUint16(22, true), v.getUint32(24, true), v.getUint32(40, true)]).toEqual([56, 2, SR, 12]);
  expect(v.getInt16(48, true)).toBeGreaterThan(31000);
});
it('has exactly one tone for each song that has its own', () => {
  for (const name of ['Scar Tissue', 'Nutshell', 'Banana Pancakes']) expect(TONES.filter((t) => t.name.includes(name)).length, name).toBe(1);
});
it('tones have unique ids, a group and a matched level, and songs point at real ones', () => {
  expect(new Set(TONES.map((t) => t.id)).size).toBe(TONES.length);
  for (const t of TONES) { expect(GROUPS).toContain(t.group); expect(t.level).not.toBe(1); }
  for (const s of SONGS) for (const id of s.tones ?? []) expect(TONES.some((t) => t.id === id), id).toBe(true);
});
