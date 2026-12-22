// Plays generated guitar recordings into the site as a fake microphone. Run: node e2e/run.mjs <site url> <output folder>
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const url = process.argv[2] ?? 'http://localhost:5173', out = path.resolve(process.argv[3] ?? 'e2e/out');
fs.mkdirSync(out, { recursive: true });
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { renderPluck, renderStrum } = await vite.ssrLoadModule('/src/lib/pluck.ts');
const { midiToFreq } = await vite.ssrLoadModule('/src/lib/notes.ts');
const { parseChord, voicings, voicingNotes } = await vite.ssrLoadModule('/src/lib/chords.ts');
const { SONGS } = await vite.ssrLoadModule('/src/lib/songs.ts');
const SR = 48000;
const midis = (name, i = 0) => voicingNotes(voicings(parseChord(name))[i]).map((n) => n.midi);
/** What a phone hears: hardly any bass, and very quiet. */
const phone = (s) => { let out = s; for (let n = 0; n < 2; n++) { const w = (2 * Math.PI * 250) / SR, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; out = out.map((x) => { const y = (((1 + c) / 2) * (x - 2 * x1 + x2) + 2 * c * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }); } return out.map((v) => v * 0.045); };
function wav(name, seconds, parts, { mic = (s) => s, noise = 0.002 } = {}) {
  const s = new Float32Array(SR * seconds);
  for (const [at, data, cut] of parts) { const o = Math.floor(at * SR); if (cut) for (let i = o; i < s.length; i++) s[i] *= Math.exp(-(i - o) / 900); for (let i = 0; i < data.length && o + i < s.length; i++) s[o + i] += data[i] * 0.6; }
  const heard = mic(s), b = Buffer.alloc(44 + s.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + s.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(s.length * 2, 40);
  heard.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v + (Math.random() - 0.5) * noise)) * 32767), 44 + i * 2));
  const f = path.join(out, `${name}.wav`); fs.writeFileSync(f, b); return f;
}
const note = (m, sec = 3) => renderPluck(midiToFreq(m), SR, sec, { seed: Math.round(m) });
const strum = (name, sec = 2.5, i = 0) => renderStrum(midis(name, i).map((m) => midiToFreq(m)), SR, sec, 0.02, 3);

async function browser(file, fn) {
  const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(file ? [`--use-file-for-fake-audio-capture=${file}`] : []), '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.setDefaultTimeout(12000);
  try { const r = await fn(page); return errors.length ? `${r} | PAGE ERRORS: ${errors.join('; ')}` : r; } finally { await b.close(); }
}
const mic = (page) => page.locator('.bar .mic').click();
const shot = (page, n) => page.screenshot({ path: path.join(out, `${n}.png`) });

