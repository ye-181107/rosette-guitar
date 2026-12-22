import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react';
import { ChordDiagram } from '../components/ChordDiagram';
import { Recording, type RecordingHandle } from '../components/Recording';
import { Seg } from '../components/Seg';
import { SoloTab } from '../components/SoloTab';
import { StrumStrip } from '../components/StrumStrip';
import { ChordFollower } from '../lib/chroma';
import { chordKey, qualityOf, voicingNotes, voicings, type ChordId } from '../lib/chords';
import { engine, frameChroma, Sequencer, strokeBuffer, useEngine, useFrames } from '../lib/engine';
import { pcName, STANDARD } from '../lib/notes';
import { patternOf, PATTERNS } from '../lib/rhythm';
import { load, loadList, loadMap, save, useSettings } from '../lib/settings';
import { isTab, readSolo } from '../lib/tab';
import { TONES } from '../lib/tones';
import { parseSections, SONGS, type SoloNote, type Song } from '../lib/songs';

type Stored = Pick<Song, 'id' | 'title' | 'artist' | 'bpm' | 'pattern'> & { source: string };
const revive = (s: Stored): Song => ({ ...s, key: '', shift: 0, notes: [], own: true, sections: parseSections(s.source).sections });
const isStored = (s: Stored) => [s.id, s.title, s.artist, s.pattern, s.source].every((v) => typeof v === 'string') && s.bpm >= 20 && s.bpm <= 300 && !parseSections(s.source).error;
const tabsOf = (songId: string) => Object.fromEntries(Object.entries(loadMap<Record<string, SoloNote[]>>('tabs', (t) => !Array.isArray(t))[songId] ?? {}).filter(([, notes]) => isTab(notes)));
const midiOf = (n: SoloNote) => STANDARD[6 - n.string] + n.fret;
type Mode = 'real' | 'play' | 'wait' | 'solo';

export function Songs() {
  const [own, setOwn] = useState<Stored[]>(() => loadList('songs', isStored));
  const [id, setId] = useState(() => load('song', SONGS[0].id));
  const [editing, setEditing] = useState<Stored | null>(null);
  const songs = [...SONGS, ...own.map(revive)];
  const song = songs.find((s) => s.id === id) ?? songs[0];
  const open = (next: string) => { setId(next); save('song', next); setEditing(null); };
  const store = (list: Stored[]) => { setOwn(list); save('songs', list); };
  const blank = (): Stored => ({ id: `own-${Date.now()}`, title: '', artist: '', bpm: 80, pattern: 'campfire', source: 'Verse x2: G D Am C\nChorus x2: C G D D' });
  return (
    <div className="page songs">
      <h1 className="sr">Songs</h1>
      <div className="song-list" role="group" aria-label="Songs">
        {songs.map((s) => <button key={s.id} aria-pressed={!editing && s.id === song.id} onClick={() => open(s.id)}><strong>{s.title}</strong><span>{s.artist || 'Your song'}</span></button>)}
        <button className="add" onClick={() => setEditing(blank())}><Plus size={18} aria-hidden />Add a song</button>
      </div>
      {editing
        ? <Editor key={editing.id} start={editing} onCancel={() => setEditing(null)} onSave={(s) => { store([...own.filter((o) => o.id !== s.id), s]); open(s.id); }} />
        : <Player key={song.id + (song.source ?? '')} song={song}
            onCopy={() => setEditing({ id: `own-${Date.now()}`, title: `${song.title} (my version)`, artist: song.artist, bpm: song.bpm, pattern: song.pattern, source: song.source ?? '' })}
            onEdit={song.own ? () => setEditing(own.find((o) => o.id === song.id)!) : undefined}
            onDelete={song.own ? () => { if (confirm(`Delete "${song.title}"? This cannot be undone.`)) { store(own.filter((o) => o.id !== song.id)); open(SONGS[0].id); } } : undefined} />}
    </div>
  );
}

