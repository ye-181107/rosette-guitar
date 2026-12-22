/**
 * How a string on screen bends and swings.
 * Its shape is a sum of standing waves, like a real string's. The held shape and
 * the swing use the same waves, so nothing jumps at the moment of letting go.
 */
const WAVES = 20;
export const POINTS = 120;
const SINES = Array.from({ length: WAVES }, (_, n) => Float32Array.from({ length: POINTS + 1 }, (_, k) => Math.sin(((n + 1) * Math.PI * k) / POINTS)));

/**
 * Size of each wave for a string pulled by `height` at `at` (0 to 1 along it).
 * `finger` is the softness of the bend as a share of the string: a finger is round
 * and a string is stiff, so it curves around the fingertip and never folds.
 */
export function bend(at: number, height: number, finger: number): Float64Array {
  const waves = new Float64Array(WAVES);
  let top = 0;
  for (let i = 0; i < WAVES; i++) {
    const n = i + 1, s = Math.sin(n * Math.PI * at);
    waves[i] = (s / (n * n)) * Math.exp(-((n * Math.PI * finger) ** 2) / 2);
    top += waves[i] * s;
  }
  // The string has to pass exactly under the finger.
  return waves.map((w) => (w * height) / top);
}

/** The same string some seconds after letting go. Fine detail dies first, leaving one slow swing. */
export const swing = (waves: Float64Array, seconds: number, hz: number) =>
  waves.map((w, i) => { const n = i + 1; return w * Math.cos(2 * Math.PI * hz * n * seconds) * Math.exp(-seconds * 0.95 * n * n); });

/** Height of the string at each of the drawing points. */
export function outline(waves: Float64Array): Float32Array {
  const y = new Float32Array(POINTS + 1);
  waves.forEach((w, i) => { if (Math.abs(w) > 0.01) for (let k = 0; k <= POINTS; k++) y[k] += w * SINES[i][k]; });
  return y;
}
