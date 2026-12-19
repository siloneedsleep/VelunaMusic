import { motion } from "framer-motion";
import { Music2, Pause, Play, SkipForward } from "lucide-react";
import type { Track } from "../types/veluna";

interface MiniPlayerProps {
  track: Track;
  playing: boolean;
  progress: number;
  onOpen: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
}

export function MiniPlayer({
  track,
  playing,
  progress,
  onOpen,
  onTogglePlay,
  onNext
}: MiniPlayerProps) {
  const accent = track.accentHex ?? "#38BDF8";
  const clamped = Math.min(1, Math.max(0, progress));

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 18, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
      className="fixed inset-x-4 z-30 overflow-hidden rounded-[22px] liquid-glass-elevated"
      style={{ bottom: "calc(var(--safe-bottom) + 86px)" }}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          background: `radial-gradient(circle at 18% 50%, ${accent}, transparent 62%)`
        }}
      />
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onOpen();
        }}
        className="relative flex items-center gap-3 px-3 py-2.5"
      >
        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[12px] border border-white/15 bg-white/5">
          {track.artworkUrl ? (
            <img
              src={track.artworkUrl}
              alt={track.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-sky-400">
              <Music2 size={20} />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-white">{track.title}</p>
          <p className="truncate text-[12px] text-[#9CA3AF]">{track.artist}</p>
        </div>

        <div
          className="flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={playing ? "Tạm dừng" : "Phát"}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white transition active:scale-95"
          >
            {playing ? <Pause size={17} /> : <Play size={17} className="translate-x-[1px]" />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Bài tiếp"
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/85 transition active:scale-95"
          >
            <SkipForward size={17} />
          </button>
        </div>
      </div>

      <div className="relative h-[2.5px] w-full bg-white/10">
        <div
          className="h-full rounded-r-full transition-[width] duration-150"
          style={{
            width: `${clamped * 100}%`,
            background: `linear-gradient(90deg, #2563EB, ${accent}, #FFFFFF)`,
            boxShadow: `0 0 10px ${accent}`
          }}
        />
      </div>
    </motion.div>
  );
}
