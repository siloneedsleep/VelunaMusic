import React from "react";
import {
  CheckCircle2,
  Download,
  Heart,
  ListPlus,
  Play,
  Radio,
  Trash2,
} from "lucide-react";
import { formatTime } from "../api";
import type { TrackItem } from "../types";

interface Props {
  tracks: TrackItem[];
  currentTrackId?: string | null;
  playing?: boolean;
  likedIds: Set<string>;
  offlineIds: Set<string>;
  onPlayAt: (index: number) => void;
  onToggleLike: (track: TrackItem) => void;
  onEnqueue: (track: TrackItem, playNext: boolean) => void;
  onStartRadio?: (track: TrackItem) => void;
  onDownloadOffline?: (track: TrackItem) => void;
  onRemoveOffline?: (videoId: string) => void;
  onOpenArtist?: (artistId: string) => void;
  onOpenAlbum?: (albumId: string) => void;
  showRemoveOffline?: boolean;
  lang: string;
}

export const TrackTable: React.FC<Props> = ({
  tracks,
  currentTrackId,
  playing,
  likedIds,
  offlineIds,
  onPlayAt,
  onToggleLike,
  onEnqueue,
  onStartRadio,
  onDownloadOffline,
  onRemoveOffline,
  onOpenArtist,
  onOpenAlbum,
  showRemoveOffline,
  lang,
}) => {
  const isEn = lang === "en";

  if (tracks.length === 0) {
    return (
      <div className="glass-card rounded-2xl px-6 py-12 text-center text-[13.5px] text-zinc-400">
        {isEn ? "No tracks here yet." : "Chưa có bài hát nào ở đây."}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]">
      <div className="grid grid-cols-[40px_minmax(0,2.2fr)_minmax(0,1.2fr)_116px_64px] items-center border-b border-white/[0.06] px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        <span className="text-center">#</span>
        <span>{isEn ? "Title" : "Bài hát"}</span>
        <span className="hidden md:block">Album</span>
        <span className="text-right">{isEn ? "Actions" : "Thao tác"}</span>
        <span className="text-right">{isEn ? "Time" : "Thời lượng"}</span>
      </div>

      <div className="divide-y divide-white/[0.035]">
        {tracks.map((track, idx) => {
          const isCurrent = currentTrackId === track.id;
          const isLiked = likedIds.has(track.id);
          const isOffline = offlineIds.has(track.id) || Boolean(track.isOffline);
          return (
            <div
              key={`${track.id}-${idx}`}
              onDoubleClick={() => onPlayAt(idx)}
              className={`group grid grid-cols-[40px_minmax(0,2.2fr)_minmax(0,1.2fr)_116px_64px] items-center px-3 py-2 transition ${
                isCurrent
                  ? "bg-[rgba(var(--accent-rgb),0.12)]"
                  : "hover:bg-white/[0.05]"
              }`}
            >
              {/* Index / Play button */}
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => onPlayAt(idx)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition group-hover:bg-white/10 group-hover:text-white"
                >
                  {isCurrent && playing ? (
                    <span className="flex h-3.5 items-end gap-[2px]">
                      <span className="h-3 w-[2.5px] animate-pulse rounded-full bg-[var(--accent)]" />
                      <span className="h-2 w-[2.5px] animate-pulse rounded-full bg-[var(--accent)] [animation-delay:150ms]" />
                      <span className="h-3.5 w-[2.5px] animate-pulse rounded-full bg-[var(--accent)] [animation-delay:300ms]" />
                    </span>
                  ) : (
                    <>
                      <span className={`font-mono-num text-[12px] group-hover:hidden ${isCurrent ? "text-[var(--accent)] font-semibold" : ""}`}>
                        {idx + 1}
                      </span>
                      <Play className="hidden h-3.5 w-3.5 fill-current group-hover:block" />
                    </>
                  )}
                </button>
              </div>

              {/* Cover + Title + Artist */}
              <div className="flex min-w-0 items-center gap-3 pr-3">
                <button
                  type="button"
                  onClick={() => onPlayAt(idx)}
                  className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/[0.06] ring-1 ring-white/10"
                >
                  {track.artworkUrl && (
                    <img
                      src={track.artworkUrl}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPlayAt(idx)}
                      className={`truncate text-left text-[13.5px] font-medium transition ${
                        isCurrent ? "text-[var(--accent)]" : "text-white hover:text-[var(--accent)]"
                      }`}
                    >
                      {track.title}
                    </button>
                    {isOffline && (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                        aria-label="Offline"
                      />
                    )}
                  </div>
                  <div className="truncate text-[12px] text-zinc-400">
                    {track.artistId && onOpenArtist ? (
                      <button
                        type="button"
                        onClick={() => onOpenArtist(track.artistId!)}
                        className="hover:text-zinc-200 hover:underline"
                      >
                        {track.artist}
                      </button>
                    ) : (
                      track.artist
                    )}
                  </div>
                </div>
              </div>

              {/* Album */}
              <div className="hidden min-w-0 pr-3 text-[12.5px] text-zinc-400 md:block">
                {track.album ? (
                  track.albumId && onOpenAlbum ? (
                    <button
                      type="button"
                      onClick={() => onOpenAlbum(track.albumId!)}
                      className="max-w-full truncate hover:text-zinc-200 hover:underline"
                    >
                      {track.album}
                    </button>
                  ) : (
                    <span className="block truncate">{track.album}</span>
                  )
                ) : (
                  <span className="text-zinc-600">—</span>
                )}
              </div>

              {/* Quick actions */}
              <div className="flex items-center justify-end gap-0.5 opacity-80 transition group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => onToggleLike(track)}
                  title={isEn ? "Like" : "Thích"}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                    isLiked
                      ? "text-[var(--accent)]"
                      : "text-zinc-500 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${isLiked ? "fill-current" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => onEnqueue(track, false)}
                  title={isEn ? "Add to queue" : "Thêm vào danh sách chờ"}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
                >
                  <ListPlus className="h-3.5 w-3.5" />
                </button>
                {onStartRadio && (
                  <button
                    type="button"
                    onClick={() => onStartRadio(track)}
                    title={isEn ? "Start radio" : "Phát đài tương tự"}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
                  >
                    <Radio className="h-3.5 w-3.5" />
                  </button>
                )}
                {showRemoveOffline && onRemoveOffline ? (
                  <button
                    type="button"
                    onClick={() => onRemoveOffline(track.id)}
                    title={isEn ? "Remove offline file" : "Xóa bản tải ngoại tuyến"}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  onDownloadOffline &&
                  !isOffline && (
                    <button
                      type="button"
                      onClick={() => onDownloadOffline(track)}
                      title={isEn ? "Download offline" : "Tải nghe ngoại tuyến"}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  )
                )}
              </div>

              {/* Duration */}
              <div className="font-mono-num text-right text-[12px] text-zinc-400">
                {track.durationMs > 0 ? formatTime(track.durationMs) : "—"}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
