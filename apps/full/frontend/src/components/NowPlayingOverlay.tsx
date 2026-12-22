import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ChevronDown,
  Disc3,
  Languages,
  ListMusic,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { formatTime } from "../api";
import { LikeHeartButton, SPRINGS } from "../motion";
import type {
  LyricsResult,
  MotionLevel,
  RepeatMode,
  SpectrumPayload,
  StreamBadge,
  TrackItem,
  VisualizerStyle,
} from "../types";
import { AudioVisualizer } from "./AudioVisualizer";

const VIS_MODES: Array<{ key: VisualizerStyle; label: string; labelVi: string }> = [
  { key: "aurora", label: "Aurora", labelVi: "Cực quang" },
  { key: "bars", label: "Bars", labelVi: "Cột phổ" },
  { key: "halo", label: "Halo", labelVi: "Vòng hào quang" },
  { key: "minimal", label: "Minimal", labelVi: "Tối giản" },
  { key: "off", label: "Off", labelVi: "Tắt" },
];

interface Props {
  open: boolean;
  onClose: () => void;
  track: TrackItem | null;
  playing: boolean;
  loading: boolean;
  positionMs: number;
  durationMs: number;
  shuffle: boolean;
  repeat: RepeatMode;
  liked: boolean;
  streamBadge: StreamBadge | null;
  lyrics: LyricsResult | null;
  offsetMs: number;
  vinylSpin: boolean;
  visualizerStyle: VisualizerStyle;
  accentColor: string;
  motionLevel: MotionLevel;
  spectrumRef: React.MutableRefObject<SpectrumPayload>;
  onChangeOffset: (ms: number) => void;
  onToggleVinyl: () => void;
  onChangeVisualizer: (style: VisualizerStyle) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (ms: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: () => void;
  onToggleQueue: () => void;
  lang: string;
}

export const NowPlayingOverlay: React.FC<Props> = ({
  open,
  onClose,
  track,
  playing,
  loading,
  positionMs,
  durationMs,
  shuffle,
  repeat,
  liked,
  streamBadge,
  lyrics,
  offsetMs,
  vinylSpin,
  visualizerStyle,
  accentColor,
  motionLevel,
  spectrumRef,
  onChangeOffset,
  onToggleVinyl,
  onChangeVisualizer,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onToggleQueue,
  lang,
}) => {
  const isEn = lang === "en";
  const [showTranslation, setShowTranslation] = useState(true);
  const [showRomanization, setShowRomanization] = useState(true);
  const [smoothMs, setSmoothMs] = useState(positionMs);
  const [lyricsHovered, setLyricsHovered] = useState(false);
  const lastSyncRef = useRef({ ms: positionMs, at: performance.now() });
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const userScrollingRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    lastSyncRef.current = { ms: positionMs, at: performance.now() };
    setSmoothMs(positionMs);
  }, [positionMs]);

  useEffect(() => {
    if (!open || !playing) return;
    let raf = 0;
    const step = () => {
      const elapsed = performance.now() - lastSyncRef.current.at;
      const next = Math.min(durationMs || Infinity, lastSyncRef.current.ms + elapsed);
      setSmoothMs(next);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [open, playing, durationMs]);

  const adjustedMs = Math.max(0, smoothMs + offsetMs);

  const activeIndex = useMemo(() => {
    if (!lyrics?.has_time_sync || !lyrics.lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].start_ms <= adjustedMs) idx = i;
      else break;
    }
    return idx;
  }, [lyrics, adjustedMs]);

  useEffect(() => {
    if (!open || activeIndex < 0 || userScrollingRef.current) return;
    activeLineRef.current?.scrollIntoView({
      behavior: motionLevel === "reduced" ? "auto" : "smooth",
      block: "center",
    });
  }, [activeIndex, open, motionLevel]);

  const hasSubtitles = Boolean(lyrics?.lines.some((l) => l.translation || l.romanization));
  const pct = durationMs > 0 ? Math.min(100, (smoothMs / durationMs) * 100) : 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={motionLevel === "reduced" ? { opacity: 0 } : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={motionLevel === "reduced" ? { opacity: 0 } : { opacity: 0, y: 24 }}
          transition={SPRINGS.silky}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#050609]/88 backdrop-blur-3xl"
        >
          {/* Ambient cover-tinted cinema wash */}
          <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            {track?.artworkUrl && (
              <img
                src={track.artworkUrl}
                alt=""
                className="h-full w-full scale-125 object-cover opacity-26 blur-[110px] saturate-150 transition-all duration-1000"
              />
            )}
            <div className="ambient-blob-a absolute -left-24 top-0 h-[560px] w-[560px] rounded-full opacity-75 blur-3xl" />
            <div className="ambient-blob-b absolute -right-24 bottom-0 h-[560px] w-[560px] rounded-full opacity-65 blur-3xl" />
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/45 to-black/75" />
          </div>

          {/* Top Controls Bar */}
          <div
            data-tauri-drag-region
            className="flex h-14 shrink-0 items-center justify-between px-6"
          >
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={onClose}
              className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-1.5 text-[12.5px] font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/12 hover:text-white"
            >
              <ChevronDown className="h-4 w-4" />
              <span>{isEn ? "Collapse" : "Thu gọn"}</span>
            </motion.button>

            {/* Center: Switchable Live Audio Visualizer Modes */}
            <div className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] p-1 md:flex">
              <Activity className="ml-2 mr-1 h-3.5 w-3.5 text-[var(--accent)]" />
              {VIS_MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => onChangeVisualizer(m.key)}
                  className={`relative rounded-full px-2.5 py-1 text-[11.5px] font-medium transition ${
                    visualizerStyle === m.key ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {visualizerStyle === m.key && (
                    <motion.span
                      layoutId="np-vis-pill"
                      transition={SPRINGS.snappy}
                      className="absolute inset-0 -z-10 rounded-full bg-[rgba(var(--accent-rgb),0.28)] ring-1 ring-[var(--accent)]/50"
                    />
                  )}
                  {isEn ? m.label : m.labelVi}
                </button>
              ))}
            </div>

            {/* Right: Vinyl Spin, Translation, Offset Pill & Queue */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleVinyl}
                title={isEn ? "Toggle Vinyl Spin" : "Chế độ đĩa than xoay"}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition ${
                  vinylSpin
                    ? "border-[var(--accent)]/45 bg-[rgba(var(--accent-rgb),0.18)] text-white"
                    : "border-white/10 bg-white/[0.05] text-zinc-400 hover:text-white"
                }`}
              >
                <Disc3 className={`h-3.5 w-3.5 ${vinylSpin && playing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">Vinyl</span>
              </button>

              {hasSubtitles && (
                <button
                  type="button"
                  onClick={() => {
                    setShowTranslation((v) => !v);
                    setShowRomanization((v) => !v);
                  }}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition ${
                    showTranslation || showRomanization
                      ? "border-[var(--accent)]/40 bg-[rgba(var(--accent-rgb),0.16)] text-white"
                      : "border-white/10 bg-white/[0.05] text-zinc-400 hover:text-white"
                  }`}
                >
                  <Languages className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{isEn ? "Trans / Romaji" : "Dịch / Phiên âm"}</span>
                </button>
              )}

              <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-1.5 py-1 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => onChangeOffset(offsetMs - 100)}
                  title="-100ms"
                  className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="font-mono-num min-w-[54px] text-center text-[11px] text-zinc-200">
                  {offsetMs > 0 ? `+${offsetMs}ms` : `${offsetMs}ms`}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeOffset(offsetMs + 100)}
                  title="+100ms"
                  className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white"
                >
                  <Plus className="h-3 w-3" />
                </button>
                {offsetMs !== 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeOffset(0)}
                    title={isEn ? "Reset sync offset" : "Đặt lại độ trễ"}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onToggleQueue}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-zinc-200 transition hover:bg-white/14"
                title={isEn ? "Queue (Q)" : "Danh sách chờ (Q)"}
              >
                <ListMusic className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Split-Screen Cinema Content */}
          <div className="mx-auto grid w-full max-w-[1380px] flex-1 grid-cols-1 gap-10 overflow-hidden px-8 pb-8 pt-2 lg:grid-cols-[420px_minmax(0,1fr)] xl:grid-cols-[460px_minmax(0,1fr)]">
            {/* Left: Floating Art + Halo/Visualizer + Transport */}
            <div className="flex flex-col items-center justify-center">
              <div className="relative flex w-full max-w-[390px] items-center justify-center">
                {visualizerStyle === "halo" && (
                  <AudioVisualizer
                    style="halo"
                    playing={playing}
                    accentColor={accentColor}
                    spectrumRef={spectrumRef}
                    className="absolute -inset-12 h-[calc(100%+96px)] w-[calc(100%+96px)]"
                  />
                )}

                <motion.div
                  animate={{ scale: playing ? 1 : 0.94 }}
                  transition={SPRINGS.silky}
                  className={`relative aspect-square w-full max-w-[356px] overflow-hidden border border-white/15 bg-white/[0.05] shadow-[0_32px_90px_rgba(0,0,0,0.68)] ${
                    vinylSpin ? "rounded-full p-2.5 bg-zinc-950/85" : "rounded-[28px]"
                  }`}
                >
                  {track?.artworkUrl ? (
                    <motion.img
                      layoutId={motionLevel === "reduced" ? undefined : "hero-cover-art"}
                      transition={SPRINGS.silky}
                      src={track.artworkUrl}
                      alt={track.title}
                      className={`h-full w-full object-cover ${
                        vinylSpin
                          ? `rounded-full ${playing ? "vinyl-spinning" : "vinyl-paused"}`
                          : ""
                      }`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-zinc-500">
                      VelunaMusic
                    </div>
                  )}
                  {vinylSpin && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="h-14 w-14 rounded-full border-4 border-zinc-900/90 bg-[#08090d]/95 shadow-inner ring-1 ring-white/15" />
                    </div>
                  )}
                </motion.div>
              </div>

              {/* Linear Visualizer beneath cover art when Aurora / Bars / Minimal */}
              {visualizerStyle !== "off" && visualizerStyle !== "halo" && (
                <div className="mt-4 h-14 w-full max-w-[370px] overflow-hidden rounded-2xl">
                  <AudioVisualizer
                    style={visualizerStyle}
                    playing={playing}
                    accentColor={accentColor}
                    spectrumRef={spectrumRef}
                    className="h-full w-full"
                  />
                </div>
              )}

              <div className="mt-4 w-full max-w-[370px]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={track?.id || "none"}
                        initial={motionLevel === "reduced" ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={motionLevel === "reduced" ? undefined : { opacity: 0, y: -8 }}
                        transition={SPRINGS.snappy}
                      >
                        <h1 className="truncate text-[22px] font-bold tracking-tight text-white">
                          {track?.title || (isEn ? "Nothing playing" : "Chưa phát bài hát")}
                        </h1>
                        <p className="mt-0.5 truncate text-[14.5px] text-zinc-300">
                          {track?.artist || "—"}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                  <LikeHeartButton
                    liked={liked}
                    onClick={onToggleLike}
                    size="lg"
                    className="h-9 w-9 shrink-0"
                  />
                </div>

                {/* Audio Quality / Codec / LUFS Pill */}
                {streamBadge && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[10.5px] font-medium text-zinc-200">
                      {streamBadge.offline
                        ? "OFFLINE"
                        : `${streamBadge.codec}${streamBadge.itag ? ` · itag ${streamBadge.itag}` : ""}`}
                    </span>
                    {streamBadge.bitrateKbps && (
                      <span className="font-mono-num rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-zinc-300">
                        {streamBadge.bitrateKbps} kbps
                      </span>
                    )}
                    {streamBadge.lufsLabel && (
                      <span className="font-mono-num rounded-full border border-[var(--accent)]/30 bg-[rgba(var(--accent-rgb),0.12)] px-2 py-0.5 text-[10.5px] text-[var(--accent)]">
                        {streamBadge.lufsLabel}
                      </span>
                    )}
                  </div>
                )}

                {/* Scrub Bar */}
                <div className="mt-4">
                  <div
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                      if (durationMs > 0) onSeek(ratio * durationMs);
                    }}
                    className="group flex h-4 cursor-pointer items-center"
                  >
                    <div className="h-[4px] w-full overflow-hidden rounded-full bg-white/15 transition-[height] group-hover:h-[6px]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-white"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="font-mono-num mt-1 flex justify-between text-[11px] text-zinc-400">
                    <span>{formatTime(smoothMs)}</span>
                    <span>{formatTime(durationMs)}</span>
                  </div>
                </div>

                {/* Transport */}
                <div className="mt-2.5 flex items-center justify-center gap-5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.88 }}
                    onClick={onToggleShuffle}
                    className={`rounded-full p-2 transition ${
                      shuffle ? "text-[var(--accent)]" : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    <Shuffle className="h-4 w-4" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.88 }}
                    onClick={onPrev}
                    className="rounded-full p-2 text-zinc-200 transition hover:bg-white/10 hover:text-white"
                  >
                    <SkipBack className="h-5 w-5 fill-current" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.07 }}
                    whileTap={{ scale: 0.90 }}
                    transition={SPRINGS.snappy}
                    onClick={onTogglePlay}
                    className="flex h-13 w-13 items-center justify-center rounded-full bg-white text-zinc-950 shadow-[0_0_32px_rgba(var(--accent-rgb),0.45)]"
                  >
                    {loading ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : playing ? (
                      <Pause className="h-5 w-5 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    )}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.88 }}
                    onClick={onNext}
                    className="rounded-full p-2 text-zinc-200 transition hover:bg-white/10 hover:text-white"
                  >
                    <SkipForward className="h-5 w-5 fill-current" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.88 }}
                    onClick={onCycleRepeat}
                    className={`rounded-full p-2 transition ${
                      repeat !== "off" ? "text-[var(--accent)]" : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {repeat === "one" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
                  </motion.button>
                </div>
              </div>
            </div>

            {/* Right: Apple Music Kinetic Karaoke Lyrics */}
            <div
              onMouseEnter={() => setLyricsHovered(true)}
              onMouseLeave={() => setLyricsHovered(false)}
              onWheel={() => {
                userScrollingRef.current = true;
                if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
                scrollTimerRef.current = window.setTimeout(() => {
                  userScrollingRef.current = false;
                }, 4000);
              }}
              className="no-scrollbar relative h-full overflow-y-auto px-4 py-16 [mask-image:linear-gradient(180deg,transparent_0%,#000_12%,#000_86%,transparent_100%)]"
            >
              {lyrics && lyrics.has_time_sync && lyrics.lines.length > 0 ? (
                <div className="space-y-6 pb-32">
                  {lyrics.lines.map((line, idx) => {
                    const isActive = idx === activeIndex;
                    const isPast = idx < activeIndex;
                    const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : 0;
                    const blurPx =
                      isActive || lyricsHovered || motionLevel === "reduced"
                        ? 0
                        : Math.min(3.5, dist * 0.9);
                    const opacity = isActive
                      ? 1
                      : lyricsHovered
                      ? 0.72
                      : isPast
                      ? Math.max(0.22, 0.45 - dist * 0.08)
                      : Math.max(0.28, 0.56 - dist * 0.08);

                    const isInstrumental = line.instrumental || line.text.trim() === "" || line.text.trim() === "♪";

                    return (
                      <motion.button
                        key={`${line.start_ms}-${idx}`}
                        ref={isActive ? activeLineRef : undefined}
                        type="button"
                        onClick={() => onSeek(Math.max(0, line.start_ms - offsetMs))}
                        animate={{
                          scale: isActive ? 1.04 : 1,
                          opacity,
                        }}
                        transition={SPRINGS.silky}
                        style={{
                          filter: blurPx > 0 ? `blur(${blurPx}px)` : "none",
                          transformOrigin: "left center",
                        }}
                        className="group block w-full origin-left rounded-2xl px-4 py-2 text-left transition-[filter] duration-300 hover:!opacity-100 hover:![filter:none]"
                      >
                        {isInstrumental ? (
                          <div className="flex items-center gap-2 py-2">
                            {[0, 1, 2].map((dot) => (
                              <span
                                key={dot}
                                className={`h-2.5 w-2.5 rounded-full bg-[var(--accent)] ${
                                  isActive && playing ? "beat-dot" : "opacity-40"
                                }`}
                                style={{ animationDelay: `${dot * 220}ms` }}
                              />
                            ))}
                          </div>
                        ) : (
                          <div className="text-[28px] font-bold leading-[1.32] tracking-tight text-white md:text-[34px]">
                            {line.words && line.words.length > 0 ? (
                              line.words.map((w, wi) => {
                                const wDur = Math.max(1, w.end_ms - w.start_ms);
                                const progress = isActive
                                  ? Math.min(1, Math.max(0, (adjustedMs - w.start_ms) / wDur))
                                  : isPast
                                  ? 1
                                  : 0;
                                const pPct = Math.round(progress * 100);
                                return (
                                  <span
                                    key={`${w.start_ms}-${wi}`}
                                    className="lyric-word-fill inline-block whitespace-pre"
                                    style={{
                                      backgroundImage: `linear-gradient(90deg, #ffffff ${pPct}%, rgba(255,255,255,0.34) ${pPct}%)`,
                                      transform:
                                        isActive && progress > 0 && progress < 1
                                          ? "translateY(-1.5px)"
                                          : "translateY(0px)",
                                      transition: "transform 160ms ease-out",
                                    }}
                                  >
                                    {w.text}
                                  </span>
                                );
                              })
                            ) : (
                              <span
                                className={
                                  isActive
                                    ? "text-white drop-shadow-[0_0_24px_rgba(var(--accent-rgb),0.48)]"
                                    : "text-white/85"
                                }
                              >
                                {line.text}
                              </span>
                            )}
                          </div>
                        )}

                        {showRomanization && line.romanization && (
                          <div className="mt-1.5 text-[14px] font-medium text-zinc-300/80">
                            {line.romanization}
                          </div>
                        )}
                        {showTranslation && line.translation && (
                          <div className="mt-1 text-[15px] font-medium text-[var(--accent)]/90">
                            {line.translation}
                          </div>
                        )}
                      </motion.button>
                    );
                  })}

                  <div className="px-4 pt-6 text-[11.5px] text-zinc-500">
                    {isEn ? "Lyrics source:" : "Nguồn lời:"} {lyrics.source_provider}
                  </div>
                </div>
              ) : lyrics?.plain_lyrics ? (
                <div className="space-y-4 whitespace-pre-wrap px-4 pb-24 text-[21px] font-semibold leading-relaxed text-zinc-200/90">
                  {lyrics.plain_lyrics}
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center text-zinc-400">
                  <p className="text-[18px] font-semibold text-zinc-200">
                    {isEn ? "No synced lyrics found for this track" : "Chưa có lời bài hát cho ca khúc này"}
                  </p>
                  <p className="mt-1.5 text-[13px] text-zinc-500">
                    {isEn
                      ? "Enjoy the live WebGL ambient canvas & audio visualizer."
                      : "Thưởng thức nền WebGL phản ứng âm thanh & trình trực quan hóa trực tiếp."}
                  </p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
