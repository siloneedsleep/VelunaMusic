import React from "react";
import { AnimatePresence, Reorder, motion } from "motion/react";
import { GripVertical, Play, Shuffle, Sparkles, Trash2, X } from "lucide-react";
import { formatTime } from "../api";
import { SPRINGS } from "../motion";
import type { TrackItem } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  queue: TrackItem[];
  currentIndex: number | null;
  autoplay: boolean;
  shuffle: boolean;
  onPlayIndex: (index: number) => void;
  onRemoveIndex: (index: number) => void;
  onMoveItem: (from: number, to: number) => void;
  onClearQueue: () => void;
  onToggleShuffle: () => void;
  onToggleAutoplay: () => void;
  lang: string;
}

export const QueueDrawer: React.FC<Props> = ({
  open,
  onClose,
  queue,
  currentIndex,
  autoplay,
  shuffle,
  onPlayIndex,
  onRemoveIndex,
  onMoveItem,
  onClearQueue,
  onToggleShuffle,
  onToggleAutoplay,
  lang,
}) => {
  const isEn = lang === "en";
  const currentTrack = currentIndex !== null ? queue[currentIndex] : null;
  const upNextStart = currentIndex !== null ? currentIndex + 1 : 0;
  const upNextItems = queue.slice(upNextStart).map((track, offset) => ({
    key: `${track.id}__${upNextStart + offset}`,
    track,
    absIndex: upNextStart + offset,
  }));

  const handleReorder = (nextOrder: typeof upNextItems) => {
    // Detect moved element and forward single move_queue_item call to Rust engine
    for (let i = 0; i < nextOrder.length; i++) {
      if (nextOrder[i].key !== upNextItems[i]?.key) {
        const movedFrom = upNextItems.findIndex((it) => it.key === nextOrder[i].key);
        if (movedFrom >= 0) {
          onMoveItem(upNextStart + movedFrom, upNextStart + i);
          return;
        }
      }
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/48 backdrop-blur-[3px]"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={SPRINGS.silky}
            className="glass-modal relative z-10 flex h-full w-full max-w-[390px] flex-col border-l border-white/12"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <h2 className="text-[16px] font-bold text-white">
                  {isEn ? "Queue" : "Danh sách chờ"}
                </h2>
                <p className="font-mono-num text-[11px] text-zinc-400">
                  {queue.length} {isEn ? "tracks · drag to reorder" : "bài hát · kéo thả để sắp xếp"}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Controls Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={onToggleShuffle}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition ${
                    shuffle
                      ? "border-[var(--accent)]/50 bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]"
                      : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  <Shuffle className="h-3 w-3" />
                  <span>{isEn ? "Shuffle" : "Trộn"}</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={onToggleAutoplay}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition ${
                    autoplay
                      ? "border-[var(--accent)]/50 bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]"
                      : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Autoplay</span>
                </motion.button>
              </div>

              <button
                type="button"
                onClick={onClearQueue}
                className="rounded-lg px-2.5 py-1 text-[11.5px] text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300"
              >
                {isEn ? "Clear" : "Xóa chờ"}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-3">
              {currentTrack && (
                <div className="mb-4">
                  <div className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    {isEn ? "Now Playing" : "Đang phát"}
                  </div>
                  <div className="flex items-center gap-3 rounded-2xl border border-[var(--accent)]/35 bg-[rgba(var(--accent-rgb),0.13)] p-2.5">
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/[0.06]">
                      {currentTrack.artworkUrl && (
                        <img src={currentTrack.artworkUrl} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-white">
                        {currentTrack.title}
                      </div>
                      <div className="truncate text-[11.5px] text-zinc-300">
                        {currentTrack.artist}
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-zinc-300">
                      {formatTime(currentTrack.durationMs)}
                    </span>
                  </div>
                </div>
              )}

              <div className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                {isEn ? "Up Next" : "Tiếp theo"} ({upNextItems.length})
              </div>

              {upNextItems.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-10 text-center text-[12.5px] text-zinc-500">
                  {isEn ? "Up Next queue is empty." : "Chưa có bài hát nào tiếp theo."}
                </div>
              ) : (
                <Reorder.Group
                  axis="y"
                  values={upNextItems}
                  onReorder={handleReorder}
                  className="space-y-1"
                >
                  <AnimatePresence initial={false}>
                    {upNextItems.map((entry) => (
                      <Reorder.Item
                        key={entry.key}
                        value={entry}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={SPRINGS.snappy}
                        className="group flex cursor-grab items-center gap-2 rounded-xl px-2 py-2 transition hover:bg-white/[0.06] active:cursor-grabbing active:bg-white/[0.11]"
                      >
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-600 group-hover:text-zinc-400" />
                        <button
                          type="button"
                          onClick={() => onPlayIndex(entry.absIndex)}
                          className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/[0.05]"
                        >
                          {entry.track.artworkUrl && (
                            <img src={entry.track.artworkUrl} alt="" className="h-full w-full object-cover" />
                          )}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                            <Play className="ml-0.5 h-3.5 w-3.5 fill-current text-white" />
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onPlayIndex(entry.absIndex)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-[13px] font-medium text-zinc-100">
                            {entry.track.title}
                          </div>
                          <div className="truncate text-[11.5px] text-zinc-400">
                            {entry.track.artist}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemoveIndex(entry.absIndex)}
                          title={isEn ? "Remove" : "Xóa khỏi danh sách chờ"}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-500 opacity-0 transition hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </Reorder.Item>
                    ))}
                  </AnimatePresence>
                </Reorder.Group>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
