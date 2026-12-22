import React, { useRef, useState } from "react";
import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatTime } from "../api";
import type { RepeatMode, StreamBadge, TrackItem } from "../types";

interface Props {
  track: TrackItem | null;
  playing: boolean;
  loading: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  liked: boolean;
  streamBadge: StreamBadge | null;
  lyricsOpen: boolean;
  queueOpen: boolean;
  eqActive: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (ms: number) => void;
  onVolume: (v: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: () => void;
  onOpenNowPlaying: () => void;
  onToggleQueue: () => void;
  onOpenEq: () => void;
  onOpenArtist?: (artistId: string) => void;
  lang: string;
}

export const PlayerDock: React.FC<Props> = ({
  track,
  playing,
  loading,
  positionMs,
  durationMs,
  volume,
  muted,
  shuffle,
  repeat,
  liked,
  streamBadge,
  lyricsOpen,
  queueOpen,
  eqActive,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolume,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onOpenNowPlaying,
  onToggleQueue,
  onOpenEq,
  onOpenArtist,
  lang,
}) => {
  const isEn = lang === "en";
  const barRef = useRef<HTMLDivElement>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [draggingMs, setDraggingMs] = useState<number | null>(null);

  const effectivePos = draggingMs ?? positionMs;
  const pct = durationMs > 0 ? Math.min(100, Math.max(0, (effectivePos / durationMs) * 100)) : 0;

  const pctFromEvent = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const startScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (durationMs <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pctFromEvent(e.clientX);
    setDraggingMs(p * durationMs);
  };

  const moveScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pctFromEvent(e.clientX);
    setHoverPct(p);
    if (draggingMs !== null && durationMs > 0) {
      setDraggingMs(p * durationMs);
    }
  };

