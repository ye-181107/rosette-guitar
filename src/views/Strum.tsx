import { useEffect, useRef, useState } from 'react';
import { Play, Square, Volume2 } from 'lucide-react';
import { StrumStrip } from '../components/StrumStrip';
import { ChordSelect } from '../components/ChordSelect';
import { Seg } from '../components/Seg';
import { voicings, type ChordId } from '../lib/chords';
import { engine, Sequencer, strokeBuffer, useEngine, useFrames } from '../lib/engine';
import { beatsIn, patternOf, PATTERNS, TimingJudge, type TimingReport } from '../lib/rhythm';

interface Technique { id: string; name: string; what: string; steps: string[]; mistake: string; pattern: string }
const TECHNIQUES: Technique[] = [
  { id: 'arm', name: 'Keep the arm moving', what: 'Your arm is the metronome. It goes down on every beat and up in between, even when you miss the strings on purpose.',
    steps: ['Mute the strings with your left hand so only the rhythm matters.', 'Swing down and up evenly without stopping, and count 1 & 2 & 3 & 4 &.', 'Now let the pick miss the strings on the empty steps. The swing stays the same size.'],
    mistake: 'Freezing the arm on an empty step. The next strum then comes late.', pattern: 'campfire' },
  { id: 'chuck', name: 'Muted hit (chuck)', what: 'A percussive click with no notes in it, like a snare drum.',
    steps: ['As you strum down, let the side of your palm land on the strings near the sound hole.', 'The pick goes through the strings at the same moment.', 'You should hear a short "chk". If notes ring, land the palm a little earlier.'],
    mistake: 'Hitting hard. The weight of the hand is enough.', pattern: 'muted' },
  { id: 'left', name: 'Left-hand mute', what: 'Stops the chord from the fretting side. It gives short, bouncy strums.',
    steps: ['Play a barre or a chord with few open strings.', 'Right after the strum, relax your fingers but keep them touching the strings.', 'Squeeze again for the next strum. Open strings need a spare finger or the palm to stop them.'],
    mistake: 'Lifting the fingers off. The strings then ring open.', pattern: 'chuck' },
  { id: 'palm', name: 'Palm mute', what: 'Notes still sound, but short and dark.',
    steps: ['Rest the edge of your palm on the strings, right where they meet the bridge.', 'Play only the lowest two or three strings with down-strums.', 'Move the palm a few millimetres. Towards the neck is deader, towards the bridge is clearer.'],
    mistake: 'Resting too far from the bridge, which kills the note completely.', pattern: 'palm' },
  { id: 'accent', name: 'Accents', what: 'Some strums are louder, and that is what makes people tap their foot.',
    steps: ['Strum everything softly first.', 'On beats 2 and 4 use a bigger, faster swing.', 'Keep the other strums soft. The contrast matters more than the volume.'],
    mistake: 'Speeding up on the loud strums.', pattern: 'accents' },
  { id: 'bass', name: 'Bass and strum', what: 'One low string on the beat, then the rest of the chord. It sounds like two players.',
    steps: ['Find the lowest string of the chord. It is string 6 for G, 5 for C and Am, 4 for D.', 'Pick only that string on 1 and 3.', 'Strum the higher strings on 2 and 4 and stop them quickly.'],
    mistake: 'Looking at the picking hand. Aim by feel, slowly at first.', pattern: 'chuck' },
];

