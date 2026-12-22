import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Heart,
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
import type { LyricsResult, RepeatMode, StreamBadge, TrackItem } from "../types";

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
  onChangeOffset: (ms: number) => void;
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
  onChangeOffset,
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
  const lastSyncRef = useRef({ ms: positionMs, at: performance.now() });
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const userScrollingRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    lastSyncRef.current = { ms: positionMs, at: performance.now() };
    setSmoothMs(positionMs);
  }, [positionMs]);

  // 60fps smooth karaoke clock while theater is open & playing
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
      behavior: "smooth",
      block: "center",
    });
  }, [activeIndex, open]);

  if (!open) return null;

  const hasSubtitles = Boolean(
    lyrics?.lines.some((l) => l.translation || l.romanization)
  );
  const pct = durationMs > 0 ? Math.min(100, (smoothMs / durationMs) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#050609]/92 backdrop-blur-3xl animate-[fadeIn_240ms_var(--ease-spring)]">
      {/* Ambient cover-tinted wash */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        {track?.artworkUrl && (
          <img
            src={track.artworkUrl}
            alt=""
            className="h-full w-full scale-125 object-cover opacity-22 blur-[110px] saturate-150 transition-all duration-1000"
          />
        )}
        <div className="ambient-blob-a absolute -left-24 top-0 h-[560px] w-[560px] rounded-full opacity-70 blur-3xl" />
        <div className="ambient-blob-b absolute -right-24 bottom-0 h-[560px] w-[560px] rounded-full opacity-60 blur-3xl" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/45 to-black/75" />
      </div>

      {/* Top Controls Bar */}
      <div
        data-tauri-drag-region
        className="flex h-14 shrink-0 items-center justify-between px-6"
      >
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-[12.5px] font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/12 hover:text-white"
        >
          <ChevronDown className="h-4 w-4" />
          <span>{isEn ? "Collapse" : "Thu gọn"}</span>
        </button>

        {/* Sync Offset Pill & Translation Toggles */}
        <div className="flex items-center gap-2">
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
              <span>{isEn ? "Trans / Romaji" : "Dịch / Phiên âm"}</span>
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
            <span className="font-mono-num min-w-[58px] text-center text-[11px] text-zinc-200">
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

      {/* Split-Screen Content */}
      <div className="mx-auto grid w-full max-w-[1360px] flex-1 grid-cols-1 gap-10 overflow-hidden px-8 pb-8 pt-2 lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[440px_minmax(0,1fr)]">
        {/* Left: Floating Cover Art + Transport */}
        <div className="flex flex-col items-center justify-center">
          <div
            className={`relative aspect-square w-full max-w-[380px] overflow-hidden rounded-[26px] border border-white/14 bg-white/[0.05] shadow-[0_32px_90px_rgba(0,0,0,0.65)] transition-transform duration-500 [transition-timing-function:var(--ease-spring)] ${
              playing ? "scale-100" : "scale-[0.94] opacity-90"
            }`}
          >
            {track?.artworkUrl ? (
              <img
                src={track.artworkUrl}
                alt={track.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-500">
                VelunaMusic
              </div>
            )}
          </div>

          <div className="mt-6 w-full max-w-[380px]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-[22px] font-bold tracking-tight text-white">
                  {track?.title || (isEn ? "Nothing playing" : "Chưa phát bài hát")}
                </h1>
                <p className="mt-0.5 truncate text-[14.5px] text-zinc-300">
                  {track?.artist || "—"}
                  {track?.album ? ` · ${track.album}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleLike}
                className={`mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
                  liked
                    ? "border-[var(--accent)]/40 bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
                    : "border-white/10 bg-white/[0.06] text-zinc-300 hover:bg-white/12 hover:text-white"
                }`}
              >
                <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
              </button>
            </div>

            {streamBadge && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="font-mono-num rounded-md border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[10.5px] font-medium text-zinc-200">
                  {streamBadge.offline
                    ? "OFFLINE"
                    : `${streamBadge.codec}${streamBadge.itag ? ` ${streamBadge.itag}` : ""}`}
                </span>
                {streamBadge.bitrateKbps && (
                  <span className="font-mono-num rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-zinc-300">
                    {streamBadge.bitrateKbps} kbps
                  </span>
                )}
                {streamBadge.lufsLabel && (
                  <span className="font-mono-num rounded-md border border-[var(--accent)]/25 bg-[rgba(var(--accent-rgb),0.12)] px-2 py-0.5 text-[10.5px] text-[var(--accent)]">
                    {streamBadge.lufsLabel}
                  </span>
                )}
                {lyrics?.source_provider && (
                  <span className="font-mono-num rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-zinc-400">
                    {lyrics.source_provider}
                  </span>
                )}
              </div>
            )}

            {/* Scrub bar */}
            <div className="mt-5">
              <div
                onClick={(e) => {
                  if (durationMs <= 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const p = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                  onSeek(p * durationMs);
                }}
                className="group relative flex h-5 cursor-pointer items-center"
              >
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/15 transition-[height] group-hover:h-1.5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-white shadow-[0_0_16px_var(--accent)]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <div className="font-mono-num flex justify-between text-[11px] text-zinc-400">
                <span>{formatTime(smoothMs)}</span>
                <span>{formatTime(durationMs)}</span>
              </div>
            </div>

            {/* Transport */}
            <div className="mt-4 flex items-center justify-between px-2">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                  shuffle
                    ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Shuffle className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onPrev}
                className="flex h-11 w-11 items-center justify-center rounded-full text-white transition hover:bg-white/10"
              >
                <SkipBack className="h-5 w-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-zinc-950 shadow-[0_0_32px_rgba(var(--accent-rgb),0.45)] transition hover:scale-105 active:scale-95"
              >
                {loading ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : playing ? (
                  <Pause className="h-6 w-6 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="flex h-11 w-11 items-center justify-center rounded-full text-white transition hover:bg-white/10"
              >
                <SkipForward className="h-5 w-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                  repeat !== "off"
                    ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                {repeat === "one" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Apple Music Kinetic Karaoke Lyrics Stage */}
        <div
          onWheel={() => {
            userScrollingRef.current = true;
            if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
            scrollTimerRef.current = window.setTimeout(() => {
              userScrollingRef.current = false;
            }, 3500);
          }}
          className="lyrics-stage relative h-full overflow-y-auto px-4 py-20 [mask-image:linear-gradient(180deg,transparent_0%,#000_12%,#000_86%,transparent_100%)]"
        >
          {!lyrics ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
              <p className="text-[14px]">
                {isEn ? "Searching synced lyrics..." : "Đang tìm lời bài hát đồng bộ..."}
              </p>
            </div>
          ) : lyrics.lines.length > 0 && lyrics.has_time_sync ? (
            <div className="flex flex-col gap-6 pb-36">
              {lyrics.lines.map((line, idx) => {
                const isActive = idx === activeIndex;
                const isNear = Math.abs(idx - activeIndex) === 1;
                const cls = isActive ? "is-active" : isNear ? "is-near" : "is-inactive";
                return (
                  <button
                    key={`${line.start_ms}-${idx}`}
                    ref={isActive ? activeLineRef : undefined}
                    type="button"
                    onClick={() => onSeek(Math.max(0, line.start_ms - offsetMs))}
                    className={`lyric-line ${cls} block w-full cursor-pointer text-left leading-[1.28] font-bold tracking-tight text-white`}
                  >
                    <div className="text-[28px] xl:text-[36px]">
                      {lyrics.has_word_sync && line.words.length > 0 ? (
                        <span className="inline-flex flex-wrap gap-x-2 gap-y-0.5">
                          {line.words.map((w, wi) => {
                            const dur = Math.max(1, w.end_ms - w.start_ms);
                            const progress = isActive
                              ? Math.min(1, Math.max(0, (adjustedMs - w.start_ms) / dur))
                              : idx < activeIndex
                              ? 1
                              : 0;
                            const pctWord = Math.round(progress * 100);
                            return (
                              <span
                                key={`${w.start_ms}-${wi}`}
                                className="karaoke-word"
                                style={{
                                  backgroundImage: `linear-gradient(90deg, #ffffff ${pctWord}%, rgba(255,255,255,0.34) ${pctWord}%)`,
                                  textShadow:
                                    progress > 0.08 && progress < 1
                                      ? "0 0 22px rgba(var(--accent-rgb), 0.55)"
                                      : "none",
                                  transform:
                                    progress > 0.05 && progress < 0.95
                                      ? "translateY(-1.5px)"
                                      : "none",
                                }}
                              >
                                {w.text}
                              </span>
                            );
                          })}
                        </span>
                      ) : (
                        <span
                          className={
                            isActive
                              ? "text-white drop-shadow-[0_0_24px_rgba(var(--accent-rgb),0.45)]"
                              : "text-white/85"
                          }
                        >
                          {line.instrumental ? "•••" : line.text}
                        </span>
                      )}
                    </div>

                    {showRomanization && line.romanization && (
                      <div className="mt-1.5 text-[15px] font-medium text-zinc-300/80">
                        {line.romanization}
                      </div>
                    )}
                    {showTranslation && line.translation && (
                      <div className="mt-1 text-[16px] font-medium text-[var(--accent)]/90">
                        {line.translation}
                      </div>
                    )}
                  </button>
                );
              })}
              {lyrics.songwriters.length > 0 && (
                <p className="pt-8 text-[12px] font-normal text-zinc-500">
                  {isEn ? "Written by: " : "Sáng tác: "}
                  {lyrics.songwriters.join(", ")}
                </p>
              )}
            </div>
          ) : lyrics.plain_lyrics ? (
            <div className="whitespace-pre-line text-[22px] leading-[1.7] font-medium text-zinc-200 pb-24">
              {lyrics.plain_lyrics}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-zinc-400">
              <p className="text-[16px]">
                {isEn ? "No lyrics found for this track." : "Chưa có lời bài hát cho ca khúc này."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
