import React from "react";
import { RotateCcw, ShieldCheck, SlidersHorizontal, X } from "lucide-react";

const BAND_LABELS = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];

const PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass boost": [6, 5, 4, 2, 0.5, 0, 0, 0, 0, 0],
  Vocal: [-2, -2, -1, 0, 2, 3, 3, 2, 0, -1],
  Acoustic: [3, 3, 2, 1, 1, 1, 2, 3, 2, 2],
  Electronic: [5, 4, 1, 0, -2, 0, 1, 2, 4, 5],
  "Late night": [5, 4, 2, 0, 0, 0, 0, 1, 3, 4],
};

interface Props {
  open: boolean;
  onClose: () => void;
  enabled: boolean;
  preset: string;
  gains: number[];
  preamp: number;
  noClip: boolean;
  normalize: string;
  onApplyEq: (
    enabled: boolean,
    preset: string,
    gains: number[],
    preamp: number,
    noClip: boolean
  ) => void;
  onChangeNormalize: (mode: string) => void;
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
  onApplyEq,
  onChangeNormalize,
  lang,
}) => {
  const isEn = lang === "en";
  if (!open) return null;

  const safeGains = gains.length === 10 ? gains : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  const updateBand = (index: number, val: number) => {
    const next = [...safeGains];
    next[index] = val;
    onApplyEq(true, "Custom", next, preamp, noClip);
  };

  // Build smooth SVG frequency response preview path
  const points = safeGains.map((g, i) => {
    const x = 16 + (i / 9) * 528;
    const y = 44 - (g / 12) * 34;
    return [x, y] as const;
  });
  const pathD = points
    .map((p, i) => (i === 0 ? `M ${p[0]} ${p[1]}` : `L ${p[0]} ${p[1]}`))
    .join(" ");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/55 backdrop-blur-sm" />
      <div className="glass-modal relative z-10 w-full max-w-[640px] overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[16px] font-bold text-white">
                {isEn ? "10-Band Equalizer & DSP" : "Bộ chỉnh âm EQ 10 băng tần & DSP"}
              </h2>
              <p className="text-[11.5px] text-zinc-400">
                {isEn ? "Real-time RBJ cascade filters · -1 dBFS peak limiter" : "Bộ lọc biquad thời gian thực · giới hạn đỉnh -1 dBFS"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyEq(!enabled, preset, safeGains, preamp, noClip)}
              className={`rounded-full px-3.5 py-1 text-[12px] font-semibold transition ${
                enabled
                  ? "bg-[var(--accent)] text-zinc-950"
                  : "border border-white/12 bg-white/[0.05] text-zinc-300"
              }`}
            >
              {enabled ? (isEn ? "Enabled" : "Đang bật") : isEn ? "Bypassed" : "Đang tắt"}
            </button>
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
          {/* Curated Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(PRESETS).map(([name, curve]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => onApplyEq(true, name, curve, preamp, noClip)}
                  className={`rounded-full border px-3 py-1 text-[12px] font-medium transition ${
                    enabled && preset === name
                      ? "border-[var(--accent)]/60 bg-[rgba(var(--accent-rgb),0.18)] text-white"
                      : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onApplyEq(enabled, "Flat", PRESETS.Flat, 0, noClip)}
              className="flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11.5px] text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>

          {/* Real-time Frequency Curve */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-black/30 px-2 py-2">
            <svg viewBox="0 0 560 88" className="h-20 w-full">
              <line x1="16" y1="44" x2="544" y2="44" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 4" />
              <path
                d={pathD}
                fill="none"
                stroke={enabled ? "var(--accent)" : "rgba(255,255,255,0.28)"}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {points.map(([x, y], i) => (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r="3.5"
                  fill={enabled ? "#ffffff" : "rgba(255,255,255,0.4)"}
                />
              ))}
            </svg>
          </div>

          {/* 10 Vertical Band Sliders */}
          <div className="grid grid-cols-10 gap-2 pt-1">
            {BAND_LABELS.map((label, i) => {
              const val = safeGains[i] ?? 0;
              return (
                <div key={label} className="flex flex-col items-center gap-2">
                  <span className="font-mono-num text-[10px] text-zinc-300">
                    {val > 0 ? `+${val.toFixed(0)}` : val.toFixed(0)}
                  </span>
                  <div className="flex h-32 items-center justify-center">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={val}
                      onChange={(e) => updateBand(i, parseFloat(e.target.value))}
                      className="veluna-slider w-28 -rotate-90"
                    />
                  </div>
                  <span className="font-mono-num text-[10.5px] text-zinc-400">{label}</span>
                </div>
              );
            })}
          </div>

          {/* Preamp + No-Clip + Loudness Normalization (-14 LUFS) */}
          <div className="grid grid-cols-1 gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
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
                onChange={(e) =>
                  onApplyEq(enabled, preset, safeGains, parseFloat(e.target.value), noClip)
                }
                className="veluna-slider mt-2.5 w-full"
              />
              <button
                type="button"
                onClick={() => onApplyEq(enabled, preset, safeGains, preamp, !noClip)}
                className="mt-3 flex items-center gap-1.5 text-[11.5px] text-zinc-300 hover:text-white"
              >
                <ShieldCheck
                  className={`h-3.5 w-3.5 ${noClip ? "text-emerald-400" : "text-zinc-500"}`}
                />
                <span>
                  {isEn ? "Auto headroom (prevent clipping)" : "Tự giảm đỉnh tránh vỡ tiếng"}
                </span>
              </button>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
              <div className="text-[12px] font-medium text-zinc-200">
                {isEn ? "Loudness Normalization" : "Cân bằng âm lượng (LUFS)"}
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {isEn ? "Keeps tracks consistent across albums" : "Giữ âm lượng đồng đều giữa các bài hát"}
              </p>
              <div className="mt-3 flex gap-1.5">
                {[
                  { key: "normal", label: "-14 LUFS" },
                  { key: "quiet", label: "-19 LUFS" },
                  { key: "off", label: isEn ? "Off" : "Tắt" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onChangeNormalize(opt.key)}
                    className={`font-mono-num flex-1 rounded-xl border py-1.5 text-[11.5px] font-medium transition ${
                      normalize === opt.key || (opt.key === "normal" && normalize === "1")
                        ? "border-[var(--accent)]/60 bg-[rgba(var(--accent-rgb),0.18)] text-white"
                        : "border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
