// Renders every tone in a real browser. Run: node e2e/tones.mjs <site url> [write]   ("write" saves matched loudness levels)
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const url = process.argv[2] ?? 'http://localhost:5173';
const b = await chromium.launch({ channel: 'msedge', headless: true });
// Four pages share the work.
const PAGES = 4;
const parts = await Promise.all(Array.from({ length: PAGES }, async (_, part) => { const page = await b.newPage(); await page.goto(url);
return page.evaluate(async ([part, PAGES, write]) => {
  const { TONES } = await import('/src/lib/tones.ts'), { renderTone } = await import('/src/lib/rig.ts'), { testTake, loudness, matchLevel } = await import('/src/lib/level.ts'), { magnitudes } = await import('/src/lib/chroma.ts');
  const SR = 48000, take = testTake();
  const sine = Float32Array.from({ length: SR }, (_, i) => 0.05 * Math.sin((2 * Math.PI * 220 * i) / SR)), out = [];
  for (const [i, t] of TONES.entries()) {
    if (i % PAGES !== part) continue;
    if (write) t.level = await matchLevel(t, 3);
    const r = await renderTone(take, t);
    let peak = 0, bad = 0, silent = 0;
    for (let c = 0; c < 2; c++) { const raw = r.getChannelData(c); for (let i = 0; i < SR * 6; i++) { peak = Math.max(peak, Math.abs(raw[i])); if (!Number.isFinite(raw[i])) bad++; } for (let i = 0; i < SR * 0.15; i++) silent = Math.max(silent, Math.abs(raw[i])); }
    const one = (await renderTone({ name: 's', sampleRate: SR, samples: sine }, t)).getChannelData(0).slice(20000, 20000 + 16384), m = magnitudes(one), at = (f) => Math.max(...m.slice(Math.round(f * 16384 / SR) - 3, Math.round(f * 16384 / SR) + 4));
    out.push({ i, id: t.id, drive: t.drive, gain: t.gain, db: await loudness(r), peak, bad, silent, dirt: Math.sqrt([2, 3, 4, 5].reduce((a, h) => a + at(220 * h) ** 2, 0)) / at(220), level: t.level });
  }
  return out;
}, [part, PAGES, process.argv[3] === 'write']); }));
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
  fs.writeFileSync(p, s.replace(/const LEVELS: Record<string, number> = \{[^}]*\};/, `const LEVELS: Record<string, number> = { ${rows.map((r) => `'${r.id}': ${r.level.toFixed(3)}`).join(', ')} };`));
  console.log('levels written');
} else console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : `all ${rows.length} tones fine`);
