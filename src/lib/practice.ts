import { loadMap, save } from './settings';

/** Playing time per day in milliseconds, counted only while the mic hears the guitar. */
let log = loadMap<number>('practice', (ms) => ms >= 0);
let unsaved = 0;
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function addPractice(ms: number) {
  const k = dayKey(new Date());
  log = { ...log, [k]: (log[k] ?? 0) + ms };
  unsaved += ms;
  if (unsaved > 3000) { save('practice', log); unsaved = 0; }
}
export function lastDays(n: number, now = new Date(), data = log) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i));
    return { date: d, minutes: (data[dayKey(d)] ?? 0) / 60000 };
  });
}
/** Days in a row with at least one minute played. Today not counting yet does not break the row. */
export function streak(now = new Date(), data = log) {
  const days = lastDays(400, now, data).reverse().map((d) => d.minutes >= 1);
  let n = 0;
  for (let i = days[0] ? 0 : 1; days[i]; i++) n++;
  return n;
}
