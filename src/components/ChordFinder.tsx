import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { voicingNotes, voicings } from '../lib/chords';
import { engine } from '../lib/engine';
import { mod12, STANDARD } from '../lib/notes';
import { useSettings } from '../lib/settings';
import { COUNT, NATURALS, sharpName, toSolfege, triad, type Kind, type Tone } from '../lib/triads';
import { ChordDiagram } from './ChordDiagram';
import { Seg } from './Seg';

const steps = (frets: number) => (frets === 1 ? '½' : frets === 2 ? '1' : frets === 3 ? '1½' : '2');
const ROLE = ['root', 'middle', 'last'];

/** Shows how to work out a chord yourself: know the notes, count the frets, find them on the strings. */
export function ChordFinder() {
  const { naming } = useSettings();
  const [root, setRoot] = useState(7);
  const [kind, setKind] = useState<Kind>('major');
  const say = (name: string) => (naming === 'solfege' ? toSolfege(name) : name);
  const tones = triad(root, kind), [a, b] = COUNT[kind];
  const chord = say(tones[0].name) + (kind === 'minor' ? 'm' : '');
  const shape = voicings({ root, quality: kind })[0];
  const low = 48 + root;
  return (
    <section className="chord-finder">
      <h2>Find a chord yourself</h2>
      <p>You don’t have to memorise every chord. Learn the note names and two numbers, and you can work out any major or minor chord.</p>

      <h3>1. Know the notes</h3>
      <p>One fret is half a step, so a whole step is two frets. After E and B the next note is only half a step away, so there is no E sharp or B sharp to count.</p>
      <div className="note-line" role="group" aria-label="Choose the first note of the chord">
        {[...NATURALS, { ...NATURALS[0], up: 12 }].map((n, i, all) => (
          <div key={i}>
            <button aria-pressed={root === n.up % 12} aria-label={`${n.letter}, ${n.solfege}`} onClick={() => { setRoot(n.up % 12); engine.playNote(48 + n.up); }}><small>{n.solfege}</small>{n.letter}</button>
            {all[i + 1] && <span className={all[i + 1].up - n.up === 1 ? 'half' : ''}>{all[i + 1].up - n.up === 2 && <button aria-pressed={root === n.up + 1} aria-label={`${n.letter} sharp`} onClick={() => { setRoot(n.up + 1); engine.playNote(49 + n.up); }}>{n.letter}#</button>}<b>{steps(all[i + 1].up - n.up)}</b></span>}
          </div>
        ))}
      </div>
      <p className="caption">Press a note to build a chord on it.</p>

      <h3>2. Count the frets</h3>
      <div className="row-btns"><Seg label="Chord type" value={kind} options={[['major', 'Major: 4 then 3'], ['minor', 'Minor: 3 then 4']]} onChange={setKind} /></div>
      <ol className="fret-count" aria-label={`Counting up from ${tones[0].name}`}>
        {Array.from({ length: 8 }, (_, up) => {
          const i = [0, a, a + b].indexOf(up);
          return <li key={up} className={i < 0 ? '' : ROLE[i]}><strong>{say(i < 0 ? sharpName(root + up) : tones[i].name)}</strong><small>{up === 0 ? 'start' : up <= a ? up : up - a}</small></li>;
        })}
      </ol>
      <p><strong>{chord} = {tones.map((t) => say(t.name)).join(' + ')}.</strong> Start on {say(tones[0].name)}, count {a} frets ({steps(a)} steps) to {say(tones[1].name)}, then {b} more ({steps(b)} steps) to {say(tones[2].name)}.</p>
      <div className="row-btns">
        {tones.map((t, i) => <button key={i} className="btn" onClick={() => engine.playNote(low + [0, a, a + b][i])}><Volume2 size={18} aria-hidden />{say(t.name)}</button>)}
        <button className="btn primary" onClick={() => engine.playChord(voicingNotes(shape).map((n) => n.midi))}><Volume2 size={18} aria-hidden />Hear {chord}</button>
      </div>

      <h3>3. Find them on the strings</h3>
      <p>The open strings are {STANDARD.map((m) => say(sharpName(m))).join(' ')}. Count up each string until you land on {tones.map((t) => say(t.name)).join(' or ').replace(' or ', ', ')}. The bright dots are the ones the usual {chord} shape uses.</p>
      <div className="on-neck">
        <ToneNeck tones={tones} frets={shape.frets} say={say} />
        <div><ChordDiagram voicing={shape} label={`Usual shape for ${chord}`} /><a className="btn" href={`#/chords/${root}/${kind}`}>Practise {chord}</a></div>
      </div>
      <p className="legend"><span><i className="root" />{say(tones[0].name)}, the root</span><span><i className="middle" />{say(tones[1].name)}, makes it {kind}</span><span><i className="last" />{say(tones[2].name)}, fills it out</span></p>

      <Quiz say={say} />
    </section>
  );
}

/** The first frets of the neck with every note of the chord marked. */
function ToneNeck({ tones, frets, say }: { tones: Tone[]; frets: number[]; say: (n: string) => string }) {
  const last = Math.max(4, ...frets), fw = 78, gap = 38, left = 78, top = 22, w = left + last * fw + 6, h = top * 2 + gap * 5 + 24;
  const y = (s: number) => top + (5 - s) * gap, x = (f: number) => (f ? left + (f - 0.5) * fw : left - 28);
  return (
    <svg className="neck tones-neck" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={STANDARD.map((_, s) => `String ${6 - s}: ${frets[s] < 0 ? 'not played' : frets[s] ? `fret ${frets[s]}` : 'open'}`).join(', ')}>
      <rect x={left} y={top - 13} width={last * fw} height={gap * 5 + 26} className="wood" />
      {Array.from({ length: last }, (_, i) => <rect key={i} x={left + (i + 1) * fw - 1.5} y={top - 13} width="3" height={gap * 5 + 26} className="fret" />)}
      <rect x={left - 6} y={top - 13} width="7" height={gap * 5 + 26} rx="1.5" className="nut" />
      {STANDARD.map((m, s) => <g key={s}><text x="2" y={y(s) + 5} className="fret-no" style={{ textAnchor: 'start' }}>{say(sharpName(m))}</text><line x1="34" x2={w} y1={y(s)} y2={y(s)} className={s < 4 ? 'wire wound' : 'wire'} strokeWidth={3.2 - s * 0.4} /></g>)}
      {Array.from({ length: last }, (_, i) => <text key={i} x={x(i + 1)} y={h - 5} className="fret-no">{i + 1}</text>)}
      {STANDARD.flatMap((open, s) => Array.from({ length: last + 1 }, (_, f) => {
        const i = tones.findIndex((t) => t.pc === mod12(open + f));
        return i >= 0 && <g key={`${s}${f}`} className={`tone ${ROLE[i]} ${frets[s] === f ? 'used' : ''}`}><circle cx={x(f)} cy={y(s)} r="15" /><text x={x(f)} y={y(s) + 5}>{say(tones[i].name)}</text></g>;
      }))}
    </svg>
  );
}

const ask = (not?: string): { root: number; kind: Kind } => {
  for (;;) { const q = { root: NATURALS[Math.floor(Math.random() * 7)].up, kind: (Math.random() < 0.5 ? 'major' : 'minor') as Kind }; if (q.root + q.kind !== not) return q; }
};
/** Names a chord and lets you find its three notes. */
function Quiz({ say }: { say: (n: string) => string }) {
  const [q, setQ] = useState<ReturnType<typeof ask> | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [row, setRow] = useState(0);
  if (!q) return <><h3>4. Try it yourself</h3><p>The site names a chord and you find its three notes.</p><button className="btn primary" onClick={() => setQ(ask())}>Give me a chord</button></>;
  const tones = triad(q.root, q.kind), name = `${say(tones[0].name)} ${q.kind}`, [a, b] = COUNT[q.kind];
  const done = chosen.length === 3, right = done && tones.every((t) => chosen.includes(t.pc));
  const press = (pc: number) => {
    if (done) return;
    const next = chosen.includes(pc) ? chosen.filter((x) => x !== pc) : [...chosen, pc];
    engine.playNote(48 + pc); setChosen(next);
    if (next.length === 3) setRow(tones.every((t) => next.includes(t.pc)) ? row + 1 : 0);
  };
  return (
    <>
      <h3>4. Try it yourself</h3>
      <p>Which three notes make <strong>{name}</strong>?</p>
      <div className="quiz" role="group" aria-label={`Notes of ${name}`}>{Array.from({ length: 12 }, (_, pc) => {
        const t = tones.find((x) => x.pc === pc);
        return <button key={pc} aria-pressed={chosen.includes(pc)} className={done ? (t ? 'yes' : chosen.includes(pc) ? 'no' : '') : ''} onClick={() => press(pc)}>{say(done && t ? t.name : sharpName(pc))}</button>;
      })}</div>
      <div role="status">{done
        ? <p className={right ? 'good' : 'bad'}>{right ? `Correct!${row > 1 ? ` ${row} in a row.` : ''}` : 'Not quite.'} {name} is {tones.map((t) => say(t.name)).join(', ')}: count {a} frets, then {b}.</p>
        : <p className="caption">{3 - chosen.length} to go. {q.kind === 'major' ? 'Major' : 'Minor'} is {a} frets, then {b}.</p>}</div>
      <div className="row-btns">{done && <button className="btn primary" onClick={() => { setQ(ask(q.root + q.kind)); setChosen([]); }}>Next chord</button>}<button className="btn quiet" onClick={() => { setQ(null); setChosen([]); }}>Stop</button></div>
    </>
  );
}
