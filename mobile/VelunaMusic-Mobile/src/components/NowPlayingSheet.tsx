import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import {
  ChevronDown,
  Heart,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatMs } from "../lib/comet";
import type { LyricLine, RepeatMode, Track } from "../types/veluna";

interface NowPlayingSheetProps {
  open: boolean;
  track: Track | null;
  playing: boolean;
  positionMs: number;
  lyrics: LyricLine[];
  lyricsSynced: boolean;
  liked: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (positionMs: number) => void;
  onToggleLike: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
}

export function NowPlayingSheet({
  open,
  track,
  playing,
  positionMs,
  lyrics,
  lyricsSynced,
  liked,
  shuffle,
  repeat,
  onClose,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onToggleLike,
  onToggleShuffle,
  onCycleRepeat
}: NowPlayingSheetProps) {
  const [showLyrics, setShowLyrics] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dragMs, setDragMs] = useState(0);
  const activeLyricRef = useRef<HTMLParagraphElement | null>(null);

  const duration = track?.durationMs ?? 0;
  const shownPos = dragging ? dragMs : positionMs;
  const progress = duration > 0 ? Math.min(1, Math.max(0, shownPos / duration)) : 0;
  const accent = track?.accentHex ?? "#38BDF8";

  const activeLineIndex = lyricsSynced
    ? lyrics.findIndex((line) => shownPos >= line.startMs && shownPos < line.endMs)
    : -1;

  useEffect(() => {
    if (showLyrics && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeLineIndex, showLyrics]);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 120 || info.velocity.y > 600) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && track && (
        <motion.div
          initial={{ y: "100%", opacity: 0.8 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "100%", opacity: 0.6 }}
          transition={{ type: "spring", stiffness: 280, damping: 30 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.4 }}
          onDragEnd={handleDragEnd}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#08090D]"
          style={{
            paddingTop: "calc(var(--safe-top) + 12px)",
            paddingBottom: "calc(var(--safe-bottom) + 20px)"
          }}
        >
          {track.artworkUrl && (
            <img
              src={track.artworkUrl}
              alt=""
              className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-35 blur-3xl saturate-150"
            />
          )}
          <div
            className="pointer-events-none absolute inset-0 ambient-breathe"
            style={{
              background: `radial-gradient(circle at 50% 28%, ${accent}55, transparent 62%)`
            }}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#08090D]/40 via-[#08090D]/72 to-[#08090D]" />

          <div className="relative z-10 flex items-center justify-between px-5">
            <button
              type="button"
              onClick={onClose}
              aria-label="Thu gọn"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white border border-white/[0.10]"
            >
              <ChevronDown size={20} />
            </button>
            <span className="text-[12px] font-medium uppercase tracking-widest text-white/65">
              Đang phát
            </span>
            <button
              type="button"
              onClick={() => setShowLyrics((v) => !v)}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium border transition ${
                showLyrics
                  ? "bg-sky-400/20 text-sky-300 border-sky-400/40"
                  : "bg-white/[0.06] text-white/75 border-white/[0.10]"
              }`}
            >
              Lời nhạc
            </button>
          </div>

          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-7 py-6">
            {showLyrics ? (
              <div className="no-scrollbar flex h-full max-h-[380px] w-full flex-col gap-5 overflow-y-auto py-8 text-center">
                {lyrics.length === 0 ? (
                  <p className="text-[15px] text-white/55">
                    Chưa tìm thấy lời đồng bộ cho bài hát này.
                  </p>
                ) : (
                  lyrics.map((line, index) => {
                    const active = index === activeLineIndex;
                    return (
                      <p
                        key={`${line.startMs}-${index}`}
                        ref={active ? activeLyricRef : null}
                        onClick={() => {
                          if (lyricsSynced) onSeek(line.startMs);
                        }}
                        className={`cursor-pointer transition-all duration-300 ${
                          active
                            ? "scale-[1.03] text-[22px] font-bold text-white"
                            : "text-[17px] font-medium text-white/40"
                        }`}
                      >
                        {line.text}
                      </p>
                    );
                  })
                )}
              </div>
            ) : (
              <motion.div
                animate={{ scale: playing ? 1 : 0.94 }}
                transition={{ type: "spring", stiffness: 260, damping: 24 }}
                className="relative aspect-square w-full max-w-[300px] overflow-hidden rounded-[28px] border border-white/15 bg-white/5 shadow-2xl"
              >
                {track.artworkUrl ? (
                  <img
                    src={track.artworkUrl}
                    alt={track.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-sky-400">
                    <Music2 size={64} />
                  </div>
                )}
              </motion.div>
            )}
          </div>

          <div className="relative z-10 flex flex-col gap-5 px-7">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[22px] font-bold text-white">{track.title}</h2>
                <p className="truncate text-[15px] text-[#9CA3AF]">{track.artist}</p>
              </div>
              <button
                type="button"
                onClick={onToggleLike}
                aria-label="Yêu thích"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] border border-white/[0.10]"
              >
                <Heart
                  size={19}
                  className={liked ? "fill-sky-400 text-sky-400" : "text-white/70"}
                />
              </button>
            </div>

            <div>
              <div className="relative flex h-6 items-center">
                <div className="h-[4px] w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${progress * 100}%`,
                      background: `linear-gradient(90deg, #2563EB, ${accent}, #FFFFFF)`,
                      boxShadow: `0 0 12px ${accent}`
                    }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  value={Math.min(Math.max(0, shownPos), Math.max(1, duration))}
                  onChange={(e) => {
                    setDragging(true);
                    setDragMs(Number(e.target.value));
                  }}
                  onMouseUp={(e) => {
                    const nextPos = Number((e.target as HTMLInputElement).value);
                    setDragging(false);
                    onSeek(nextPos);
                  }}
                  onTouchEnd={(e) => {
                    const nextPos = Number((e.target as HTMLInputElement).value);
                    setDragging(false);
                    onSeek(nextPos);
                  }}
                  aria-label="Thanh tiến trình phát nhạc"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <div
                  className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-white"
                  style={{
                    left: `${progress * 100}%`,
                    boxShadow: `0 0 14px 3px ${accent}`
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[11.5px] tabular-nums text-[#9CA3AF]">
                <span>{formatMs(shownPos)}</span>
                <span>{formatMs(duration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label="Phát ngẫu nhiên"
                className={`p-2 ${shuffle ? "text-sky-400" : "text-white/55"}`}
              >
                <Shuffle size={19} />
              </button>

              <button
                type="button"
                onClick={onPrevious}
                aria-label="Bài trước"
                className="flex h-12 w-12 items-center justify-center rounded-full text-white transition active:scale-95"
              >
                <SkipBack size={28} />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={playing ? "Tạm dừng" : "Phát"}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[#08090D] shadow-xl transition active:scale-95"
              >
                {playing ? (
                  <Pause size={28} />
                ) : (
                  <Play size={28} className="translate-x-[2px]" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                aria-label="Bài tiếp"
                className="flex h-12 w-12 items-center justify-center rounded-full text-white transition active:scale-95"
              >
                <SkipForward size={28} />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label="Lặp lại"
                className={`p-2 ${repeat !== "off" ? "text-sky-400" : "text-white/55"}`}
              >
                {repeat === "one" ? <Repeat1 size={19} /> : <Repeat size={19} />}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