  const endScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingMs !== null && durationMs > 0) {
      const p = pctFromEvent(e.clientX);
      onSeek(p * durationMs);
      setDraggingMs(null);
    }
  };

  const badgeText = streamBadge
    ? [
        streamBadge.offline
          ? "OFFLINE"
          : `${streamBadge.codec}${streamBadge.itag ? ` ${streamBadge.itag}` : ""}`,
        streamBadge.bitrateKbps ? `${streamBadge.bitrateKbps}k` : null,
        streamBadge.lufsLabel,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <footer className="glass-chrome relative z-30 flex h-[84px] shrink-0 items-center justify-between border-t px-4">
      {/* Left: 56x56 Artwork + Meta + Heart + Codec Pill */}
      <div className="flex min-w-0 flex-1 items-center gap-3.5 pr-4">
        <button
          type="button"
          disabled={!track}
          onClick={onOpenNowPlaying}
          title={isEn ? "Open Fullscreen Now Playing (L)" : "Mở chế độ Đang phát & Lời (L)"}
          className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/10 transition hover:ring-white/25 disabled:opacity-50"
        >
          {track?.artworkUrl ? (
            <img
              src={track.artworkUrl}
              alt={track.title}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-500">
              <Mic2 className="h-5 w-5" />
            </div>
          )}
          {track && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
              <Maximize2 className="h-4 w-4 text-white" />
            </span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          {track ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenNowPlaying}
                  className="truncate text-left text-[14px] font-semibold text-white transition hover:text-[var(--accent)]"
                >
                  {track.title}
                </button>
                <button
                  type="button"
                  onClick={onToggleLike}
                  title={liked ? (isEn ? "Unlike" : "Bỏ thích") : isEn ? "Like" : "Thích"}
                  className={`shrink-0 rounded-full p-1 transition ${
                    liked
                      ? "text-[var(--accent)] hover:bg-[rgba(var(--accent-rgb),0.15)]"
                      : "text-zinc-500 hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${liked ? "fill-current" : ""}`} />
                </button>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                {track.artistId && onOpenArtist ? (
                  <button
                    type="button"
                    onClick={() => onOpenArtist(track.artistId!)}
                    className="truncate text-[12.5px] text-zinc-400 transition hover:text-zinc-200 hover:underline"
                  >
                    {track.artist}
                  </button>
                ) : (
                  <span className="truncate text-[12.5px] text-zinc-400">{track.artist}</span>
                )}
                {badgeText && (
                  <span className="font-mono-num hidden shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium tracking-tight text-zinc-300 xl:inline-block">
                    {badgeText}
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="text-[13px] text-zinc-500">
              {isEn ? "Pick a song to start listening" : "Chọn một bài hát để bắt đầu nghe"}
            </div>
          )}
        </div>
      </div>

      {/* Center: Transport + Sleek Expanding Scrub Bar */}
      <div className="flex w-full max-w-[540px] flex-col items-center gap-1.5 px-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleShuffle}
            title={isEn ? "Shuffle" : "Phát ngẫu nhiên"}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
              shuffle
                ? "text-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)]"
                : "text-zinc-400 hover:bg-white/8 hover:text-white"
            }`}
          >
            <Shuffle className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onPrev}
            title={isEn ? "Previous" : "Bài trước"}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-200 transition hover:bg-white/10 hover:text-white"
          >
            <SkipBack className="h-4 w-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            title={playing ? (isEn ? "Pause (Space)" : "Tạm dừng (Space)") : isEn ? "Play (Space)" : "Phát (Space)"}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-zinc-950 shadow-[0_0_24px_rgba(var(--accent-rgb),0.35)] transition hover:scale-105 active:scale-95"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : playing ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            title={isEn ? "Next" : "Bài tiếp theo"}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-200 transition hover:bg-white/10 hover:text-white"
          >
            <SkipForward className="h-4 w-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            title={
              repeat === "one"
                ? isEn
                  ? "Repeat One"
                  : "Lặp 1 bài"
                : repeat === "all"
                ? isEn
                  ? "Repeat All"
                  : "Lặp danh sách"
                : isEn
                ? "Repeat Off"
                : "Tắt lặp lại"
            }
            className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
              repeat !== "off"
                ? "text-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)]"
                : "text-zinc-400 hover:bg-white/8 hover:text-white"
            }`}
          >
            {repeat === "one" ? (
              <Repeat1 className="h-3.5 w-3.5" />
            ) : (
              <Repeat className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Scrub Bar (3px -> 5px on hover + time tooltip) */}
        <div className="flex w-full items-center gap-2.5">
          <span className="font-mono-num w-10 text-right text-[11px] text-zinc-400">
            {formatTime(effectivePos)}
          </span>

          <div
            ref={barRef}
            onPointerDown={startScrub}
            onPointerMove={moveScrub}
            onPointerUp={endScrub}
            onPointerLeave={() => setHoverPct(null)}
            className="group relative flex h-5 flex-1 cursor-pointer items-center"
          >
            {hoverPct !== null && durationMs > 0 && (
              <div
                className="font-mono-num pointer-events-none absolute -top-6 -translate-x-1/2 rounded-md border border-white/15 bg-zinc-950/90 px-1.5 py-0.5 text-[10px] text-white shadow-lg"
                style={{ left: `${hoverPct * 100}%` }}
              >
                {formatTime(hoverPct * durationMs)}
              </div>
            )}
            <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/14 transition-[height] duration-150 group-hover:h-[5px]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-white shadow-[0_0_12px_rgba(var(--accent-rgb),0.8)]"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div
              className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full bg-white opacity-0 shadow-[0_0_10px_var(--accent)] transition-opacity duration-150 group-hover:opacity-100"
              style={{ left: `${pct}%` }}
            />
          </div>

          <span className="font-mono-num w-10 text-[11px] text-zinc-400">
            {formatTime(durationMs)}
          </span>
        </div>
      </div>

      {/* Right: Lyrics (L), Queue (Q), EQ (E), Mute + Volume */}
      <div className="flex flex-1 items-center justify-end gap-1.5 pl-4">
        <button
          type="button"
          onClick={onOpenNowPlaying}
          title={isEn ? "Lyrics Theater (L)" : "Lời bài hát toàn màn hình (L)"}
          className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
            lyricsOpen
              ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
              : "text-zinc-400 hover:bg-white/8 hover:text-white"
          }`}
        >
          <Mic2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleQueue}
          title={isEn ? "Queue (Q)" : "Danh sách chờ (Q)"}
          className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
            queueOpen
              ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
              : "text-zinc-400 hover:bg-white/8 hover:text-white"
          }`}
        >
          <ListMusic className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onOpenEq}
          title={isEn ? "Equalizer (E)" : "Bộ chỉnh âm EQ (E)"}
          className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
            eqActive
              ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
              : "text-zinc-400 hover:bg-white/8 hover:text-white"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>

        <div className="ml-1 flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? (isEn ? "Unmute (M)" : "Bật tiếng (M)") : isEn ? "Mute (M)" : "Tắt tiếng (M)"}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-white/8 hover:text-white"
          >
            {muted || volume <= 0.01 ? (
              <VolumeX className="h-4 w-4 text-zinc-500" />
            ) : volume < 0.5 ? (
              <Volume1 className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => onVolume(parseFloat(e.target.value))}
            aria-label="Volume"
            className="veluna-slider w-24"
          />
        </div>
      </div>
    </footer>
  );
};
