/** Noise gate: closes between notes so distortion does not turn room noise into a roar. */
class Gate extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'threshold', defaultValue: 0.004, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]; }
  constructor() { super(); this.env = 0; this.gain = 0; this.open = false; }
  process([input], [output], { threshold }) {
    const x = input[0], y = output[0];
    if (!x) return true;
    const t = threshold[0], fall = Math.exp(-1 / (sampleRate * 0.06)), up = 1 - Math.exp(-1 / (sampleRate * 0.002)), down = 1 - Math.exp(-1 / (sampleRate * 0.25));
    for (let i = 0; i < x.length; i++) {
      this.env = Math.max(Math.abs(x[i]), this.env * fall);
      // Opens at the threshold and closes well below it, so a fading note does not flutter.
      if (this.env > t) this.open = true; else if (this.env < t * 0.4) this.open = false;
      const goal = this.open ? 1 : 0;
      this.gain += (goal - this.gain) * (goal ? up : down);
      y[i] = x[i] * this.gain;
    }
    return true;
  }
}
/** Hands over the untouched microphone samples. */
class Recorder extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(4096); this.n = 0; this.on = true; this.port.onmessage = () => { this.port.postMessage(this.buf.slice(0, this.n)); this.port.postMessage('end'); this.on = false; }; }
  process([input]) {
    const x = input[0];
    if (x && this.on) for (let i = 0; i < x.length; i++) { this.buf[this.n++] = x[i]; if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; } }
    return this.on;
  }
}
registerProcessor('gate', Gate);
registerProcessor('recorder', Recorder);
