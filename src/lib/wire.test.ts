import { expect, it } from 'vitest';
import { bend, outline, POINTS, swing } from './wire';

/** Sharpest corner between neighbouring points, in degrees, on a string `width` pixels long. */
const corner = (y: Float32Array, width: number) => {
  const dx = width / POINTS; let worst = 0;
  for (let k = 1; k < POINTS; k++) worst = Math.max(worst, Math.abs(Math.atan((y[k + 1] - y[k]) / dx) - Math.atan((y[k] - y[k - 1]) / dx)));
  return (worst * 180) / Math.PI;
};
it('curves around the finger instead of folding, on desktop and phone', () => {
  for (const [width, finger] of [[1280, 0.055], [375, 0.08]]) for (const at of [0.08, 0.25, 0.5, 0.9]) {
    const y = outline(bend(at, 60, finger));
    expect(y[Math.round(at * POINTS)], `${width} ${at}`).toBeCloseTo(60, -1);
    expect(Math.abs(y[0]) + Math.abs(y[POINTS])).toBeLessThan(0.01);
    if (at > 0.1 && at < 0.9) expect(corner(y, width), `${width} ${at}`).toBeLessThan(5);
  }
});
it('starts from the held shape and settles into one calm swing', () => {
  const held = bend(0.2, 60, 0.055);
  expect([...outline(swing(held, 0, 6))]).toEqual([...outline(held)]);
  const later = swing(held, 0.5, 6), size = (t: number) => Math.max(...outline(swing(held, t, 6)).map(Math.abs));
  expect(Math.max(...later.slice(2).map(Math.abs))).toBeLessThan(1);
  expect(size(1)).toBeGreaterThan(8);
  expect(size(4)).toBeLessThan(1.2);
});
