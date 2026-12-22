// Tries to break the site: damaged saved data, bad addresses, mic trouble, leaving pages at bad moments, random clicks.
// Needs the dev server, started after the last change to the code (or the tests look at an old copy of the sound engine). Run: node e2e/break.mjs <site url> ["name filter as a regex"]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173', only = process.argv[3];
const ROUTES = ['listen', 'tuner', 'chords', 'chords/changes', 'strum', 'songs', 'tones', 'extras'];

/** Everything the site sends to the speakers also goes to a meter, and the mic can be made slow, refused or unplugged. */
const spy = () => {
  if (!location.protocol.startsWith('http')) return;
  window.mic = { delay: 0, fail: '', track: null, asked: 0 }; window.meters = [];
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...a) {
    if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) { const m = this.context.spyMeter ??= (() => { const n = this.context.createAnalyser(); n.fftSize = 8192; window.meters.push(n); return n; })(); connect.call(this, m); }
    return connect.call(this, to, ...a);
  };
  window.loudness = () => Math.max(0, ...window.meters.map((m) => { const d = new Float32Array(8192); m.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length); }));
  const md = navigator.mediaDevices, real = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => {
    window.mic.asked++;
    if (window.mic.delay) await new Promise((ok) => setTimeout(ok, window.mic.delay));
    if (window.mic.fail) throw new DOMException('test', window.mic.fail);
    const s = await real(c); window.mic.track = s.getAudioTracks()[0]; return s;
  };
};
async function site(fn, { storage = {}, view = { width: 1280, height: 860 }, motion } = {}) {
  const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--js-flags=--expose-gc'] });
  try {
    const ctx = await b.newContext({ viewport: view, reducedMotion: motion ?? 'no-preference' });
    await ctx.route(/youtube|ytimg|googlevideo/, (r) => r.abort());
    await ctx.addInitScript(spy);
    await ctx.addInitScript((s) => { if (location.protocol.startsWith('http') && !sessionStorage.seeded) { sessionStorage.seeded = 1; for (const [k, v] of Object.entries(s)) localStorage.setItem(`rosette.${k}`, v); } }, storage);
    return await fn(await watched(ctx), ctx);
  } finally { await b.close(); }
}
async function watched(ctx) {
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message)); p.on('dialog', (d) => d.accept());
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) p.errors.push(m.text().split('\n')[0]); });
  return p;
}
/** A new page load, with no recording left over from the test before. */
const clean = async (p, r) => { await p.evaluate(() => new Promise((ok) => { const d = indexedDB.deleteDatabase('rosette'); d.onsuccess = d.onerror = d.onblocked = ok; })).catch(() => {}); await p.goto('about:blank'); await p.goto(`${url}/#/${r}`); };
const go = (p, r) => p.evaluate((r) => { location.hash = `#/${r}`; }, r);
const wait = (p, ms) => p.waitForTimeout(ms);
const alive = (p) => p.evaluate(() => !!document.querySelector('main h1') && document.querySelector('main').innerText.trim().length > 40);
const engineState = (p) => p.evaluate(async () => { const { engine } = await import('/src/lib/engine.ts'); return { mic: engine.getState().mic, deafFor: Math.round(engine.mutedUntil - performance.now()) }; });
const button = (p, name) => p.getByRole('button', { name, exact: true });
const report = (bad, good) => (bad.length ? `BROKEN (${bad.length}) ${[...new Set(bad)].slice(0, 12).join(' | ')}` : good);
/** After leaving a page: silence, and a mic that listens again. */
async function quietAfter(p, what, bad, ms = 1300) {
  await wait(p, ms); const loud = await p.evaluate(async () => { let top = 0; for (let i = 0; i < 12; i++) { top = Math.max(top, window.loudness()); await new Promise((ok) => setTimeout(ok, 100)); } return top; }), { deafFor } = await engineState(p);
  if (loud > 0.0005) bad.push(`${what}: still sounds (${loud.toFixed(4)})`); if (deafFor > 0) bad.push(`${what}: mic ignored for ${deafFor} ms`);
}

