import { afterEach, expect, it, vi } from 'vitest';
import { isChord } from './chords';
import { cleanSettings, load, loadList, loadMap } from './settings';
import { isTab } from './tab';
import { isTone, TONES } from './tones';

const put = (text: string) => vi.stubGlobal('localStorage', { getItem: () => text, setItem: () => {} });
afterEach(() => vi.unstubAllGlobals());

it('uses the fallback for damaged saved data, and keeps good data', () => {
  for (const text of ['{bad', 'null', '7', '{}', '""x']) { put(text); expect(load('x', ['a'])).toEqual(['a']); }
  put('["b"]'); expect(load('x', ['a'])).toEqual(['b']); expect(load('x', ['a'], (v) => v.length > 1)).toEqual(['a']);
  put('false'); expect(load('x', true)).toBe(false);
  put('[null, 3, {"n":1}, {"n":"x"}]'); expect(loadList<{ n: number }>('x', (i) => i.n > 0)).toEqual([{ n: 1 }]);
  put('{"a":5,"b":"x","c":null}'); expect(loadMap<number>('x', (n) => n > 0)).toEqual({ a: 5 });
});
it('repairs settings one by one', () => {
  expect(cleanSettings({ a4: 'x', sensitivity: null, bpm: 9999, naming: 5, tuningId: 'drop-d', micId: 3 })).toEqual({ naming: 'letters', a4: 440, sensitivity: 6, micId: '', tuningId: 'drop-d', bpm: 60 });
  const mine = { naming: 'solfege', a4: 442, sensitivity: 9, micId: 'abc', tuningId: 'open-g', bpm: 90 };
  expect(cleanSettings(mine as never)).toEqual(mine);
});
it('tells real chords, tabs and tones from damaged ones', () => {
  expect(isChord({ root: 4, quality: 'minor' })).toBe(true);
  for (const c of [{ root: 1.5, quality: 'minor' }, { root: 99, quality: 'major' }, { root: 4, quality: 'x' }, null]) expect(isChord(c as never)).toBe(false);
  expect(isTab([{ string: 1, fret: 3, beats: 1 }])).toBe(true); expect(isTab([])).toBe(false); expect(isTab([{} as never])).toBe(false);
  const mine = TONES.map((t) => ({ ...t, id: 'own-1', group: 'My tones', own: true }));
  expect(mine.every(isTone)).toBe(true);
  // Tones people made with effects that are no longer in the list still open.
  for (const old of [{ mod: 'flanger' }, { mod: 'wah' }, { cab: 'radio' }, { drive: 'fuzz' }]) expect(isTone({ ...mine[0], ...old } as never), JSON.stringify(old)).toBe(true);
  expect(isTone({ ...mine[0], drive: 'laser' as never })).toBe(false); expect(isTone({ ...mine[0], gain: NaN })).toBe(false);
});
