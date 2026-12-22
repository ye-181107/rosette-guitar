import { useEffect, useRef, useState } from 'react';
import { ChordFinder } from '../components/ChordFinder';
import { Fretboard } from '../components/Fretboard';
import { NoteName } from '../components/NoteName';
import { Seg } from '../components/Seg';
import { engine, useEngine, useFrames } from '../lib/engine';
import { pcName, STANDARD } from '../lib/notes';
import { lastDays, streak } from '../lib/practice';
import { loadMap, save, useSettings } from '../lib/settings';

type Level = 'easy' | 'all';
const ROUND = 10;
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
function newTarget(level: Level, not?: number) {
  for (;;) {
    const string = Math.floor(Math.random() * 6), fret = Math.floor(Math.random() * (level === 'easy' ? 6 : 13));
    const midi = STANDARD[string] + fret;
    if (midi !== not && (level === 'all' || NATURAL.includes(midi % 12))) return { string, fret, midi };
  }
}

export function Extras() {
  return <div className="page extras"><h1 className="sr">Extras</h1><ChordFinder /><NoteFinder /><Log /></div>;
}

function NoteFinder() {
  const { mic, note } = useEngine();
  const { naming } = useSettings();
  const [level, setLevel] = useState<Level>('easy');
  const [target, setTarget] = useState<ReturnType<typeof newTarget> | null>(null);
  const [done, setDone] = useState(0);
  const [helped, setHelped] = useState(0);
  const [show, setShow] = useState(false);
  const [result, setResult] = useState<{ seconds: number; helped: number; best: boolean } | null>(null);
  const [best, setBest] = useState<Partial<Record<Level, number>>>(() => loadMap<number>('finder', (s) => s > 0));
  const began = useRef(0);
  const start = () => { setTarget(newTarget(level)); setDone(0); setHelped(0); setShow(false); setResult(null); began.current = performance.now(); };
  useEffect(() => {
    if (!target || !note?.ringing || note.midi !== target.midi) return;
    if (done + 1 < ROUND) { setDone(done + 1); setShow(false); setTarget(newTarget(level, target.midi)); return; }
    const seconds = Math.round((performance.now() - began.current) / 1000);
    const isBest = helped === 0 && seconds < (best[level] ?? Infinity);
    if (isBest) { const b = { ...best, [level]: seconds }; setBest(b); save('finder', b); }
    setResult({ seconds, helped, best: isBest }); setTarget(null);
  }, [note?.id, note?.midi]);
  return (
    <section className="finder">
      <h2>Find the note</h2>
      <p>The site names a note and a string. Find it on the neck and play it. This teaches you where the notes live, which makes solos and barre chords much easier.</p>
      {mic !== 'on' ? <button className="btn primary" onClick={() => engine.start()}>Turn on the mic</button> : target ? (
        <div className="finder-now">
          <p className="finder-note"><NoteName pc={target.midi} naming={naming} /></p>
          <div>
            <p className="finder-where">on string {6 - target.string}</p>
            <p>{done} of {ROUND} found.{note?.ringing && note.midi !== target.midi ? ` You played ${pcName(note.midi, naming)}.` : ''}</p>
            <div className="row-btns"><button className="btn" disabled={show} onClick={() => { setShow(true); setHelped(helped + 1); }}>Show me</button><button className="btn quiet" onClick={() => setTarget(null)}>Stop</button></div>
          </div>
        </div>
      ) : (
        <div className="finder-start">
          {result && <p role="status"><strong>{result.seconds} seconds for {ROUND} notes.</strong> {result.best ? 'That is your best round.' : result.helped ? `You asked for help ${result.helped} ${result.helped === 1 ? 'time' : 'times'}, so it does not count as a best.` : ''}</p>}
          <Seg label="Level" value={level} options={[['easy', 'Natural notes, frets 0 to 5'], ['all', 'All notes, frets 0 to 12']]} onChange={setLevel} />
          <div className="row-btns"><button className="btn primary" onClick={start}>{result ? 'Go again' : 'Start 10 notes'}</button>{best[level] && <span className="caption">Best: {best[level]} seconds</span>}</div>
        </div>
      )}
      {show && target && <Fretboard midi={target.midi} main={{ string: target.string, fret: target.fret }} frets={12} naming={naming} live />}
    </section>
  );
}

function Log() {
  const [, refresh] = useState(0);
  const last = useRef(0);
  useFrames(() => { if (performance.now() - last.current > 5000) { last.current = performance.now(); refresh((n) => n + 1); } });
  const days = lastDays(14), row = streak(), today = days[13].minutes;
  const total = days.reduce((n, d) => n + d.minutes, 0);
  const fmt = (m: number) => (m > 0 && m < 1 ? '<1' : String(Math.round(m)));
  return (
    <section className="log">
      <h2>Practice log</h2>
      <p>{total < 1 / 60 ? 'Minutes are counted while the mic hears your guitar, on any page.' : `${fmt(today)} min today, ${fmt(total)} min in the last two weeks.${row > 1 ? ` ${row} days in a row.` : ''}`}</p>
      <ol>{days.map((d, i) => <li key={i} className={`${d.minutes >= 1 ? 'played' : ''} ${i === 13 ? 'today' : ''}`}><span>{d.date.toLocaleDateString([], { weekday: 'short' })}</span><strong>{fmt(d.minutes)}</strong><span className="sr">minutes</span></li>)}</ol>
    </section>
  );
}
