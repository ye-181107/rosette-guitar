import { useState } from 'react';
import { engine } from '../lib/engine';
import { useSettings } from '../lib/settings';
import { COUNT, NATURALS, sharpName, toSolfege, triad, type Kind } from '../lib/triads';

const ask = (not?: string): { root: number; kind: Kind } => {
  for (;;) { const q = { root: NATURALS[Math.floor(Math.random() * 7)].up, kind: (Math.random() < 0.5 ? 'major' : 'minor') as Kind }; if (q.root + q.kind !== not) return q; }
};
/** Names a chord and lets you find its three notes. */
export function ChordQuiz() {
  const { naming } = useSettings();
  const say = (name: string) => (naming === 'solfege' ? toSolfege(name) : name);
  const [q, setQ] = useState<ReturnType<typeof ask> | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [row, setRow] = useState(0);
  if (!q) return (
    <section className="test">
      <h3>Notes in a chord</h3>
      <p>You see a chord name. Choose the three notes that make it. No guitar needed.</p>
      <button className="btn primary" onClick={() => setQ(ask())}>Start</button>
    </section>
  );
  const tones = triad(q.root, q.kind), name = `${say(tones[0].name)} ${q.kind}`, [a, b] = COUNT[q.kind];
  const done = chosen.length === 3, right = done && tones.every((t) => chosen.includes(t.pc));
  const press = (pc: number) => {
    if (done) return;
    const next = chosen.includes(pc) ? chosen.filter((x) => x !== pc) : [...chosen, pc];
    engine.playNote(48 + pc); setChosen(next);
    if (next.length === 3) setRow(tones.every((t) => next.includes(t.pc)) ? row + 1 : 0);
  };
  return (
    <section className="test is-open">
      <h3>Notes in a chord</h3>
      <p>Which three notes make <strong>{name}</strong>?</p>
      <div className="quiz" role="group" aria-label={`Notes of ${name}`}>{Array.from({ length: 12 }, (_, pc) => {
        const t = tones.find((x) => x.pc === pc);
        return <button key={pc} aria-pressed={chosen.includes(pc)} className={done ? (t ? 'yes' : chosen.includes(pc) ? 'no' : '') : ''} onClick={() => press(pc)}>{say(done && t ? t.name : sharpName(pc))}</button>;
      })}</div>
      <div role="status">{done
        ? <p className={right ? 'good' : 'bad'}>{right ? `Correct!${row > 1 ? ` ${row} in a row.` : ''}` : 'Not quite.'} {name} is {tones.map((t) => say(t.name)).join(', ')}: count {a} frets, then {b}.</p>
        : <p className="caption">{3 - chosen.length} to go. {q.kind === 'major' ? 'Major' : 'Minor'} is {a} frets, then {b}.</p>}</div>
      <div className="row-btns">{done && <button className="btn primary" onClick={() => { setQ(ask(q.root + q.kind)); setChosen([]); }}>Next chord</button>}<button className="btn quiet" onClick={() => { setQ(null); setChosen([]); }}>Stop</button></div>
    </section>
  );
}
