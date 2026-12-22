import React, { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  Maximize2,
  Mic2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { api, formatTime, subscribeEngineEvents } from "../api";
import { hexToRgbString } from "../color";
import { LikeHeartButton, SPRINGS } from "../motion";
import type { FullStatePayload, SpectrumPayload } from "../types";
import { DockEdgeWave } from "./AudioVisualizer";

export const MiniPlayer: React.FC = () => {
  const [state, setState] = useState<FullStatePayload | null>(null);
  const [hovered, setHovered] = useState(false);
  const spectrumRef = useRef<SpectrumPayload>({ bands: [], bassEnergy: 0, level: 0 });
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.getFullState().then(setState).catch(() => {});
    let cleanup: (() => void) | undefined;
    subscribeEngineEvents({
      onState: (s) => setState(s),
      onProgress: (p) =>
        setState((prev) =>
          prev
            ? {
                ...prev,
                positionMs: p.positionMs,
                durationMs: p.durationMs > 0 ? p.durationMs : prev.durationMs,
                playing: p.playing,
                loading: p.loading,
              }
            : prev
        ),
      onLyrics: () => {},
      onToast: () => {},
      onSpectrum: (sp) => {
        spectrumRef.current = sp;
      },
    }).then((fn) => {
      cleanup = fn;
    });
    return () => cleanup?.();
  }, []);

  useEffect(() => {
    const accent = state?.settings.accentColor || "#38bdf8";
    document.documentElement.style.setProperty("--accent", accent);
    document.documentElement.style.setProperty("--accent-rgb", hexToRgbString(accent));
    document.documentElement.dataset.glass = state?.settings.glassPreset || "frost";
  }, [state?.settings.accentColor, state?.settings.glassPreset]);

  const track = state?.currentTrack;
  const posMs = state?.positionMs ?? 0;
  const durMs = state?.durationMs ?? 0;
  const pct = durMs > 0 ? Math.min(100, (posMs / durMs) * 100) : 0;

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!barRef.current || durMs <= 0) return;
    const rect = barRef.current.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    api.seekTo(p * durMs);
  };

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="glass-modal relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[18px] border border-white/14 p-3"
    >
      {/* Subtle album art ambient wash */}
      {track?.artworkUrl && (
        <img
          src={track.artworkUrl}
          alt=""
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-125 object-cover opacity-20 blur-2xl"
        />
      )}
      <DockEdgeWave
        enabled={(state?.settings.visualizerStyle || "aurora") !== "off"}
        playing={Boolean(state?.playing)}
        accentColor={state?.settings.accentColor || "#38bdf8"}
        spectrumRef={spectrumRef}
      />

      {/* Top Row: Cover + Title/Artist + Window Controls */}
      <div data-tauri-drag-region className="flex items-center gap-3">
        <div
          data-tauri-drag-region
          className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/15"
        >
          {track?.artworkUrl ? (
            <img
              src={track.artworkUrl}
              alt={track.title}
              draggable={false}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-500">
              <Mic2 className="h-5 w-5" />
            </div>
          )}
        </div>

        <div data-tauri-drag-region className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1">
            <div data-tauri-drag-region className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-bold text-white">
                {track?.title || "VelunaMusic"}
              </div>
              <div className="truncate text-[11.5px] text-zinc-400">
                {track?.artist || "Chưa phát bài hát"}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => api.expandFromMini()}
                title="Mở cửa sổ chính"
                className="flex h-6 w-6 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/12 hover:text-white"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => api.closeMiniPlayer()}
                title="Đóng trình phát thu nhỏ"
                className="flex h-6 w-6 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-500/80 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="mt-1.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                transition={SPRINGS.snappy}
                onClick={() => api.prevTrack()}
                className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-200 hover:bg-white/12 hover:text-white"
              >
                <SkipBack className="h-3.5 w-3.5 fill-current" />
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                transition={SPRINGS.snappy}
                onClick={() => api.togglePlay()}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-zinc-950 shadow-[0_0_16px_rgba(var(--accent-rgb),0.45)]"
              >
                {state?.playing ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                )}
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                transition={SPRINGS.snappy}
                onClick={() => api.nextTrack()}
                className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-200 hover:bg-white/12 hover:text-white"
              >
                <SkipForward className="h-3.5 w-3.5 fill-current" />
              </motion.button>
            </div>

            <div className="flex items-center gap-1.5">
              <LikeHeartButton
                liked={Boolean(state?.liked)}
                onClick={() => api.toggleLike(null)}
                className="h-7 w-7"
              />
              <span className="font-mono-num text-[10px] text-zinc-400">
                {formatTime(posMs)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Mini Interactive Scrub Bar */}
      <div
        ref={barRef}
        onClick={handleSeekClick}
        className="group mt-2 flex h-2.5 w-full cursor-pointer items-center"
      >
        <div
          className={`relative w-full overflow-hidden rounded-full bg-white/15 transition-[height] duration-150 ${
            hovered ? "h-[5px]" : "h-[3px]"
          }`}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-white"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
};
