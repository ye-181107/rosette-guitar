import type { Voicing } from '../lib/chords';

export type StringMark = 'target' | 'right' | 'wrong' | undefined;
/** Chord shape as you see it with the neck upright: low string on the left. */
export function ChordDiagram({ voicing, marks, label }: { voicing: Voicing; marks?: StringMark[]; label: string }) {
  const { frets, fingers, barres } = voicing;
  const pressed = frets.filter((f) => f > 0);
  const max = Math.max(...pressed, 1), min = Math.min(...pressed, max);
  const start = max <= 4 ? 1 : min;
  const rows = Math.max(4, max - start + 1);
  const gx = 32, gy = 40, left = 34, top = 34;
  const w = left + gx * 5 + 26, h = top + gy * rows + 10;
  const x = (s: number) => left + s * gx, y = (f: number) => top + (f - start + 0.5) * gy;
  return (
    <svg className="chord" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <rect x={left - 10} y={top} width={gx * 5 + 20} height={gy * rows + 6} className="wood" />
      {Array.from({ length: rows }, (_, i) => <rect key={i} x={left - 10} y={top + (i + 1) * gy - 1.5} width={gx * 5 + 20} height="3" className="fret" />)}
      {start === 1
        ? <rect x={left - 11} y={top - 5} width={gx * 5 + 22} height="7" rx="1.5" className="nut" />
        : <text x={left - 16} y={y(start) + 5} className="start-fret">{start}</text>}
      {frets.map((f, s) => <line key={s} x1={x(s)} x2={x(s)} y1={top} y2={top + gy * rows + 6} className={`${s < 4 ? 'wire wound' : 'wire'} ${f < 0 ? 'unused' : ''} ${marks?.[s] ?? ''}`} strokeWidth={3.200 - s * 0.4} />)}
      {barres.map((b) => {
        const on = frets.flatMap((f, s) => (f === b ? [s] : []));
        return on.length > 1 && <rect key={b} x={x(on[0]) - 12} y={y(b) - 12} width={x(on[on.length - 1]) - x(on[0]) + 24} height="24" rx="12" className="barre" />;
      })}
      {frets.map((f, s) => {
        const mark = marks?.[s] ?? '';
        if (f < 0) return <path key={s} d={`M${x(s) - 5} ${top - 23}l10 10m0-10l-10 10`} className="mute" />;
        if (f === 0) return <circle key={s} cx={x(s)} cy={top - 18} r="6" className={`open ${mark}`} />;
        return (
          <g key={s} className={`finger ${mark}`}>
            <circle cx={x(s)} cy={y(f)} r="12.500" />
            {fingers[s] > 0 && <text x={x(s)} y={y(f) + 5}>{fingers[s]}</text>}
          </g>
        );
      })}
    </svg>
  );
}
