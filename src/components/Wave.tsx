import { useEffect, useRef } from 'react';

/** The take as a waveform. Click it, or use the arrow keys, to jump. */
export function Wave({ samples, duration, position, onSeek }: { samples: Float32Array; duration: number; position: () => number; onSeek: (seconds: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), slider = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = canvas.current!, g = el.getContext('2d')!;
    let bars: number[] = [], id = 0, last = -1;
    const measure = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      el.width = el.clientWidth * dpr; el.height = el.clientHeight * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.floor(el.clientWidth / 4), size = samples.length / n;
      bars = Array.from({ length: n }, (_, i) => { let p = 0; const end = Math.floor((i + 1) * size), step = Math.max(1, Math.floor(size / 300)); for (let k = Math.floor(i * size); k < end; k += step) p = Math.max(p, Math.abs(samples[k])); return p; });
      const top = Math.max(...bars, 1e-6); bars = bars.map((b) => b / top); last = -1;
    };
    const draw = () => {
      id = requestAnimationFrame(draw);
      const at = position() / duration, w = el.clientWidth, h = el.clientHeight;
      if (Math.abs(at - last) * w < 0.4) return;
      last = at; g.clearRect(0, 0, w, h);
      bars.forEach((b, i) => { const x = i * 4, tall = Math.max(2, b * (h - 8)); g.fillStyle = x / w <= at ? '#f6cf83' : '#a9785a'; g.fillRect(x, (h - tall) / 2, 2.5, tall); });
      g.fillStyle = '#fbf0dc'; g.fillRect(Math.min(w - 2, at * w), 0, 2, h);
      const s = slider.current!; s.setAttribute('aria-valuenow', position().toFixed(1)); s.setAttribute('aria-valuetext', `${position().toFixed(1)} of ${duration.toFixed(1)} seconds`);
    };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); draw();
    return () => { ro.disconnect(); cancelAnimationFrame(id); };
  }, [samples, duration]);
  return (
    <div ref={slider} className="wave" role="slider" tabIndex={0} aria-label="Position in the recording" aria-valuemin={0} aria-valuemax={+duration.toFixed(1)} aria-valuenow={0}
      onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duration); }}
      onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 2 : e.key === 'ArrowLeft' ? -2 : 0; if (d) { e.preventDefault(); onSeek(Math.max(0, Math.min(duration - 0.05, position() + d))); } }}>
      <canvas ref={canvas} aria-hidden />
    </div>
  );
}