export function Strum() {
  const { mic } = useEngine();
  const [id, setId] = useState('campfire');
  const pattern = patternOf(id);
  const [bpm, setBpm] = useState(pattern.bpm);
  const [chord, setChord] = useState<ChordId>({ root: 7, quality: 'major' });
  const [mode, setMode] = useState<'demo' | 'play'>('demo');
  const [silent, setSilent] = useState(false);
  const [faster, setFaster] = useState(false);
  const [running, setRunning] = useState(false);
  const [now, setNow] = useState<{ step: number; at: number; bar: number } | null>(null);
  const [report, setReport] = useState<TimingReport | null>(null);
  const [liveBpm, setLiveBpm] = useState(bpm);
  const judge = useRef<TimingJudge | null>(null);
  const top = useRef<HTMLElement>(null);
  const n = pattern.steps.length;
  const stepSeconds = 60 / liveBpm / pattern.stepsPerBeat;

  const choose = (next: string) => { setRunning(false); setId(next); setBpm(patternOf(next).bpm); setLiveBpm(patternOf(next).bpm); setReport(null); };
  useEffect(() => { if (!running) setLiveBpm(bpm); }, [bpm, running]);
  useEffect(() => {
    if (!running) return;
    const voicing = voicings(chord)[0];
    let speed = bpm;
    setReport(null);
    judge.current = mode === 'play' ? new TimingJudge(n, 60 / bpm / pattern.stepsPerBeat) : null;
    const seq = new Sequencer(60 / bpm / pattern.stepsPerBeat, (s, at, q) => {
      const step = s % n, bar = Math.floor(s / n);
      if (step === 0 && faster && bar > 0 && bar % 4 === 0 && speed < 180) { speed += 4; q.secondsPerStep = 60 / speed / pattern.stepsPerBeat; }
      // The first bar is a count-in when you play along.
      const countIn = mode === 'play' && bar === 0;
      if (step % pattern.stepsPerBeat === 0 && (countIn || !silent || Math.floor((bar - 1) / 2) % 2 === 0)) q.click(at, step === 0);
      const { stroke, accent } = pattern.steps[step];
      if (!stroke || countIn) return;
      if (mode === 'demo') q.play(strokeBuffer(voicing, stroke, accent), at);
      else judge.current?.expect(step, at);
    }, (s, at) => { setNow({ step: s % n, at, bar: Math.floor(s / n) }); setLiveBpm(speed); });
    seq.start();
    return () => { seq.stop(); setNow(null); if (judge.current) { judge.current.expire(engine.context().currentTime); setReport(judge.current.report()); } };
  }, [running, mode, chord, bpm, silent, faster, id]);

  const lastReport = useRef(0);
  useFrames((f) => {
    if (!running || !judge.current) return;
    f.onsets.forEach((t) => judge.current!.heard(t));
    judge.current.expire(engine.context().currentTime);
    if (performance.now() - lastReport.current > 500) { lastReport.current = performance.now(); setReport(judge.current.report()); }
  });

  const countIn = running && mode === 'play' && now?.bar === 0;
  const quietBar = running && silent && now && now.bar > 0 && Math.floor((now.bar - 1) / 2) % 2 === 1;
  const ready = report && report.expected >= 8;
  const verdict = !ready ? '' : report.hit / report.expected < 0.6 ? 'Many strums were missed. Slow down, or raise the sensitivity in Settings.'
    : report.drift === 'faster' ? 'You are speeding up. Listen for the click and lean back a little.'
    : report.drift === 'slower' ? 'You are slowing down. Keep the arm swinging through the empty steps.'
    : report.spreadMs < 15 ? 'Very steady.' : report.spreadMs < 30 ? 'Steady. The dots show which strums drift.' : 'Uneven. Try it 10 bpm slower.';
  return (
    <div className="page strum">
      <h1 className="sr">Strumming</h1>
      <div className="strum-top">
        <div className="pattern-list" role="group" aria-label="Patterns">
          {PATTERNS.map((p) => <button key={p.id} aria-pressed={p.id === id} onClick={() => choose(p.id)}><strong>{p.name}</strong><span>{beatsIn(p) === 3 ? '3 beats' : p.stepsPerBeat === 3 ? 'Sixes' : p.stepsPerBeat === 4 ? 'Sixteenths' : 'Eighths'}, {p.bpm} bpm</span></button>)}
        </div>
        <section className="trainer" ref={top}>
          <h2>{pattern.name}</h2>
          <p>{pattern.about}</p>
          <StrumStrip pattern={pattern} now={now} stepSeconds={stepSeconds} offsets={mode === 'play' && report ? report.perStep : undefined} />
          <div className="transport">
            <button className="btn primary" onClick={() => { engine.context(); setRunning(!running); }}>{running ? <Square size={18} aria-hidden /> : <Play size={18} aria-hidden />}{running ? 'Stop' : mode === 'demo' ? 'Hear it' : 'Start'}</button>
            <Seg label="Mode" value={mode} options={[['demo', 'Listen first'], ['play', 'I play']]} onChange={(m) => { setRunning(false); setMode(m); setReport(null); }} />
            <label className="field grow"><span className="row">Speed <output>{liveBpm} bpm</output></span><input type="range" min="40" max="160" value={bpm} onChange={(e) => setBpm(+e.target.value)} /></label>
          </div>
          <div className="transport">
            {mode === 'demo' && <ChordSelect label="Chord" value={chord} onChange={setChord} />}
            <label className="check-label"><input type="checkbox" checked={silent} onChange={(e) => setSilent(e.target.checked)} />Silence the click for 2 bars out of 4</label>
            <label className="check-label"><input type="checkbox" checked={faster} onChange={(e) => setFaster(e.target.checked)} />Speed up 4 bpm every 4 bars</label>
          </div>
          <div className="feedback" role="status">
            {mode === 'demo' ? <p>Watch the pick. It crosses the strings on every step, also on the steps where you play nothing.</p>
              : mic !== 'on' ? <><p>Turn on the mic to see how steady you are, or just play along with the click.</p><button className="btn" onClick={() => engine.start()}>Turn on the mic</button></>
              : countIn ? <p><strong>Count-in.</strong> Start on the next 1.</p>
              : !ready ? <p>{running ? 'Listening to your timing.' : 'Press Start. You get one bar of clicks, then play.'}</p>
              : <><p><strong>{verdict}</strong></p><p>{report.hit} of {report.expected} strums heard{report.hit / report.expected < 0.6 ? '.' : `, usually within ${Math.max(1, Math.round(report.spreadMs))} ms of your own beat.`}{report.extra > 2 ? ` ${report.extra} extra strums.` : ''} A dot left of centre is early, right is late.</p></>}
            {quietBar && <p><strong>Silent bars.</strong> Keep going on your own.</p>}
          </div>
        </section>
      </div>
      <section className="techniques">
        <h2>Techniques</h2>
        {TECHNIQUES.map((t) => (
          <details key={t.id} name="technique">
            <summary><strong>{t.name}</strong><span>{t.what}</span></summary>
            <div>
              <ol>{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
              <p><strong>Common mistake:</strong> {t.mistake}</p>
              <button className="btn" onClick={() => { choose(t.pattern); setMode('demo'); top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}><Volume2 size={18} aria-hidden />Practise with {patternOf(t.pattern).name.toLowerCase()}</button>
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
