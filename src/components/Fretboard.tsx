import { memo } from 'react';
import { mod12, octaveOf, pcName, STANDARD, type NoteNaming } from '../lib/notes';

const DOTS = [3, 5, 7, 9, 12, 15];
/** The neck, with every place the given note can be played. */
export const Fretboard = memo(function Fretboard({ midi, main, frets, naming, live }: {
  midi: number | null; main: { string: number; fret: number } | null; frets: number; naming: NoteNaming; live: boolean;
}) {
  const fw = frets > 12 ? 64 : 48, gap = frets > 12 ? 30 : 36, left = 46, top = 20;
  const w = left + frets * fw + 6, h = top * 2 + gap * 5 + 24;
  const y = (s: number) => top + (5 - s) * gap;
  const x = (f: number) => (f === 0 ? left - 24 : left + (f - 0.5) * fw);
  const spots = midi === null ? [] : STANDARD.flatMap((open, string) =>
    Array.from({ length: frets + 1 }, (_, fret) => ({ string, fret, midi: open + fret })).filter((p) => mod12(p.midi) === mod12(midi)));
  const label = midi === null ? 'Guitar neck' : `Places to play ${pcName(midi, naming)}${octaveOf(midi)}: ${spots.filter((s) => s.midi === midi).map((s) => `string ${6 - s.string} ${s.fret ? `fret ${s.fret}` : 'open'}`).join(', ')}`;
  return (
    <svg className="neck" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <rect x={left} y={top - 13} width={frets * fw} height={gap * 5 + 26} className="wood" />
      {DOTS.filter((d) => d <= frets).map((d) => d === 12
        ? <g key={d}><circle cx={x(d)} cy={y(3.5)} r="6" className="inlay" /><circle cx={x(d)} cy={y(1.5)} r="6" className="inlay" /></g>
        : <circle key={d} cx={x(d)} cy={y(2.5)} r="6" className="inlay" />)}
      {Array.from({ length: frets }, (_, i) => <rect key={i} x={left + (i + 1) * fw - 1.5} y={top - 13} width="3" height={gap * 5 + 26} className="fret" />)}
      <rect x={left - 6} y={top - 13} width="7" height={gap * 5 + 26} rx="1.5" className="nut" />
      {STANDARD.map((_, s) => <line key={s} x1="0" x2={w} y1={y(s)} y2={y(s)} className={s < 4 ? 'wire wound' : 'wire'} strokeWidth={3.2 - s * 0.4} />)}
      {DOTS.filter((d) => d <= frets).map((d) => <text key={d} x={x(d)} y={h - 5} className="fret-no">{d}</text>)}
      {spots.map((s) => {
        const same = s.midi === midi, isMain = main && s.string === main.string && s.fret === main.fret;
        return (
          <g key={`${s.string}-${s.fret}`} className={`spot ${same ? 'same' : 'other'} ${isMain ? 'main' : ''} ${live ? 'live' : ''}`}>
            <circle cx={x(s.fret)} cy={y(s.string)} r={same ? 13.5 : 9} />
            {same && <text x={x(s.fret)} y={y(s.string) + 4.5}>{pcName(s.midi, naming)}</text>}
          </g>
        );
      })}
    </svg>
  );
});
