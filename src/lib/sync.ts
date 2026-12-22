/**
 * Lines the chords of a song up with a recording. An anchor says "this beat of
 * the song is at this second". A band speeds up and slows down a little, so the
 * more anchors there are, the closer the chords follow.
 */
export interface Anchor { t: number; beat: number }
export const isAnchor = (a: Anchor) => Number.isFinite(a?.t) && Number.isFinite(a.beat);

const near = (speed: number, bpm: number) => Math.abs((speed * 60) / bpm - 1) < 0.12;
/** Beats per second after the last anchor: measured over a long stretch if there is one, else the song's own speed. */
function lastSpeed(a: Anchor[], bpm: number) {
  const end = a[a.length - 1], from = a.find((x) => end.beat - x.beat >= 16 && near((end.beat - x.beat) / (end.t - x.t), bpm));
  return from ? (end.beat - from.beat) / (end.t - from.t) : bpm / 60;
}
export function beatAt(t: number, a: Anchor[], bpm: number): number {
  if (t <= a[0].t) return a[0].beat - ((a[0].t - t) * bpm) / 60;
  for (let i = 0; i + 1 < a.length; i++) {
    const p = a[i], q = a[i + 1];
    if (t >= q.t) continue;
    const speed = (q.beat - p.beat) / (q.t - p.t);
    // A part of the song that is missing or repeated in the chords would bend time, so jump instead.
    return near(speed, bpm) ? p.beat + (t - p.t) * speed : Math.min(p.beat + ((t - p.t) * bpm) / 60, q.beat > p.beat ? q.beat - 0.01 : Infinity);
  }
  const end = a[a.length - 1];
  return end.beat + (t - end.t) * lastSpeed(a, bpm);
}
export function timeOf(beat: number, a: Anchor[], bpm: number): number {
  let p = a[0];
  for (const x of a) if (x.beat <= beat) p = x;
  if (beat <= p.beat) return p.t - ((p.beat - beat) * 60) / bpm;
  const q = a[a.indexOf(p) + 1];
  const speed = !q ? lastSpeed(a, bpm) : near((q.beat - p.beat) / (q.t - p.t), bpm) ? (q.beat - p.beat) / (q.t - p.t) : bpm / 60;
  return p.t + (beat - p.beat) / speed;
}
/** Adds an anchor and drops the ones it contradicts: later ones that now come too early, and the other way round. */
export function addAnchor(a: Anchor[], n: Anchor): Anchor[] {
  return [...a.filter((x) => Math.abs(x.t - n.t) > 0.5 && x.beat !== n.beat && x.t < n.t === x.beat < n.beat), n].sort((x, y) => x.t - y.t);
}
/** The YouTube id in a link, or in the bare id itself. */
export function videoId(text: string): string | null {
  const t = text.trim(), m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})(?![\w-])/.exec(t);
  return m ? m[1] : /^[\w-]{11}$/.test(t) ? t : null;
}