const KEYS = ['settings', 'song', 'songs', 'chord', 'pair', 'results', 'tabs', 'sync', 'riffs', 'riff', 'musical', 'strumsPerChord', 'listenFor', 'checkWay', 'finder', 'tone', 'tones', 'liveBoost', 'practice'];
const JUNK = ['{bad', 'null', '"x"', '7', '[]', '{}', '[null]', '[{}]', '[1,2]'];
const SPECIAL = [
  ['settings', '{"a4":"x","sensitivity":null,"bpm":{},"naming":5,"tuningId":[],"micId":3}'], ['chord', '{"root":99,"quality":"minor"}'], ['chord', '{"root":1.5,"quality":"zz"}'], ['pair', '[{"root":4,"quality":"minor"}]'],
  ['songs', '[{"id":"own-1","title":"T","source":"nothing"}]'], ['songs', '[{"id":"own-1","title":5,"source":"Verse: G D","bpm":"fast"}]'], ['tabs', '{"banana":7}'], ['tabs', '{"banana":{"Intro":[{}]}}'], ['tabs', '{"banana":{"Intro":[]}}'],
  ['sync', '{"banana":{}}'], ['sync', '{"banana":{"video":"YdgoG8hTMUw","anchors":[{}]}}'], ['riffs', '[{"title":"x","notes":[]}]'], ['riffs', '[{"title":"x","by":"y","notes":["a"],"chords":["Hx"]}]'], ['tones', '[{"id":"own-1","name":"n","group":"My tones"}]'], ['practice', '{"2026-01-01":"x"}'], ['results', '[{"pair":"0:major-4:minor"}]'], ['finder', '{"easy":"x"}'],
];
/** Pages that use each kind of saved data. The rest is used everywhere. */
const USED = { song: ['songs'], songs: ['songs'], tabs: ['songs'], sync: ['songs'], chord: ['chords'], checkWay: ['chords'], pair: ['chords/changes'], results: ['chords/changes'], finder: ['extras'], practice: ['listen', 'extras'], tone: ['tones'], tones: ['tones'], liveBoost: ['tones'], riffs: ['listen'], riff: ['listen'], musical: ['listen'], strumsPerChord: ['listen'], listenFor: ['listen'] };
/** Read once, when the site loads. */
const AT_LOAD = /^(settings|riffs?|musical|strumsPerChord|practice)$/;
async function damaged(part, parts) {
  const cases = [...KEYS.flatMap((k) => JUNK.map((j) => [k, j])), ...SPECIAL].filter((_, i) => i % parts === part), bad = [];
  await site(async (p) => {
    await p.goto(url); let broken = false;
    for (const [k, v] of cases) {
      await go(p, 'strum'); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(`rosette.${k}`, v); if (/riffs|strums/.test(k)) localStorage.setItem('rosette.musical', 'true'); }, [k, v]);
      if (broken || AT_LOAD.test(k)) await p.reload(); p.errors.length = 0; broken = false;
      for (const r of USED[k] ?? ROUTES) {
        await go(p, r); await wait(p, 40);
        if (r === 'chords' && k === 'checkWay') await button(p, 'Check my playing').click();
        if (!(await alive(p)) || p.errors.length) { broken = true; bad.push(`${k}=${v} on ${r}: ${p.errors[0]?.slice(0, 70) ?? 'blank page'}`); break; }
      }
    }
  });
  return report(bad, `${cases.length} kinds of damage, every page still opens`);
}

