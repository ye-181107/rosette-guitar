import { useEffect, useRef, useState } from 'react';
import { Circle, Download, FolderOpen, Headphones, Play, Repeat, Square, Trash2 } from 'lucide-react';
import { Seg } from '../components/Seg';
import { Wave } from '../components/Wave';
import { parseChord, voicingNotes, voicings } from '../lib/chords';
import { Deck, TakeRecorder } from '../lib/deck';
import { engine, useEngine, useFrames } from '../lib/engine';
import { matchLevel } from '../lib/level';
import { midiToFreq } from '../lib/notes';
import { renderPluck, renderStrum } from '../lib/pluck';
import { encodeWav, renderTone, trim, type Take } from '../lib/rig';
import { load, loadList, save } from '../lib/settings';
import { clearTake, loadTake, saveTake } from '../lib/takes';
import { AMP, GROUPS, isTone, TONES, type Tone } from '../lib/tones';

const MAX_SECONDS = 300;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A short computer-made take, to try the tones before recording: a picked chord, two strums, then single notes. */
function sample(): Take {
  const sampleRate = 48000, beat = 60 / 84, out = new Float32Array(Math.ceil(sampleRate * (beat * 16 + 1)));
  const put = (d: Float32Array, at: number, g: number) => { const o = Math.floor(at * beat * sampleRate); for (let i = 0; i < d.length && o + i < out.length; i++) out[o + i] += d[i] * g; };
  const pluck = (midi: number, at: number, beats: number) => put(renderPluck(midiToFreq(midi), sampleRate, beats * beat, { seed: midi, velocity: 0.8 }), at, 0.8);
  const strum = (chord: string, at: number, beats: number) => put(renderStrum(voicingNotes(voicings(parseChord(chord)!)[0]).map((n) => midiToFreq(n.midi)), sampleRate, beats * beat, 0.022, at), at, 0.45);
  // Chords and single notes take turns. Played together through a loud amp they would only blur.
  [40, 47, 52, 55, 59, 55, 52, 47].forEach((m, k) => pluck(m, k * 0.5, 4 - k * 0.5 + 0.2));
  strum('C', 4, 2); strum('G', 6, 2);
  [[64, 1], [67, 1], [69, 1.5], [67, 0.5], [64, 1], [62, 1], [59, 2]].reduce((at, [m, beats]) => { pluck(m, at, beats + 0.1); return at + beats; }, 8);
  return { name: 'Sample', sampleRate, samples: out };
}

const KNOBS: { key: 'gain' | 'squeeze' | 'bass' | 'mid' | 'treble' | 'depth' | 'echo' | 'reverb'; label: string; min: number; max: number }[] = [
  { key: 'gain', label: 'Drive', min: 0, max: 1 }, { key: 'squeeze', label: 'Sustain', min: 0, max: 1 },
  { key: 'bass', label: 'Bass', min: -12, max: 12 }, { key: 'mid', label: 'Middle', min: -12, max: 12 }, { key: 'treble', label: 'Treble', min: -12, max: 12 },
  { key: 'depth', label: 'Effect', min: 0, max: 1 }, { key: 'echo', label: 'Echo', min: 0, max: 0.8 }, { key: 'reverb', label: 'Reverb', min: 0, max: 0.8 },
];
const MOD_NAME: Record<Tone['mod'], string> = { none: 'Effect', chorus: 'Chorus', phaser: 'Phaser', tremolo: 'Tremolo', vibrato: 'Wobble', flanger: 'Flanger', rotary: 'Spin', wah: 'Wah', autowah: 'Wah' };

