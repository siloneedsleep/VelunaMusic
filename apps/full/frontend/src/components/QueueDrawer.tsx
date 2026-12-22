import React from "react";
import { ArrowDown, ArrowUp, Play, Shuffle, Sparkles, Trash2, X } from "lucide-react";
import { formatTime } from "../api";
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
  if (!open) return null;

  const currentTrack = currentIndex !== null ? queue[currentIndex] : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
      />
      <aside className="glass-modal relative z-10 flex h-full w-full max-w-[380px] flex-col border-l border-white/12">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-white">
              {isEn ? "Queue" : "Danh sách chờ"}
            </h2>
            <p className="font-mono-num text-[11px] text-zinc-400">
              {queue.length} {isEn ? "tracks" : "bài hát"}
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
            <button
              type="button"
              onClick={onToggleShuffle}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition ${
                shuffle
                  ? "border-[var(--accent)]/50 bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]"
                  : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Shuffle className="h-3 w-3" />
              <span>{isEn ? "Shuffle" : "Trộn"}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoplay}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition ${
                autoplay
                  ? "border-[var(--accent)]/50 bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]"
                  : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>Autoplay</span>
            </button>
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
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--accent)]/30 bg-[rgba(var(--accent-rgb),0.12)] p-2.5">
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/[0.06]">
                  {currentTrack.artworkUrl && (
                    <img
                      src={currentTrack.artworkUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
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
            {isEn ? "Up Next" : "Tiếp theo"}
          </div>

          {queue.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-zinc-500">
              {isEn ? "Queue is empty" : "Danh sách chờ đang trống"}
            </div>
          ) : (
            <div className="space-y-1">
              {queue.map((item, idx) => {
                const isCur = idx === currentIndex;
                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`group flex items-center gap-2.5 rounded-xl px-2 py-2 transition ${
                      isCur
                        ? "bg-white/[0.07]"
                        : "hover:bg-white/[0.05]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayIndex(idx)}
                      className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/[0.06]"
                    >
                      {item.artworkUrl && (
                        <img
                          src={item.artworkUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                        <Play className="ml-0.5 h-3.5 w-3.5 fill-current text-white" />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPlayIndex(idx)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div
                        className={`truncate text-[12.5px] font-medium ${
                          isCur ? "text-[var(--accent)]" : "text-white"
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="truncate text-[11px] text-zinc-400">
                        {item.artist}
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveItem(idx, idx - 1)}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queue.length - 1}
                        onClick={() => onMoveItem(idx, idx + 1)}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveIndex(idx)}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
