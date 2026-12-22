import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChordDiagram } from '../components/ChordDiagram';
import { Seg } from '../components/Seg';
import { qualityOf, chordKey, voicingNotes } from '../lib/chords';
import { recogniseChord, type Recognised } from '../lib/recognise';
import { Fretboard } from '../components/Fretboard';
import { MicPrompt } from '../components/MicPrompt';
import { ChordNow, NowPlaying, useStrings } from '../components/Musical';
import { NoteName } from '../components/NoteName';
import { Soundboard } from '../components/Soundboard';
import { useEngine, useFrames } from '../lib/engine';
import { easiestPosition, midiToFreq, octaveOf, pcAlsoCalled, pcName, STANDARD } from '../lib/notes';
import { load, save, useSettings } from '../lib/settings';

const narrow = matchMedia('(max-width: 720px)');
const useNarrow = () => useSyncExternalStore((l) => { narrow.addEventListener('change', l); return () => narrow.removeEventListener('change', l); }, () => narrow.matches);

export function Listen() {
  const [what, setWhat] = useState<'notes' | 'chords'>(() => load<'notes' | 'chords'>('listenFor', 'notes', (v) => v === 'notes' || v === 'chords'));
  const pick = <div className="listen-pick"><Seg label="Listen for" value={what} options={[['notes', 'Single notes'], ['chords', 'Whole chords']]} onChange={(v) => { setWhat(v); save('listenFor', v); }} /></div>;
  return what === 'notes' ? <Notes pick={pick} /> : <WholeChords pick={pick} />;
}

/** Names strummed chords, including barre chords, and shows the shape that fits the sound. */
function WholeChords({ pick }: { pick: React.ReactNode }) {
  const { mic } = useEngine();
  const strings = useStrings();
  const { naming, a4 } = useSettings();
  const [chord, setChord] = useState<Recognised | null>(null);
  const [live, setLive] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const seen = useRef({ wait: 0, key: '', times: 0, shown: '' });
  useFrames((f) => {
    const s = seen.current;
    if (f.loud !== live) setLive(f.loud);
    if (!f.loud) { s.key = ''; s.times = 0; s.shown = ''; return; }
    if ((s.wait -= f.dtMs) > 0) return;
    s.wait = 110;
    const r = recogniseChord(f.samples, f.sampleRate, a4);
    const key = r ? `${chordKey(r.id)}:${r.index}` : '';
    // Three equal answers in a row, so the moment of the change itself is never shown.
    s.times = key && key === s.key ? s.times + 1 : 1;
    s.key = key;
    if (!r || s.times < 3 || key === s.shown) return;
    const name = chordKey(r.id), isNew = !s.shown.startsWith(`${name}:`);
    s.shown = key;
    setChord(r);
    if (isNew) setHistory((h) => [...h, name].slice(-16));
  });
  const on = mic === 'on';
  const label = (key: string) => { const [root, quality] = key.split(':'); return pcName(+root, naming) + qualityOf(quality).label; };
  const barre = chord?.shape === 'Barre chord' ? Math.min(...chord.voicing.barres) : 0;
  return (
    <>
      <h1 className="sr">Listen</h1>
      <Soundboard cents={null} live={on && live} inTune={false} activeString={null} {...strings.board}>
        {strings.strumming ? <ChordNow /> : !on ? <MicPrompt what="Strum a chord and see its name." /> : !chord ? <p className="hint">Listening. Strum a chord and let it ring.</p> : (
          <div className={live ? '' : 'faded'}>
            <p className="big is-chord"><NoteName pc={chord.id.root} naming={naming} suffix={qualityOf(chord.id.quality).label} /></p>
            <p className="where">{chord.shape}{barre ? `, fret ${barre}` : ''}</p>
          </div>
        )}
      </Soundboard>
      <div className="page">
        <NowPlaying />
        {pick}
        {on && chord ? (
          <section className="heard-chord">
            <ChordDiagram voicing={chord.voicing} label={`Likely shape for ${label(chordKey(chord.id))}`} />
            <div>
              <h2>{label(chordKey(chord.id))}, {qualityOf(chord.id.quality).name.toLowerCase()}</h2>
              <p>Notes: {[...new Set(voicingNotes(chord.voicing).map((n) => pcName(n.midi, naming)))].join(', ')}.</p>
              <p>{barre ? `This sounds like a barre at fret ${barre}. If a string is dead, the name can change to a similar chord.` : 'This is the shape that fits the sound best. The same notes can sometimes be played another way.'}</p>
              <a className="btn" href={`#/chords/${chord.id.root}/${chord.id.quality}`}>Open in the chord library</a>
            </div>
          </section>
        ) : <p className="caption">Strum all the strings of one chord and let it ring for a second. Open and barre chords both work.</p>}
        <section className="history" aria-labelledby="hist">
          <h2 id="hist">Chords you played</h2>
          {history.length ? <><ol>{history.map((k, i) => <li key={i}>{label(k)}</li>)}</ol><button className="btn quiet" onClick={() => setHistory([])}>Clear</button></> : <p>Your last 16 chords appear here, in order.</p>}
        </section>
      </div>
    </>
  );
}

