import { useEffect, useRef, useState } from 'react';
import { Check, Volume2 } from 'lucide-react';
import { MicPrompt } from '../components/MicPrompt';
import { NoteName } from '../components/NoteName';
import { Soundboard, stringY } from '../components/Soundboard';
import { engine, useEngine, useFrames } from '../lib/engine';
import { freqToMidi, nearestString, octaveOf, pcName, TUNINGS } from '../lib/notes';
import { setSettings, useSettings } from '../lib/settings';

const IN_TUNE = 4;
export function Tuner() {
  const { mic, note } = useEngine();
  const { naming, tuningId, a4 } = useSettings();
  const tuning = TUNINGS.find((t) => t.id === tuningId) ?? TUNINGS[0];
  const [locked, setLocked] = useState<number | null>(null);
  const [done, setDone] = useState<boolean[]>(Array(6).fill(false));
  const held = useRef({ string: -1, ms: 0 });

  const on = mic === 'on';
  const live = on && !!note?.ringing;
  const exact = note ? freqToMidi(note.freq, a4) : 0;
  const string = locked ?? (on && note ? nearestString(exact, tuning.midi) : null);
  // With one string chosen, an overtone of it still tells how far off it is.
  const off = string === null ? 0 : exact - tuning.midi[string], over = locked === null ? 0 : [12, 24].find((o) => Math.abs(off - o) < 0.6) ?? 0;
  const cents = on && note && string !== null ? (off - over) * 100 : null;
  const inTune = live && cents !== null && Math.abs(cents) <= IN_TUNE;

  useEffect(() => setDone(Array(6).fill(false)), [tuningId, a4]);
  useFrames((f) => {
    if (!live || string === null || cents === null) { held.current.ms = 0; return; }
    if (held.current.string !== string) held.current = { string, ms: 0 };
    held.current.ms = inTune ? held.current.ms + f.dtMs : 0;
    // A string counts as tuned after holding steady, and loses its tick if it drifts well away.
    if (held.current.ms > 450 && !done[string]) setDone((d) => d.map((v, i) => (i === string ? true : v)));
    else if (Math.abs(cents) > 12 && Math.abs(cents) < 150 && done[string]) setDone((d) => d.map((v, i) => (i === string ? false : v)));
  });

  const all = done.every(Boolean);
  const c = Math.round(cents ?? 0);
  const far = Math.abs(c) > 50;
  const advice = c < -IN_TUNE ? 'Too low. Tighten the string.' : c > IN_TUNE ? 'Too high. Loosen the string.' : 'In tune';
  return (
    <>
      <h1 className="sr">Tuner</h1>
      <Soundboard cents={cents} live={live} inTune={inTune} activeString={live ? string : null} notes={tuning.midi}
        pegs={
          <div className="pegs" role="group" aria-label="Strings">
            {tuning.midi.map((m, i) => (
              <button key={i} className={`peg ${string === i ? 'is-active' : ''} ${done[i] ? 'is-done' : ''}`} style={{ top: `${stringY(i) * 100}%` }}
                aria-pressed={locked === i} onClick={() => setLocked(locked === i ? null : i)}
                aria-label={`String ${6 - i}, ${pcName(m, naming)}${octaveOf(m)}${done[i] ? ', in tune' : ''}`}>
                {pcName(m, naming)}{done[i] && <Check size={15} strokeWidth={3} aria-hidden />}
              </button>
            ))}
          </div>
        }>
        {!on ? <MicPrompt what="Play one string at a time. The ring shows how far off it is." />
          : string === null || (!note && locked === null) ? <p className="hint">Listening. Play one string.</p> : (
            <div className={live ? '' : 'faded'}>
              <p className="big"><NoteName pc={tuning.midi[string]} naming={naming} /></p>
              <p className="where">{cents === null ? `Play string ${6 - string}` : advice}</p>
              {cents !== null && !inTune && <p className="cents">{far ? `${(Math.abs(c) / 100).toFixed(1)} half steps ${c < 0 ? 'flat' : 'sharp'}` : `${Math.abs(c)} cents ${c < 0 ? 'flat' : 'sharp'}`}</p>}
            </div>
          )}
      </Soundboard>
      <div className="page tuner-page">
        <p className="status" role="status">
          {all ? 'All six strings are in tune.' : locked !== null ? `Only string ${6 - locked} is being tuned. Press it again to go back to automatic.` : 'The tuner picks the string for you. Press a string to stay on it.'}
        </p>
        <div className="tuner-tools">
          <label className="field">Tuning
            <select value={tuning.id} onChange={(e) => { setSettings({ tuningId: e.target.value }); setLocked(null); }}>
              {TUNINGS.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.midi.map((m) => pcName(m, naming)).join(' ')})</option>)}
            </select>
          </label>
          <div className="refs" role="group" aria-label="Hear a string">
            <span>Hear a string</span>
            <div>{tuning.midi.map((m, i) => (
              <button key={i} className="btn" onClick={() => engine.playNote(m)} aria-label={`Hear string ${6 - i}, ${pcName(m, naming)}`}><Volume2 size={16} aria-hidden />{pcName(m, naming)}</button>
            ))}</div>
          </div>
        </div>
      </div>
    </>
  );
}
