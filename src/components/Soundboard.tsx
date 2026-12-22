import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { engine, useFrames } from '../lib/engine';
import { octaveOf, pcName, STANDARD } from '../lib/notes';
import { useSettings } from '../lib/settings';
import { bend, outline, POINTS, swing } from '../lib/wire';

const SEGMENTS = 60;
const STRING_WIDTH = [4.6, 3.9, 3.2, 2.6, 2, 1.6];
/** Vertical position of each string as a share of the hole's height. High string on top, as in tabs. */
export const stringY = (i: number) => 0.5 + (2.5 - i) * 0.125;

const arc = (r1: number, r2: number, a1: number, a2: number) => {
  const p = (r: number, a: number) => `${200 + r * Math.sin(a)} ${200 - r * Math.cos(a)}`;
  return `M${p(r1, a1)}L${p(r2, a1)}A${r2} ${r2} 0 0 1 ${p(r2, a2)}L${p(r1, a2)}A${r1} ${r1} 0 0 0 ${p(r1, a1)}Z`;
};
const PIECES = Array.from({ length: SEGMENTS }, (_, i) => {
  // Each inlay piece covers 6 degrees and 2.5 cents, with 0 cents at the top.
  const mid = i < SEGMENTS / 2 ? i + 0.5 : i + 0.5 - SEGMENTS;
  return { cents: mid * 2.5, d: arc(160, 184, ((mid - 0.44) * Math.PI) / 30, ((mid + 0.44) * Math.PI) / 30), alt: i % 2 };
});

/** How far a string can be pulled, in pixels. It gets stiffer towards the end. */
const PULL = 64;
/** How long a string swings, in seconds. */
const SWING = 4;
interface Wire {
  /** Where the finger is, and where the string has got to on its way there. */
  finger: { x: number; y: number } | null; held: { x: number; y: number };
  waves: Float64Array | null; since: number;
}
/** Softness of the bend: about a fingertip and a half, whatever the screen width. */
const softness = (width: number) => Math.max(0.05, Math.min(0.09, 62 / width));

/**
 * The top of the guitar: six strings over the sound hole. The inlay ring is the
 * tuning gauge. Strings move with the mic, and can be pulled and let go by hand.
 */
