import { Music2, Play, RefreshCw } from "lucide-react";
import type { Track } from "../types/veluna";

interface HomePageProps {
  featured: Track[];
  recent: Track[];
  loading: boolean;
  error: string | null;
  avatarSrc: string;
  onRefresh: () => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
}

export function HomePage({
  featured,
  recent,
  loading,
  error,
  avatarSrc,
  onRefresh,
  onPlayTrack
}: HomePageProps) {
  return (
    <div className="flex flex-col gap-6 pb-48">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src={avatarSrc}
            alt="VelunaMusic"
            className="h-10 w-10 rounded-[13px] border border-white/15 object-cover"
          />
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-white">VelunaMusic</h1>
            <p className="text-[12px] text-[#9CA3AF]">Kính mờ · Đồng bộ HaloIsland</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Làm mới"
          className="flex h-10 w-10 items-center justify-center rounded-full liquid-glass text-white/80 active:scale-95"
        >
          <RefreshCw size={17} className={loading ? "animate-spin text-sky-400" : ""} />
        </button>
      </header>

      {error && (
        <div className="rounded-[18px] border border-amber-400/25 bg-amber-400/10 px-4 py-3 text-[12.5px] text-amber-200">
          {error}
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-semibold text-white">Khám phá hôm nay</h2>
        {featured.length === 0 && !loading ? (
          <div className="rounded-[22px] liquid-glass px-5 py-8 text-center">
            <Music2 size={28} className="mx-auto mb-2 text-sky-400/80" />
            <p className="text-[13.5px] font-medium text-white">Chưa tải được danh sách gợi ý</p>
            <p className="mt-1 text-[12px] text-[#9CA3AF]">
              Chuyển sang mục Tìm kiếm hoặc chạm Làm mới khi có kết nối mạng.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {featured.map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => onPlayTrack(track, featured)}
                className="group flex flex-col gap-2 rounded-[20px] p-2.5 text-left liquid-glass transition active:scale-[0.98]"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-[14px] bg-white/5">
                  {track.artworkUrl ? (
                    <img
                      src={track.artworkUrl}
                      alt={track.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sky-400">
                      <Music2 size={28} />
                    </div>
                  )}
                  <span className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-sky-400 text-[#08090D] shadow-lg">
                    <Play size={14} className="translate-x-[1px] fill-current" />
                  </span>
                </div>
                <div className="min-w-0 px-0.5">
                  <p className="truncate text-[13px] font-semibold text-white">{track.title}</p>
                  <p className="truncate text-[11.5px] text-[#9CA3AF]">{track.artist}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {recent.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-[16px] font-semibold text-white">Gần đây</h2>
          <div className="flex flex-col gap-2">
            {recent.map((track) => (
              <button
                key={`recent-${track.id}`}
                type="button"
                onClick={() => onPlayTrack(track, recent)}
                className="flex items-center gap-3 rounded-[18px] p-2.5 text-left liquid-glass active:scale-[0.99]"
              >
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-[12px] bg-white/5">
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
        </section>
      )}
    </div>
  );
}
