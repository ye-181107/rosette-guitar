import { useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { Play } from 'lucide-react';
import { load, loadMap, save } from '../lib/settings';
import { addAnchor, beatAt, isAnchor, timeOf, videoId, type Anchor } from '../lib/sync';
import { Seg } from './Seg';

interface YT { playVideo(): void; pauseVideo(): void; seekTo(s: number, ahead: boolean): void; getCurrentTime(): number; getPlayerState(): number; setPlaybackRate(r: number): void; getPlaybackRate(): number; destroy(): void }
interface YTApi { Player: new (el: HTMLElement, o: object) => YT }
declare global { interface Window { YT?: YTApi; onYouTubeIframeAPIReady?: () => void } }

let api: Promise<YTApi> | null = null;
/** YouTube's own player code. It is only fetched once you ask for a recording. */
function youtube() {
  return (api ??= new Promise<YTApi>((ok, no) => {
    if (window.YT?.Player) { ok(window.YT); return; }
    window.onYouTubeIframeAPIReady = () => ok(window.YT!);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    const fail = () => { api = null; s.remove(); no(new Error('offline')); };
    s.onerror = fail;
    // A blocker can stop the second half of YouTube's code without any error, so do not wait for ever.
    window.setTimeout(() => { if (!window.YT?.Player) fail(); }, 15000);
    document.head.append(s);
  }));
}

export interface RecordingHandle { goTo: (beat: number) => void }
interface Saved { video: string; anchors: Anchor[] }
/** Start of each chord and each section, in beats from the start of the song. */
interface Props { songId: string; video?: string; bpm: number; starts: number[]; end: number; sections: { name: string; start: number; end: number }[]; section: number; loop: boolean; onAt: (chord: number) => void;
  /** Where the song is now, in beats, and how fast it plays. Null while the timing is not known. */
  onBeat: (beat: number | null, rate: number) => void;
  /** What moves along with the song. It sits right under the video. */
  children: ReactNode; ref: Ref<RecordingHandle> }

/** Plays the real recording and moves the chords along with it. */
export function Recording({ songId, video, bpm, starts, end, sections, section, loop, onAt, onBeat, children, ref }: Props) {
  const id = useId();
  const [saved, setSaved] = useState<Saved>(() => loadMap<Saved>('sync', (s) => typeof s.video === 'string' && s.anchors.every(isAnchor))[songId] ?? { video: video ?? '', anchors: [] });
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [rate, setRate] = useState('1');
  const [link, setLink] = useState('');
  const [until, setUntil] = useState<number | null>(null);
  const [tapped, setTapped] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const player = useRef<YT | null>(null);
  // YouTube reports its time only a few times a second, so the clock runs on in between.
  const clock = useRef({ said: -1, at: 0 });
  const live = useRef({ saved, loop, section, sections, starts, end, bpm, onAt, onBeat });
  live.current = { saved, loop, section, sections, starts, end, bpm, onAt, onBeat };
  const keep = (s: Saved) => { setSaved(s); save('sync', { ...load('sync', {}), [songId]: s }); };

  const time = () => {
    const p = player.current!, said = p.getCurrentTime(), now = performance.now(), c = clock.current;
    if (said !== c.said) { c.said = said; c.at = now; }
    return said + (p.getPlayerState() === 1 ? Math.min(0.6, (now - c.at) / 1000) * p.getPlaybackRate() : 0);
  };

  useEffect(() => {
    if (!open || !saved.video) return;
    let gone = false, raf = 0, chord = -1, last = -Infinity;
    const el = document.createElement('div');
    holder.current!.replaceChildren(el);
    setReady(false); setError('');
    youtube().then((yt) => {
      if (gone) return;
      player.current = new yt.Player(el, {
        host: 'https://www.youtube-nocookie.com', videoId: saved.video, width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => { if (gone) return; setReady(true); player.current!.setPlaybackRate(+rate); player.current!.playVideo(); },
          onError: () => { if (!gone) setError('YouTube will not play this video here. Paste a link to another one below.'); },
        },
      });
    }, () => { if (!gone) { setError('YouTube could not be reached. Check your internet connection, then try again.'); setOpen(false); } });
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const p = player.current, s = live.current;
      if (!p?.getPlayerState || p.getPlayerState() !== 1 || !s.saved.anchors.length) return;
      let beat = beatAt(time(), s.saved.anchors, s.bpm);
      const here = s.sections[s.section];
      // YouTube corrects its clock by a few hundredths now and then. Do not let the music step back for that.
      if (beat < last && last - beat < 0.3) beat = last;
      last = beat;
      if (s.loop && beat >= here.end && beat < here.end + 4) { p.seekTo(Math.max(0, timeOf(here.start, s.saved.anchors, s.bpm)), true); return; }
      setUntil(beat < 0 ? Math.ceil(-beat) : null);
      s.onBeat(beat, p.getPlaybackRate());
      let i = 0;
      while (i + 1 < s.starts.length && s.starts[i + 1] <= beat + 0.02) i++;
      if (i !== chord) { chord = i; s.onAt(i); }
    };
    raf = requestAnimationFrame(tick);
    return () => { gone = true; cancelAnimationFrame(raf); try { player.current?.destroy(); } catch { /* it never loaded */ } player.current = null; live.current.onBeat(null, 1); };
  }, [open, saved.video]);
  useEffect(() => { if (ready) player.current?.setPlaybackRate(+rate); }, [rate, ready]);

  const mark = (beat: number) => { keep({ ...saved, anchors: addAnchor(saved.anchors, { t: time(), beat }) }); setTapped((n) => n + 1); };
  const tap = () => {
    if (!ready) return;
    if (!saved.anchors.length) return mark(0);
    const b = beatAt(time(), saved.anchors, bpm);
    mark(starts.reduce((best, s) => (Math.abs(s - b) < Math.abs(best - b) ? s : best), starts[0]));
  };
  const tapRef = useRef(tap); tapRef.current = tap;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 't' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as HTMLElement).closest('input, textarea, select')) tapRef.current(); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, []);
  useImperativeHandle(ref, () => ({ goTo: (beat) => { if (ready && saved.anchors.length) { player.current!.seekTo(Math.max(0, timeOf(beat, saved.anchors, bpm)), true); player.current!.playVideo(); } } }));

  const synced = saved.anchors.length > 0;
  const change = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const v = videoId(link);
    if (!v) { setError('That is not a YouTube link. Copy the address of the video and paste it here.'); return; }
    keep({ video: v, anchors: [] }); setLink(''); setError(''); setOpen(true);
  };
  return (
    <section className="recording" aria-label="Real recording">
      <div className="video">
        {open && saved.video ? <div ref={holder} className="video-box" /> : saved.video
          ? <button className="video-start" onClick={() => setOpen(true)}><Play size={34} aria-hidden /><strong>Play the real recording</strong><small>Opens YouTube’s player here</small></button>
          : <div className="video-start"><strong>No recording yet</strong><small>Paste a YouTube link below to play along with it.</small></div>}
      </div>
      <div className="sync">
        {error && <p className="bad" role="alert">{error}</p>}
        {open && ready && <>
          <p role="status">{!synced ? <><strong>Listen for the first chord.</strong> Press Tap at the moment it starts. The chords and the strumming then follow the song.</> : until ? <strong>Starts in {until}</strong> : <><strong>The chords and the strumming follow the song.</strong> If they come early or late, press Tap right on a chord change.</>}</p>
          <div className="row-btns">
            <button className={`btn tap ${synced ? '' : 'primary'}`} onClick={tap}>Tap <kbd>T</kbd></button>
            {synced && <button className="btn quiet" onClick={() => { keep({ ...saved, anchors: [] }); setTapped(0); onBeat(null, 1); }}>Start the timing over</button>}
          </div>
          {tapped > 0 && synced && <p className="caption">Saved. {saved.anchors.length < 3 ? 'A few more taps during the song make it follow more closely.' : `${saved.anchors.length} taps saved for this song.`}</p>}
          <div className="now-per"><span aria-hidden>Speed</span><Seg label="Recording speed" value={rate} options={[['0.5', '50%'], ['0.75', '75%'], ['1', '100%']]} onChange={setRate} /></div>
        </>}
      </div>
      {children}
      <div className="sync more">
        {open && ready && synced && <details><summary>The chords are in the wrong part of the song</summary><p>Press a part at the moment it starts in the recording.</p><div className="row-btns">{sections.map((s, i) => <button key={i} className="btn" onClick={() => mark(s.start)}>{s.name}</button>)}</div></details>}
        <details open={!saved.video || undefined}><summary>Use another video</summary>
          <form className="find" onSubmit={change}><label htmlFor={id}>YouTube link</label><div><input id={id} value={link} autoComplete="off" onChange={(e) => setLink(e.target.value)} /><button className="btn">Use it</button></div></form>
        </details>
      </div>
    </section>
  );
}
