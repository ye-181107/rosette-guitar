import { useEffect, useRef, useSyncExternalStore } from 'react';
import { chroma, CHROMA_WINDOW } from './chroma';
import { midiToFreq } from './notes';
import { createPitchFinder, NoiseGate, NoteTracker, PITCH_WINDOW, rms, type HeardNote } from './pitch';
import { renderPluck, renderStroke, renderStrum, type Stroke } from './pluck';
import { voicingNotes, type Voicing } from './chords';
import { getSettings, setSettings } from './settings';
import { OnsetDetector } from './rhythm';
import { addPractice } from './practice';
import { CHECK_RANGE, newNote } from './stringCheck';

export type MicStatus = 'off' | 'starting' | 'on' | 'error';
export interface EngineState { mic: MicStatus; error: string; note: HeardNote | null; devices: MediaDeviceInfo[] }
export interface Frame { samples: Float32Array; sampleRate: number; level: number; loud: boolean; dtMs: number; muted: boolean; onsets: number[] }

const CHECK_WINDOW = 8192;
const micError = (e: unknown) => {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return 'The browser blocked the microphone. Allow it from the icon next to the address, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found. Plug one in or pick another in Settings, then try again.';
  if (name === 'NotReadableError') return 'Another app is using the microphone. Close it, then try again.';
  return 'The microphone did not start. Reload the page and try again.';
};

