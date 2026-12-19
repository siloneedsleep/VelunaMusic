import { Loader2, Music2, Search, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatMs } from "../lib/comet";
import type { Track } from "../types/veluna";

interface SearchPageProps {
  results: Track[];
  loading: boolean;
  error: string | null;
  onSearch: (query: string) => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
}

export function SearchPage({
  results,
  loading,
  error,
  onSearch,
  onPlayTrack
}: SearchPageProps) {
  const [query, setQuery] = useState("");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(query);
  };

  return (
    <div className="flex flex-col gap-5 pb-48">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-white">Tìm kiếm</h1>
        <p className="text-[12.5px] text-[#9CA3AF]">Tìm bài hát, nghệ sĩ hoặc album</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2.5 rounded-full px-4 py-2.5 liquid-glass"
      >
        <Search size={18} className="shrink-0 text-sky-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nhập tên bài hát hoặc ca sĩ..."
          className="w-full bg-transparent text-[14px] text-white placeholder-[#9CA3AF] outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Xóa"
            className="text-white/55"
          >
            <X size={16} />
          </button>
        )}
      </form>

      {loading && (
        <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-[#9CA3AF]">
          <Loader2 size={18} className="animate-spin text-sky-400" />
          Đang tìm kiếm...
        </div>
      )}

      {error && (
        <div className="rounded-[18px] border border-amber-400/25 bg-amber-400/10 px-4 py-3 text-[12.5px] text-amber-200">
          {error}
        </div>
      )}

      {!loading && results.length === 0 && !error && (
        <div className="rounded-[22px] liquid-glass px-5 py-10 text-center">
          <Search size={28} className="mx-auto mb-2 text-white/30" />
          <p className="text-[13.5px] text-[#9CA3AF]">
            Gõ từ khóa và nhấn Enter để tìm trực tiếp trên YouTube Music.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {results.map((track) => (
          <button
            key={track.id}
            type="button"
            onClick={() => onPlayTrack(track, results)}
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
            {track.durationMs > 0 && (
              <span className="shrink-0 text-[11.5px] tabular-nums text-[#9CA3AF]">
                {formatMs(track.durationMs)}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