type Status = 'idle' | 'recording' | 'playing' | 'live';
export function Tones() {
  const { mic } = useEngine();
  const [own, setOwn] = useState<Tone[]>(() => loadList('tones', isTone));
  const all = [...TONES, ...own];
  const [tone, setTone] = useState<Tone>(() => { const id = location.hash.split('/')[2] || load('tone', TONES[0].id); return all.find((t) => t.id === id) ?? TONES[0]; });
  const [take, setTake] = useState<Take | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [loop, setLoop] = useState(true);
  const [heard, setHeard] = useState<'tone' | 'original'>('tone');
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const [boost, setBoost] = useState(() => load('liveBoost', 6, (n) => n >= 1 && n <= 30));
  const [over, setOver] = useState(false);
  const [name, setName] = useState('');
  const deck = useRef<Deck>(null as unknown as Deck);
  deck.current ??= new Deck(tone);
  const rest = useRef(0);
  const recorder = useRef<TakeRecorder | null>(null);
  const meter = useRef<HTMLElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const howl = useRef(0);
  /** False once you have left the page. Starting the mic takes a moment, and nothing may begin after that. */
  const here = useRef(true);
  const original = all.find((t) => t.id === tone.id) ?? tone;
  const changed = KNOBS.some((k) => original[k.key] !== tone[k.key]);
  const duration = take ? take.samples.length / take.sampleRate : 0;

  useEffect(() => { let on = true; void loadTake().then((t) => { if (on && t) setTake((now) => now ?? t); }); return () => { on = false; }; }, []);
  useEffect(() => {
    const d = deck.current;
    here.current = true;
    d.onEnd = () => { rest.current = 0; setStatus('idle'); };
    // Leaving in the middle of a recording keeps what was played so far.
    return () => { here.current = false; d.stop(); void finish(); };
  }, []);
  // Tones of your own from before the amp was rebuilt would come out too loud or too quiet.
  useEffect(() => {
    if (own.every((t) => t.amp === AMP)) return;
    let on = true;
    void Promise.all(own.map(async (t) => (t.amp === AMP ? t : { ...t, level: await matchLevel(t), amp: AMP }))).then((next) => {
      if (!on) return;
      setOwn((now) => { const list = now.map((t) => next.find((n) => n.id === t.id) ?? t); save('tones', list); return list; });
      setTone((now) => { const n = next.find((x) => x.id === now.id); return n ? { ...now, level: n.level, amp: AMP } : now; });
    }).catch(() => { /* measured again next time */ });
    return () => { on = false; };
  }, []);
  // A link or the address bar can ask for another tone while this page is open.
  useEffect(() => {
    const follow = () => { const t = all.find((x) => x.id === location.hash.split('/')[2]); if (t) choose(t); };
    addEventListener('hashchange', follow); return () => removeEventListener('hashchange', follow);
  }, [own]);
  useEffect(() => deck.current.setTone(tone), [tone]);
  useEffect(() => deck.current.setLoop(loop), [loop]);
  useEffect(() => deck.current.setOriginal(heard === 'original'), [heard]);
  // Losing the mic ends whatever was using it. Picking another mic in Settings carries on with that one.
  useEffect(() => {
    if (status === 'recording' && mic !== 'on') void finish();
    if (status !== 'live') return;
    if (mic === 'on') { void live(); return; }
    deck.current.stop();
    if (mic !== 'starting') setStatus('idle');
  }, [mic]);

  const choose = (t: Tone) => { setTone(t); save('tone', t.id); history.replaceState(null, '', `#/tones/${t.id}`); setHeard('tone'); setName(''); };
  const use = (t: Take) => { rest.current = 0; setTake(t); setHeard('tone'); void saveTake(t); };
  const halt = () => { rest.current = deck.current.position(); deck.current.stop(); setStatus('idle'); };
  const play = (from = rest.current, t = take) => {
    if (!t) return;
    const length = t.samples.length / t.sampleRate;
    setProblem(''); setStatus('playing');
    void deck.current.playTake(t, from >= length - 0.1 ? 0 : from, loop).catch(() => { setStatus('idle'); setProblem('The sound did not start. Reload the page and try again.'); });
  };
  const ready = async () => { if (engine.getState().mic !== 'on') await engine.start(); return engine.getState().mic === 'on'; };

  const record = async () => {
    setProblem(''); deck.current.stop(); setStatus('idle'); setBusy('mic');
    const ok = await ready(), r = new TakeRecorder();
    if (!here.current) return;
    const started = ok && await r.start().catch(() => false);
    if (!here.current) { void r.stop(); return; }
    setBusy('');
    if (!started) { if (ok) setProblem('Recording did not start. Reload the page and try again.'); return; }
    recorder.current = r; setSeconds(0); setStatus('recording');
  };
  const finish = async () => {
    const r = recorder.current;
    if (!r) return;
    recorder.current = null; setStatus('idle');
    const sampleRate = engine.context().sampleRate, raw = await r.stop();
    if (raw.length < sampleRate * 0.5 || !raw.some((v) => Math.abs(v) > 0.002)) { setProblem('That recording was silent or too short. Check the mic in Settings, move closer to the guitar and try again.'); return; }
    const t: Take = { name: 'My recording', sampleRate, samples: trim(raw, sampleRate) };
    use(t); if (here.current) play(0, t);
  };
  const live = async () => {
    setProblem(''); deck.current.stop(); setBusy('mic');
    const on = await ready();
    if (!here.current) return;
    const ok = on && await deck.current.playLive(boost).catch(() => false);
    setBusy(''); setStatus(ok ? 'live' : 'idle'); howl.current = 0;
    if (on && !ok) setProblem('Live playing did not start. Press Play live to try again.');
  };
  const openFile = async (file: File | undefined) => {
    if (!file) return;
    halt(); setProblem(''); setBusy('file');
    try {
      const buffer = await engine.context().decodeAudioData(await file.arrayBuffer());
      const n = Math.min(buffer.length, buffer.sampleRate * MAX_SECONDS), samples = new Float32Array(n);
      for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < n; i++) samples[i] += d[i] / buffer.numberOfChannels; }
      if (!samples.some((v) => Math.abs(v) > 0.001)) setProblem(`"${file.name}" is silent.`);
      else { use({ name: file.name.replace(/\.[^.]+$/, ''), sampleRate: buffer.sampleRate, samples }); if (buffer.length > n) setProblem('That file is long, so only the first 5 minutes were opened.'); }
    } catch { setProblem(`"${file.name}" could not be opened. Try an MP3, WAV or M4A file.`); }
    setBusy('');
  };
  const download = async () => {
    if (!take) return;
    setBusy('save');
    try {
      const b = heard === 'original' ? null : await renderTone(take, tone);
      const url = URL.createObjectURL(encodeWav(b ? [b.getChannelData(0), b.getChannelData(1)] : [take.samples], take.sampleRate));
      const a = document.createElement('a'); a.href = url; a.download = `${take.name} - ${b ? tone.name : 'original'}.wav`.replace(/[\\/:*?"<>|]/g, ''); a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { setProblem('The file could not be made. Try a shorter recording.'); }
    setBusy('');
  };
  const keep = () => {
    const label = name.trim() || `${original.name} (mine)`;
    const t: Tone = { ...tone, id: `own-${Date.now()}`, name: label, group: 'My tones', about: `Based on ${original.name}.`, own: true, amp: AMP };
    const next = [...own, t]; setOwn(next); save('tones', next); choose(t);
  };
  const drop = () => { if (!confirm(`Delete the tone "${tone.name}"? This cannot be undone.`)) return; const next = own.filter((t) => t.id !== tone.id); setOwn(next); save('tones', next); choose(TONES[0]); };

  useFrames((f) => {
    if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(f.level) * 1.6)})`;
    if (status === 'recording' && recorder.current) { const s = recorder.current.seconds; if (Math.floor(s) !== seconds) setSeconds(Math.floor(s)); if (s >= MAX_SECONDS) void finish(); }
    if (status === 'live') {
      // Speakers feeding back into the mic only ever get louder. A guitar note fades.
      howl.current = f.level > 0.22 ? howl.current + f.dtMs : 0;
      if (howl.current > 700) { deck.current.stop(); setStatus('idle'); setProblem('Stopped, because the speakers were feeding back into the mic. Use headphones for live playing.'); }
    }
  });

  const groups = [...(own.length ? ['My tones'] : []), ...GROUPS];
  return (
    <div className="page tones" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (status !== 'recording') void openFile(e.dataTransfer.files[0]); }}>
      <h1>Make your acoustic sound electric</h1>
      <section className={`deck ${over ? 'is-over' : ''}`} aria-label="Recording">
        {status === 'recording' ? (
          <div className="deck-empty"><p className="rec-time"><i aria-hidden />{clock(seconds)}</p><p>Recording. Play close to the mic, then press Stop.</p></div>
        ) : status === 'live' ? (
          <div className="deck-empty"><p className="deck-title">You are playing through {tone.name}</p><p>There is a short delay between your fingers and the sound. That is normal in a browser, and Bluetooth headphones make it longer.</p></div>
        ) : take ? (
          <Wave samples={take.samples} duration={duration} position={() => (deck.current.mode === 'take' ? deck.current.position() : rest.current)} onSeek={(s) => { rest.current = s; if (status === 'playing') play(s); }} />
        ) : (
          <div className="deck-empty"><p className="deck-title">Record your guitar, then pick a tone</p><p>You can also drop in a recording from your phone, or try the tones on a sample riff.</p></div>
        )}
        {(status === 'recording' || status === 'live') && <div className="meter" aria-hidden><i ref={meter as React.RefObject<HTMLElement>} /></div>}
        <div className="deck-row">
          {status === 'recording' ? <button className="btn brass" onClick={() => void finish()}><Square size={18} aria-hidden />Stop recording</button>
            : status === 'live' ? <button className="btn brass" onClick={halt}><Square size={18} aria-hidden />Stop live</button>
            : <>
              {take && <button className="btn brass" disabled={busy === 'mic'} onClick={() => (status === 'playing' ? halt() : play())}>{status === 'playing' ? <Square size={18} aria-hidden /> : <Play size={18} aria-hidden />}{status === 'playing' ? 'Stop' : 'Play'}</button>}
              <button className={`btn ${take ? 'dark' : 'brass'}`} disabled={busy !== ''} onClick={() => void record()}><Circle size={16} fill="currentColor" aria-hidden />{busy === 'mic' ? 'Starting' : take ? 'Record again' : 'Record'}</button>
              <button className="btn dark" disabled={busy !== ''} onClick={() => picker.current?.click()}><FolderOpen size={18} aria-hidden />{busy === 'file' ? 'Opening' : 'Open a file'}</button>
              {!take && <button className="btn dark" disabled={busy !== ''} onClick={() => { const t = sample(); use(t); play(0, t); }}>Try a sample</button>}
              <button className="btn dark" disabled={busy !== ''} onClick={() => void live()}><Headphones size={18} aria-hidden />Play live</button>
            </>}
          {take && status !== 'recording' && status !== 'live' && <span className="deck-name">{take.name}, {clock(duration)}</span>}
        </div>
        <input ref={picker} type="file" accept="audio/*,video/mp4,.m4a" hidden onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ''; }} />
      </section>
      {problem && <p className="bad" role="alert">{problem}</p>}
      <div className="transport">
        {take && status !== 'live' && status !== 'recording' && <>
          <Seg label="Compare" value={heard} options={[['tone', 'With tone'], ['original', 'Original']]} onChange={setHeard} />
          <label className="check-label"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /><Repeat size={18} aria-hidden />Repeat</label>
          <button className="btn" disabled={busy !== ''} onClick={() => void download()}><Download size={18} aria-hidden />{busy === 'save' ? 'Making the file' : 'Download'}</button>
          <button className="btn quiet" onClick={() => { halt(); rest.current = 0; setTake(null); void clearTake(); }}>Remove recording</button>
        </>}
        {status === 'live' && <label className="field grow"><span className="row">Mic boost <output>{boost}x</output></span><input type="range" min="1" max="30" value={boost} onChange={(e) => { setBoost(+e.target.value); save('liveBoost', +e.target.value); deck.current.setBoost(+e.target.value); }} /></label>}
        {status === 'idle' && <p className="caption">Play live needs headphones. With speakers it will squeal.</p>}
      </div>

      <div className="tone-area">
        <div className="tone-list">
          {groups.map((g) => (
            <section key={g} aria-label={g}>
              <h2>{g}</h2>
              <div>{all.filter((t) => t.group === g).map((t) => <button key={t.id} aria-pressed={t.id === tone.id} title={t.about} onClick={() => choose(t)}>{t.name}</button>)}</div>
            </section>
          ))}
        </div>
        <section className="amp" aria-labelledby="amp-name">
          <h2 id="amp-name">{tone.name}</h2>
          <p>{tone.about}</p>
          {KNOBS.filter((k) => k.key !== 'depth' || tone.mod !== 'none').map((k) => (
            <label key={k.key} className="field"><span className="row">{k.key === 'depth' ? MOD_NAME[tone.mod] : k.label}<output>{Math.round(((tone[k.key] - k.min) / (k.max - k.min)) * 10)}</output></span>
              <input type="range" min={k.min} max={k.max} step={(k.max - k.min) / 40} value={tone[k.key]} onChange={(e) => { setTone({ ...tone, [k.key]: +e.target.value }); setHeard('tone'); }} />
            </label>
          ))}
          {changed && <div className="amp-save">
            <label className="field">Name for your version<input value={name} maxLength={40} placeholder={`${original.name} (mine)`} onChange={(e) => setName(e.target.value)} /></label>
            <div className="row-btns"><button className="btn primary" onClick={keep}>Save as my tone</button><button className="btn quiet" onClick={() => setTone(original)}>Undo changes</button></div>
          </div>}
          {tone.own && !changed && <button className="btn" onClick={drop}><Trash2 size={16} aria-hidden />Delete this tone</button>}
        </section>
      </div>
    </div>
  );
}