export function Soundboard({ cents, live, inTune, activeString, children, pegs, notes = STANDARD, onPluck, tune, corner, picking = false, strumNote }: {
  cents: number | null; live: boolean; inTune: boolean; activeString: number | null; children: ReactNode; pegs?: ReactNode;
  /** Open note of each string, low to high. */
  notes?: number[]; onPluck?: (string: number, midi: number) => void;
  /** Gives the note to play instead of the string's own one. */
  tune?: () => number; corner?: ReactNode;
  /** The mouse is a pick: sliding over a string plays it. `strumNote` gives chord notes, or null for a string that stays quiet. */
  picking?: boolean; strumNote?: (string: number, fresh: boolean) => number | null;
}) {
  const { naming } = useSettings();
  const canvas = useRef<HTMLCanvasElement>(null);
  const motion = useRef({ amp: 0, active: null as number | null, phase: 0, hover: null as number | null });
  const wires = useRef<Wire[]>(Array.from({ length: 6 }, () => ({ finger: null, held: { x: 0.5, y: 0 }, waves: null, since: 0 })));
  const loop = useRef(0);
  const [touching, setTouching] = useState(false);
  motion.current.active = activeString;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const swinging = (w: Wire, now: number) => !still && w.waves !== null && now - w.since < SWING * 1000;

  const draw = () => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    const dpr = Math.min(2, devicePixelRatio || 1), now = performance.now();
    const w = el.clientWidth, h = el.clientHeight;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    const { amp, active, phase, hover } = motion.current;
    for (let i = 0; i < 6; i++) {
      const y = stringY(i) * h, t = STRING_WIDTH[i], wire = wires.current[i];
      const hand = wire.finger !== null || swinging(wire, now), byMic = !hand && i === active && amp > 0.3;
      const seconds = (now - wire.since) / 1000;
      const trace = (points: Float32Array) => {
        g.beginPath();
        points.forEach((dy, k) => { const x = (k / POINTS) * w; if (k) g.lineTo(x, y + dy); else g.moveTo(x, y + dy); });
        g.stroke();
      };
      const path = (offset: number, ago = 0) => {
        if (wire.finger) trace(outline(bend(wire.held.x, wire.held.y, softness(w))));
        else if (hand) trace(outline(swing(wire.waves!, Math.max(0, seconds - ago), 6 + i * 0.7)));
        else { g.beginPath(); g.moveTo(-4, y); g.quadraticCurveTo(w / 2, y + offset * 2, w + 4, y); g.stroke(); }
      };
      g.lineWidth = t; g.strokeStyle = 'rgba(45,18,8,.5)';
      g.save(); g.translate(0, 6); path(0); g.restore();
      if (hand && !wire.finger) {
        // A moving string looks blurred, so faint copies trail behind it.
        for (const [ago, alpha] of [[0.024, 0.12], [0.016, 0.18], [0.008, 0.26]]) { g.strokeStyle = `rgba(255,240,205,${alpha})`; path(0, ago); }
      }
      if (byMic) {
        g.strokeStyle = 'rgba(255,240,205,.2)';
        for (const k of [-1, -0.6, 0.6, 1]) path(amp * k);
      }
      const wound = i < 4;
      const metal = g.createLinearGradient(0, y - t, 0, y + t);
      metal.addColorStop(0, wound ? '#ffe2ae' : '#ffffff');
      metal.addColorStop(1, wound ? '#a3622a' : '#b3a798');
      g.strokeStyle = hand || i === active || i === hover ? '#fff3d2' : metal;
      path(byMic ? amp * Math.sin(phase) : 0);
    }
  };
  const animate = () => {
    cancelAnimationFrame(loop.current);
    let last = performance.now();
    const tick = () => {
      const now = performance.now(), follow = 1 - Math.exp(-(now - last) / 28);
      last = now;
      // The string slides to the finger instead of snapping onto it.
      for (const w of wires.current) if (w.finger) { w.held.x += (w.finger.x - w.held.x) * follow; w.held.y += (w.finger.y - w.held.y) * follow; }
      draw();
      if (wires.current.some((w) => (w.finger && Math.hypot((w.finger.x - w.held.x) * 1000, w.finger.y - w.held.y) > 0.2) || swinging(w, now))) loop.current = requestAnimationFrame(tick);
    };
    loop.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    draw();
    const ro = new ResizeObserver(draw);
    if (canvas.current) ro.observe(canvas.current);
    return () => { ro.disconnect(); cancelAnimationFrame(loop.current); };
  }, []);
  useEffect(draw, [activeString]);

  useFrames((f) => {
    const m = motion.current;
    const target = m.active !== null && f.loud && !still ? Math.min(11, 3 + Math.sqrt(f.level) * 22) : 0;
    const before = m.amp;
    m.amp += (target - m.amp) * (target > m.amp ? 0.6 : 0.14);
    if (m.amp < 0.3) m.amp = 0;
    m.phase += 1.9;
    if (m.amp || before) draw();
  });

  const pull = (i: number, e: PointerEvent<HTMLElement>) => {
    const r = canvas.current!.getBoundingClientRect();
    const away = e.clientY - (r.top + stringY(i) * r.height);
    const wire = wires.current[i], x = Math.max(0.05, Math.min(0.95, (e.clientX - r.left) / r.width));
    if (!wire.finger) { wire.held = { x, y: 0 }; wire.waves = null; }
    wire.finger = { x, y: PULL * Math.tanh(away / PULL) };
    animate();
  };
  // The pick: where it was, which way it last moved, and when it last touched a string.
  const pickAt = useRef<{ x: number; y: number; t: number } | null>(null);
  const strum = useRef({ way: 0, at: -1e9, sound: 0 });
  useEffect(() => { pickAt.current = null; }, [picking]);
  const touch = (i: number, x: number, way: number, force: number) => {
    const now = performance.now(), s = strum.current;
    // Turning around or a short rest begins a new strum.
    const fresh = way !== s.way || now - s.at > 450;
    s.way = way; s.at = now;
    const midi = strumNote ? strumNote(i, fresh) : notes[i];
    if (midi === null) { engine.damp(i); return; }
    // A fast mouse can jump over several strings at once. A real pick still reaches them one by one.
    s.sound = Math.max(now, s.sound + 9);
    const wire = wires.current[i];
    wire.finger = null; wire.waves = bend(x, way * (10 + 20 * force), softness(canvas.current!.clientWidth)); wire.since = s.sound;
    engine.strike(i, midi, 0.4 + 0.6 * force, Math.min(x, 1 - x), (s.sound - now) / 1000);
    if (!strumNote) onPluck?.(i, midi);
    animate();
  };
  const slide = (e: PointerEvent<HTMLElement>) => {
    const r = canvas.current!.getBoundingClientRect(), t = performance.now();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, from = pickAt.current;
    pickAt.current = { x, y, t };
    if (!from || from.y === y) return;
    const way = y > from.y ? 1 : -1, speed = (Math.abs(y - from.y) * r.height) / Math.max(4, t - from.t);
    const hit = Array.from({ length: 6 }, (_, i) => i).filter((i) => (stringY(i) - from.y) * (stringY(i) - y) <= 0 && stringY(i) !== from.y);
    hit.sort((a, b) => way * (stringY(a) - stringY(b)));
    for (const i of hit) touch(i, Math.max(0.05, Math.min(0.95, from.x + ((x - from.x) * (stringY(i) - from.y)) / (y - from.y))), way, Math.min(1, 0.15 + speed / 2.5));
  };
  const lift = () => { pickAt.current = null; };
  /** Enter or Space with the pick on: one whole strum. */
  const strumAll = () => { strum.current.at = -1e9; for (let i = 0; i < 6; i++) touch(i, 0.3, -1, 0.6); };
  const release = (i: number, at: { x: number; y: number }) => {
    const wire = wires.current[i];
    // A click without a pull still gives the string a small push.
    const y = Math.abs(at.y) < 10 ? (at.y < 0 ? -10 : 10) : at.y;
    wire.finger = null; wire.waves = bend(at.x, y, softness(canvas.current!.clientWidth)); wire.since = performance.now();
    setTouching(false);
    const midi = tune ? tune() : notes[i];
    // In a tune, the last note stops when the next one starts, or they would blur together.
    if (tune) for (let k = 0; k < 6; k++) engine.damp(k);
    engine.pluck(i, midi, 0.35 + 0.65 * (Math.abs(y) / PULL), Math.max(0.07, Math.min(at.x, 1 - at.x)));
    onPluck?.(i, midi);
    animate();
  };

  const lit = (c: number) => live && cents !== null && (cents >= 0 ? c > 0 && c <= cents + 1.25 : c < 0 && c >= cents - 1.25);
  const angle = Math.max(-50, Math.min(50, cents ?? 0)) * 2.4;
  return (
    <section className={`board ${pegs ? 'has-pegs' : ''} ${live ? 'is-live' : ''} ${inTune ? 'in-tune' : ''} ${touching ? 'is-touched' : ''} ${picking ? 'is-pick' : ''}`}
      {...(picking ? { onPointerMove: slide, onPointerDown: slide, onPointerLeave: lift, onPointerCancel: lift, onPointerUp: (e: PointerEvent<HTMLElement>) => { if (e.pointerType !== 'mouse') lift(); } } : {})}>
      <div className="hole">
        <svg viewBox="0 0 400 400" aria-hidden>
          <circle cx="200" cy="200" r="190" className="ring-edge" />
          <circle cx="200" cy="200" r="157" className="hole-dark" />
          {PIECES.map((p, i) => (
            <path key={i} d={p.d} className={`piece ${Math.abs(p.cents) > 50 ? 'off-scale' : Math.abs(p.cents) < 5 ? 'centre' : ''} ${p.alt ? 'alt' : ''} ${lit(p.cents) ? 'lit' : ''}`} />
          ))}
          {cents !== null && (
            <g className="pointer" style={{ transform: `rotate(${angle}deg)` }}><path d="M200 6l11 0-11 24-11-24z" /></g>
          )}
        </svg>
      </div>
      <canvas ref={canvas} aria-hidden />
      <div className="grabs" role="group" aria-label="Playable strings">
        {notes.map((midi, i) => (
          <button key={i} style={{ top: `${stringY(i) * 100}%` }} aria-label={picking ? `Strum, from string ${6 - i}` : tune ? `String ${6 - i}, plays the next note` : `Play string ${6 - i}, ${pcName(midi, naming)}${octaveOf(midi)}`}
            onPointerEnter={() => { motion.current.hover = i; draw(); }} onPointerLeave={() => { motion.current.hover = null; draw(); }}
            onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); engine.damp(i); setTouching(true); pull(i, e); }}
            onPointerMove={(e) => { if (wires.current[i].finger) pull(i, e); }}
            onPointerUp={() => { const at = wires.current[i].finger; if (at) release(i, at); }}
            onPointerCancel={() => { wires.current[i].finger = null; setTouching(false); animate(); }}
            // Mouse and touch are handled above. This is the Enter or Space key.
            onClick={(e) => { if (e.detail === 0) { if (picking) strumAll(); else release(i, { x: 0.3, y: 34 }); } }} />
        ))}
      </div>
      <div className="readout">{children}</div>
      {pegs}
      {corner}
    </section>
  );
}