const tests = {
  'listen: notes A2 C4 F#4': () => browser(wav('notes', 9, [[0.5, note(45)], [3.5, note(60), 1], [6.5, note(66), 1]]), async (p) => {
    await p.goto(`${url}/#/listen`); await mic(p); await p.waitForTimeout(8300); await shot(p, 'listen-live');
    return `${(await p.locator('.history li').allTextContents()).join(' ')} (want A2 C4 F#4)`;
  }),
  'listen: barre F, Bm, open G': () => browser(wav('barres', 10, [[0.5, strum('F', 3)], [3.7, strum('Bm', 3), 1], [6.9, strum('G', 3), 1]]), async (p) => {
    await p.goto(`${url}/#/listen`); await p.getByRole('radio', { name: 'Whole chords' }).check(); await mic(p);
    const seen = [];
    for (const t of [2900, 3200, 3200]) { await p.waitForTimeout(t); seen.push(await p.locator('.readout').innerText()); if (seen.length === 1) await shot(p, 'listen-chord'); }
    return `${seen.map((s) => s.split('\n').filter(Boolean).slice(-1)).join(' / ')}; list ${(await p.locator('.history li').allTextContents()).join(' ')} (want F Bm G)`;
  }),
  'tuner: low E 22 cents flat, then in tune': () => browser(wav('tuner', 9, [[0.5, note(39.78, 3.8)], [4.6, note(40, 4), 1]]), async (p) => {
    await p.goto(`${url}/#/tuner`); await mic(p); await p.waitForTimeout(2600); const a = await p.locator('.readout').innerText(); await shot(p, 'tuner-flat');
    await p.waitForTimeout(3600); await shot(p, 'tuner-ok');
    return `${a.replace(/\n+/g, ' ')} -> ${(await p.locator('.readout').innerText()).replace(/\n+/g, ' ')}; ticked ${await p.locator('.peg.is-done').count()}`;
  }),
  'tuner: all strings on a quiet phone mic': () => browser(wav('tuner-phone', 22, [40, 45, 50, 55, 59, 64].map((m, i) => [2 + i * 3, note(m - 0.15, 3), 1]), { mic: phone, noise: 0.0006 }), async (p) => {
    await p.setViewportSize({ width: 390, height: 780 }); await p.goto(`${url}/#/tuner`);
    await p.evaluate(() => { window.saw = []; setInterval(() => { const peg = [...document.querySelectorAll('.peg')].findIndex((x) => x.classList.contains('is-active')), on = document.querySelector('.board').classList.contains('is-live'), c = document.querySelector('.cents')?.textContent ?? document.querySelector('.where')?.textContent ?? ''; window.saw.push([performance.now(), on ? 6 - peg : 0, c]); }, 50); }); await mic(p);
    const began = await p.locator('.mic.is-on').waitFor().then(() => p.evaluate(() => performance.now())); await p.waitForTimeout(19800); await shot(p, 'tuner-phone');
    const saw = await p.evaluate(() => window.saw);
    return [6, 5, 4, 3, 2, 1].map((s, i) => { const part = saw.filter(([t]) => t > began + 2300 + i * 3000 && t < began + 4800 + i * 3000), right = part.filter((x) => x[1] === s); return `string ${s}: right ${Math.round((100 * right.length) / part.length)}%, wrong ${part.filter((x) => x[1] && x[1] !== s).length}, "${right.at(-1)?.[2] ?? ''}"`; }).join(' | ') + ' (want 15 cents flat)';
  }),
  'chords: strum check on a quiet phone mic': () => browser(wav('strums-phone', 13, [[2.5, strum('Em', 2.8)], [6, strum('Em', 2.8), 1], [9.5, strum('Am', 3), 1]], { mic: phone, noise: 0.0006 }), async (p) => {
    await p.goto(`${url}/#/chords/4/minor`); await mic(p); await p.getByText('Check my playing').click();
    await p.evaluate(() => { window.said = []; new MutationObserver(() => { const t = document.querySelector('.check-right, .check-say')?.textContent; if (t && t !== window.said.at(-1)) window.said.push(t); }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); }); await p.waitForTimeout(12000);
    return `${(await p.evaluate(() => window.said)).join(' > ')} (want 2 right, then Am)`;
  }),
  'listen: chords on a quiet phone mic': () => browser(wav('chords-phone', 17, ['G', 'C', 'Em', 'D'].map((c, i) => [2 + i * 3.6, strum(c, 3.5), 1]), { mic: phone, noise: 0.0006 }), async (p) => {
    await p.goto(`${url}/#/listen`); await p.getByRole('radio', { name: 'Whole chords' }).check(); await mic(p); await p.waitForTimeout(16500); return `${(await p.locator('.history li').allTextContents()).join(' ')} (want G C Em D)`;
  }),
  'chords: check Em, one wrong note first': () => browser(wav('check', 12, [[2.5, note(41, 2)], ...midis('Em').map((m, i) => [3.9 + i * 1.1, note(m, 4)])]), async (p) => {
    await p.goto(`${url}/#/chords/4/minor`); await mic(p); await p.getByText('Check my playing').click(); await p.getByRole('radio', { name: 'String by string' }).check();
    await p.waitForTimeout(2700); const a = await p.locator('.check .bad').innerText().catch(() => 'no message'); await shot(p, 'check');
    await p.getByText('clean on every string').waitFor(); const done = await p.locator('.check-right').innerText(); await p.getByText('pluck string 6').waitFor(); return `"${a}" then "${done}", then listens again`;
  }),
  'chords: strum check': () => browser(wav('strums', 14, [[2.5, strum('Em', 2.4)], [5.5, strum('Em', 2.2), 1], [8, strum('Am', 2.2), 1], [10.5, strum('Em', 3), 1]]), async (p) => {
    await p.goto(`${url}/#/chords/4/minor`); await mic(p); await p.getByText('Check my playing').click();
    await p.evaluate(() => { window.said = []; new MutationObserver(() => { const t = document.querySelector('.check-right, .check-say')?.textContent; if (t && t !== window.said.at(-1)) window.said.push(t); }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); });
    await p.locator('.check.is-right').waitFor(); await shot(p, 'check-right'); await p.locator('.check .bad').waitFor(); await shot(p, 'check-wrong'); await p.locator('.check.is-right').waitFor(); await p.waitForTimeout(2200);
    return (await p.evaluate(() => window.said)).join(' > ');
  }),
  'changes: Em and C every 1.5 s': () => browser(wav('changes', 12, Array.from({ length: 8 }, (_, i) => [i * 1.5, strum(i % 2 ? 'C' : 'Em', 1.5), 1])), async (p) => {
    await p.goto(`${url}/#/chords/changes`); await mic(p); await p.locator('.options select').first().selectOption('30'); await p.getByText('Start 30 seconds').click();
    await p.waitForTimeout(3000 + 12000); const n = await p.locator('.score-num').innerText(); await shot(p, 'changes'); return `${n} changes in 12 s (want about 8)`;
  }),
  'songs: Nutshell waits for each chord': () => browser(wav('song', 14, ['Em7', 'G', 'D', 'Cadd9', 'Em7', 'G', 'D'].map((c, i) => [1.5 + i * 1.7, strum(c, 1.7), 1])), async (p) => {
    await p.goto(`${url}/#/songs`); await p.getByText('Nutshell').click(); await p.getByRole('radio', { name: 'Wait for me' }).check(); await mic(p); await p.locator('.transport .btn.primary').click();
    await p.waitForTimeout(12600); const i = await p.evaluate(() => [...document.querySelectorAll('.grid li')].findIndex((x) => x.classList.contains('now'))); await shot(p, 'song-wait'); return `reached chord ${i + 1} (want 8)`;
  }),
  'songs: Horse waits for each chord': () => browser(wav('horse', 14, ['Em', 'D6/9', 'Em', 'D6/9', 'Em', 'D6/9', 'Em'].map((c, i) => [1.5 + i * 1.7, strum(c, 1.7), 1])), async (p) => {
    await p.goto(`${url}/#/songs`); await p.getByText('A Horse with No Name').click(); await p.getByRole('radio', { name: 'Wait for me' }).check(); await mic(p); await p.locator('.transport .btn.primary').click();
    await p.waitForTimeout(12600); return `reached chord ${(await p.evaluate(() => [...document.querySelectorAll('.grid li')].findIndex((x) => x.classList.contains('now')))) + 1} (want 8)`;
  }),
  'strings: nothing lights up under the hand': () => browser(null, async (p) => {
    const bad = [];
    for (const page of ['listen', 'tuner']) { await p.goto(`${url}/#/${page}`); await p.waitForTimeout(400);
      const box = await p.locator('.board canvas').boundingBox(), clip = { x: 20, y: box.y, width: 200, height: box.height };
      const glow = () => p.evaluate(() => { const c = document.querySelector('.board canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && Math.abs(d[i + 1] - 243) < 5 && Math.abs(d[i + 2] - 210) < 8 && d[i + 3] > 200) n++; return n; });
      const still = await p.screenshot({ clip }), before = await glow();
      await p.mouse.move(600, box.y + box.height * 0.6); await p.waitForTimeout(80); if (!still.equals(await p.screenshot({ clip }))) bad.push(`${page}: hovering changes the strings`);
      const pick = p.getByRole('button', { name: 'Pick', exact: true }); if (await pick.count()) await pick.click();
      await p.mouse.move(500, box.y + 4); await p.mouse.move(520, box.y + box.height - 4, { steps: 10 }); await p.waitForTimeout(40); await shot(p, `no-glow-${page}`);
      if ((await p.locator('.board').getAttribute('class')).match(/is-live|in-tune/)) bad.push(`${page}: the ring lights up`); if ((await glow()) > before + 20) bad.push(`${page}: strings light up`); if (await pick.count()) await pick.click(); }
    return bad.join('; ') || 'nothing lights up';
  }),
  'tones: an old saved tone gets its volume matched': () => browser(null, async (p) => {
    const old = { id: 'own-1', name: 'My old one', group: 'My tones', about: 'x', pickup: 'single', squeeze: 0.6, drive: 'overdrive', gain: 0.6, bass: 0, mid: 2, treble: 3, cab: 'open', mod: 'wah', rate: 0.9, depth: 0.8, echo: 0.12, echoTime: 0.36, repeats: 0.3, space: 'spring', reverb: 0.14, level: 0.038, own: true };
    await p.addInitScript((t) => { localStorage['rosette.tones'] ??= JSON.stringify([t]); }, old); await p.goto(`${url}/#/tones/own-1`); await p.waitForFunction(() => JSON.parse(localStorage['rosette.tones'])[0].amp === 2);
    return `${await p.locator('.amp h2').innerText()}: level 0.038 is now ${(await p.evaluate(() => JSON.parse(localStorage['rosette.tones'])[0].level)).toFixed(3)}`;
  }),
  'songs: pasted tab, stepped through by playing': () => browser(wav('solo', 14, [64, 67, 69, 67, 64, 62, 59, 57].map((m, i) => [2.6 + i * 1.1, note(m, 1.4), 1])), async (p) => {
    await p.goto(`${url}/#/songs`); await p.getByText('Nutshell').first().click(); await p.getByRole('button', { name: 'Solo 1' }).click(); await p.getByText('Add the tab for Solo 1').click();
    await p.locator('#tab-text').fill('e|--3--|'); await p.getByText('Save the tab').click(); const bad = await p.locator('.add-riff .bad').innerText();
    await p.locator('#tab-text').fill('e|--0-3h5-3-0--------|\nB|------------3-0----|\nG|----------------2--|\nD|-------------------|\nA|-------------------|\nE|-------------------|'); await p.getByText('Save the tab').click();
    const notes = await p.locator('.tab rect').count(); await mic(p); await p.locator('.transport .btn.primary').click();
    await p.waitForTimeout(6000); const a = await p.locator('.feedback').innerText(); await shot(p, 'song-solo'); await p.waitForTimeout(6000); return `"${bad}" then ${notes} notes (want 8), midway "${a}", end button "${await p.locator('.transport .btn.primary').innerText()}" (want Start)`;
  }),
  'strum: demo and play along': () => browser(wav('strum', 12, Array.from({ length: 14 }, (_, i) => [i * 60 / 70, strum('G', 0.8), 1])), async (p) => {
    await p.goto(`${url}/#/strum`); await p.getByText('Four downs').click(); await p.locator('.trainer .btn.primary').click(); await p.waitForTimeout(1500); await shot(p, 'strum-demo');
    await p.getByRole('radio', { name: 'I play' }).check(); // Timed inside the page: the recording starts with the mic, and the first click comes 120 ms after Start.
    await p.evaluate((beat) => new Promise((ok) => {
      const go = () => setTimeout(() => { document.querySelector('.trainer .btn.primary').click(); ok(); }, 2 * beat - 170);
      new MutationObserver((_, o) => { if (document.querySelector('.mic.is-on')) { o.disconnect(); go(); } }).observe(document.body, { subtree: true, attributes: true, childList: true });
      document.querySelector('.bar .mic').click();
    }), 60000 / 70);
    await p.waitForTimeout(14500); await shot(p, 'strum-play'); return (await p.locator('.feedback').innerText()).replace(/\n+/g, ' ');
  }),
  'songs: click practice moves': () => browser(null, async (p) => {
    await p.goto(`${url}/#/songs`); await p.getByText('Nutshell').first().click(); await p.getByRole('radio', { name: 'Practise with a click' }).check(); await p.locator('.transport .btn.primary').click(); await p.waitForTimeout(9500); await shot(p, 'song-play');
    return `chord ${await p.evaluate(() => [...document.querySelectorAll('.grid li')].findIndex((x) => x.classList.contains('now')) + 1)} (want 2 or 3)`;
  }),
  'songs: real recording': () => browser(null, async (p) => {
    const now = () => p.evaluate(() => [...document.querySelectorAll('.grid li')].findIndex((x) => x.classList.contains('now')) + 1), part = () => p.locator('.sections [aria-pressed=true]').innerText();
    await p.goto(`${url}/#/songs`); await p.getByText('Nutshell').first().click(); await shot(p, 'song-real-off'); await p.getByText('Play the real recording').click();
    await p.locator('.tap').waitFor(); await p.waitForFunction(() => document.querySelector('.video-box iframe')); await p.waitForTimeout(2500); const before = await now();
    await p.locator('.tap').click(); const path1 = []; for (let i = 0; i < 4; i++) { await p.waitForTimeout(1950); path1.push(await now()); } await shot(p, 'song-real');
    // The strumming must land on the first step of the pattern exactly when a chord changes, and move at the speed of the song.
    const beat = await p.evaluate(() => new Promise((ok) => { const log = [], steps = () => [...document.querySelectorAll('.follow .steps li')].findIndex((x) => x.classList.contains('now')), chord = () => [...document.querySelectorAll('.grid li')].findIndex((x) => x.classList.contains('now')); let s = steps(), c = chord(); const t0 = performance.now(); const go = () => { const a = steps(), b = chord(), t = performance.now() - t0; if (a !== s) log.push([t, s, a]); if (b !== c) log.push([t, 'chord', a]); s = a; c = b; if (t < 7500) requestAnimationFrame(go); else ok(log); }; go(); }));
    const moves = beat.filter((x) => x[1] !== 'chord'), gaps = moves.slice(1).map((x, i) => x[0] - moves[i][0]), skipped = moves.filter((x) => x[2] !== (x[1] + 1) % 8).length, strums = `${moves.length} strums, ${Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)} ms apart (want 462), out of order ${skipped}, chords change on step ${beat.filter((x) => x[1] === 'chord').map((x) => x[2] + 1).join(' ')} (want 1 or 5)`;
    await p.keyboard.press('t'); const saved = await p.evaluate(() => JSON.parse(localStorage['rosette.sync']).nutshell.anchors.length);
    await p.getByRole('button', { name: 'Verse 1' }).first().click(); await p.waitForTimeout(2500); const verse = await part();
    await p.setViewportSize({ width: 375, height: 780 }); await p.waitForTimeout(300); await p.screenshot({ path: path.join(out, 'song-real-phone.png'), fullPage: true });
    await p.getByText('Use another video').click(); await p.getByLabel('YouTube link').fill('hello'); await p.getByText('Use it').click(); const bad = await p.locator('.recording .bad').innerText();
    return `before tap chord ${before}, then ${path1.join(' ')} (a chord lasts 1.85 s) | ${strums} | ${saved} taps saved | jumped to ${verse} | "${bad}"`;
  }),
  'songs: strumming follows every recording, slower, paused and restarted': () => browser(null, async (p) => {
    const said = [], step = () => p.evaluate(() => [...document.querySelectorAll('.follow .steps li')].findIndex((x) => x.classList.contains('now')));
    const pace = (ms) => p.evaluate((ms) => new Promise((ok) => { const at = []; let s = -2; const t0 = performance.now(), go = () => { const n = [...document.querySelectorAll('.follow .steps li')].findIndex((x) => x.classList.contains('now')); if (n !== s) at.push(performance.now()); s = n; if (performance.now() - t0 < ms) requestAnimationFrame(go); else ok(Math.round((at.at(-1) - at[1]) / (at.length - 2))); }; go(); }), ms);
    await p.goto(`${url}/#/songs`);
    for (const s of SONGS) {
      await p.locator('.song-list button', { hasText: s.title }).click(); await p.getByText('Play the real recording').click(); await p.locator('.tap').waitFor(); await p.waitForTimeout(2500);
      const before = await step(); await p.keyboard.press('t'); await p.waitForTimeout(300); const got = await pace(4000);
      await p.getByRole('radio', { name: '50%' }).check(); await p.waitForTimeout(1500); const slow = await pace(4000);
      const video = p.frames().find((f) => f.url().includes('youtube')); await video.evaluate(() => document.querySelector('video').pause()); await p.waitForTimeout(500); const held = await step(); await p.waitForTimeout(1500); const paused = await step() === held && held >= 0; await video.evaluate(() => document.querySelector('video').play()); await p.waitForTimeout(900);
      await shot(p, `follow-${s.id}`); await p.getByText('Start the timing over').click(); await p.waitForTimeout(200); const per = { chuck: 2, picked: 2, accents: 2, sway: 3 }[s.pattern], want = 60000 / s.bpm / per;
      said.push(`${s.title}: ${before === -1 ? 'still before T' : 'MOVED BEFORE T'}, ${got} ms (want ${Math.round(want)}), half speed ${slow} ms (want ${Math.round(want * 2)}), ${paused ? 'waits when paused' : 'MOVES WHILE PAUSED'}, ${await step() === -1 ? 'stops when restarted' : 'STILL MOVING'}`);
    }
    return said.join(' | ');
  }),
  'songs: no internet': () => browser(null, async (p) => {
    await p.route('**/*youtube*/**', (r) => r.abort()); await p.goto(`${url}/#/songs`); await p.getByText('Play the real recording').click(); return p.locator('.recording .bad').innerText();
  }),
  'extras: note finder hears the right notes': () => browser(wav('sweep', 16, [40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69].map((m, i) => [0.3 + i * 0.85, note(m, 1), 1])), async (p) => {
    await p.goto(`${url}/#/extras`); await mic(p); await p.getByText('Start 10 notes').click(); await p.waitForTimeout(17500); await shot(p, 'finder');
    return `${await p.locator('.finder-now p').nth(2).innerText()} | log: ${await p.locator('.log > p').innerText()}`;
  }),
  'songs: add, reject a mistake, save, reload, play': () => browser(null, async (p) => {
    await p.goto(`${url}/#/songs`); await p.getByText('Add a song').click(); await p.getByLabel('Title').fill('My tune'); await p.locator('textarea').fill('Verse: G Hx'); await p.getByText('Save song').click();
    const err = await p.locator('.bad').innerText(); await p.locator('textarea').fill('Verse x2: G*2 D*2 Em C'); await p.getByText('Save song').click(); await p.reload();
    const title = await p.locator('.song-head h2').innerText(); await p.getByRole('radio', { name: 'Practise with a click' }).check(); await p.locator('.transport .btn.primary').click(); await p.waitForTimeout(5500); return `"${err}" then ${title}, chords ${await p.locator('.grid li').count()}, moved to ${await p.evaluate(() => [...document.querySelectorAll('.grid li')].findIndex((x) => x.classList.contains('now')) + 1)}`;
  }),
  'tones: record, swap tones, reload, download': () => browser(wav('tone-rec', 8, [45, 48, 52, 57, 60, 64].map((m, i) => [0.3 + i * 1.2, note(m, 1.3), 1])), async (p) => {
    await p.goto(`${url}/#/tones/scar`); await p.getByRole('button', { name: 'Record', exact: true }).click(); await p.getByText('Stop recording').waitFor(); await p.waitForTimeout(4000); await shot(p, 'tones-rec'); await p.getByText('Stop recording').click();
    await p.getByRole('button', { name: 'Stop', exact: true }).waitFor(); for (const t of ['Heavy', 'Eighties chorus', 'Dreamy', 'Scar Tissue']) { await p.getByRole('button', { name: t, exact: true }).click(); await p.waitForTimeout(350); }
    await p.locator('.amp input[type=range]').first().fill('0.9'); await p.getByRole('radio', { name: 'Original' }).check(); await p.getByRole('radio', { name: 'With tone' }).check(); await shot(p, 'tones-play');
    const a = +(await p.locator('.wave').getAttribute('aria-valuenow')); await p.waitForTimeout(700); const moved = +(await p.locator('.wave').getAttribute('aria-valuenow')) !== a;
    await p.getByText('Save as my tone').click(); await p.reload(); const kept = await p.locator('.deck-name').innerText(), mine = await p.locator('.tone-list button').first().innerText();
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download' }).click()]); const f = path.join(out, 'toned.wav'); await d.saveAs(f);
    const b = fs.readFileSync(f); let peak = 0; for (let i = 44; i < b.length; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i))); return `moving ${moved}, after reload "${kept}" and tone "${mine}", file "${d.suggestedFilename()}" ${((b.length - 44) / 192000).toFixed(1)} s, peak ${(peak / 32767).toFixed(2)}`;
  }),
  'tones: open a file, a broken file, and live': () => browser(wav('tone-file', 5, [[0.5, strum('F', 3)]]), async (p) => {
    const junk = path.join(out, 'junk.mp3'); fs.writeFileSync(junk, 'not music');
    await p.goto(`${url}/#/tones`); await p.locator('input[type=file]').setInputFiles(junk); const err = await p.locator('.bad').innerText();
    await p.locator('input[type=file]').setInputFiles(path.join(out, 'tone-file.wav')); const nm = await p.locator('.deck-name').innerText();
    await p.getByRole('button', { name: 'Play', exact: true }).click(); await p.waitForTimeout(800); await p.getByText('Play live').first().waitFor(); await p.getByRole('button', { name: 'Play live' }).click(); await p.getByText('Stop live').waitFor(); await p.getByRole('button', { name: 'Grunge' }).click(); await p.waitForTimeout(1200); await shot(p, 'tones-live');
    const lv = await p.locator('.deck-title').innerText(); await p.getByText('Stop live').click(); await p.goto(`${url}/#/listen`); await p.waitForTimeout(2500); return `"${err}" | ${nm} | ${lv} | still listening after: ${await p.locator('.mic.is-on').count() === 1}`;
  }),
  'strings: pull, let go, keyboard, tuner': () => browser(null, async (p) => {
    // Keep every sound the page starts, so its pitch can be measured.
    await p.addInitScript(() => { window.sounds = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.sounds.push(this.buffer); return s.apply(this, a); }; });
    await p.goto(`${url}/#/listen`); const names = [];
    const pull = async (i, dy, x = 0.25) => { const b = await p.locator('.grabs button').nth(i).boundingBox(); const X = b.x + b.width * x, Y = b.y + b.height / 2; await p.mouse.move(X, Y); await p.mouse.down(); await p.mouse.move(X, Y + dy, { steps: 6 }); return () => p.mouse.up(); };
    for (let i = 0; i < 6; i++) { const up = await pull(i, i % 2 ? -50 : 50); if (i === 2) { await p.waitForTimeout(250); await shot(p, 'string-held'); } await up(); if (i === 2) { for (const k of [1, 2, 3]) { await p.waitForTimeout(40); await shot(p, `string-go${k}`); } } names.push((await p.locator('.readout .where').innerText()).replace(/\n/g, ' ')); await p.waitForTimeout(120); }
    const heard = () => p.evaluate(async () => { const { createPitchFinder } = await import('/src/lib/pitch.ts'), find = createPitchFinder(); return window.sounds.map((b) => Math.round(69 + 12 * Math.log2(find(b.getChannelData(0).slice(12000, 16096), b.sampleRate, 0.001) / 440))).join(' '); });
    const listed = (await p.locator('.history li').allTextContents()).join(' '), pitch = await heard();
    await p.waitForTimeout(2900); const back = await p.getByRole('button', { name: 'Turn on the mic' }).isVisible();
    await p.locator('.grabs button').first().focus(); await p.keyboard.press('Enter'); const key = await p.locator('.history li').count();
    await p.goto(`${url}/#/tuner`); await p.locator('.tuner-tools select').selectOption('drop-d'); await (await pull(0, 30))(); const last = (await heard()).split(' ').pop();
    return `${listed} | pitches ${pitch} (want 40 45 50 55 59 64) | ${names.join('; ')} | mic button back ${back} | keyboard ${key === 7} | drop D low string ${last} (want 38)`;
  }),
  'musical: plays a tune, new one each load': () => browser(null, async (p) => {
    await p.addInitScript(() => { window.sounds = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.sounds.push(this.buffer); return s.apply(this, a); }; });
    await p.goto(`${url}/#/listen`); await shot(p, 'musical-off'); await p.getByRole('button', { name: 'Musical' }).click();
    const title = () => p.locator('.now-riff select').inputValue(), first = await title();
    for (let k = 0; k < 14; k++) { const b = await p.locator('.grabs button').nth((k * 5) % 6).boundingBox(); await p.mouse.move(b.x + 200, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + 200, b.y + b.height / 2 + 35, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(90); }
    await shot(p, 'musical-on');
    const got = await p.evaluate(async (t) => { const { createPitchFinder } = await import('/src/lib/pitch.ts'), { RIFFS, SONG_TUNES } = await import('/src/lib/riffs.ts'), find = createPitchFinder(); const want = [...RIFFS, ...SONG_TUNES].find((r) => r.title === t).notes, n = window.sounds.map((b) => Math.round(69 + 12 * Math.log2(find(b.getChannelData(0).slice(12000, 16096), b.sampleRate, 0.001) / 440))); return n.filter((x, i) => x === want[i % want.length]).length + ' of ' + n.length; }, first);
    const seen = [first]; for (let i = 0; i < 6; i++) { await p.reload(); seen.push(await title()); }
    await p.getByRole('button', { name: 'Another' }).click(); const other = await title();
    await p.setViewportSize({ width: 375, height: 780 }); await p.waitForTimeout(200); await shot(p, 'musical-phone');
    await p.getByRole('button', { name: 'Musical' }).click(); await p.locator('.grabs button').nth(1).focus(); await p.keyboard.press('Enter'); const off = await p.locator('.history li').last().innerText();
    return `${first}: ${got} notes right | loads: ${seen.join(', ')} | repeats in a row ${seen.some((s, i) => i && s === seen[i - 1])} | another: ${other !== seen.at(-1)} | off again, string 5: ${off.replace(/\s/g, '')} (want A2)`;
  }),
  'pick: strums by sliding, songs change chord, own riff': () => browser(null, async (p) => {
    await p.addInitScript(() => { window.sounds = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.sounds.push(this.buffer); return s.apply(this, a); }; });
    await p.goto(`${url}/#/listen`); const box = await p.locator('.board canvas').boundingBox(), x = 330, top = box.y + 6, end = box.y + box.height - 6;
    const count = () => p.evaluate(() => window.sounds.length);
    const slide = async (down, steps = 12) => { await p.mouse.move(x, down ? top : end); await p.mouse.move(x + 25, down ? end : top, { steps }); };
    await slide(true); const off = await count();
    await p.getByRole('button', { name: 'Pick', exact: true }).click(); await p.mouse.move(x, top); await p.waitForTimeout(500); await p.evaluate(() => { window.sounds = []; });
    await slide(true); const open = await count(); await slide(false, 1); const jump = await count();
    const pitch = async () => p.evaluate(async () => { const { createPitchFinder } = await import('/src/lib/pitch.ts'), find = createPitchFinder(); const r = window.sounds.map((b) => Math.round(69 + 12 * Math.log2(find(b.getChannelData(0).slice(12000, 16096), b.sampleRate, 0.001) / 440))).join(' '); window.sounds = []; return r; });
    const openPitch = await pitch();
    await p.getByRole('button', { name: 'Musical' }).click(); await p.locator('.now-riff select').selectOption('Zombie'); await p.mouse.move(x, top); await p.waitForTimeout(500); await p.evaluate(() => { window.sounds = []; });
    const chords = [], strums = [];
    for (let i = 0; i < 9; i++) { await slide(i % 2 === 0, 8); chords.push(await p.locator('.now-chords [aria-current]').innerText()); if (i % 4 === 0) strums.push(await pitch()); else await pitch(); if (i === 5) await shot(p, 'pick-song'); await p.waitForTimeout(120); }
    // How long the site itself needs for a whole strum in one mouse jump: the first ever on a chord, and later ones.
    await p.locator('.now-riff select').selectOption('Radioactive'); await p.waitForTimeout(700);
    const cost = await p.evaluate(() => { const el = document.querySelector('.board'), r = document.querySelector('.board canvas').getBoundingClientRect(), go = (y) => { const t = performance.now(); el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 340, clientY: y, pointerType: 'mouse' })); return `${(performance.now() - t).toFixed(1)} ms for ${window.sounds.splice(0).length} strings`; }; go(r.top + 5); window.sounds = []; return [go(r.bottom - 5), go(r.top + 5), go(r.bottom - 5)].join(', '); });
    await p.setViewportSize({ width: 375, height: 780 }); await p.waitForTimeout(200); await shot(p, 'pick-phone'); await p.setViewportSize({ width: 1280, height: 860 });
    await p.getByRole('button', { name: 'Pick', exact: true }).click(); await p.getByText('Add a riff you know').click(); await p.getByLabel('Name').fill('My riff'); await p.getByLabel('Notes, as').fill('6:0 9:9'); await p.getByText('Save and play').click(); const bad = await p.locator('.add-riff .bad').innerText(); await shot(p, 'add-riff');
    await p.getByLabel('Notes, as').fill('6:0 6:3 5:0'); await p.getByText('Save and play').click(); await p.evaluate(() => { window.sounds = []; }); for (let i = 0; i < 3; i++) { await p.locator('.grabs button').nth(2).focus(); await p.keyboard.press('Enter'); } const mine = await pitch();
    return `pick off ${off} sounds, one slide ${open}, one jump ${jump - open} | open ${openPitch} | Zombie chords ${chords.join(' ')} | strums ${strums.join(' / ')} | one strum takes ${cost} | "${bad}" | own riff ${mine} (want 40 43 45)`;
  }),
  'extras: chord finder and quiz': () => browser(null, async (p) => {
    await p.goto(`${url}/#/extras`); const said = async () => (await p.locator('.chord-finder h3').first().innerText());
    const g = await said(); await p.getByRole('button', { name: 'E, Mi' }).click(); const e = await said(); await p.getByRole('radio', { name: 'Minor' }).check(); const em = await said(); await p.getByRole('button', { name: 'G sharp' }).click(); const gs = await said();
    await p.getByRole('button', { name: 'A, La' }).click(); await p.locator('.test', { hasText: 'Notes in a chord' }).getByText('Start').click();
    const res = []; for (const good of [true, false]) { const [n, k] = (await p.locator('.quiz').getAttribute('aria-label')).replace('Notes of ', '').split(' '); const r = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[n]; for (const up of [0, k === 'major' ? 4 : 3, good ? 7 : 8]) await p.locator('.quiz button').nth((r + up) % 12).click(); res.push(await p.locator('.test [role=status] p').innerText()); if (good) { await p.locator('.tests').screenshot({ path: path.join(out, 'quiz.png') }); await p.getByText('Next chord').click(); } }
    await p.setViewportSize({ width: 375, height: 780 }); await p.locator('.chord-finder').screenshot({ path: path.join(out, 'chord-finder-phone.png') });
    return `${g} ${e} ${em} ${gs} | ${res.join(' | ')}`;
  }),
  'pages fit on desktop and phone': () => browser(null, async (p) => {
    const bad = [];
    for (const [w, h, tag] of [[1280, 860, 'desk'], [375, 780, 'phone']]) { await p.setViewportSize({ width: w, height: h });
      for (const r of ['listen', 'tuner', 'chords', 'chords/changes', 'strum', 'songs', 'tones', 'extras']) { await p.goto(`${url}/#/${r}`); await p.waitForTimeout(350); await p.screenshot({ path: path.join(out, `${tag}-${r.replace('/', '-')}.png`), fullPage: true });
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) bad.push(`${tag} ${r} +${over}px`); } }
    return bad.length ? `OVERFLOW ${bad}` : 'no sideways scrolling';
  }),
};
const names = Object.keys(tests), only = process.argv[4];
const queue = names.filter((n) => !only || new RegExp(only).test(n));
// These tests run in real time. Run them alone: a busy computer drops audio and fails them.
await Promise.all(Array.from({ length: +(process.env.BROWSERS ?? 4) }, async () => { for (let n; (n = queue.shift());) console.log(`${n}: ${await tests[n]().catch((e) => `FAILED ${e.message.split('\n')[0]}`)}`); }));
await vite.close();
