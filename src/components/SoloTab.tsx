import { useEffect, useRef } from 'react';
import type { SoloNote } from '../lib/songs';

/** Tab for a solo. The top line is the thinnest string. */
export function SoloTab({ notes, at, perBar = 4 }: { notes: SoloNote[]; at: number; perBar?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const bw = 58, gap = 20, left = 34, top = 16;
  let beat = 0;
  const placed = notes.map((n) => { const x = left + beat * bw; beat += n.beats; return { ...n, x, start: beat - n.beats }; });
  const w = left + beat * bw + 6, h = top * 2 + gap * 5 + 18;
  useEffect(() => {
    const x = placed[at]?.x, el = box.current;
    if (el && x !== undefined && (x > el.scrollLeft + el.clientWidth - 90 || x < el.scrollLeft)) el.scrollTo({ left: Math.max(0, x - 60), behavior: 'smooth' });
  }, [at]);
  return (
    <div className="tab" ref={box} tabIndex={0} role="img" aria-label={`Tab: ${notes.map((n) => `string ${n.string} ${n.fret ? `fret ${n.fret}` : 'open'}`).join(', ')}`}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
        {[1, 2, 3, 4, 5, 6].map((s) => <g key={s}><line x1="18" x2={w} y1={top + (s - 1) * gap} y2={top + (s - 1) * gap} /><text x="4" y={top + (s - 1) * gap + 4.5} className="name">{s}</text></g>)}
        {Array.from({ length: Math.floor(beat / perBar) }, (_, b) => <line key={b} className="bar" x1={left + (b + 1) * perBar * bw - 18} x2={left + (b + 1) * perBar * bw - 18} y1={top} y2={top + gap * 5} />)}
        {placed.map((n, i) => (
          <g key={i} className={i === at ? 'now' : i < at ? 'past' : ''}>
            <rect x={n.x - 11} y={top + (n.string - 1) * gap - 10} width="22" height="20" rx="6" />
            <text x={n.x} y={top + (n.string - 1) * gap + 5}>{n.fret}</text>
            <line className="length" x1={n.x - 8} x2={n.x + n.beats * bw - 20} y1={h - 8} y2={h - 8} />
          </g>
        ))}
      </svg>
    </div>
  );
}
