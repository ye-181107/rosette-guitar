import { engine } from './engine';
import { loadWorklet, measure, Rig, wiring, type Take } from './rig';
import type { Tone } from './tones';

/** Plays a take, or the live mic, through a tone. Tones can be swapped while it runs. */
export class Deck {
  private rig: Rig | null = null;
  private source: AudioBufferSourceNode | null = null;
  private feed: AudioNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private buffer: AudioBuffer | null = null;
  private levels = { inputGain: 1, gate: 0.004 };
  private startedAt = 0;
  private offset = 0;
  private turn = 0;
  private original = false;
  mode: 'off' | 'take' | 'live' = 'off';
  onEnd = () => {};

  constructor(private tone: Tone) {}

  async playTake(take: Take, from: number, loop: boolean) {
    const turn = ++this.turn;
    this.stop(); this.turn = turn;
    const ctx = engine.context();
    await loadWorklet(ctx);
    if (turn !== this.turn) return;
    this.levels = measure(take.samples, take.sampleRate);
    this.buffer = ctx.createBuffer(1, take.samples.length, take.sampleRate);
    this.buffer.copyToChannel(take.samples, 0);
    const src = this.source = new AudioBufferSourceNode(ctx, { buffer: this.buffer, loop });
    src.onended = () => { if (this.source === src) { this.stop(); this.onEnd(); } };
    this.wire(ctx, src);
    this.offset = Math.max(0, Math.min(from, this.buffer.duration - 0.01)); this.startedAt = ctx.currentTime;
    src.start(0, this.offset);
    engine.deaf(true);
    this.mode = 'take';
  }

  async playLive(inputGain: number) {
    const turn = ++this.turn;
    this.stop(); this.turn = turn;
    const ctx = engine.context(), mic = engine.micInput;
    if (!mic) return false;
    await loadWorklet(ctx);
    if (turn !== this.turn || engine.micInput !== mic) return false;
    this.levels = { inputGain, gate: 0.012 };
    this.wire(ctx, mic);
    this.mode = 'live';
    return true;
  }

  private wire(ctx: AudioContext, from: AudioNode) {
    this.feed = from;
    this.dry = new GainNode(ctx, { gain: this.original ? this.levels.inputGain * 1.3 : 0 });
    this.wet = new GainNode(ctx, { gain: this.original ? 0 : 1 });
    from.connect(this.dry).connect(ctx.destination);
    this.wet.connect(ctx.destination);
    this.plug(ctx);
  }
  private plug(ctx: AudioContext) {
    const old = this.rig, feed = this.feed!, now = ctx.currentTime;
    this.rig = new Rig(ctx, this.tone, this.levels);
    feed.connect(this.rig.input);
    this.rig.output.gain.setValueAtTime(0, now); this.rig.output.gain.linearRampToValueAtTime(1, now + 0.06);
    this.rig.output.connect(this.wet!);
    if (old) { old.output.gain.setValueAtTime(1, now); old.output.gain.linearRampToValueAtTime(0, now + 0.06); window.setTimeout(() => this.unplug(old, feed), 120); }
  }
  private unplug(rig: Rig, feed = this.feed) { try { feed?.disconnect(rig.input); } catch { /* the source is already gone */ } rig.dispose(); }

  /** Turns the live mic up or down without stopping the sound. */
  setBoost(inputGain: number) {
    if (this.mode !== 'live') return;
    this.levels = { ...this.levels, inputGain };
    const at = engine.context().currentTime;
    this.rig?.input.gain.setTargetAtTime(inputGain, at, 0.02);
    if (this.original) this.dry?.gain.setTargetAtTime(inputGain * 1.3, at, 0.02);
  }
  setTone(t: Tone) {
    const same = wiring(t) === wiring(this.tone);
    this.tone = t;
    if (!this.rig) return;
    if (same) this.rig.set(t); else this.plug(engine.context());
  }
  setOriginal(on: boolean) {
    this.original = on;
    const at = engine.context().currentTime;
    this.dry?.gain.setTargetAtTime(on ? this.levels.inputGain * 1.3 : 0, at, 0.015);
    this.wet?.gain.setTargetAtTime(on ? 0 : 1, at, 0.015);
  }
  setLoop(on: boolean) {
    if (!this.source || this.source.loop === on) return;
    // Count from here, so the position stays right when looping ends.
    this.offset = this.position(); this.startedAt = engine.context().currentTime;
    this.source.loop = on;
  }
  position() {
    if (this.mode !== 'take' || !this.buffer) return 0;
    const t = this.offset + engine.context().currentTime - this.startedAt;
    return this.source?.loop ? t % this.buffer.duration : Math.min(t, this.buffer.duration);
  }
  stop() {
    this.turn++;
    const { source, rig, dry, wet, feed, mode } = this;
    this.source = null;
    if (source) { source.onended = null; try { source.stop(); } catch { /* not started yet */ } }
    if (rig) this.unplug(rig);
    if (dry) { try { feed?.disconnect(dry); } catch { /* the source is already gone */ } dry.disconnect(); }
    wet?.disconnect();
    this.rig = null; this.dry = this.wet = null; this.feed = null; this.buffer = null; this.mode = 'off';
    if (mode === 'take') engine.deaf(false);
  }
}

/** Records the raw mic until stopped. */
export class TakeRecorder {
  private chunks: Float32Array[] = [];
  private node: AudioWorkletNode | null = null;
  private from: AudioNode | null = null;
  seconds = 0;
  async start(): Promise<boolean> {
    const ctx = engine.context(), mic = engine.micInput;
    if (!mic || !ctx.audioWorklet) return false;
    await loadWorklet(ctx);
    if (engine.micInput !== mic) return false;
    this.node = new AudioWorkletNode(ctx, 'recorder', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    this.node.port.onmessage = (e: MessageEvent<Float32Array | 'end'>) => { if (e.data !== 'end') { this.chunks.push(e.data); this.seconds += e.data.length / ctx.sampleRate; } else this.done?.(); };
    this.from = mic; mic.connect(this.node);
    return true;
  }
  private done: (() => void) | null = null;
  async stop(): Promise<Float32Array<ArrayBuffer>> {
    // If the mic was unplugged the last block never arrives, so do not wait for ever.
    await new Promise<void>((ok) => { this.done = ok; window.setTimeout(ok, 400); this.node?.port.postMessage('stop'); });
    try { this.from?.disconnect(this.node!); } catch { /* the mic is already gone */ }
    const out = new Float32Array(this.chunks.reduce((n, c) => n + c.length, 0));
    let at = 0; for (const c of this.chunks) { out.set(c, at); at += c.length; }
    return out;
  }
}