const seeded = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
async function monkey(routes, seed, ms) {
  const bad = []; let clicks = 0;
  await site(async (p) => {
    const rand = seeded(seed); await p.goto(url); await p.locator('.bar .mic').click();
    for (const r of routes) {
      const end = Date.now() + ms; await go(p, r); await wait(p, 100); const trail = [];
      while (Date.now() < end) {
        const what = await p.evaluate(([a, b]) => {
          const all = [...document.querySelectorAll('main button, main input:not([type=file]), main select, main summary, main textarea, main .wave')].filter((e) => !e.disabled && e.getClientRects().length); const e = all[Math.floor(a * all.length)]; if (!e) return 'nothing';
          const set = (v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
          if (e.tagName === 'SELECT') set(e.options[Math.floor(b * e.options.length)].value); else if (e.type === 'range') set(String(+e.min + b * (e.max - e.min))); else if (e.type === 'text' || e.tagName === 'TEXTAREA') set(['G', '6:0 6:3 5:2', 'Verse: G D', '', 'e|--3--|', '💥'][Math.floor(b * 6)]); else e.click();
          return `${e.tagName} ${(e.getAttribute('aria-label') ?? e.textContent ?? e.type).trim().slice(0, 24)}`;
        }, [rand(), rand()]);
        trail.push(what); clicks++; await wait(p, 15 + rand() * 60);
        if (p.errors.length || !(await p.evaluate(() => !!document.querySelector('main')?.innerText))) { bad.push(`${r}: ${p.errors[0]?.slice(0, 120) ?? 'blank'} after ${trail.slice(-3).join(' > ')}`); p.errors.length = 0; await p.reload(); break; }
      }
    }
    await go(p, routes.at(-1) === 'extras' ? 'strum' : 'extras'); await quietAfter(p, 'after random clicks', bad, 2500);
  });
  return report(bad, `${clicks} random actions, no errors`);
}

const tests = {
  'damaged data 1': () => damaged(0, 4), 'damaged data 2': () => damaged(1, 4), 'damaged data 3': () => damaged(2, 4), 'damaged data 4': () => damaged(3, 4),
  'damaged recording': () => site(async (p) => {
    const bad = []; await p.goto(url);
    for (const junk of ['x', 5, { name: 'a' }, { name: 'a', sampleRate: 48000, samples: [1, 2] }, { name: 'a', sampleRate: 0, samples: 'f32' }, { name: 'a', sampleRate: 48000, samples: 'empty' }]) {
      await p.evaluate((j) => new Promise((ok) => { if (j.samples === 'f32') j.samples = new Float32Array(9); if (j.samples === 'empty') j.samples = new Float32Array(0); const r = indexedDB.open('rosette', 1); r.onupgradeneeded = () => r.result.createObjectStore('takes'); r.onsuccess = () => { const t = r.result.transaction('takes', 'readwrite'); t.objectStore('takes').put(j, 'last'); t.oncomplete = () => { r.result.close(); ok(); }; }; }), junk);
      await p.goto('about:blank'); await p.goto(`${url}/#/tones`); await wait(p, 250); if (!(await alive(p)) || p.errors.length) bad.push(`${JSON.stringify(junk)}: ${p.errors[0]?.slice(0, 80)}`); p.errors.length = 0;
    }
    return report(bad, 'a damaged recording is ignored');
  }),
  'bad addresses': () => site(async (p) => {
    const bad = [];
    for (const r of ['chords/99/x', 'chords/1.5/minor', 'chords/-1/minor', 'chords/4/', 'chords/%/minor', 'tones/nope', 'tones/%E0%A4', 'nothing', '', '////', 'songs/x/y', 'listen/changes']) { await p.goto('about:blank'); await p.goto(`${url}/#/${r}`); await wait(p, 120); if (!(await alive(p)) || p.errors.length) bad.push(`${r}: ${p.errors[0]?.slice(0, 80) ?? 'blank'}`); p.errors.length = 0; }
    return report(bad, 'all open a normal page');
  }),
  'one page breaks': () => site(async (p) => {
    // Make drawing impossible, so Listen really does crash.
    await p.goto(`${url}/#/chords`); await p.evaluate(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (...a) { if (window.breakIt) throw new Error('broken on purpose'); return real.apply(this, a); }; window.breakIt = true; });
    await go(p, 'listen'); const said = await p.locator('main h1').innerText(); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/broken-page.png` });
    await go(p, 'chords'); await wait(p, 100); const menu = await button(p, 'Check my playing').isVisible(); await go(p, 'listen'); await wait(p, 100);
    await p.evaluate(() => { window.breakIt = false; }); await button(p, 'Open it again').click(); await wait(p, 100); const back = await p.locator('.board').isVisible();
    return report([!/stopped working/.test(said) && said, !menu && 'the other pages are gone too', !back && 'does not open again'].filter(Boolean), 'says so, the menu still works, and it opens again');
  }),
  'address changes the tone while on Tones': () => site(async (p) => {
    await p.goto(`${url}/#/tones/metal`); const a = await p.locator('#amp-name').innerText(); await go(p, 'tones/jazz'); await wait(p, 200); const b = await p.locator('#amp-name').innerText();
    await button(p, 'Grunge').click(); await go(p, 'tones/nope'); await wait(p, 200); const c = await p.locator('#amp-name').innerText();
    return report([a !== 'Heavy' && a, b !== 'Warm jazz' && `asked for jazz, shows ${b}`, c !== 'Grunge' && `unknown tone moved to ${c}`].filter(Boolean), 'follows the address');
  }),
  'mic refused or missing: every page says so': () => site(async (p) => {
    const bad = []; await p.goto(url);
    for (const [name, want] of [['NotAllowedError', /blocked/], ['NotFoundError', /No microphone/], ['NotReadableError', /Another app/]]) for (const r of ROUTES) {
      await go(p, r); await p.locator('main h1').waitFor(); await p.evaluate(async (n) => { window.mic.fail = n; const { engine } = await import('/src/lib/engine.ts'); engine.stop(); }, name);
      if (r === 'songs') await p.getByRole('radio', { name: 'Wait for me' }).check(); if (r === 'strum') await p.getByRole('radio', { name: 'I play' }).check();
      const own = r === 'tones' ? button(p, 'Record') : p.locator('main').getByRole('button', { name: /Turn on the mic/ }).first();
      await (r === 'chords' ? p.locator('.bar .mic') : own).click(); await wait(p, 200);
      const shown = p.locator('[role=alert]').filter({ hasText: want }).first(); if (!(await shown.isVisible().catch(() => false))) bad.push(`${r}: ${name} not explained`);
      else if (!(await shown.evaluate((e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }))) bad.push(`${r}: message is off screen`);
      if (p.errors.length) bad.push(p.errors[0]); p.errors.length = 0;
    }
    return report(bad, 'explained on all 8 pages');
  }),
  'saved mic is gone': () => site(async (p) => {
    await p.goto(`${url}/#/listen`); await p.locator('.bar .mic').click(); await p.locator('.mic.is-on').waitFor().catch(() => {}); const s = await engineState(p);
    return report([s.mic !== 'on' && `mic is ${s.mic}, and the list of mics is ${await p.locator('#settings select').isDisabled() ? 'locked' : 'open'}`].filter(Boolean), 'uses the default mic instead');
  }, { storage: { settings: '{"micId":"a-mic-that-was-sold"}' } }),
  'mic unplugged or changed while in use': () => site(async (p) => {
    const bad = [], pull = () => p.evaluate(() => { window.mic.track.stop(); window.mic.track.dispatchEvent(new Event('ended')); }), swap = () => p.evaluate(async () => { const { engine } = await import('/src/lib/engine.ts'); await engine.start(); });
    const begin = { Record: ['Record', 'Stop recording'], Live: ['Play live', 'Stop live'] };
    for (const [how, act] of [['unplugged', pull], ['changed', swap]]) for (const [n, [press, stop]] of Object.entries(begin)) {
      await clean(p, 'tones'); await button(p, press).click(); await button(p, stop).waitFor(); await wait(p, 700); await act(); await wait(p, 900);
      if (await button(p, stop).isVisible()) { const before = await p.locator('.rec-time').innerText().catch(() => ''); await wait(p, 1300); const on = how === 'changed' && (n === 'Live' ? (await p.evaluate(() => window.loudness())) > 0.0001 : (await p.locator('.rec-time').innerText()) !== before); if (!on) bad.push(`${n}, mic ${how}: page still says it is on, but nothing comes in`); }
      if (p.errors.length) bad.push(p.errors[0]); p.errors.length = 0;
    }
    for (const r of ['listen', 'tuner', 'chords/changes', 'strum', 'songs', 'extras']) { await go(p, r); await p.evaluate(async () => { const { engine } = await import('/src/lib/engine.ts'); engine.stop(); }); await wait(p, 80); await p.locator('.bar .mic').click(); await p.locator('.mic.is-on').waitFor(); await wait(p, 150); await pull(); await wait(p, 200); if (!(await p.getByText('disconnected').first().isVisible().catch(() => false))) bad.push(`${r}: unplugging is not explained`); }
    return report(bad, 'noticed everywhere');
  }),
  'leaving Tones at bad moments': () => site(async (p) => {
    const bad = [], fresh = async (delay = 0) => { await clean(p, 'tones'); await p.evaluate((d) => { window.mic.delay = d; }, delay); };
    await fresh(500); await button(p, 'Play live').click(); await wait(p, 100); await go(p, 'listen'); await p.locator('.mic.is-on').waitFor(); await quietAfter(p, 'left while live was starting', bad, 500);
    await fresh(500); await button(p, 'Record').click(); await wait(p, 100); await go(p, 'listen'); await p.locator('.mic.is-on').waitFor(); await quietAfter(p, 'left while recording was starting', bad, 500);
    await fresh(); await button(p, 'Record').click(); await button(p, 'Stop recording').waitFor(); await wait(p, 2200); await go(p, 'listen'); await quietAfter(p, 'left while recording', bad, 600); await go(p, 'tones'); if (!(await p.locator('.deck-name').waitFor({ timeout: 2000 }).then(() => true, () => false))) bad.push('left while recording: the recording is lost');
    await fresh(); await button(p, 'Record').click(); await button(p, 'Stop recording').waitFor(); await wait(p, 1500); await p.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Stop recording').click(); location.hash = '#/listen'; }); await quietAfter(p, 'left right after Stop recording', bad);
    await fresh(); await p.getByText('Try a sample').click(); await wait(p, 400); await go(p, 'strum'); await quietAfter(p, 'left while a take played', bad, 500);
    await fresh(); await p.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Try a sample').click(); location.hash = '#/listen'; }); await quietAfter(p, 'left as a take started', bad, 500);
    await fresh(); await button(p, 'Play live').click(); await button(p, 'Stop live').waitFor(); await wait(p, 500); await go(p, 'tuner'); await quietAfter(p, 'left while live', bad, 500);
    return report([...bad, ...p.errors], 'silent, and the mic listens again');
  }),
  'leaving other pages while they play': () => site(async (p) => {
    const bad = []; await p.goto(`${url}/#/strum`); await p.locator('.bar .mic').click();
    await button(p, 'Hear it').click(); await wait(p, 700); await go(p, 'listen'); await quietAfter(p, 'strum pattern', bad, 600);
    await go(p, 'songs'); await p.getByRole('radio', { name: 'Practise with a click' }).check(); await button(p, 'Start').click(); await wait(p, 700); await go(p, 'chords'); await quietAfter(p, 'song', bad, 600);
    await button(p, 'Hear it').click(); await wait(p, 200); await go(p, 'listen'); await quietAfter(p, 'chord', bad, 400);
    await p.locator('.grabs button').first().focus(); await p.keyboard.press('Enter'); await wait(p, 100); await go(p, 'tuner'); await quietAfter(p, 'string', bad, 400);
    await go(p, 'songs'); await p.getByText('Play the real recording').click(); await go(p, 'listen'); await quietAfter(p, 'recording', bad, 300);
    for (let i = 0; i < 80; i++) { await go(p, ROUTES[(i * 5) % 8]); await wait(p, 12); } await go(p, 'listen'); await quietAfter(p, '80 fast page changes', bad, 400); if (!(await alive(p))) bad.push('blank');
    return report([...bad, ...p.errors], 'silent, and the mic listens again');
  }),
  'hundreds of plucks and strums': () => site(async (p) => {
    await p.goto(`${url}/#/listen`); await p.locator('.bar .mic').click(); await button(p, 'Pick').click(); await wait(p, 500);
    const heap = () => p.evaluate(() => { gc(); gc(); return performance.memory.usedJSHeapSize / 1e6; });
    const round = (n) => p.evaluate(async (n) => {
      const el = document.querySelector('.board'), r = document.querySelector('.board canvas').getBoundingClientRect(); let worst = 0, frames = 0, on = true; const tick = () => { frames++; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); const t0 = performance.now();
      for (let i = 0; i < n; i++) { const t = performance.now(); el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 340 + (i % 9) * 20, clientY: i % 2 ? r.top + 4 : r.bottom - 4, pointerType: 'mouse' })); worst = Math.max(worst, performance.now() - t); await new Promise((ok) => setTimeout(ok, 25)); }
      on = false; return { worst, fps: frames / ((performance.now() - t0) / 1000) };
    }, n);
    await round(100); await wait(p, 3000); const h0 = await heap(), a = await round(250); await wait(p, 3000); const h1 = await heap(), b = await round(250); await wait(p, 3000); const h2 = await heap();
    return report([h2 - h0 > 12 && `memory grows ${h0.toFixed(0)} > ${h1.toFixed(0)} > ${h2.toFixed(0)} MB`, b.fps < 40 && `${b.fps.toFixed(0)} pictures a second`, ...p.errors].filter(Boolean), `memory ${h0.toFixed(1)} > ${h1.toFixed(1)} > ${h2.toFixed(1)} MB, slowest strum ${Math.max(a.worst, b.worst).toFixed(1)} ms, ${b.fps.toFixed(0)} pictures a second`);
  }),
  'random clicks: Listen, Tuner': () => monkey(['listen', 'tuner', 'listen'], 11, 5000),
  'random clicks: Chords, changes': () => monkey(['chords', 'chords/changes'], 22, 7500),
  'random clicks: Strum, Extras': () => monkey(['strum', 'extras'], 33, 7500),
  'random clicks: Songs': () => monkey(['songs'], 44, 15000),
  'random clicks: Tones': () => monkey(['tones'], 55, 15000),
  'small screens, keyboard, less motion': () => site(async (p) => {
    const bad = [];
    for (const width of [375, 320]) for (const r of ROUTES) { await p.setViewportSize({ width, height: 640 }); await p.goto(`${url}/#/${r}`); await wait(p, 120); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) bad.push(`${width}px ${r} is ${over}px too wide`); }
    await p.setViewportSize({ width: 1280, height: 860 });
    for (const r of ROUTES) {
      await p.goto('about:blank'); await p.goto(`${url}/#/${r}`); await wait(p, 120); let reached = 0;
      for (let i = 0; i < 45; i++) { await p.keyboard.press('Tab'); const f = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const box = e.matches('.seg input') ? e.nextElementSibling : e, s = getComputedStyle(box); return { name: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 20) || e.tagName, seen: s.outlineStyle !== 'none' || s.boxShadow !== 'none' }; }); if (!f) break; reached++; if (!f.seen) bad.push(`${r}: no focus ring on "${f.name}"`); }
      if (reached < 12) bad.push(`${r}: Tab reached only ${reached} things`);
    }
    return report([...bad, ...p.errors], 'fits at 375 and 320 px, Tab works everywhere');
  }, { motion: 'reduce' }),
};
// The longest ones go first, so the whole run ends sooner.
const long = /unplugged|less motion|Songs|Tones|refused|hundreds/, queue = Object.keys(tests).filter((n) => !only || new RegExp(only).test(n)).sort((a, b) => long.test(b) - long.test(a));
await Promise.all(Array.from({ length: +(process.env.BROWSERS ?? 6) }, async () => { for (let n; (n = queue.shift());) { const t = Date.now(); const said = await tests[n]().catch((e) => `FAILED ${e.message.split('\n')[0]} ${/break.mjs:\d+:\d+/.exec(e.stack)?.[0] ?? ''}`); console.log(`${n} (${((Date.now() - t) / 1000).toFixed(0)} s): ${said}`); } }));