class Engine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private nodes: AudioNode[] = [];
  private raf = 0;
  private lastTime = 0;
  private mutedUntil = 0;
  private samples = new Float32Array(CHROMA_WINDOW);
  private findPitch = createPitchFinder();
  private tracker = new NoteTracker();
  private noise = new NoiseGate();
  private frames = new Set<(f: Frame) => void>();
  private listeners = new Set<() => void>();
  private playing: AudioBufferSourceNode[] = [];
  private startId = 0;
  private onsets: OnsetDetector | null = null;
  private heardUntil = 0;
  state: EngineState = { mic: 'off', error: '', note: null, devices: [] };

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getState = () => this.state;
  private set(patch: Partial<EngineState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((l) => l()); }

  onFrame(fn: (f: Frame) => void) { this.frames.add(fn); return () => { this.frames.delete(fn); }; }

  /** The untouched microphone signal, for recording and live tones. */
  get micInput(): AudioNode | null { return this.nodes[0] ?? null; }
  /** Stops the site from listening while it plays a take through the speakers. */
  deaf(on: boolean) { this.mutedUntil = on ? Infinity : performance.now() + 150; }

  context() {
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
    // Phones also stop it for a call or the lock screen, which iPhones call "interrupted".
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Fills the list in Settings. Browsers hide the names until the mic has been allowed once. */
  async listDevices() {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
    if (all) this.set({ devices: all.filter((d) => d.kind === 'audioinput' && d.deviceId) });
  }

  async start(): Promise<void> {
    const id = ++this.startId;
    this.release();
    this.set({ mic: 'starting', error: '', note: null });
    if (!navigator.mediaDevices?.getUserMedia) {
      this.set({ mic: 'error', error: 'Browsers only share the microphone with secure pages. Open the site on localhost or over https.' });
      return;
    }
    try {
      // Phones only let sound start during the tap itself, not after the question about the mic.
      this.context();
      const { micId } = getSettings();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          // Voice clean-up filters treat a ringing guitar as noise, so they are all switched off.
          echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1,
          ...(micId ? { deviceId: { exact: micId } } : {}),
        },
      });
      if (id !== this.startId) { stream.getTracks().forEach((t) => t.stop()); return; }
      const ctx = this.context();
      const source = ctx.createMediaStreamSource(stream);
      // Rumble and 50 Hz mains hum sit below the lowest string.
      const highpass = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 65, Q: 0.7 });
      const analyser = new AnalyserNode(ctx, { fftSize: CHROMA_WINDOW });
      source.connect(highpass).connect(analyser);
      this.stream = stream; this.analyser = analyser; this.nodes = [source, highpass, analyser];
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (this.stream !== stream) return;
        this.release();
        this.set({ mic: 'error', error: 'The microphone was disconnected. Plug it back in, then try again.', note: null });
      });
      this.tracker.reset(); this.noise = new NoiseGate();
      this.onsets = new OnsetDetector(ctx.sampleRate);
      this.heardUntil = ctx.currentTime;
      this.lastTime = performance.now();
      this.set({ mic: 'on' });
      this.raf = requestAnimationFrame(this.tick);
      void this.listDevices();
    } catch (e) {
      if (id !== this.startId) return;
      // The mic picked in Settings may be gone for good. Go back to the default one instead of getting stuck.
      if (getSettings().micId && e instanceof DOMException && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) { setSettings({ micId: '' }); return this.start(); }
      this.set({ mic: 'error', error: micError(e) });
      void this.listDevices();
    }
  }

  stop() { this.startId++; this.release(); this.set({ mic: 'off', error: '', note: null }); }

  private release() {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.nodes.forEach((n) => n.disconnect());
    this.stream = null; this.analyser = null; this.nodes = [];
  }

  private tick = (now: number) => {
    if (!this.analyser || !this.ctx) return;
    this.raf = requestAnimationFrame(this.tick);
    const dtMs = Math.min(100, now - this.lastTime);
    // About 40 analyses a second is plenty, and keeps phones cool.
    if (dtMs < 22) return;
    this.lastTime = now;
    this.analyser.getFloatTimeDomainData(this.samples);
    const { a4, sensitivity } = getSettings();
    const recent = this.samples.subarray(CHROMA_WINDOW - PITCH_WINDOW);
    const level = rms(recent);
    const { sound: gate, pitch } = this.noise.push(level, dtMs, 0.02 * 10 ** (-(sensitivity - 1) / 5));
    // While the site itself plays a sound, do not listen to it.
    const muted = now < this.mutedUntil;
    const freq = muted ? null : this.findPitch(recent, this.ctx.sampleRate, pitch);
    const note = this.tracker.push(freq, muted ? 0 : level, dtMs, a4);
    const t = this.ctx.currentTime;
    const fresh = Math.min(CHROMA_WINDOW, Math.round((t - this.heardUntil) * this.ctx.sampleRate));
    const onsets = fresh > 0 ? this.onsets!.process(this.samples.subarray(CHROMA_WINDOW - fresh), t, gate) : [];
    this.heardUntil = t;
    if (!muted && level > gate) addPractice(dtMs);
    const frame: Frame = { samples: this.samples, sampleRate: this.ctx.sampleRate, level, loud: !muted && level > gate, dtMs, muted, onsets };
    this.frames.forEach((f) => f(frame));
    if (note !== this.state.note) this.set({ note });
  };

  private play(data: Float32Array, muteMs: number) {
    const ctx = this.context();
    this.silence();
    const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    const src = new AudioBufferSourceNode(ctx, { buffer });
    const body = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 190, Q: 0.9, gain: 5 });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 6 });
    src.connect(body).connect(limiter).connect(ctx.destination);
    src.start();
    this.playing.push(src);
    this.mutedUntil = performance.now() + muteMs;
  }
  private ringing: ({ src: AudioBufferSourceNode; gain: GainNode } | null)[] = Array(6).fill(null);
  private wood: AudioNode | null = null;
  private ready = new Map<string, AudioBuffer>();
  /** String sounds for strumming, kept so a fast strum does not have to wait for them to be made. */
  private strumSound(midi: number, nearEnd: boolean) {
    const ctx = this.context(), a4 = getSettings().a4, key = `${midi} ${nearEnd} ${a4}`;
    let buffer = this.ready.get(key);
    if (!buffer) {
      const data = renderPluck(midiToFreq(midi, a4), ctx.sampleRate, 2.5, { pickAt: nearEnd ? 0.12 : 0.28, seed: 7 + midi });
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      if (this.ready.size >= 60) this.ready.delete(this.ready.keys().next().value!);
      this.ready.set(key, buffer);
    }
    return buffer;
  }
  /** Makes the sounds of a chord or a set of open strings ahead of time. */
  warm(notes: (number | null)[]) { for (const n of notes) if (n !== null) this.strumSound(n, false); }
  /** One string of a strum with the pick, `delay` seconds from now. */
  strike(string: number, midi: number, velocity: number, pickAt: number, delay: number) { this.pluck(string, midi, velocity, pickAt, delay, this.strumSound(midi, pickAt < 0.18)); }
  /** Plucks one string of the on-screen guitar. Other strings keep ringing. */
  pluck(string: number, midi: number, velocity: number, pickAt: number, delay = 0, made?: AudioBuffer) {
    const ctx = this.context();
    this.damp(string);
    if (!this.wood) {
      this.wood = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 190, Q: 0.9, gain: 5 });
      this.wood.connect(new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 6 })).connect(ctx.destination);
    }
    let buffer = made;
    if (!buffer) {
      const data = renderPluck(midiToFreq(midi, getSettings().a4), ctx.sampleRate, 3, { velocity, pickAt, seed: 1 + Math.floor(Math.random() * 9999) });
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    }
    // Tiny differences keep repeated strums from sounding like a machine.
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: made ? 1 + (Math.random() - 0.5) * 0.002 : 1 }), gain = new GainNode(ctx, { gain: made ? velocity * (0.9 + Math.random() * 0.1) : 1 });
    src.connect(gain).connect(this.wood);
    src.start(ctx.currentTime + delay);
    this.ringing[string] = { src, gain };
    // The mic would hear this through the speakers, so it stops listening for a moment.
    this.mutedUntil = Math.max(this.mutedUntil, performance.now() + 2600);
  }
  /** A finger on a ringing string stops it. */
  damp(string: number) {
    const r = this.ringing[string];
    if (!r || !this.ctx) return;
    r.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.012);
    r.src.stop(this.ctx.currentTime + 0.1);
    this.ringing[string] = null;
  }
  silence() {
    this.ringing.forEach((_, i) => this.damp(i));
    this.playing.forEach((p) => { try { p.stop(); } catch { /* already ended */ } }); this.playing = []; this.mutedUntil = 0; }
  playNote(midi: number) { const ctx = this.context(); this.play(renderPluck(midiToFreq(midi, getSettings().a4), ctx.sampleRate, 2.2), 2300); }
  playChord(midi: number[]) { const ctx = this.context(); this.play(renderStrum(midi.map((m) => midiToFreq(m, getSettings().a4)), ctx.sampleRate, 2.8), 2900); }
}

