import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Gauge, RotateCcw, ShieldCheck, SlidersHorizontal, Waves, X } from "lucide-react";
import { SPRINGS } from "../motion";

const BAND_LABELS = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];

const PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass Boost": [6.5, 5.5, 4, 2, 0.5, 0, 0, 0, 0.5, 1],
  Vocal: [-2, -2, -1, 0.5, 2.5, 3.5, 3.5, 2, 0, -1],
  Electronic: [5.5, 4.5, 1.5, 0, -2, 0, 1.5, 2.5, 4.5, 5.5],
  Acoustic: [3, 3, 2, 1, 1, 1.5, 2.5, 3, 2.5, 2],
  "Late Night": [5, 4, 2, 0, 0, 0, 0.5, 1.5, 3, 4],
  Cinema: [4.5, 3.5, 2, 0.5, 0, 1.5, 2.5, 3, 4, 3.5],
};

function buildSmoothBezier(points: ReadonlyArray<readonly [number, number]>): string {
  if (points.length < 2) return "";
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

interface Props {
  open: boolean;
  onClose: () => void;
  enabled: boolean;
  preset: string;
  gains: number[];
  preamp: number;
  noClip: boolean;
  normalize: string;
  crossfadeSecs: number;
  crossfadeStyle: string;
  playbackSpeed: number;
  keepPitch: boolean;
  pitchSemitones: number;
  onApplyEq: (
    enabled: boolean,
    preset: string,
    gains: number[],
    preamp: number,
    noClip: boolean
  ) => void;
  onChangeNormalize: (mode: string) => void;
  onChangeCrossfade: (secs: number, style: string) => void;
  onChangeSpeed: (speed: number, keepPitch: boolean, pitchSemitones: number) => void;
  lang: string;
}

export const EqModal: React.FC<Props> = ({
  open,
  onClose,
  enabled,
  preset,
  gains,
  preamp,
  noClip,
  normalize,
  crossfadeSecs,
  crossfadeStyle,
  playbackSpeed,
  keepPitch,
  pitchSemitones,
  onApplyEq,
  onChangeNormalize,
  onChangeCrossfade,
  onChangeSpeed,
  lang,
}) => {
  const isEn = lang === "en";
  const safeGains = gains.length === 10 ? gains : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  const updateBand = (index: number, val: number) => {
    const next = [...safeGains];
    next[index] = val;
    onApplyEq(true, "Custom", next, preamp, noClip);
  };

  const points = safeGains.map((g, i) => {
    const x = 18 + (i / 9) * 564;
    const y = 46 - (g / 12) * 34;
    return [x, y] as const;
  });
  const curveD = buildSmoothBezier(points);
  const areaD = `${curveD} L ${points[points.length - 1][0].toFixed(1)} 92 L ${points[0][0].toFixed(1)} 92 Z`;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div onClick={onClose} className="absolute inset-0 bg-black/58 backdrop-blur-sm" />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={SPRINGS.snappy}
            className="glass-modal relative z-10 max-h-[88vh] w-full max-w-[680px] overflow-y-auto rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]">
                  <SlidersHorizontal className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-[16px] font-bold text-white">
                    {isEn ? "10-Band Equalizer & Pro DSP" : "Bộ chỉnh âm EQ 10 băng tần & DSP"}
                  </h2>
                  <p className="text-[11.5px] text-zinc-400">
                    {isEn
                      ? "RBJ biquad filters · -1 dBFS limiter · Crossfade & Tempo"
                      : "Bộ lọc biquad thời gian thực · giới hạn đỉnh -1 dBFS · Crossfade & Tốc độ"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => onApplyEq(!enabled, preset, safeGains, preamp, noClip)}
                  className={`rounded-full px-3.5 py-1 text-[12px] font-semibold transition ${
                    enabled
                      ? "bg-[var(--accent)] text-zinc-950 shadow-[0_0_16px_rgba(var(--accent-rgb),0.4)]"
                      : "border border-white/12 bg-white/[0.05] text-zinc-300"
                  }`}
                >
                  {enabled ? (isEn ? "Enabled" : "Đang bật") : isEn ? "Bypassed" : "Đang tắt"}
                </motion.button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-5 p-6">
              {/* 7 Curated Presets */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(PRESETS).map(([name, curve]) => (
                    <motion.button
                      key={name}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => onApplyEq(true, name, curve, preamp, noClip)}
                      className={`rounded-full border px-3 py-1 text-[12px] font-medium transition ${
                        enabled && preset === name
                          ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.20)] text-white"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {name}
                    </motion.button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => onApplyEq(enabled, "Flat", PRESETS.Flat, 0, true)}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              {/* Smooth Bézier Frequency Response Curve */}
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-black/35 px-2 py-2">
                <svg viewBox="0 0 600 92" className="h-24 w-full">
                  <defs>
                    <linearGradient id="eqCurveFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.42" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>
                  <line x1="12" y1="46" x2="588" y2="46" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 4" />
                  <path
                    d={areaD}
                    fill="url(#eqCurveFill)"
                    opacity={enabled ? 1 : 0.25}
                    className="transition-all duration-200"
                  />
                  <path
                    d={curveD}
                    fill="none"
                    stroke={enabled ? "var(--accent)" : "#52525b"}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    style={{
                      filter: enabled ? "drop-shadow(0 0 8px rgba(var(--accent-rgb), 0.7))" : "none",
                    }}
                  />
                  {points.map(([x, y], i) => (
                    <circle
                      key={i}
                      cx={x}
                      cy={y}
                      r="3.5"
                      fill={enabled ? "#ffffff" : "#71717a"}
                      stroke={enabled ? "var(--accent)" : "transparent"}
                      strokeWidth="1.5"
                    />
                  ))}
                </svg>
              </div>

              {/* 10-Band Vertical Sliders */}
              <div className="grid grid-cols-10 gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3 py-4">
                {BAND_LABELS.map((lbl, idx) => (
                  <div key={lbl} className="flex flex-col items-center gap-2">
                    <span className="font-mono-num text-[10px] text-zinc-400">
                      {safeGains[idx] > 0 ? `+${safeGains[idx].toFixed(0)}` : safeGains[idx].toFixed(0)}
                    </span>
                    <div className="flex h-28 items-center justify-center">
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={safeGains[idx]}
                        onChange={(e) => updateBand(idx, parseFloat(e.target.value))}
                        className="veluna-slider w-24 -rotate-90"
                      />
                    </div>
                    <span className="font-mono-num text-[10.5px] font-medium text-zinc-300">{lbl}</span>
                  </div>
                ))}
              </div>

              {/* Preamp + Peak Limiter + LUFS Normalization */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-zinc-200">Preamp</span>
                    <span className="font-mono-num text-[var(--accent)]">
                      {preamp > 0 ? `+${preamp.toFixed(1)} dB` : `${preamp.toFixed(1)} dB`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={preamp}
                    onChange={(e) => onApplyEq(enabled, preset, safeGains, parseFloat(e.target.value), noClip)}
                    className="veluna-slider mt-2.5 w-full"
                  />
                  <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11.5px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={noClip}
                      onChange={(e) => onApplyEq(enabled, preset, safeGains, preamp, e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{isEn ? "Auto peak limiter (-1 dBFS)" : "Tự chống vỡ tiếng (-1 dBFS)"}</span>
                  </label>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                  <div className="text-[12px] font-medium text-zinc-200">
                    {isEn ? "Loudness Normalization" : "Cân bằng âm lượng (LUFS)"}
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    {[
                      { key: "normal", label: "-14 LUFS" },
                      { key: "quiet", label: "-19 LUFS" },
                      { key: "off", label: isEn ? "Off" : "Tắt" },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => onChangeNormalize(opt.key)}
                        className={`rounded-xl border px-2 py-2 text-[11.5px] font-medium transition ${
                          normalize === opt.key
                            ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                            : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Crossfade + Speed & Pitch */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                      <Waves className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Crossfade
                    </span>
                    <span className="font-mono-num text-[var(--accent)]">
                      {crossfadeSecs === 0 ? (isEn ? "Gapless" : "Liên tục") : `${crossfadeSecs}s`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={crossfadeSecs}
                    onChange={(e) => onChangeCrossfade(parseInt(e.target.value, 10), crossfadeStyle)}
                    className="veluna-slider mt-2.5 w-full"
                  />
                  <div className="mt-2.5 grid grid-cols-3 gap-1">
                    {[
                      { k: "smooth", l: "Smooth" },
                      { k: "linear", l: "Linear" },
                      { k: "bass-swap", l: "Bass Swap" },
                    ].map((st) => (
                      <button
                        key={st.k}
                        type="button"
                        onClick={() => onChangeCrossfade(crossfadeSecs, st.k)}
                        className={`rounded-lg border px-2 py-1 text-[10.5px] font-medium transition ${
                          crossfadeStyle === st.k
                            ? "border-[var(--accent)]/60 bg-[rgba(var(--accent-rgb),0.18)] text-white"
                            : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {st.l}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                      <Gauge className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {isEn ? "Speed & Pitch" : "Tốc độ & Cao độ"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeSpeed(1.0, true, 0)}
                      className="font-mono-num text-[11px] text-[var(--accent)] hover:underline"
                    >
                      {playbackSpeed.toFixed(2)}x · {pitchSemitones >= 0 ? `+${pitchSemitones}` : pitchSemitones} st
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={playbackSpeed}
                    onChange={(e) => onChangeSpeed(parseFloat(e.target.value), keepPitch, pitchSemitones)}
                    className="veluna-slider mt-2 w-full"
                  />
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                    <label className="flex cursor-pointer items-center gap-1.5 text-zinc-300">
                      <input
                        type="checkbox"
                        checked={keepPitch}
                        onChange={(e) => onChangeSpeed(playbackSpeed, e.target.checked, pitchSemitones)}
                        className="accent-[var(--accent)]"
                      />
                      <span>{isEn ? "Keep pitch" : "Giữ tông"}</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onChangeSpeed(playbackSpeed, keepPitch, Math.max(-6, pitchSemitones - 1))}
                        className="rounded bg-white/[0.07] px-1.5 py-0.5 text-zinc-300 hover:bg-white/15"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeSpeed(playbackSpeed, keepPitch, Math.min(6, pitchSemitones + 1))}
                        className="rounded bg-white/[0.07] px-1.5 py-0.5 text-zinc-300 hover:bg-white/15"
                      >
                        +1
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
