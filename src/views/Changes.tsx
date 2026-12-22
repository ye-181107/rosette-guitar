import { useEffect, useRef, useState } from 'react';
import { ChordDiagram } from '../components/ChordDiagram';
import { ChordSelect } from '../components/ChordSelect';
import { ChangeCounter } from '../lib/chroma';
import { CHANGE_PAIRS, chordKey, isChord, qualityOf, voicingNotes, voicings, type ChordId } from '../lib/chords';
import { engine, frameChroma, Sequencer, useEngine, useFrames } from '../lib/engine';
import { pcName } from '../lib/notes';
import { load, loadList, save, setSettings, useSettings } from '../lib/settings';

interface Result { pair: string; perMinute: number; count: number; seconds: number; date: number }
type Phase = 'ready' | 'countdown' | 'going' | 'done';

export function Changes() {
  const { mic } = useEngine();
  const { naming, bpm } = useSettings();
  const [pair, setPair] = useState<[ChordId, ChordId]>(() => load('pair', CHANGE_PAIRS[0], (p) => p.length === 2 && p.every(isChord)));
  const [seconds, setSeconds] = useState(60);
  const [click, setClick] = useState(false);
  const [beatsPer, setBeatsPer] = useState(4);
  const [phase, setPhase] = useState<Phase>('ready');
  const [left, setLeft] = useState(0);
  const [count, setCount] = useState(0);
  const [side, setSide] = useState<0 | 1 | null>(null);
  const [beat, setBeat] = useState(-1);
  const [results, setResults] = useState<Result[]>(() => loadList('results', (r) => typeof r.pair === 'string' && [r.perMinute, r.count, r.seconds, r.date].every(Number.isFinite)));
  const counter = useRef<ChangeCounter | null>(null);
  const countRef = useRef(0);

  const same = chordKey(pair[0]) === chordKey(pair[1]);
  const pairKey = pair.map(chordKey).sort().join('-');
  const name = (c: ChordId) => pcName(c.root, naming) + qualityOf(c.quality).label;
  const shapes = pair.map((c) => voicings(c)[0]);
  const useMic = mic === 'on';
  const busy = phase === 'countdown' || phase === 'going';
  const choose = (p: [ChordId, ChordId]) => { setPair(p); save('pair', p); setPhase('ready'); setSide(null); };
  const add = () => { countRef.current++; setCount(countRef.current); setSide((s) => (s === 0 ? 1 : 0)); };
  const begin = () => {
    countRef.current = 0; setCount(0); setSide(null); setBeat(-1); setLeft(3);
    counter.current = new ChangeCounter(...(shapes.map((v) => voicingNotes(v).map((n) => n.midi)) as [number[], number[]]));
    engine.context(); engine.silence();
    setPhase('countdown');
  };

  useEffect(() => {
    if (!busy) return;
    const length = phase === 'countdown' ? 3 : seconds, end = performance.now() + length * 1000;
    if (phase === 'going' && !useMic) setSide(0);
    setLeft(length);
    const id = setInterval(() => {
      const rest = end - performance.now();
      setLeft(Math.max(0, Math.ceil(rest / 1000)));
      if (rest > 0) return;
      clearInterval(id);
      if (phase === 'countdown') { setPhase('going'); return; }
      const r: Result = { pair: pairKey, count: countRef.current, seconds, perMinute: Math.round((countRef.current * 60) / seconds), date: Date.now() };
      setResults((old) => { const next = [...old, r].slice(-200); save('results', next); return next; });
      setPhase('done');
    }, 100);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'going' || !click) return;
    const seq = new Sequencer(60 / bpm, (s, at, q) => q.click(at, s % beatsPer === 0), (s) => { setBeat(s % beatsPer); setSide((Math.floor(s / beatsPer) % 2) as 0 | 1); });
    seq.start();
    return () => { seq.stop(); setBeat(-1); };
  }, [phase, click]);

  useFrames((f) => {
    if (phase !== 'going' || !counter.current) return;
    if (counter.current.push(frameChroma(f), f.dtMs)) { countRef.current++; setCount(countRef.current); }
    if (!click && counter.current.current !== null) setSide(counter.current.current);
  });
  useEffect(() => {
    if (phase !== 'going' || useMic) return;
    const key = (e: KeyboardEvent) => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); add(); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [phase, useMic]);

  const mine = results.filter((r) => r.pair === pairKey);
  const before = phase === 'done' ? mine.slice(0, -1) : mine;
  const best = before.reduce((b, r) => Math.max(b, r.perMinute), 0);
  const latest = mine[mine.length - 1];
  return (
    <div className="changes">
      <div className="pairs" role="group" aria-label="Suggested pairs">
        {CHANGE_PAIRS.map((p) => <button key={p.map(chordKey).join()} disabled={busy} aria-pressed={p.map(chordKey).sort().join('-') === pairKey} onClick={() => choose(p)}>{name(p[0])} and {name(p[1])}</button>)}
      </div>
      <div className="drill">
        {([0, 1] as const).map((i) => (
          <section key={i} className={`side ${side === i && phase === 'going' ? 'is-now' : ''}`} style={{ order: i * 2 }}>
            <h2>{name(pair[i])}</h2>
            <ChordDiagram voicing={shapes[i]} label={`${name(pair[i])} shape`} />
            <ChordSelect label={i ? 'Second chord' : 'First chord'} value={pair[i]} disabled={busy} onChange={(c) => choose(i ? [pair[0], c] : [c, pair[1]])} />
          </section>
        ))}
        <section className="score" style={{ order: 1 }} aria-live="off">
          {phase === 'countdown' ? <><p className="score-num">{left}</p><p>Get your first chord ready.</p></>
            : phase === 'going' ? <>
                <p className="score-num">{count}</p><p>{count === 1 ? 'change' : 'changes'}, {left} s left</p>
                {click && <p className="beats" aria-hidden>{Array.from({ length: beatsPer }, (_, b) => <i key={b} className={b === beat ? 'on' : ''} />)}</p>}
                {!useMic && <button className="btn brass big-tap" onClick={add}>Count a change<small>or press Space</small></button>}
                <button className="btn" onClick={() => setPhase('ready')}>Stop</button>
              </>
            : phase === 'done' && latest ? <>
                <p className="score-num">{latest.perMinute}</p><p>changes per minute</p>
                <p>{latest.perMinute === 0 ? 'No changes were counted. Strum each chord clearly and try again.' : !before.length ? 'This is your first score for this pair.' : latest.perMinute > best ? `New best. The old one was ${best}.` : `Your best is ${best}.`}</p>
                <button className="btn primary" onClick={begin}>Go again</button>
              </>
            : <>
                <p>Switch between the two chords as many times as you can. Clean beats fast.</p>
                {same ? <p className="bad">Choose two different chords.</p> : <button className="btn primary" onClick={begin}>Start {seconds} seconds</button>}
                {useMic ? <p className="caption">The mic counts your changes.</p> : <button className="btn" onClick={() => engine.start()}>Turn on the mic to count for you</button>}
                {best > 0 && <p className="caption">Your best is {best} per minute.</p>}
              </>}
        </section>
      </div>
      <fieldset className="options" disabled={busy}>
        <legend className="sr">Options</legend>
        <label className="field">Length<select value={seconds} onChange={(e) => setSeconds(+e.target.value)}>{[30, 60, 120].map((s) => <option key={s} value={s}>{s} seconds</option>)}</select></label>
        <label className="check-label"><input type="checkbox" checked={click} onChange={(e) => setClick(e.target.checked)} />Metronome</label>
        {click && <>
          <label className="field"><span className="row">Speed <output>{bpm} bpm</output></span><input type="range" min="40" max="160" step="2" value={bpm} onChange={(e) => setSettings({ bpm: +e.target.value })} /></label>
          <label className="field">Change every<select value={beatsPer} onChange={(e) => setBeatsPer(+e.target.value)}>{[1, 2, 4, 8].map((b) => <option key={b} value={b}>{b} {b === 1 ? 'beat' : 'beats'}</option>)}</select></label>
        </>}
      </fieldset>
      {mine.length > 0 && (
        <section className="past">
          <h2>{name(pair[0])} and {name(pair[1])} so far</h2>
          <table><thead><tr><th>When</th><th>Changes</th><th>Per minute</th></tr></thead><tbody>
            {mine.slice(-6).reverse().map((r) => <tr key={r.date}><td>{new Date(r.date).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{r.count} in {r.seconds} s</td><td>{r.perMinute}</td></tr>)}
          </tbody></table>
        </section>
      )}
    </div>
  );
}
