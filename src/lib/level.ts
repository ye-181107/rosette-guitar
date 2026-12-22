import { midiToFreq } from './notes';
import { renderPluck, renderStrum } from './pluck';
import { renderTone, type Take } from './rig';
import type { Tone } from './tones';

const SR = 48000, SECONDS = 6, TARGET = -16;
/** Quiet notes and two chords with a little room noise, like a laptop mic hears them. */
export function testTake(): Take {
  const samples = new Float32Array(SR * SECONDS), hz = (m: number) => midiToFreq(m);
  const put = (d: Float32Array, at: number) => d.forEach((v, i) => { const k = Math.floor(at * SR) + i; if (k < samples.length) samples[k] += v * 0.15; });
  [45, 48, 52, 57].forEach((m, i) => put(renderPluck(hz(m), SR, 1, { seed: m }), 0.2 + i * 0.5));
  put(renderStrum([41, 48, 53, 57, 60, 65].map(hz), SR, 1.6), 2.4); put(renderStrum([48, 52, 55, 60, 64].map(hz), SR, 1.8), 4);
  let s = 5; for (let i = 0; i < samples.length; i++) { s = (s * 48271) % 2147483647; samples[i] += (s / 2147483647 - 0.5) * 0.0006; }
  return { name: 'test', sampleRate: SR, samples };
}
/** Loudness as the ear hears it, in dB: less bass, a little more treble. */
export async function loudness(sound: AudioBuffer) {
  const ctx = new OfflineAudioContext(2, sound.length, SR), src = new AudioBufferSourceNode(ctx, { buffer: sound });
  src.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 60 })).connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 1500, gain: 4 })).connect(ctx.destination); src.start();
  const out = await ctx.startRendering(), n = SR * SECONDS; let e = 0;
  for (let c = 0; c < 2; c++) { const d = out.getChannelData(c); for (let i = 0; i < n; i++) e += d[i] ** 2; }
  return 10 * Math.log10(e / (n * 2));
}
/** The volume that makes a tone as loud as all the others. The first pass is quiet, so the safety limiter at the end does not hide the truth. More passes correct for the limiter. */
export async function matchLevel(tone: Tone, passes = 1) {
  let level = 0.05;
  for (let i = 0; i < passes; i++) level = Math.min(4, Math.max(0.005, level * 10 ** ((TARGET - await loudness(await renderTone(testTake(), { ...tone, level }))) / 20)));
  return level;
}