function Notes({ pick }: { pick: React.ReactNode }) {
  const { mic, note: heard } = useEngine();
  const strings = useStrings();
  const { naming, a4 } = useSettings();
  // The last string pulled on screen. It takes over the display until the real guitar plays again.
  const [touched, setTouched] = useState<{ id: number; midi: number; string: number; ringing: boolean } | null>(null);
  const fade = useRef(0);
  const small = useNarrow();
  const [history, setHistory] = useState<{ id: number; midi: number }[]>([]);
  useEffect(() => { if (heard) { setTouched(null); setHistory((h) => [...h, { id: heard.id, midi: heard.midi }].slice(-24)); } }, [heard?.id, heard?.midi]);
  useEffect(() => () => window.clearTimeout(fade.current), []);
  const plucked = (string: number, midi: number) => {
    const id = performance.now();
    setTouched({ id, midi, string, ringing: true });
    setHistory((h) => [...h, { id, midi }].slice(-24));
    window.clearTimeout(fade.current);
    fade.current = window.setTimeout(() => setTouched((t) => t && { ...t, ringing: false }), 2600);
  };

  const micOn = mic === 'on';
  const note = strings.strumming ? null : touched ? { ...touched, freq: midiToFreq(touched.midi, a4), cents: 0 } : heard;
  // With the mic off, the mic button comes back once the string has gone quiet.
  const on = micOn || !!touched?.ringing;
  const spot = touched && touched.midi === STANDARD[touched.string] ? { string: touched.string, fret: 0 } : note ? easiestPosition(note.midi) : null;
  const live = on && !!note?.ringing;
  const also = note && pcAlsoCalled(note.midi, naming);
  const cents = note ? Math.round(note.cents) : 0;
  return (
    <>
      <h1 className="sr">Listen</h1>
      {/* The gauge and the glow are for the real guitar. Strings played on screen are always in tune. */}
      <Soundboard cents={on && note && !touched ? note.cents : null} live={live && !touched} inTune={live && !touched && Math.abs(cents) <= 5} activeString={live && spot && !touched ? spot.string : null} onPluck={plucked} {...strings.board}>
        {strings.strumming ? <ChordNow /> : !on ? <MicPrompt what={strings.pick ? 'Slide across the strings to strum.' : strings.musical ? 'Pull any string, again and again, to play the tune.' : 'Pull a string and let go, or play your own guitar.'} /> : !note ? <p className="hint">Listening. Play a note.</p> : (
          <div className={live ? '' : 'faded'}>
            <p className="big"><NoteName pc={note.midi} naming={naming} /></p>
            <p className="where">{spot ? `String ${6 - spot.string}, ${spot.fret ? `fret ${spot.fret}` : 'open'}` : 'Below the lowest string'}</p>
          </div>
        )}
      </Soundboard>
      <div className="page">
        <NowPlaying />
        {pick}
        <dl className="facts">
          <div><dt>Note</dt><dd>{on && note ? `${pcName(note.midi, naming)}${octaveOf(note.midi)}` : '–'}{on && also && <small> or {also}</small>}</dd></div>
          <div><dt>Frequency</dt><dd>{on && note ? `${note.freq.toFixed(1)} Hz` : '–'}</dd></div>
          <div><dt>Tuning</dt><dd>{!on || !note ? '–' : Math.abs(cents) <= 5 ? 'In tune' : `${Math.abs(cents)} cents ${cents < 0 ? 'flat' : 'sharp'}`}</dd></div>
        </dl>
        <Fretboard midi={on && note ? note.midi : null} main={spot} frets={small ? 9 : 15} naming={naming} live={live} />
        <p className="caption">Named dots are the exact note you played. Small dots are the same note in another octave.</p>
        <section className="history" aria-labelledby="hist">
          <h2 id="hist">What you played</h2>
          {history.length ? (
            <>
              <ol>{history.map((n, i) => <li key={`${n.id}-${i}`}>{pcName(n.midi, naming)}<sub>{octaveOf(n.midi)}</sub></li>)}</ol>
              <button className="btn quiet" onClick={() => setHistory([])}>Clear</button>
            </>
          ) : <p>Your last 24 notes appear here, in order.</p>}
        </section>
      </div>
    </>
  );
}
