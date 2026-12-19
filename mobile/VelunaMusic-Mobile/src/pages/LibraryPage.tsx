import { Heart, ListMusic, Music2 } from "lucide-react";
import type { Track } from "../types/veluna";

interface LibraryPageProps {
  queue: Track[];
  likedIds: string[];
  currentTrackId: string | null;
  onPlayTrack: (track: Track, list: Track[]) => void;
}

export function LibraryPage({
  queue,
  likedIds,
  currentTrackId,
  onPlayTrack
}: LibraryPageProps) {
  const likedTracks = queue.filter((track) => likedIds.includes(track.id));

  return (
    <div className="flex flex-col gap-5 pb-48">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-white">Thư viện</h1>
        <p className="text-[12.5px] text-[#9CA3AF]">Bài hát yêu thích và hàng chờ phát</p>
      </div>

      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
          <Heart size={16} className="text-sky-400" />
          Đã thích ({likedTracks.length})
        </div>
        {likedTracks.length === 0 ? (
          <div className="rounded-[20px] liquid-glass px-4 py-6 text-center text-[13px] text-[#9CA3AF]">
            Chưa có bài hát yêu thích nào trong phiên này.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {likedTracks.map((track) => (
              <button
                key={`liked-${track.id}`}
                type="button"
                onClick={() => onPlayTrack(track, likedTracks)}
                className="flex items-center gap-3 rounded-[18px] p-2.5 text-left liquid-glass"
              >
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[12px] bg-white/5">
                  {track.artworkUrl ? (
                    <img
                      src={track.artworkUrl}
                      alt={track.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sky-400">
                      <Music2 size={18} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-white">{track.title}</p>
                  <p className="truncate text-[12px] text-[#9CA3AF]">{track.artist}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
          <ListMusic size={16} className="text-sky-400" />
          Hàng chờ phát ({queue.length})
        </div>
        {queue.length === 0 ? (
          <div className="rounded-[20px] liquid-glass px-4 py-6 text-center text-[13px] text-[#9CA3AF]">
            Hàng chờ đang trống.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {queue.map((track) => {
              const active = track.id === currentTrackId;
              return (
                <button
                  key={`queue-${track.id}`}
                  type="button"
                  onClick={() => onPlayTrack(track, queue)}
                  className={`flex items-center gap-3 rounded-[18px] p-2.5 text-left border transition ${
                    active
                      ? "bg-sky-500/14 border-sky-400/40"
                      : "liquid-glass border-white/10"
                  }`}
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[12px] bg-white/5">
                    {track.artworkUrl ? (
                      <img
                        src={track.artworkUrl}
                        alt={track.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-sky-400">
                        <Music2 size={18} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[13.5px] font-semibold ${active ? "text-sky-300" : "text-white"}`}>
                      {track.title}
                    </p>
                    <p className="truncate text-[12px] text-[#9CA3AF]">{track.artist}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