function Editor({ start, onSave, onCancel }: { start: Stored; onSave: (s: Stored) => void; onCancel: () => void }) {
  const [s, setS] = useState(start);
  const [tried, setTried] = useState(false);
  const { error } = parseSections(s.source);
  const problem = !s.title.trim() ? 'Give the song a title.' : error;
  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!problem) onSave({ ...s, title: s.title.trim() }); }}>
      <h2>{start.title ? 'Edit song' : 'Add a song'}</h2>
      <div className="two">
        <label className="field">Title<input value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} /></label>
        <label className="field">Artist<input value={s.artist} onChange={(e) => setS({ ...s, artist: e.target.value })} /></label>
        <label className="field"><span className="row">Speed <output>{s.bpm} bpm</output></span><input type="range" min="40" max="180" value={s.bpm} onChange={(e) => setS({ ...s, bpm: +e.target.value })} /></label>
        <label className="field">Strumming<select value={s.pattern} onChange={(e) => setS({ ...s, pattern: e.target.value })}>{PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      </div>
      <label className="field">Sections and chords
        <textarea rows={8} value={s.source} spellCheck={false} onChange={(e) => setS({ ...s, source: e.target.value })} />
        <small>One section per line: a name, a colon, then the chords. Each chord lasts 4 beats. Write G*2 for 2 beats and "Verse x4:" to repeat a section.</small>
      </label>
      {tried && problem && <p className="bad" role="alert">{problem}</p>}
      <div className="row-btns"><button className="btn primary">Save song</button><button type="button" className="btn quiet" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

/** Lets you paste the real solo or riff for a section from any tab site. */
function AddTab({ section, has, onSave }: { section: string; has: boolean; onSave: (n: SoloNote[] | null) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  if (!open) return <div className="row-btns"><button className="btn quiet" onClick={() => setOpen(true)}>{has ? 'Replace the tab' : `Add the tab for ${section}`}</button>{has && <button className="btn quiet" onClick={() => { if (confirm(`Remove the tab for ${section}?`)) onSave(null); }}>Remove it</button>}</div>;
  return (
    <form className="add-riff" onSubmit={(e) => { e.preventDefault(); const r = readSolo(text); if (r.error) { setError(r.error); return; } setOpen(false); setText(''); setError(''); onSave(r.notes); }}>
      <label htmlFor="tab-text">Tab for {section}</label>
      <textarea id="tab-text" rows={8} value={text} spellCheck={false} wrap="off" placeholder={'e|-----------|\nB|-----------|\nG|-----------|\nD|-----------|\nA|-----------|\nE|-----------|'} aria-invalid={!!error} aria-describedby="tab-help" onChange={(e) => { setText(e.target.value); setError(''); }} />
      <p id="tab-help" className={error ? 'bad' : 'caption'} role={error ? 'alert' : undefined}>{error || 'Find the solo on a tab site, copy all six lines and paste them here. Then the site takes you through it note by note.'}</p>
      <div className="row-btns"><button className="btn primary">Save the tab</button><button type="button" className="btn quiet" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

const pageClock = () => performance.now() / 1000;
interface Event { section: number; chord: number; start: number; beats: number; id: ChordId }
function Player({ song, onCopy, onEdit, onDelete }: { song: Song; onCopy: () => void; onEdit?: () => void; onDelete?: () => void }) {
  const { mic, note } = useEngine();
  const { naming } = useSettings();
  const [mode, setMode] = useState<Mode>('real');
  const [speed, setSpeed] = useState(70);
  const [loop, setLoop] = useState(false);
  const [strums, setStrums] = useState(true);
  const [tabs, setTabs] = useState<Record<string, SoloNote[]>>(() => tabsOf(song.id));
  const recording = useRef<RecordingHandle>(null);
  const [down, setDown] = useState(false);
  const [patternId, setPatternId] = useState(song.pattern);
  const [running, setRunning] = useState(false);
  const [at, setAt] = useState(0);
  const [now, setNow] = useState<{ step: number; at: number } | null>(null);
  /** The strum the recording has got to. Its time is counted on the page's own clock. */
  const [heard, setHeard] = useState<{ step: number; at: number; seconds: number; count: number } | null>(null);
  const [beat, setBeat] = useState(0);
  const [soloAt, setSoloAt] = useState(0);
  const pattern = patternOf(patternId);
  const shift = down ? song.shift : 0;
  const bpm = Math.round((song.bpm * speed) / 100);
  const stepSeconds = 60 / bpm / pattern.stepsPerBeat;

  const { events, firsts } = useMemo(() => {
    const events: Event[] = [], firsts: number[] = [];
    let start = 0;
    song.sections.forEach((s, section) => {
      firsts.push(events.length);
      for (let r = 0; r < s.repeat; r++) s.chords.forEach((c, chord) => { events.push({ section, chord: r * s.chords.length + chord, start, beats: c.beats, id: c.id }); start += c.beats; });
    });
    return { events, firsts };
  }, [song]);
  const here = events[at], section = song.sections[here.section], solo = tabs[section.name];
  const keepTab = (notes: SoloNote[] | null) => { const next = { ...tabs }; if (notes) next[section.name] = notes; else delete next[section.name]; setTabs(next); save('tabs', { ...load('tabs', {}), [song.id]: next }); setSoloAt(0); setRunning(false); if (!notes) setMode('real'); else setMode('solo'); };
  const next = events[at + 1] ?? null;
  const name = (id: ChordId) => pcName(id.root, naming) + qualityOf(id.quality).label;
  const sectionEnd = (i: number) => (i + 1 < firsts.length ? firsts[i + 1] : events.length);
  const jump = (i: number) => { setRunning(false); setAt(firsts[i]); setBeat(0); setSoloAt(0); recording.current?.goTo(events[firsts[i]].start); if (mode === 'solo' && !tabs[song.sections[i].name]) setMode('real'); };

  useEffect(() => {
    if (!running || mode !== 'play') return;
    const per = pattern.stepsPerBeat, bar = pattern.steps.length;
    const from = events[at].start * per;
    const loopStart = events[firsts[here.section]].start * per;
    const last = events[sectionEnd(here.section) - 1], loopEnd = (last.start + last.beats) * per;
    const all = events[events.length - 1], songEnd = (all.start + all.beats) * per;
    const countIn = 4 * per;
    // Position in the song for a running step, or null once it is over.
    const place = (s: number) => {
      const p = from + s - countIn;
      if (loop) return p < loopEnd ? p : loopStart + ((p - loopEnd) % (loopEnd - loopStart));
      return p < songEnd ? p : null;
    };
    const eventAt = (p: number) => { let i = events.length - 1; while (events[i].start * per > p) i--; return i; };
    const seq = new Sequencer(60 / bpm / per, (s, time, q) => {
      if (s < countIn) { if (s % per === 0) q.click(time, s === 0); return; }
      const p = place(s);
      if (p === null) return;
      const e = events[eventAt(p)], inSection = p - events[firsts[e.section]].start * per;
      if (inSection % per === 0) q.click(time, inSection % bar === 0);
      const st = pattern.steps[inSection % bar];
      if (strums && st.stroke) q.play(strokeBuffer(voicings(e.id)[0], st.stroke, st.accent, shift), time);
    }, (s, time) => {
      if (s < countIn) { setBeat(-4 + Math.floor(s / per)); return; }
      const p = place(s);
      if (p === null) { setRunning(false); setAt(0); setBeat(0); return; }
      const i = eventAt(p);
      setAt(i); setBeat(p / per);
      setNow({ step: (p - events[firsts[events[i].section]].start * per) % bar, at: time });
    });
    seq.start();
    return () => { seq.stop(); setNow(null); };
  }, [running, mode, bpm, loop, strums, patternId, shift]);

  // Wait for me: move on once the chord has been heard.
  const follower = useRef<{ at: number; shift: number; f: ChordFollower } | null>(null);
  useFrames((f) => {
    if (!running || mode !== 'wait') return;
    if (follower.current?.at !== at || follower.current.shift !== shift) {
      const notes = (e: Event) => voicingNotes(voicings(e.id)[0]).map((n) => n.midi);
      const prev = events[at - 1];
      follower.current = { at, shift, f: new ChordFollower(notes(here), prev && chordKey(prev.id) !== chordKey(here.id) ? notes(prev) : null) };
    }
    if (!follower.current.f.push(frameChroma(f, shift), f.dtMs)) return;
    // Two identical chords in a row sound like one, so step over them together.
    let i = at + 1;
    while (i < events.length && chordKey(events[i].id) === chordKey(here.id)) i++;
    if (loop && i >= sectionEnd(here.section)) i = firsts[here.section];
    if (i >= events.length) { setRunning(false); setAt(0); } else setAt(i);
  });

  // Solo: move on once the right note has been heard.
  useEffect(() => {
    if (!running || mode !== 'solo' || !solo || !note?.ringing) return;
    if (note.midi !== midiOf(solo[soloAt]) + shift) return;
    if (soloAt + 1 < solo.length) setSoloAt(soloAt + 1); else { setSoloAt(0); if (!loop) setRunning(false); }
  }, [note?.id, note?.midi]);

  const followBeat = (beat: number | null, rate: number) => {
    const end = events[events.length - 1], per = pattern.stepsPerBeat;
    if (beat === null || beat < 0 || beat >= end.start + end.beats) { setHeard(null); return; }
    let i = 0;
    while (i + 1 < events.length && events[i + 1].start <= beat + 0.02) i++;
    // Every section begins with the first strum of the pattern.
    const seconds = 60 / song.bpm / per / rate, exact = (beat + 0.02 - events[firsts[events[i].section]].start) * per, count = Math.floor(exact), step = count % pattern.steps.length;
    setHeard((h) => (h && h.count === count && h.step === step && h.seconds === seconds ? h : { step, count, seconds, at: performance.now() / 1000 - (exact - count) * seconds }));
  };
  const needsMic = (mode === 'wait' || mode === 'solo') && mic !== 'on';
  const countingIn = running && mode === 'play' && beat < 0;
  const soloNote = solo?.[soloAt];
  return (
    <article>
      <div className="song-head">
        <div><h2>{song.title}</h2><p>{[song.artist, song.key, `${song.bpm} bpm`].filter(Boolean).join(', ')}</p></div>
        <div className="row-btns">
          {onEdit && <button className="btn" onClick={onEdit}><Pencil size={16} aria-hidden />Edit</button>}
          {onDelete && <button className="btn" onClick={onDelete}><Trash2 size={16} aria-hidden />Delete</button>}
          {!onEdit && <button className="btn" onClick={onCopy}><Copy size={16} aria-hidden />Make my own version</button>}
        </div>
      </div>
      <Seg label="How to practise" value={mode} options={[['real', 'Real recording'], ['play', 'Practise with a click'], ['wait', 'Wait for me'], ...(solo ? [['solo', 'Learn the tab'] as const] : [])]} onChange={(m) => { setRunning(false); setMode(m); setSoloAt(0); }} />
      {mode === 'real' && <Recording ref={recording} songId={song.id} video={song.video} bpm={song.bpm} starts={events.map((e) => e.start)} end={events[events.length - 1].start + events[events.length - 1].beats} section={here.section} loop={loop} onAt={setAt} onBeat={followBeat}
        sections={song.sections.map((s, i) => { const last = events[sectionEnd(i) - 1]; return { name: s.name, start: events[firsts[i]].start, end: last.start + last.beats }; })}>
        <div className="follow">
          <dl><div className="is-now"><dt>Now</dt><dd>{name(here.id)}</dd></div><div><dt>Next</dt><dd>{next ? name(next.id) : 'End'}</dd></div></dl>
          <StrumStrip pattern={pattern} now={heard} stepSeconds={heard?.seconds ?? 1} clock={pageClock} />
        </div>
      </Recording>}
      {mode === 'real' && song.shift !== 0 && <p className="caption">This recording is tuned half a step down. To match it, open the <a href="#/tuner">Tuner</a> and choose Half step down.</p>}
      <div className="sections" role="group" aria-label="Song sections">
        {song.sections.map((s, i) => <button key={i} aria-pressed={i === here.section} onClick={() => jump(i)}>{s.name}</button>)}
      </div>
      <div className="stage">
        <div className="now-next">
          <div className="is-now"><p>Now</p><h3>{name(here.id)}</h3><ChordDiagram voicing={voicings(here.id)[0]} label={`${name(here.id)} shape`} /></div>
          <div><p>Next</p><h3>{next ? name(next.id) : 'End'}</h3>{next && <ChordDiagram voicing={voicings(next.id)[0]} label={`${name(next.id)} shape`} />}</div>
        </div>
        <div className="chart">
          <ol className="grid" aria-label={`Chords in ${section.name}`}>
            {events.slice(firsts[here.section], sectionEnd(here.section)).map((e, i) => {
              const index = firsts[here.section] + i;
              return <li key={i} style={{ gridColumn: `span ${Math.min(8, e.beats)}` }} className={index === at ? 'now' : ''} aria-current={index === at || undefined}><button onClick={() => { setRunning(false); setAt(index); recording.current?.goTo(e.start); }}>{name(e.id)}</button></li>;
            })}
          </ol>
          {solo && <SoloTab notes={solo} at={mode === 'solo' ? soloAt : -1} perBar={Infinity} />}
          {mode === 'play' && <StrumStrip pattern={pattern} now={now} stepSeconds={stepSeconds} />}
          {mode !== 'real' && <div className="transport">
            <button className="btn primary" disabled={needsMic} onClick={() => { engine.context(); if (!running && mode === 'solo') setSoloAt(0); setRunning(!running); }}>
              {running ? <Square size={18} aria-hidden /> : <Play size={18} aria-hidden />}{running ? 'Stop' : 'Start'}
            </button>
            {mode === 'solo' && soloNote && <button className="btn" onClick={() => engine.playNote(midiOf(soloNote) + shift)}>Hear this note</button>}
            {mode === 'play' && <label className="field grow"><span className="row">Speed <output>{speed}%, {bpm} bpm</output></span><input type="range" min="40" max="110" step="5" value={speed} onChange={(e) => setSpeed(+e.target.value)} /></label>}
          </div>}
          {mode !== 'real' && <div className="feedback" role="status">
            {needsMic ? <><p>This mode listens to your guitar.</p><button className="btn" onClick={() => engine.start()}>Turn on the mic</button></>
              : countingIn ? <p><strong>Count-in: {beat + 5}</strong></p>
              : mode === 'wait' ? <p>{running ? `Strum ${name(here.id)}. The song moves on when it hears the chord.` : 'No clock here. The song waits until you have played each chord.'}</p>
              : mode === 'solo' && soloNote ? <p>{running ? `Play string ${soloNote.string}, ${soloNote.fret ? `fret ${soloNote.fret}` : 'open'} (${pcName(midiOf(soloNote), naming)}).${note?.ringing && note.midi !== midiOf(soloNote) + shift ? ` You played ${pcName(note.midi, naming)}.` : ''}` : 'Go through the tab one note at a time, at your own speed.'}</p>
              : <p>You get four clicks, then a simple guide guitar plays the chords. It is for slow practice and does not copy the record.</p>}
          </div>}
          <div className="transport">
            <label className="check-label"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />Repeat this section</label>
            {mode === 'play' && <label className="check-label"><input type="checkbox" checked={strums} onChange={(e) => setStrums(e.target.checked)} />Play the guide guitar</label>}
            {mode !== 'real' && song.shift !== 0 && <label className="check-label"><input type="checkbox" checked={down} onChange={(e) => setDown(e.target.checked)} />My guitar is tuned half a step down</label>}
            {(mode === 'play' || mode === 'real') && <label className="field">Strumming<select value={patternId} onChange={(e) => { setPatternId(e.target.value); }}>{PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          </div>
          <AddTab key={section.name} section={section.name} has={!!solo} onSave={keepTab} />
        </div>
      </div>
      {song.tones && <section className="song-tones"><h3>Get the sound</h3><p>Record yourself playing it and hear your guitar with a sound that suits this song.</p><div className="row-btns">{TONES.filter((t) => song.tones!.includes(t.id)).map((t) => <a key={t.id} className="btn" href={`#/tones/${t.id}`}>{t.name}</a>)}</div></section>}
      {song.notes.length > 0 && <section className="song-notes"><h3>Good to know</h3><ul>{song.notes.map((n) => <li key={n}>{n}</li>)}<li>Chord lengths and the song order are simplified. If something does not match the record, make your own version and change it.</li></ul></section>}
    </article>
  );
}
