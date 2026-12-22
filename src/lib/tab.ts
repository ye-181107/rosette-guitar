import type { SoloNote } from './songs';

/**
 * Reads tab copied from a website: groups of six lines, the thinnest string on
 * top. Letters for bends and slides are skipped. Tab does not say how long
 * notes last, so every note counts as one beat.
 */
export function parseTab(text: string): SoloNote[] {
  const isLine = (l: string) => /^\s*[A-Ga-g]?[#b]?\s*[|:\]]?.*-.*$/.test(l) && (l.match(/-/g)?.length ?? 0) >= 3 && !/[g-zG-Z]{4,}/.test(l);
  const lines = text.replace(/\r/g, '').split('\n'), out: SoloNote[] = [];
  for (let i = 0; i + 5 < lines.length; i++) {
    const group = lines.slice(i, i + 6);
    if (!group.every(isLine)) continue;
    const found: { col: number; string: number; fret: number }[] = [];
    // Line names such as "e|" or "Eb|" can differ in length, so count from the first bar line or dash.
    group.forEach((l, k) => { const from = l.search(/[|\-]/); for (const m of l.slice(from).matchAll(/\d{1,2}/g)) if (+m[0] <= 24) found.push({ col: m.index, string: k + 1, fret: +m[0] }); });
    found.sort((a, b) => a.col - b.col || b.string - a.string);
    out.push(...found.map(({ string, fret }) => ({ string, fret, beats: 1 })));
    i += 5;
  }
  return out;
}
/** Checks a saved tab: at least one note, and only notes that exist. */
export const isTab = (notes: SoloNote[]) => Array.isArray(notes) && notes.length > 0 && notes.every((n) => Number.isInteger(n.string) && n.string >= 1 && n.string <= 6 && Number.isInteger(n.fret) && n.fret >= 0 && n.fret <= 24 && n.beats > 0 && n.beats <= 8);
/** Tab as text, or our short form: "2:3 1:0:0.5" is string, fret and, if you like, beats. */
export function readSolo(text: string): { notes: SoloNote[]; error: string | null } {
  const tab = parseTab(text);
  if (tab.length) return { notes: tab, error: null };
  if (/\|.*-|-{3,}/.test(text)) return { notes: [], error: 'Copy all six lines of the tab, from the thin e string at the top to the thick E at the bottom.' };
  const notes: SoloNote[] = [];
  for (const w of text.trim().split(/\s+/).filter(Boolean)) {
    const m = /^([1-6]):(\d{1,2})(?::(\d+(?:\.\d+)?))?$/.exec(w);
    if (!m || +m[2] > 24) return { notes: [], error: `"${w}" is not a note. Paste tab lines, or write string:fret like 2:3.` };
    notes.push({ string: +m[1], fret: +m[2], beats: Math.min(8, Math.max(0.25, Number(m[3] ?? 1))) });
  }
  return notes.length ? { notes, error: null } : { notes, error: 'Paste the tab first.' };
}
