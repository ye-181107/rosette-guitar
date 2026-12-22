import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Volume2 } from 'lucide-react';
import { CheckPanel } from '../components/CheckPanel';
import { ChordDiagram, type StringMark } from '../components/ChordDiagram';
import { NoteName } from '../components/NoteName';
import { chordKey, isChord, NEXT_CHORDS, OPEN_CHORDS, parseChord, QUALITIES, qualityOf, voicingNotes, voicings, type ChordId } from '../lib/chords';
import { engine } from '../lib/engine';
import { pcName } from '../lib/notes';
import { shapeOf } from '../lib/recognise';
import { load, save, useSettings } from '../lib/settings';
import { Changes } from './Changes';

const sub = (l: () => void) => { addEventListener('hashchange', l); return () => removeEventListener('hashchange', l); };
const fromHash = (): ChordId | null => {
  const [, , root, quality] = location.hash.split('/');
  const c = { root: root ? +root : NaN, quality: quality ?? '' };
  return isChord(c) ? c : null;
};

export function Chords() {
  const hash = useSyncExternalStore(sub, () => location.hash);
  const changes = hash.endsWith('/changes');
  return (
    <div className="page">
      <h1 className="sr">Chords</h1>
      <nav className="subnav" aria-label="Chords">
        <a href="#/chords" aria-current={changes ? undefined : 'page'}>Chord library</a>
        <a href="#/chords/changes" aria-current={changes ? 'page' : undefined}>Chord changes</a>
      </nav>
      {changes ? <Changes /> : <Library key={hash} />}
    </div>
  );
}

function Library() {
  const { naming } = useSettings();
  const [chord, setChord] = useState<ChordId>(() => fromHash() ?? load('chord', OPEN_CHORDS[0], isChord));
  const [index, setIndex] = useState(0);
  const [checking, setChecking] = useState(false);
  const [marks, setMarks] = useState<StringMark[]>([]);
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const list = voicings(chord);
  const voicing = list[index] ?? list[0];
  const q = qualityOf(chord.quality);
  const name = pcName(chord.root, naming) + q.label;
  const pick = (c: ChordId) => { setChord(c); setIndex(0); setChecking(false); save('chord', c); };
  useEffect(() => { if (!checking) setMarks([]); }, [checking]);
  const turn = (d: number) => { setIndex((index + d + list.length) % list.length); setChecking(false); };

  const shelf = (title: string, chords: ChordId[]) => (
    <div className="shelf">
      <h2>{title}</h2>
      <div className="shelf-row">{chords.map((c) => {
        const n = pcName(c.root, naming) + qualityOf(c.quality).label;
        return <button key={chordKey(c)} aria-pressed={chordKey(c) === chordKey(chord)} onClick={() => pick(c)}><span>{n}</span><ChordDiagram voicing={voicings(c)[0]} label="" /></button>;
      })}</div>
    </div>
  );
  return (
    <>
      <div className="library">
        <section className="chord-main" aria-label={`${name} chord`}>
          <ChordDiagram voicing={voicing} marks={checking ? marks : undefined} label={`${name}: ${voicing.frets.map((f, s) => `string ${6 - s} ${f < 0 ? 'not played' : f ? `fret ${f}` : 'open'}`).join(', ')}`} />
          <div className="shape-nav">
            <button className="icon-btn" onClick={() => turn(-1)} disabled={list.length < 2} aria-label="Previous shape"><ChevronLeft size={22} aria-hidden /></button>
            <span>Shape {index + 1} of {list.length}</span>
            <button className="icon-btn" onClick={() => turn(1)} disabled={list.length < 2} aria-label="Next shape"><ChevronRight size={22} aria-hidden /></button>
          </div>
        </section>
        <section className="chord-side">
          <h2 className="chord-title"><NoteName pc={chord.root} naming={naming} suffix={q.label} /></h2>
          <p>{q.name}. {shapeOf(voicing)}. Notes: {[...new Set(voicingNotes(voicing).map((n) => pcName(n.midi, naming)))].join(', ')}.</p>
          {checking ? <CheckPanel key={`${chordKey(chord)}${index}`} voicing={voicing} name={name} onMarks={setMarks} onClose={() => setChecking(false)} /> : (
            <div className="row-btns">
              <button className="btn primary" onClick={() => setChecking(true)}>Check my playing</button>
              <button className="btn" onClick={() => engine.playChord(voicingNotes(voicing).map((n) => n.midi))}><Volume2 size={18} aria-hidden />Hear it</button>
            </div>
          )}
          <form className="find" onSubmit={(e) => { e.preventDefault(); const c = parseChord(text); setBad(!c); if (c) { pick(c); setText(''); } }}>
            <label htmlFor="find">Type a chord</label>
            <div><input id="find" value={text} placeholder="Bm7" autoComplete="off" aria-invalid={bad} aria-describedby={bad ? 'find-bad' : undefined} onChange={(e) => { setText(e.target.value); setBad(false); }} /><button className="btn">Show</button></div>
            {bad && <p id="find-bad" className="bad" role="alert">That chord is not in the library. Try something like F#m, Bb7 or Cadd9.</p>}
          </form>
          <div className="roots" role="group" aria-label="Root note">{Array.from({ length: 12 }, (_, r) => <button key={r} aria-pressed={r === chord.root} onClick={() => pick({ ...chord, root: r })}>{pcName(r, naming)}</button>)}</div>
          <div className="qualities" role="group" aria-label="Chord type">{QUALITIES.map((x) => <button key={x.id} title={x.name} aria-pressed={x.id === chord.quality} onClick={() => pick({ ...chord, quality: x.id })}>{x.label || 'major'}</button>)}</div>
        </section>
      </div>
      {shelf('Open chords', OPEN_CHORDS)}
      {shelf('Good next steps', NEXT_CHORDS)}
    </>
  );
}
