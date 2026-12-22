import { useSyncExternalStore } from 'react';
import type { NoteNaming } from './notes';

export interface Settings { naming: NoteNaming; a4: number; sensitivity: number; micId: string; tuningId: string; bpm: number }
const DEFAULTS: Settings = { naming: 'letters', a4: 440, sensitivity: 6, micId: '', tuningId: 'standard', bpm: 60 };

/**
 * Reads something saved earlier. It can be old or damaged, so anything of another
 * kind than the fallback, or that `ok` turns down, is replaced by the fallback.
 */
export function load<T>(key: string, fallback: T, ok: (v: T) => boolean = () => true): T {
  try {
    const v = JSON.parse(localStorage.getItem(`rosette.${key}`) ?? 'null');
    return v !== null && typeof v === typeof fallback && Array.isArray(v) === Array.isArray(fallback) && ok(v) ? v : fallback;
  } catch { return fallback; }
}
const passes = (v: unknown, ok: (v: any) => boolean) => { try { return v !== null && typeof v === 'object' && ok(v); } catch { return false; } };
/** A saved list, without the items that are damaged. */
export const loadList = <T,>(key: string, ok: (item: T) => boolean): T[] => load<T[]>(key, []).filter((x) => passes(x, ok));
/** Saved things by name, without the ones that are damaged. */
export const loadMap = <T,>(key: string, ok: (item: T) => boolean): Record<string, T> => Object.fromEntries(Object.entries(load<Record<string, T>>(key, {})).filter(([, x]) => (typeof x === 'number' ? ok(x) : passes(x, ok))));
export function save(key: string, value: unknown) {
  try { localStorage.setItem(`rosette.${key}`, JSON.stringify(value)); } catch { /* private mode: keep going without saving */ }
}

const LIMITS = { a4: [430, 450], sensitivity: [1, 10], bpm: [40, 160] } as const;
/** Keeps the saved settings that make sense and uses the normal value for the rest. */
export function cleanSettings(saved: Partial<Record<keyof Settings, unknown>>): Settings {
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v = saved[k], limit = k in LIMITS ? LIMITS[k as keyof typeof LIMITS] : null;
    if (typeof v === typeof DEFAULTS[k] && (!limit || ((v as number) >= limit[0] && (v as number) <= limit[1]))) out[k] = v;
  }
  if (out.naming !== 'solfege') out.naming = 'letters';
  return out as unknown as Settings;
}
let settings = cleanSettings(load('settings', {}));
const listeners = new Set<() => void>();
export const getSettings = () => settings;
export function setSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  save('settings', settings);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useSettings = () => useSyncExternalStore(subscribe, getSettings);
