import { useEffect, useId, useState, type ReactNode } from 'react';
import { Music, Shuffle } from 'lucide-react';
import { parseChord, qualityOf } from '../lib/chords';
import { engine } from '../lib/engine';
import { pcName, STANDARD, type NoteNaming } from '../lib/notes';
import { addRiff, anotherTune, chooseTune, nextNote, poolOf, readRiff, removeRiff, RIFFS, setMusical, setPer, setPick, SONG_TUNES, stringsOf, strumNote, useMusic } from '../lib/riffs';
import { useSettings } from '../lib/settings';
import { PickIcon } from './icons';
import { NoteName } from './NoteName';
import { Seg } from './Seg';

/** The two switches in the corners of the guitar. */
function Corner() {
  const { on, pick } = useMusic();
  return (
    <div className="corner">
      <button aria-pressed={pick} title="Slide across the strings to play them, without clicking" onClick={() => setPick(!pick)}><PickIcon size={18} />Pick</button>
      <button aria-pressed={on} title="Your plucks and strums play a song" onClick={() => setMusical(!on)}><Music size={18} aria-hidden />Musical</button>
    </div>
  );
}
/** What the guitar on screen should do, for the Soundboard. */
export function useStrings() {
  const { on, pick, tune } = useMusic();
  const strumming = on && pick;
  // Sounds are made one chord at a time in the background, before the pick needs them.
  useEffect(() => {
    if (!pick) return;
    const ids = (strumming ? [...new Set(tune.chords)].map(stringsOf) : [STANDARD]).map((notes, i) => window.setTimeout(() => engine.warm(notes), 30 + i * 90));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [pick, strumming, tune]);
  return { strumming, musical: on, pick, board: { picking: pick, tune: on && !pick ? nextNote : undefined, strumNote: strumming ? strumNote : undefined, corner: <Corner /> as ReactNode } };
}
const label = (chord: string, naming: NoteNaming) => { const c = parseChord(chord)!; return pcName(c.root, naming) + qualityOf(c.quality).label; };

/** The chord under the pick, big, for inside the sound hole. */
export function ChordNow() {
  const { tune, chord } = useMusic();
  const { naming } = useSettings();
  const chords = tune.chords ?? ['Em'], c = parseChord(chords[chord])!;
  return <><p className="big is-chord"><NoteName pc={c.root} naming={naming} suffix={qualityOf(c.quality).label} /></p><p className="where">Next: {label(chords[(chord + 1) % chords.length], naming)}</p></>;
}

/** Names the tune while musical mode is on, and lets you choose another. */
export function NowPlaying() {
  const music = useMusic();
  const { naming } = useSettings();
  const id = useId();
  const { on, pick, tune, step, chord, strums, per, own } = music;
  if (!on) return null;
  const options = (list: typeof SONG_TUNES) => list.map((t) => <option key={t.title} value={t.title}>{t.title}, {t.by}</option>);
  return (
    <section className="now-riff" aria-label="Musical mode">
      <div className="now-row">
        <div><label htmlFor={id}>{pick ? 'Song to strum' : 'Tune'}</label>
          <select id={id} value={tune.title} onChange={(e) => chooseTune(poolOf(music).find((t) => t.title === e.target.value)!)}>
            {!pick && own.length > 0 && <optgroup label="Your riffs">{options(own)}</optgroup>}
            {!pick && <optgroup label="Flashy riffs">{options(RIFFS)}</optgroup>}
            <optgroup label="Songs">{options(SONG_TUNES)}</optgroup>
          </select>
        </div>
        <button className="btn" onClick={anotherTune}><Shuffle size={18} aria-hidden />Another</button>
        {pick && <div className="now-per"><span aria-hidden>Strums per chord</span><Seg label="Strums per chord" value={String(per)} options={[['1', '1'], ['2', '2'], ['4', '4'], ['8', '8']]} onChange={(v) => setPer(+v)} /></div>}
      </div>
      {pick ? (
        <ol className="now-chords">{tune.chords!.map((c, i) => <li key={i} aria-current={i === chord ? 'true' : undefined}>{label(c, naming)}<i style={{ width: i === chord ? `${(Math.min(strums, per) / per) * 100}%` : 0 }} /></li>)}</ol>
      ) : <p>{step ? `Note ${step} of ${tune.notes.length}.` : 'Pull any string to start.'}{tune.chords ? ' This one is the song’s chords, picked one note at a time.' : ''}{tune.own && <button className="btn quiet" onClick={() => removeRiff(tune.title)}>Delete this riff</button>}</p>}
      {!pick && <AddRiff />}
    </section>
  );
}

function AddRiff() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  if (!open) return <button className="btn quiet" onClick={() => setOpen(true)}>Add a riff you know</button>;
  const submit = () => {
    const { notes, bad } = readRiff(text);
    if (bad) return setError(`"${bad}" is not a note. Write string:fret like 6:3, or a name like G2.`);
    if (notes.length < 2) return setError('Write at least two notes.');
    if (!name.trim()) return setError('Give your riff a name.');
    if ([...RIFFS, ...SONG_TUNES].some((t) => t.title === name.trim())) return setError('That name is taken. Try another one.');
    addRiff(name.trim(), notes); setOpen(false); setName(''); setText(''); setError('');
  };
  return (
    <form className="add-riff" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label htmlFor={`${id}n`}>Name</label><input id={`${id}n`} value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      <label htmlFor={`${id}t`}>Notes, as string:fret</label><textarea id={`${id}t`} rows={3} value={text} spellCheck={false} placeholder="6:0 6:3 5:0 5:2" aria-invalid={!!error} aria-describedby={`${id}h`} onChange={(e) => { setText(e.target.value); setError(''); }} />
      <p id={`${id}h`} className={error ? 'bad' : 'caption'} role={error ? 'alert' : undefined}>{error || 'Copy the numbers from any tab. 6:3 is the thickest string, fret 3. Open is 0.'}</p>
      <div className="row-btns"><button className="btn primary">Save and play</button><button type="button" className="btn quiet" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}
