import type { Drive, Space, Tone } from './tones';

/** How each amp type bends the wave. Input and output both run from -1 to 1. */
export function driveCurve(kind: Drive): Float32Array<ArrayBuffer> {
  const n = 4097, c = new Float32Array(n);
  const shape: Record<Drive, (x: number) => number> = {
    clean: (x) => Math.tanh(1.2 * x) / Math.tanh(1.2),
    // Valves squash one half of the wave more than the other, which adds warm even overtones.
    // All of these bend softly. A hard corner in the curve is what makes distortion fizz.
    tube: (x) => (x >= 0 ? Math.tanh(2.2 * x) : Math.tanh(1.7 * x) * 0.9),
    overdrive: (x) => (x >= 0 ? Math.tanh(3 * x) : Math.tanh(2.4 * x) * 0.92),
    distortion: (x) => (x >= 0 ? Math.tanh(4 * x) : Math.tanh(3.4 * x) * 0.95),
    fuzz: (x) => (x >= 0 ? Math.tanh(6 * x) : Math.tanh(3 * x) * 0.75),
  };
  for (let i = 0; i < n; i++) c[i] = shape[kind]((i / (n - 1)) * 2 - 1);
  return c;
}

/** A made-up room: noise that fades and gets darker, slightly different in each ear. */
export function roomSound(space: Space, sampleRate: number, side: 0 | 1): Float32Array<ArrayBuffer> {
  const { seconds, dark, pre } = { room: { seconds: 0.5, dark: 0.35, pre: 0.004 }, spring: { seconds: 1.6, dark: 0.26, pre: 0.018 }, plate: { seconds: 2, dark: 0.36, pre: 0.014 }, hall: { seconds: 3.4, dark: 0.22, pre: 0.03 } }[space];
  const out = new Float32Array(Math.floor(seconds * sampleRate)), start = Math.floor(pre * sampleRate);
  let s = 1234 + side * 999, lp = 0, hp = 0, energy = 0;
  for (let i = start; i < out.length; i++) {
    s = (s * 48271) % 2147483647;
    const time = (i - start) / sampleRate, fade = 10 ** ((-3 * time) / seconds);
    lp += dark * (1 - 0.6 * (time / seconds)) * ((s / 2147483647) * 2 - 1 - lp);
    hp += 0.02 * (lp - hp);
    out[i] = (lp - hp) * fade * Math.min(1, time / 0.012);
    energy += out[i] ** 2;
  }
  const k = 1 / Math.sqrt(energy);
  return out.map((v) => v * k);
}

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
export function loadWorklet(ctx: BaseAudioContext): Promise<void> {
  let p = loaded.get(ctx);
  if (!p) { p = ctx.audioWorklet ? ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}tone-worklet.js`) : Promise.resolve(); loaded.set(ctx, p); p.catch(() => loaded.delete(ctx)); }
  return p;
}
const rooms = new Map<string, AudioBuffer>();
function roomBuffer(ctx: BaseAudioContext, space: Space) {
  const key = `${space}${ctx.sampleRate}`;
  let b = rooms.get(key);
  if (!b) {
    const l = roomSound(space, ctx.sampleRate, 0), r = roomSound(space, ctx.sampleRate, 1);
    b = ctx.createBuffer(2, l.length, ctx.sampleRate);
    b.copyToChannel(l, 0); b.copyToChannel(r, 1);
    rooms.set(key, b);
  }
  return b;
}

const PICKUPS = { single: { peak: 2600, up: 3, top: 4800, boom: -7 }, humbucker: { peak: 2200, up: 3, top: 4400, boom: -6 }, neck: { peak: 1300, up: 2, top: 3000, boom: -5 }, none: { peak: 3200, up: -2, top: 9500, boom: -5 } };
/** Quietest and loudest push into each amp type. */
const PUSH: Record<Drive, [number, number]> = { clean: [0.3, 1.1], tube: [0.35, 3.6], overdrive: [0.5, 6], distortion: [0.7, 7], fuzz: [0.8, 9] };
/** How much untouched sound runs next to the distorted one. It keeps the notes of a chord apart. */
const BESIDE: Record<Drive, number> = { clean: 0, tube: 0.25, overdrive: 0.4, distortion: 0.4, fuzz: 0.35 };

/** Parts that need rewiring when they change. Everything else can be turned while playing. */
export const wiring = (t: Tone) => [t.pickup, t.drive, t.cab, t.mod, t.space].join();

/**
 * The whole signal path: noise gate, acoustic-to-pickup filter, compressor,
 * amp, tone controls, speaker, moving effect, echo, reverb, volume.
 * Works live and in an offline context for the download.
 */
export class Rig {
  readonly input: GainNode;
  readonly output: GainNode;
  private running: AudioScheduledSourceNode[] = [];
  private apply: ((t: Tone, at: number) => void)[] = [];

  constructor(private ctx: BaseAudioContext, readonly tone: Tone, { gate = 0.004, inputGain = 1 } = {}) {
    const biquad = (type: BiquadFilterType, frequency: number, o: { Q?: number; gain?: number } = {}) => new BiquadFilterNode(ctx, { type, frequency, ...o });
    const gain = (g: number) => new GainNode(ctx, { gain: g });
    const param = (p: AudioParam, f: (t: Tone) => number) => { p.value = f(tone); this.apply.push((t, at) => p.setTargetAtTime(f(t), at, 0.02)); };
    const lfo = (rate: (t: Tone) => number, target: AudioParam, amount: (t: Tone) => number, type: OscillatorType = 'sine') => {
      const osc = new OscillatorNode(ctx, { type }), depth = gain(0);
      param(osc.frequency, rate); param(depth.gain, amount);
      osc.connect(depth).connect(target); osc.start(); this.running.push(osc);
    };
    this.input = gain(inputGain); this.output = gain(1);
    let at: AudioNode = this.input;
    const chain = (...nodes: AudioNode[]) => { for (const n of nodes) { at.connect(n); at = n; } };

    chain(biquad('highpass', 75));
    if (ctx.audioWorklet) {
      const g = new AudioWorkletNode(ctx, 'gate', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
      g.parameters.get('threshold')!.value = gate;
      chain(g);
    }
    // A mic hears the wooden body booming at 100 and 200 Hz. A pickup only senses the strings.
    const pu = PICKUPS[tone.pickup];
    chain(biquad('peaking', 105, { Q: 1.4, gain: pu.boom }), biquad('peaking', 205, { Q: 1.2, gain: pu.boom * 0.8 }), biquad('peaking', pu.peak, { Q: 1.1, gain: pu.up }), biquad('lowpass', pu.top, { Q: 0.7 }));

    const comp = new DynamicsCompressorNode(ctx, { attack: 0.006, release: 0.16, knee: 10 });
    param(comp.threshold, (t) => -12 - 28 * t.squeeze); param(comp.ratio, (t) => 1.5 + 6 * t.squeeze);
    chain(comp);

    const dirty = tone.drive !== 'clean' && tone.drive !== 'tube';
    const clean = at;
    // Bass makes distortion muddy and treble makes it fizz, so both are taken down before the amp.
    if (dirty) chain(biquad('highpass', 140), biquad('peaking', 750, { Q: 0.6, gain: 3 }), biquad('lowpass', 3300, { Q: -3 }));
    const push = gain(1), [lo, hi] = PUSH[tone.drive];
    param(push.gain, (t) => lo * (hi / lo) ** t.gain);
    chain(push, new WaveShaperNode(ctx, { curve: driveCurve(tone.drive), oversample: '4x' }), biquad('highpass', 45));
    // High gain comes from two gentle steps with a filter in between, like in a real amp.
    if (tone.drive === 'distortion') chain(biquad('lowpass', 3400, { Q: -3 }), gain(0.8), new WaveShaperNode(ctx, { curve: driveCurve('tube'), oversample: '4x' }), biquad('highpass', 60));
    if (BESIDE[tone.drive]) { const beside = gain(BESIDE[tone.drive]), sum = gain(1); clean.connect(beside).connect(sum); chain(sum); }

    const bass = biquad('lowshelf', 160), mid = biquad('peaking', 700, { Q: 0.7 }), treble = biquad('highshelf', 2200);
    param(bass.gain, (t) => t.bass); param(mid.gain, (t) => t.mid); param(treble.gain, (t) => t.treble);
    chain(bass, mid, treble);

    // A guitar speaker plays almost nothing above 5000 Hz. Three filters together make that steep edge.
    const edge = (f: number) => [-5.7, -3, 5.7].map((Q) => biquad('lowpass', f, { Q }));
    if (tone.cab === 'open') chain(biquad('highpass', 80), biquad('peaking', 420, { Q: 0.9, gain: -1.5 }), biquad('peaking', 2300, { Q: 1, gain: 1.5 }), ...edge(5300));
    if (tone.cab === 'closed') chain(biquad('highpass', 75), biquad('peaking', 120, { Q: 1.2, gain: 2.5 }), biquad('peaking', 450, { Q: 1, gain: -2 }), biquad('peaking', 2500, { Q: 0.9, gain: 4 }), ...edge(4900));
    if (tone.cab === 'radio') chain(biquad('highpass', 480), biquad('highpass', 480), biquad('peaking', 1500, { Q: 1.4, gain: 7 }), biquad('lowpass', 2900), biquad('lowpass', 2900));

    chain(this.moving(tone, at, { biquad, gain, param, lfo }));

    const mix = gain(1);
    at.connect(mix);
    const delay = new DelayNode(ctx, { maxDelayTime: 1.5 }), again = gain(0), send = gain(0), dull = biquad('lowpass', 3200), thin = biquad('highpass', 160);
    param(delay.delayTime, (t) => t.echoTime); param(again.gain, (t) => Math.min(0.75, t.repeats)); param(send.gain, (t) => t.echo);
    at.connect(send).connect(delay).connect(dull).connect(thin).connect(mix);
    thin.connect(again).connect(delay);

    const room = new ConvolverNode(ctx, { buffer: roomBuffer(ctx, tone.space), disableNormalization: true }), wet = gain(0), level = gain(1);
    param(wet.gain, (t) => t.reverb * 1.1); param(level.gain, (t) => t.level);
    mix.connect(room).connect(wet).connect(level); mix.connect(level);
    level.connect(new DynamicsCompressorNode(ctx, { threshold: -4, knee: 3, ratio: 16, attack: 0.002, release: 0.1 })).connect(this.output);
  }

  private moving(tone: Tone, from: AudioNode, k: {
    biquad: (type: BiquadFilterType, f: number, o?: { Q?: number; gain?: number }) => BiquadFilterNode; gain: (g: number) => GainNode;
    param: (p: AudioParam, f: (t: Tone) => number) => void; lfo: (rate: (t: Tone) => number, target: AudioParam, amount: (t: Tone) => number, type?: OscillatorType) => void;
  }): AudioNode {
    const { ctx } = this, out = k.gain(1);
    const lag = (seconds: number, amount: (t: Tone) => number, rate = (t: Tone) => t.rate) => { const d = new DelayNode(ctx, { delayTime: seconds, maxDelayTime: 0.1 }); k.lfo(rate, d.delayTime, amount); return d; };
    switch (tone.mod) {
      case 'none': from.connect(out); break;
      case 'chorus': {
        from.connect(out);
        [-0.8, 0.8].forEach((pan, i) => { const d = lag(0.014 + i * 0.006, (t) => 0.0035 * t.depth, (t) => t.rate * (1 + i * 0.17)), g = k.gain(0.6); k.param(g.gain, (t) => 0.75 * t.depth); from.connect(d).connect(g).connect(new StereoPannerNode(ctx, { pan })).connect(out); });
        break;
      }
      case 'vibrato': from.connect(lag(0.012, (t) => 0.005 * t.depth)).connect(out); break;
      case 'flanger': { const d = lag(0.0035, (t) => 0.0028 * t.depth), back = k.gain(0.55), g = k.gain(0.8); from.connect(out); from.connect(d).connect(g).connect(out); d.connect(back).connect(d); break; }
      case 'phaser': {
        from.connect(out);
        let node = from;
        for (const f of [420, 700, 1200, 2000]) { const a = k.biquad('allpass', f, { Q: 0.6 }); k.lfo((t) => t.rate, a.detune, (t) => 1500 * t.depth); node.connect(a); node = a; }
        node.connect(out); break;
      }
      case 'tremolo': { const g = k.gain(1); k.param(g.gain, (t) => 1 - t.depth / 2); k.lfo((t) => t.rate, g.gain, (t) => t.depth / 2); from.connect(g).connect(out); break; }
      case 'rotary': { const g = k.gain(0.85), pan = new StereoPannerNode(ctx); k.lfo((t) => t.rate, g.gain, (t) => 0.3 * t.depth); k.lfo((t) => t.rate, pan.pan, (t) => 0.7 * t.depth, 'triangle'); from.connect(lag(0.004, (t) => 0.0009 * t.depth)).connect(g).connect(pan).connect(out); break; }
      case 'wah': case 'autowah': {
        const f = k.biquad('bandpass', tone.mod === 'wah' ? 1100 : 450, { Q: 2.6 }), g = k.gain(2.6), dry = k.gain(0.22);
        if (tone.mod === 'wah') k.lfo((t) => t.rate, f.detune, (t) => 1500 * t.depth);
        else {
          // Follow how hard the string was hit and open the filter with it.
          const abs = new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 257 }, (_, i) => Math.abs(i / 128 - 1)) }), smooth = k.biquad('lowpass', 7), open = k.gain(0);
          k.param(open.gain, (t) => 9000 * t.depth);
          from.connect(abs).connect(smooth).connect(open).connect(f.detune);
        }
        from.connect(f).connect(g).connect(out); from.connect(dry).connect(out); break;
      }
    }
    return out;
  }

  /** Turns the knobs without a click. Only for tones with the same wiring. */
  set(t: Tone) { const at = this.ctx.currentTime; this.apply.forEach((f) => f(t, at)); }
  dispose() { this.running.forEach((o) => o.stop()); this.input.disconnect(); this.output.disconnect(); }
}

export interface Take { name: string; sampleRate: number; samples: Float32Array<ArrayBuffer> }

/** Measures a take so quiet phone recordings and loud ones hit the amp equally hard. */
export function measure(samples: Float32Array, sampleRate: number) {
  const size = Math.max(1, Math.floor(sampleRate * 0.05)), levels: number[] = [];
  for (let i = 0; i + size <= samples.length; i += size) { let e = 0; for (let k = i; k < i + size; k++) e += samples[k] ** 2; levels.push(Math.sqrt(e / size)); }
  const sorted = [...levels].sort((a, b) => a - b), at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const loud = at(0.9), inputGain = loud > 0 ? Math.min(40, 0.12 / loud) : 1;
  // The quietest moments are the room itself. Open the gate just above them, but never cut off a note that is still fading.
  const gate = Math.min(0.008, Math.max(0.002, at(0.03) * inputGain * 2.5));
  return { loud, inputGain, gate, levels, size };
}
/** Cuts silence from both ends of a recording, leaving a little air. */
export function trim(samples: Float32Array<ArrayBuffer>, sampleRate: number): Float32Array<ArrayBuffer> {
  const { levels, size, loud } = measure(samples, sampleRate), floor = Math.max(0.0008, loud * 0.06);
  const first = levels.findIndex((l) => l > floor), last = levels.findLastIndex((l) => l > floor);
  return first < 0 ? samples : samples.slice(Math.max(0, (first - 3) * size), Math.min(samples.length, (last + 12) * size));
}

/** Renders a take through a tone, with room at the end for echoes to fade. */
export async function renderTone(take: Take, tone: Tone): Promise<AudioBuffer> {
  const tail = 1 + (tone.echo > 0.05 ? 2 : 0) + (tone.reverb > 0.3 ? 1.5 : 0.5), { inputGain, gate } = measure(take.samples, take.sampleRate);
  const ctx = new OfflineAudioContext(2, Math.ceil(take.samples.length + tail * take.sampleRate), take.sampleRate);
  await loadWorklet(ctx);
  const rig = new Rig(ctx, tone, { inputGain, gate }), buffer = ctx.createBuffer(1, take.samples.length, take.sampleRate);
  buffer.copyToChannel(take.samples, 0);
  const src = new AudioBufferSourceNode(ctx, { buffer });
  src.connect(rig.input); rig.output.connect(ctx.destination); src.start();
  return ctx.startRendering();
}

export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  let peak = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  const k = peak > 0.97 ? 0.97 / peak : 1, n = channels[0].length, ch = channels.length, v = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const text = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, n * ch * 2, true);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) v.setInt16(44 + (i * ch + c) * 2, Math.round(Math.max(-1, Math.min(1, channels[c][i] * k)) * 32767), true);
  return new Blob([v.buffer as ArrayBuffer], { type: 'audio/wav' });
}