export const engine = new Engine();
// Back from the lock screen, a call or another app: carry on listening.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden && engine.getState().mic === 'on') engine.context(); });
// A mic was plugged in or taken out.
if (typeof navigator !== 'undefined') navigator.mediaDevices?.addEventListener('devicechange', () => { if (engine.getState().devices.length) void engine.listDevices(); });
export const useEngine = () => useSyncExternalStore(engine.subscribe, engine.getState);

export function useFrames(fn: (f: Frame) => void) {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  useEffect(() => engine.onFrame((f) => ref.current(f)), []);
}

/** `shift` is how far the guitar is tuned from standard, in half steps. */
export const frameChroma = (f: Frame, shift = 0) => (f.loud ? chroma(f.samples, f.sampleRate, midiToFreq(69 + shift, getSettings().a4)) : null);

/** Reports which note each pluck added, even while other strings still ring. */
export class PluckListener {
  private before: Float32Array | null = null;
  private wait = 0;

  push(f: Frame): number | null {
    if (f.muted) { this.before = null; return null; }
    if (!this.before) {
      if (!f.onsets.length) return null;
      // The pluck is in the last few milliseconds; everything earlier is "before".
      const end = f.samples.length - 4096;
      this.before = f.samples.slice(end - CHECK_WINDOW, end);
      this.wait = (CHECK_WINDOW / f.sampleRate) * 1000 + 30;
      return null;
    }
    this.wait -= f.dtMs;
    if (this.wait > 0) return null;
    const found = newNote(this.before, f.samples.slice(f.samples.length - CHECK_WINDOW), f.sampleRate, CHECK_RANGE, getSettings().a4);
    this.before = null;
    return found?.midi ?? null;
  }
}

