import React, { useEffect, useRef } from "react";
import type { SpectrumPayload, VisualizerStyle } from "../types";

interface VisualizerProps {
  style: VisualizerStyle;
  playing: boolean;
  accentColor: string;
  spectrumRef: React.MutableRefObject<SpectrumPayload>;
  className?: string;
}

/**
 * 60fps Canvas Audio Visualizer Suite powered by Rust real-time FFT spectrum:
 * - aurora: layered translucent organic wave ribbon
 * - bars: mirrored logarithmic spectrum bars with glowing peak caps
 * - halo: circular radial aura pulsing around cover art
 * - minimal: ultra-sleek thin horizon frequency line
 */
export const AudioVisualizer: React.FC<VisualizerProps> = ({
  style,
  playing,
  accentColor,
  spectrumRef,
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (style === "off") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const smoothed = new Float32Array(48);
    const peaks = new Float32Array(48);
    let raf = 0;
    let phase = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(10, Math.floor(rect.width * dpr));
      const h = Math.max(10, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const src = spectrumRef.current.bands;
      const bass = playing ? spectrumRef.current.bassEnergy : 0;
      phase += playing ? 0.035 + bass * 0.04 : 0.008;

      for (let i = 0; i < 48; i++) {
        const target = playing && src && src.length > i ? src[i] : 0;
        const k = target > smoothed[i] ? 0.36 : 0.14;
        smoothed[i] += (target - smoothed[i]) * k;
        if (smoothed[i] > peaks[i]) peaks[i] = smoothed[i];
        else peaks[i] = Math.max(0, peaks[i] - 0.012);
      }

      if (style === "bars") {
        const count = 40;
        const gap = 3;
        const barW = Math.max(2, (w - gap * (count - 1)) / count);
        const midY = h * 0.54;
        const maxBarH = h * 0.44;
        for (let i = 0; i < count; i++) {
          const v = smoothed[i];
          const bh = Math.max(2, v * maxBarH);
          const x = i * (barW + gap);
          const grad = ctx.createLinearGradient(0, midY - bh, 0, midY + bh * 0.65);
          grad.addColorStop(0, "#ffffff");
          grad.addColorStop(0.45, accentColor);
          grad.addColorStop(1, "rgba(56, 189, 248, 0.18)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, midY - bh, barW, bh, barW / 2);
          ctx.fill();

          // Soft mirror reflection
          ctx.globalAlpha = 0.28;
          ctx.beginPath();
          ctx.roundRect(x, midY + 2, barW, bh * 0.55, barW / 2);
          ctx.fill();
          ctx.globalAlpha = 1;

          // Peak cap dot
          const py = midY - Math.max(3, peaks[i] * maxBarH) - 3;
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.fillRect(x, py, barW, 1.5);
        }
      } else if (style === "aurora") {
        const drawLayer = (ampScale: number, alpha: number, phaseShift: number, fillBottom: boolean) => {
          ctx.beginPath();
          const baseY = h * 0.72;
          ctx.moveTo(0, baseY);
          const steps = 48;
          for (let i = 0; i < steps; i++) {
            const t = i / (steps - 1);
            const x = t * w;
            const env = Math.sin(t * Math.PI);
            const y =
              baseY -
              (smoothed[i] * h * 0.58 * ampScale +
                Math.sin(t * 7 + phase + phaseShift) * (3 + bass * 8) * env);
            if (i === 0) ctx.lineTo(x, y);
            else {
              const prevX = ((i - 1) / (steps - 1)) * w;
              const cx = (prevX + x) * 0.5;
              ctx.quadraticCurveTo(prevX, y, cx, y);
            }
          }
          ctx.lineTo(w, baseY);
          if (fillBottom) {
            ctx.lineTo(w, h);
            ctx.lineTo(0, h);
            ctx.closePath();
            const g = ctx.createLinearGradient(0, h * 0.1, 0, h);
            g.addColorStop(0, accentColor);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.globalAlpha = alpha;
            ctx.fillStyle = g;
            ctx.fill();
          } else {
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        };
        drawLayer(1.0, 0.34, 0, true);
        drawLayer(0.72, 0.22, 1.4, true);
        drawLayer(0.95, 0.72, 0.35, false);
      } else if (style === "halo") {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const baseR = Math.min(w, h) * 0.36;
        const maxSpike = Math.min(w, h) * 0.13;
        const rays = 48;

        ctx.save();
        ctx.translate(cx, cy);
        for (let i = 0; i < rays; i++) {
          const angle = (i / rays) * Math.PI * 2 - Math.PI / 2 + phase * 0.15;
          const v = smoothed[i];
          const r0 = baseR;
          const r1 = baseR + 4 + v * maxSpike;
          const x0 = Math.cos(angle) * r0;
          const y0 = Math.sin(angle) * r0;
          const x1 = Math.cos(angle) * r1;
          const y1 = Math.sin(angle) * r1;
          ctx.strokeStyle = i % 2 === 0 ? accentColor : "rgba(255,255,255,0.75)";
          ctx.globalAlpha = 0.35 + v * 0.65;
          ctx.lineWidth = 2.6;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      } else if (style === "minimal") {
        const midY = h * 0.5;
        ctx.beginPath();
        for (let i = 0; i < 48; i++) {
          const x = (i / 47) * w;
          const sign = i % 2 === 0 ? 1 : -1;
          const y = midY + sign * smoothed[i] * h * 0.38;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 2;
        ctx.shadowBlur = 12;
        ctx.shadowColor = accentColor;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      const energySum = smoothed.reduce((a, b) => a + b, 0);
      if (!document.hidden && (playing || energySum > 0.015)) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [style, playing, accentColor, spectrumRef]);

  if (style === "off") return null;

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none block ${className}`}
      aria-hidden="true"
    />
  );
};

/**
 * Subtle audio-reactive horizon wave embedded along the top edge of PlayerDock.
 */
export const DockEdgeWave: React.FC<{
  enabled: boolean;
  playing: boolean;
  accentColor: string;
  spectrumRef: React.MutableRefObject<SpectrumPayload>;
}> = ({ enabled, playing, accentColor, spectrumRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const smooth = new Float32Array(48);
    let raf = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(10, Math.floor(rect.width));
      canvas.height = Math.max(4, Math.floor(rect.height));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const bands = spectrumRef.current.bands;

      let sum = 0;
      for (let i = 0; i < 48; i++) {
        const tgt = playing && bands && bands.length > i ? bands[i] : 0;
        smooth[i] += (tgt - smooth[i]) * (tgt > smooth[i] ? 0.35 : 0.12);
        sum += smooth[i];
      }

      if (sum > 0.02) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < 48; i++) {
          const x = (i / 47) * w;
          const y = h - smooth[i] * h * 0.92;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "rgba(56,189,248,0)");
        grad.addColorStop(0.25, accentColor);
        grad.addColorStop(0.5, "#ffffff");
        grad.addColorStop(0.75, accentColor);
        grad.addColorStop(1, "rgba(56,189,248,0)");
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      if (!document.hidden && (playing || sum > 0.015)) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [enabled, playing, accentColor, spectrumRef]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-x-0 top-0 h-[18px] w-full"
      aria-hidden="true"
    />
  );
};
