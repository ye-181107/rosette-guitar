import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { voicingNotes, voicings } from '../lib/chords';
import { engine } from '../lib/engine';
import { mod12, STANDARD } from '../lib/notes';
import { useSettings } from '../lib/settings';
import { COUNT, NATURALS, sharpName, toSolfege, triad, type Kind, type Tone } from '../lib/triads';
import { ChordDiagram } from './ChordDiagram';
import { Seg } from './Seg';

const ROLE = ['root', 'middle', 'last'];

/** A chart of any major or minor chord: its three notes, how to count to them, and where they are on the neck. */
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
    <section className="chord-finder" aria-labelledby="charts">
      <h2 id="charts">Chord charts</h2>
      <p>Press a note and choose major or minor. The charts show which three notes make that chord and where they are on the neck.</p>
      <div className="note-line" role="group" aria-label="Choose the first note of the chord">
        {[...NATURALS, { ...NATURALS[0], up: 12 }].map((n, i, all) => (
          <div key={i}>
            <button aria-pressed={root === n.up % 12} aria-label={`${n.letter}, ${n.solfege}`} onClick={() => { setRoot(n.up % 12); engine.playNote(48 + n.up); }}><small>{n.solfege}</small>{n.letter}</button>
            {all[i + 1] && <span>{all[i + 1].up - n.up === 2 && <button aria-pressed={root === n.up + 1} aria-label={`${n.letter} sharp`} onClick={() => { setRoot(n.up + 1); engine.playNote(49 + n.up); }}>{n.letter}#</button>}</span>}
          </div>
        ))}
      </div>
      <Seg label="Chord type" value={kind} options={[['major', 'Major'], ['minor', 'Minor']]} onChange={setKind} />

      <h3>{chord} = {tones.map((t) => say(t.name)).join(' + ')}</h3>
      <div className="row-btns">
        {tones.map((t, i) => <button key={i} className="btn" onClick={() => engine.playNote(low + [0, a, a + b][i])}><Volume2 size={18} aria-hidden />{say(t.name)}</button>)}
        <button className="btn primary" onClick={() => engine.playChord(voicingNotes(shape).map((n) => n.midi))}><Volume2 size={18} aria-hidden />Hear {chord}</button>
      </div>
      <div className="on-neck">
        <ToneNeck tones={tones} frets={shape.frets} say={say} />
        <div><ChordDiagram voicing={shape} label={`Usual shape for ${chord}`} /><a className="btn" href={`#/chords/${root}/${kind}`}>Practise {chord}</a></div>
      </div>
      <p className="legend"><span><i className="root" />{say(tones[0].name)}, the root</span><span><i className="middle" />{say(tones[1].name)}, makes it {kind}</span><span><i className="last" />{say(tones[2].name)}, fills it out</span></p>
      <p className="caption">The bright dots are the ones the usual {chord} shape uses.</p>

      <details>
        <summary><strong>How to work it out yourself</strong></summary>
        <div>
          <p>Start on {say(tones[0].name)}. Count {a} frets up to {say(tones[1].name)}, then {b} more to {say(tones[2].name)}. Every {kind} chord uses the same count: {a}, then {b}. For {kind === 'major' ? 'minor it is 3, then 4' : 'major it is 4, then 3'}.</p>
          <ol className="fret-count" aria-label={`Counting up from ${tones[0].name}`}>
            {Array.from({ length: 8 }, (_, up) => {
              const i = [0, a, a + b].indexOf(up);
              return <li key={up} className={i < 0 ? '' : ROLE[i]}><strong>{say(i < 0 ? sharpName(root + up) : tones[i].name)}</strong><small>{up === 0 ? 'start' : up <= a ? up : up - a}</small></li>;
            })}
          </ol>
          <p>Watch out for two places: there is no sharp between {say('E')} and {say('F')}, or between {say('B')} and {say('C')}.</p>
        </div>
      </details>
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
