import type { Take } from './rig';

/** Keeps the last take in the browser, so a reload does not lose it. */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('rosette', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('takes');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T>((ok, no) => { const r = f(db.transaction('takes', mode).objectStore('takes')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).finally(() => db.close());
  } catch { return undefined; /* private mode or full disk: the take still works until the page closes */ }
}
export const saveTake = (t: Take) => run('readwrite', (s) => s.put(t, 'last'));
const isTake = (t: Take | undefined) => typeof t?.name === 'string' && t.samples instanceof Float32Array && t.samples.length > 0 && t.sampleRate >= 8000 && t.sampleRate <= 192000;
export const loadTake = async () => { const t = await run<Take | undefined>('readonly', (s) => s.get('last')); return isTake(t) ? t : undefined; };
export const clearTake = () => run('readwrite', (s) => s.delete('last'));
