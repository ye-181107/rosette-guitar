// Renders every tone in a real browser. Run: node e2e/tones.mjs <site url> [write]   ("write" saves matched loudness levels)
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const url = process.argv[2] ?? 'http://localhost:5173';
const b = await chromium.launch({ channel: 'msedge', headless: true });
// Four pages share the work.
const PAGES = 4;
const parts = await Promise.all(Array.from({ length: PAGES }, async (_, part) => { const page = await b.newPage(); await page.goto(url);
return page.evaluate(async ([part, PAGES]) => {
  const { TONES } = await import('/src/lib/tones.ts'), { renderTone } = await import('/src/lib/rig.ts'), { renderPluck, renderStrum } = await import('/src/lib/pluck.ts'), { magnitudes } = await import('/src/lib/chroma.ts');
  const SR = 48000, hz = (m) => 440 * 2 ** ((m - 69) / 12), samples = new Float32Array(SR * 6);
  const put = (d, at, g) => d.forEach((v, i) => { const k = Math.floor(at * SR) + i; if (k < samples.length) samples[k] += v * g; });
  [45, 48, 52, 57].forEach((m, i) => put(renderPluck(hz(m), SR, 1, { seed: m }), 0.2 + i * 0.5, 0.15)); // quiet, like a laptop mic
  put(renderStrum([41, 48, 53, 57, 60, 65].map(hz), SR, 1.6), 2.4, 0.15); put(renderStrum([48, 52, 55, 60, 64].map(hz), SR, 1.8), 4, 0.15);
  let s = 5; for (let i = 0; i < samples.length; i++) { s = (s * 48271) % 2147483647; samples[i] += (s / 2147483647 - 0.5) * 0.0006; }
  const sine = Float32Array.from({ length: SR }, (_, i) => 0.05 * Math.sin((2 * Math.PI * 220 * i) / SR)), out = [];
  for (const [i, t] of TONES.entries()) {
    if (i % PAGES !== part) continue;
    const r = await renderTone({ name: 'x', sampleRate: SR, samples }, t);
    // Loudness as the ear hears it: less bass, a little more treble.
    const k = new OfflineAudioContext(2, r.length, SR), src = new AudioBufferSourceNode(k, { buffer: r });
    src.connect(new BiquadFilterNode(k, { type: 'highpass', frequency: 60 })).connect(new BiquadFilterNode(k, { type: 'highshelf', frequency: 1500, gain: 4 })).connect(k.destination); src.start();
    const w = await k.startRendering(); let e = 0, peak = 0, bad = 0, silent = 0;
    for (let c = 0; c < 2; c++) { const d = w.getChannelData(c), raw = r.getChannelData(c); for (let i = 0; i < SR * 6; i++) { e += d[i] ** 2; peak = Math.max(peak, Math.abs(raw[i])); if (!Number.isFinite(raw[i])) bad++; } for (let i = 0; i < SR * 0.15; i++) silent = Math.max(silent, Math.abs(raw[i])); }
    const one = (await renderTone({ name: 's', sampleRate: SR, samples: sine }, t)).getChannelData(0).slice(20000, 20000 + 16384), m = magnitudes(one), at = (f) => Math.max(...m.slice(Math.round(f * 16384 / SR) - 3, Math.round(f * 16384 / SR) + 4));
    out.push({ i, id: t.id, drive: t.drive, gain: t.gain, db: 10 * Math.log10(e / (SR * 12)), peak, bad, silent, dirt: Math.sqrt([2, 3, 4, 5].reduce((a, h) => a + at(220 * h) ** 2, 0)) / at(220), level: t.level });
  }
  return out;
}, [part, PAGES]); }));
const rows = parts.flat().sort((x, y) => x.i - y.i);
await b.close();
const target = -16, problems = [];
for (const r of rows) {
  const off = r.db - target;
  if (r.bad || r.db < -50) problems.push(`${r.id}: broken sound`); if (r.peak > 1.05) problems.push(`${r.id}: peak ${r.peak.toFixed(2)}`); if (Math.abs(off) > 1.5) problems.push(`${r.id}: ${off.toFixed(1)} dB off`); if (r.silent > 0.02) problems.push(`${r.id}: noisy silence ${r.silent.toFixed(3)}`);
  console.log(r.id.padEnd(15), r.drive.padEnd(11), `${r.db.toFixed(1)} dB  peak ${r.peak.toFixed(2)}  dirt ${(r.dirt * 100).toFixed(0)}%  before-note noise ${r.silent.toFixed(4)}`);
}
if (process.argv[3] === 'write') {
  const p = 'src/lib/tones.ts', s = fs.readFileSync(p, 'utf8');
  fs.writeFileSync(p, s.replace(/const LEVELS: Record<string, number> = \{[^}]*\};/, `const LEVELS: Record<string, number> = { ${rows.map((r) => `'${r.id}': ${(r.level * 10 ** ((target - r.db) / 20)).toFixed(3)}`).join(', ')} };`));
  console.log('levels written');
} else console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : `all ${rows.length} tones fine`);
