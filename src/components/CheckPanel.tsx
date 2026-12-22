import { useEffect, useRef, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { explain, StrumJudge, type Fault } from '../lib/chordCheck';
import { qualityOf, voicingNotes, type Voicing } from '../lib/chords';
import { engine, PluckListener, useEngine, useFrames } from '../lib/engine';
import { mod12, pcName, STANDARD } from '../lib/notes';
import { load, save, useSettings } from '../lib/settings';
import type { StringMark } from './ChordDiagram';
import { Seg } from './Seg';

/** How long "Correct!" stays before the site listens again. */
const PAUSE = 1800;
type Way = 'strum' | 'strings';
interface Props { voicing: Voicing; name: string; onMarks: (m: StringMark[]) => void; onClose: () => void }

export function CheckPanel(props: Props) {
  const { mic } = useEngine();
  const [way, setWay] = useState<Way>(() => load<Way>('checkWay', 'strum', (v) => v === 'strum' || v === 'strings'));
  if (mic !== 'on') return (
    <div className="check">
      <p>The site needs the mic to hear your chord.</p>
      <div className="row-btns"><button className="btn primary" disabled={mic === 'starting'} onClick={() => engine.start()}>{mic === 'starting' ? 'Starting' : 'Turn on the mic'}</button><button className="btn quiet" onClick={props.onClose}>Cancel</button></div>
    </div>
  );
  const pick = <Seg label="How to check" value={way} options={[['strum', 'Whole chord'], ['strings', 'String by string']]} onChange={(v) => { setWay(v); save('checkWay', v); }} />;
  return way === 'strum' ? <StrumCheck {...props} pick={pick} /> : <StringCheck {...props} pick={pick} />;
}

/** Strum the chord as often as you like. Each strum is judged, and the site keeps listening. */
function StrumCheck({ voicing, name, onMarks, onClose, pick }: Props & { pick: React.ReactNode }) {
  const { naming, a4 } = useSettings();
  const judge = useRef(new StrumJudge(voicing));
  const until = useRef(0);
  const [right, setRight] = useState(false);
  const [row, setRow] = useState(0);
  const [bad, setBad] = useState('');

  const say = (f: Fault) => {
    const no = 'string' in f ? 6 - f.string : 0, note = 'pc' in f ? pcName(f.pc, naming) : '';
    switch (f.kind) {
      case 'open': return `String ${no} may be ringing open. Press it harder, close to the fret wire.`;
      case 'unwanted': return `I hear string ${no}. It should not ring in this shape.`;
      case 'high': return `String ${no} may be one fret too high.`;
      case 'low': return `String ${no} may be one fret too low.`;
      case 'extra': return `I hear ${note}, which is not in ${name}. Check your fingers.`;
      case 'missing': return `I can't hear ${note}. Check ${f.strings.length > 1 ? 'strings' : 'string'} ${f.strings.map((s) => 6 - s).join(' and ')}.`;
      case 'other': return `That sounded more like ${pcName(f.id.root, naming)}${qualityOf(f.id.quality).label}.`;
      case 'close': return 'Very close. Let every string ring and try again.';
    }
  };
  useFrames((f) => {
    if (right) {
      if (performance.now() < until.current) return;
      setRight(false); onMarks([]); judge.current.reset();
      return;
    }
    const r = judge.current.push(f, a4);
    if (!r) return;
    if (r.kind === 'right') {
      until.current = performance.now() + PAUSE;
      setRight(true); setBad(''); setRow((n) => n + 1);
      onMarks(voicing.frets.map((fret) => (fret < 0 ? undefined : 'right')));
    } else if (r.kind === 'unclear') { setBad("I couldn't hear that clearly. Strum all the strings, a bit closer to the mic."); onMarks([]); }
    else {
      const fault = explain(r.verdict, voicing);
      setBad(say(fault)); setRow(0);
      const strings = 'string' in fault ? [fault.string] : 'strings' in fault ? fault.strings : [];
      onMarks(voicing.frets.map((_, s) => (strings.includes(s) ? 'wrong' : undefined)));
    }
  });
  useEffect(() => () => onMarks([]), []);

  return (
    <div className={`check ${right ? 'is-right' : ''}`} role="status">
      {pick}
      {right ? <p className="check-right"><CircleCheck size={34} aria-hidden />Correct!</p> : <p className="check-main">Strum {name} and let it ring.</p>}
      <p className={`check-say ${bad && !right ? 'bad' : ''}`}>{right ? (row > 1 ? `${row} in a row.` : `That was ${name}.`) : bad || (row ? `Listening. ${row} right so far.` : 'Listening.')}</p>
      <div className="row-btns">
        <button className="btn" onClick={() => engine.playChord(voicingNotes(voicing).map((n) => n.midi))}>Hear it</button>
        <button className="btn quiet" onClick={onClose}>Stop</button>
      </div>
    </div>
  );
}

/** Walks through a chord one string at a time and says what went wrong. */
function StringCheck({ voicing, name, onMarks, onClose, pick }: Props & { pick: React.ReactNode }) {
  const { naming } = useSettings();
  const notes = voicingNotes(voicing);
  const [at, setAt] = useState(0);
  const [missed, setMissed] = useState<number[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const listener = useRef(new PluckListener());
  const target = notes[at];
  const finished = at >= notes.length;

  useEffect(() => {
    onMarks(Array.from({ length: 6 }, (_, s) => {
      const i = notes.findIndex((n) => n.string === s);
      return i < 0 ? undefined : missed.includes(i) ? 'wrong' : i < at ? 'right' : i === at ? (message && !message.ok ? 'wrong' : 'target') : undefined;
    }));
  }, [at, message, missed]);
  useEffect(() => () => onMarks([]), []);
  // After the last string it shows the result for a moment, then starts again by itself.
  useEffect(() => {
    if (!finished) return;
    const id = window.setTimeout(() => { setAt(0); setMissed([]); setMessage(null); listener.current = new PluckListener(); }, PAUSE + 700);
    return () => window.clearTimeout(id);
  }, [finished]);

  useFrames((f) => {
    if (finished) return;
    const midi = listener.current.push(f);
    if (midi === null) return;
    const diff = midi - target.midi, no = 6 - target.string;
    // Small mics lose the deepest part of a note, so it can seem an octave higher. The same note name counts.
    if (mod12(diff) === 0) { setMessage({ ok: true, text: `String ${no} is right.` }); setAt(at + 1); return; }
    const other = notes.find((n) => n.midi === midi);
    const played = pcName(midi, naming);
    setMessage({ ok: false, text:
      target.fret > 0 && midi === STANDARD[target.string] ? `String ${no} rang open. Press fret ${target.fret} harder, close to the fret wire.`
      : other ? `That was ${played}, which is string ${6 - other.string}. Pluck string ${no}.`
      : Math.abs(diff) <= 4 ? `That was ${played}, ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'fret' : 'frets'} too ${diff > 0 ? 'high' : 'low'}.${target.fret === 0 ? ' This string should be open, so check your tuning.' : ''}`
      : `That was ${played}. This string should give ${pcName(target.midi, naming)}.` });
  });

  const clean = finished && !missed.length;
  return (
    <div className={`check ${clean ? 'is-right' : ''}`} role="status">
      {pick}
      {finished ? (
        <>
          <p className={clean ? 'check-right' : 'check-main'}>{clean ? <><CircleCheck size={34} aria-hidden />Correct!</> : `${notes.length - missed.length} of ${notes.length} strings are right.`}</p>
          <p>{clean ? `${name} is clean on every string.` : 'Starting again.'}</p>
        </>
      ) : (
        <>
          <p className="check-main">Hold {name} and pluck string {6 - target.string}. <span>{target.fret ? `Fret ${target.fret}` : 'Open'}, {pcName(target.midi, naming)}</span></p>
          <p className={message ? (message.ok ? 'good' : 'bad') : ''}>{message?.text ?? 'Pluck one string at a time, from the lowest sound to the highest.'}</p>
        </>
      )}
      <div className="row-btns">
        {!finished && <button className="btn" onClick={() => engine.playNote(target.midi)}>Hear this string</button>}
        {!finished && <button className="btn" onClick={() => { setMissed([...missed, at]); setMessage(null); setAt(at + 1); }}>Skip string</button>}
        <button className="btn quiet" onClick={onClose}>Stop</button>
      </div>
    </div>
  );
}
