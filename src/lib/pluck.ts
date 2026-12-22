/**
 * Karplus-Strong plucked string, voiced to sound like a steel-string acoustic.
 * A burst of noise circulates in a delay line one period long and loses a
 * little brightness on every pass, which is what a real string does.
 */
export function renderPluck(
  freq: number, sampleRate: number, seconds: number,
  { velocity = 1, seed = 1, ring, pickAt = 1 / 6 }: { velocity?: number; seed?: number; ring?: number; pickAt?: number } = {},
): Float32Array {
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  const period = sampleRate / freq;
  // The loop filter delays by 0.5 sample; the rest is an integer delay plus an all-pass.
  const total = period - 0.5;
  let n = Math.floor(total);
  let frac = total - n;
  if (frac < 0.2) { n -= 1; frac += 1; }
  // All-pass coefficient for an exact phase delay at the fundamental.
  const w = (2 * Math.PI * freq) / sampleRate;
  const c = Math.sin(((1 - frac) * w) / 2) / Math.sin(((1 + frac) * w) / 2);

  let s = seed * 48271 + 11;
  const rand = () => { s = (s * 48271) % 2147483647; return (s / 2147483647) * 2 - 1; };
  const line = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) { lp += 0.45 * (rand() - lp); line[i] = lp; }
  // Picking a string at one spot removes the harmonics that have a node there:
  // near the end sounds thin and bright, in the middle round and hollow.
  const pick = Math.max(1, Math.floor(n * pickAt));
  const comb = line.map((v, i) => v - line[(i - pick + n) % n]);
  const mean = comb.reduce((a, b) => a + b, 0) / n;
  let peak = 0;
  for (let i = 0; i < n; i++) { line[i] = comb[i] - mean; peak = Math.max(peak, Math.abs(line[i])); }

  const t60 = ring ?? Math.min(6, 4.5 * (196 / freq) ** 0.5);
  const loss = 10 ** (-3 / (freq * t60));
  const gain = (0.5 * velocity) / (peak || 1);
  let pos = 0, prev = 0, apX = 0, apY = 0;
  for (let i = 0; i < out.length; i++) {
    const x = line[pos];
    out[i] = x * gain;
    const filtered = loss * 0.5 * (x + prev);
    prev = x;
    const y = c * filtered + apX - c * apY;
    apX = filtered; apY = y;
    line[pos] = y;
    pos = (pos + 1) % n;
  }
  const fade = Math.min(out.length, Math.floor(sampleRate * 0.03));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}

/** A strum: strings start one after another, low to high. */
export function renderStrum(
  freqs: number[], sampleRate: number, seconds: number, gap = 0.028, seed = 1,
): Float32Array {
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  freqs.forEach((f, k) => {
    const start = Math.floor(k * gap * sampleRate);
    const note = renderPluck(f, sampleRate, seconds - k * gap, { velocity: 0.5, seed: seed + k * 7 });
    for (let i = 0; i < note.length && start + i < out.length; i++) out[start + i] += note[i];
  });
  return out;
}

/**
 * One stroke of a strumming pattern:
 * D down, U up, S short strum, X muted "chuck", P palm-muted, B bass note, 1-6 a single string.
 */
export type Stroke = 'D' | 'U' | 'S' | 'X' | 'P' | 'B' | '1' | '2' | '3' | '4' | '5' | '6';
export function renderStroke(notes: { string: number; midi: number }[], stroke: Stroke, accent: boolean, sampleRate: number, freq: (midi: number) => number): Float32Array {
  const seconds = stroke === 'X' ? 0.16 : stroke === 'S' ? 0.24 : stroke === 'P' ? 0.5 : 2.4;
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  const one = /[1-6]/.test(stroke) ? notes.filter((n) => n.string === 6 - +stroke) : null;
  const set = one ? (one.length ? one : notes.slice(-1)) : stroke === 'B' ? notes.slice(0, 1) : stroke === 'U' ? notes.slice(-4).reverse() : stroke === 'P' ? notes.slice(0, 3) : notes;
  const loud = (stroke === 'U' ? 0.32 : stroke === 'P' ? 0.5 : set.length === 1 ? 0.6 : 0.4) * (accent ? 1.5 : 1);
  set.forEach((n, k) => {
    const start = Math.floor(k * (stroke === 'X' ? 0.004 : 0.011) * sampleRate);
    const ring = stroke === 'X' ? 0.05 : stroke === 'P' ? 0.35 : undefined;
    const note = renderPluck(freq(n.midi), sampleRate, seconds, { velocity: loud, seed: n.midi + k, ring });
    for (let i = 0; start + i < out.length; i++) out[start + i] += note[i];
  });
  const fade = Math.min(out.length, Math.floor(sampleRate * 0.06));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}
