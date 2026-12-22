import { useEffect, useRef } from 'react';
import { engine } from '../lib/engine';
import type { Pattern } from '../lib/rhythm';
import { BassStroke, DownStroke, MutedStroke, PalmStroke, ShortStroke, UpStroke } from './icons';

const NAMES: Record<string, string> = { D: 'down', U: 'up', X: 'muted hit', S: 'short strum', P: 'palm-muted down', B: 'bass note' };
const GLYPH = { D: DownStroke, U: UpStroke, X: MutedStroke, S: ShortStroke, P: PalmStroke, B: BassStroke } as const;
const count = (i: number, per: number) => (per === 3 ? String(i + 1) : i % per === 0 ? String(i / per + 1) : per === 2 ? '&' : ['', 'e', '&', 'a'][i % 4]);

/** The pattern, with a pick that swings on every step to show how the arm keeps time. */
export function StrumStrip({ pattern, now, stepSeconds, offsets, clock = () => engine.context().currentTime }: {
  pattern: Pattern; now: { step: number; at: number } | null; stepSeconds: number; offsets?: (number | null)[];
  /** The time `now.at` is counted in, in seconds. */
  clock?: () => number;
}) {
  const hand = useRef<HTMLDivElement>(null);
  const latest = useRef(now);
  latest.current = now;
  const running = now !== null;
  useEffect(() => {
    if (!running || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let id = 0;
    const move = () => {
      const n = latest.current;
      if (n && hand.current) {
        const phase = Math.min(1, Math.max(0, (clock() - n.at) / stepSeconds));
        // The pick crosses the strings exactly on the step: downwards on even steps, upwards on odd ones. In sixes it follows the strokes.
        const way = (pattern.stepsPerBeat === 3 ? n.step % 3 === 2 : n.step % 2) ? -1 : 1;
        hand.current.style.transform = `translateY(${Math.sin(Math.PI * phase) * 26 * way}px) rotate(${Math.sin(Math.PI * phase) * 8 * way}deg)`;
      }
      id = requestAnimationFrame(move);
    };
    id = requestAnimationFrame(move);
    return () => { cancelAnimationFrame(id); if (hand.current) hand.current.style.transform = ''; };
  }, [running, stepSeconds]);
  const label = pattern.steps.map((s, i) => `${count(i, pattern.stepsPerBeat)} ${s.stroke ? `${s.accent ? 'accented ' : ''}${NAMES[s.stroke] ?? `string ${s.stroke}`}` : 'miss'}`).join(', ');
  return (
    <div className="strip" role="img" aria-label={`Pattern: ${label}`}>
      <div className="hand" aria-hidden>
        <i /><i /><i /><i />
        <div ref={hand}><svg viewBox="0 0 30 34"><path d="M15 32C9 28 2 15 2 8.500 2 4 8 2 15 2s13 2 13 6.500C28 15 21 28 15 32z" /></svg></div>
      </div>
      <ol className={`steps ${pattern.steps.length > 8 ? 'is-dense' : ''}`} style={{ gridTemplateColumns: `repeat(${pattern.steps.length}, 1fr)` }} aria-hidden>
        {pattern.steps.map((s, i) => {
          const G = s.stroke && s.stroke in GLYPH ? GLYPH[s.stroke as keyof typeof GLYPH] : null;
          const off = offsets?.[i];
          return (
            <li key={i} className={`${now?.step === i ? 'now' : ''} ${s.stroke ? '' : 'empty'} ${s.accent ? 'accent' : ''} ${i % pattern.stepsPerBeat === 0 ? 'beat' : ''}`}>
              <span className="glyph">{G ? <G /> : s.stroke ?? ''}</span>
              <span className="count">{count(i, pattern.stepsPerBeat)}</span>
              {offsets && <span className="off">{off != null && <b className={Math.abs(off) > 30 ? 'far' : ''} style={{ left: `${50 + Math.max(-45, Math.min(45, off * 0.6))}%` }} />}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