/** Keeps musical time on the audio clock and says when each step falls. */
export class Sequencer {
  private timer = 0;
  private next = 0;
  private step = 0;
  private timeouts = new Set<number>();
  private out: GainNode;
  private ringing: { gain: GainNode; src: AudioBufferSourceNode } | null = null;
  constructor(public secondsPerStep: number, private schedule: (step: number, at: number, seq: Sequencer) => void, private onStep: (step: number, at: number) => void) {
    this.out = new GainNode(engine.context(), { gain: 0.9 });
    this.out.connect(new DynamicsCompressorNode(engine.context(), { threshold: -12, ratio: 5 })).connect(engine.context().destination);
  }
  start() {
    const ctx = engine.context();
    engine.silence();
    this.next = ctx.currentTime + 0.12;
    const run = () => {
      // After a background pause, continue from now instead of rushing to catch up.
      if (this.next < ctx.currentTime - 0.2) this.next = ctx.currentTime + 0.05;
      while (this.next < ctx.currentTime + 0.15) {
        const step = this.step++, at = this.next;
        this.schedule(step, at, this);
        const id = window.setTimeout(() => { this.timeouts.delete(id); this.onStep(step, at); }, Math.max(0, (at - ctx.currentTime) * 1000));
        this.timeouts.add(id);
        this.next += this.secondsPerStep;
      }
    };
    run();
    this.timer = window.setInterval(run, 25);
  }
  /** Soft wood-block click, kept between the two bands the strum detector listens to. */
  click(at: number, accent: boolean) {
    const ctx = engine.context();
    const osc = new OscillatorNode(ctx, { type: 'sine', frequency: accent ? 2600 : 1900 });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(accent ? 0.32 : 0.18, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.055);
    osc.connect(gain).connect(this.out);
    osc.start(at); osc.stop(at + 0.06);
  }
  /** Plays a sound and lets it cut off the one before, like a hand landing on the strings. */
  play(buffer: AudioBuffer, at: number, cut = true) {
    const ctx = engine.context();
    const src = new AudioBufferSourceNode(ctx, { buffer }), gain = new GainNode(ctx, { gain: 1 });
    src.connect(gain).connect(this.out);
    src.start(at);
    if (cut) {
      this.ringing?.gain.gain.setTargetAtTime(0, at, 0.012);
      this.ringing?.src.stop(at + 0.1);
      this.ringing = { gain, src };
    }
  }
  stop() {
    window.clearInterval(this.timer);
    this.timeouts.forEach((t) => window.clearTimeout(t));
    this.timeouts.clear();
    this.out.gain.setTargetAtTime(0, engine.context().currentTime, 0.02);
    window.setTimeout(() => this.out.disconnect(), 200);
  }
}

const strokes = new Map<string, AudioBuffer>();
/** Ready-to-play sound for one stroke of a chord. */
export function strokeBuffer(v: Voicing, stroke: Stroke, accent: boolean, shift = 0): AudioBuffer {
  const ctx = engine.context(), { a4 } = getSettings();
  const key = [v.frets, stroke, accent, shift, a4].join('|');
  let b = strokes.get(key);
  if (!b) {
    const data = renderStroke(voicingNotes(v), stroke, accent, ctx.sampleRate, (m) => midiToFreq(m + shift, a4));
    b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    if (strokes.size > 160) strokes.clear();
    strokes.set(key, b);
  }
  return b;
}
export function noteBuffer(midi: number, seconds: number): AudioBuffer {
  const ctx = engine.context();
  const data = renderPluck(midiToFreq(midi, getSettings().a4), ctx.sampleRate, Math.max(0.3, seconds), { velocity: 0.8, seed: midi });
  const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
  b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  return b;
}
