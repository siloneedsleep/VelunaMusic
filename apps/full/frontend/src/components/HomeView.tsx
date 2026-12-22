import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, ListPlus, Play } from "lucide-react";
import { api, getGreeting, homeItemToTrack } from "../api";
import type { HomeItem, HomeMoodChip, HomeResponse, Route, TrackItem } from "../types";

interface Props {
  refreshKey: number;
  currentTrackId?: string | null;
  likedIds: Set<string>;
  offlineIds: Set<string>;
  onPlayTracks: (tracks: TrackItem[], startIndex: number) => void;
  onToggleLike: (track: TrackItem) => void;
  onEnqueue: (track: TrackItem, playNext: boolean) => void;
  onNavigate: (r: Route) => void;
  lang: string;
}

export const HomeView: React.FC<Props> = ({
  refreshKey,
  currentTrackId,
  likedIds,
  offlineIds,
  onPlayTracks,
  onToggleLike,
  onEnqueue,
  onNavigate,
  lang,
}) => {
  const isEn = lang === "en";
  const [data, setData] = useState<HomeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);

  const loadHome = async (params?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.ytmHome(params ?? null, null);
      setData(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHome(activeChip);
  }, [refreshKey, activeChip]);

  const handleItemClick = (item: HomeItem, siblingSongs: TrackItem[]) => {
    if (item.type === "album" && item.browse_id) {
      onNavigate({ view: "album", id: item.browse_id });
      return;
    }
    if (item.type === "playlist" && (item.playlist_id || item.browse_id)) {
      onNavigate({ view: "playlist", id: item.playlist_id || item.browse_id! });
      return;
    }
    if (item.type === "artist" && item.browse_id) {
      onNavigate({ view: "artist", id: item.browse_id });
      return;
    }
    const track = homeItemToTrack(item, offlineIds);
    if (!track) return;
    const idx = siblingSongs.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      onPlayTracks(siblingSongs, idx);
    } else {
      onPlayTracks([track], 0);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-8 px-6 pb-24 pt-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--accent)]">
            VELUNA OBSIDIAN · YOUTUBE MUSIC
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight text-white">
            {getGreeting(lang)}
          </h1>
        </div>
      </div>

      {/* Single-Line Horizontally Scrollable Mood & Genre Chips */}
      {data?.chips && data.chips.length > 0 && (
        <div
          ref={chipsRef}
          onWheel={(e) => {
            if (chipsRef.current && Math.abs(e.deltaY) > 0) {
              chipsRef.current.scrollLeft += e.deltaY;
            }
          }}
          className="chip-scroll-mask no-scrollbar flex items-center gap-2 overflow-x-auto whitespace-nowrap px-1 py-1"
        >
          <button
            type="button"
            onClick={() => setActiveChip(null)}
            className={`shrink-0 rounded-full border px-4 py-1.5 text-[12.5px] font-medium transition ${
              activeChip === null
                ? "border-[var(--accent)]/60 bg-[rgba(var(--accent-rgb),0.20)] text-white shadow-[0_0_16px_rgba(var(--accent-rgb),0.2)]"
                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/20 hover:bg-white/[0.09] hover:text-white"
            }`}
          >
            {isEn ? "All" : "Tất cả"}
          </button>
          {data.chips.map((chip: HomeMoodChip) => {
            const selected = activeChip === chip.params && Boolean(chip.params);
            return (
              <button
                key={`${chip.label}-${chip.params}`}
                type="button"
                onClick={() => setActiveChip(selected ? null : chip.params)}
                className={`shrink-0 rounded-full border px-4 py-1.5 text-[12.5px] font-medium transition ${
                  selected
                    ? "border-[var(--accent)]/60 bg-[rgba(var(--accent-rgb),0.20)] text-white shadow-[0_0_16px_rgba(var(--accent-rgb),0.2)]"
                    : "border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/20 hover:bg-white/[0.09] hover:text-white"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Loading Shimmer Skeletons */}
      {loading && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="glass-card flex items-center gap-3 rounded-2xl p-2.5">
                <div className="skeleton h-13 w-13 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3.5 w-3/4 rounded" />
                  <div className="skeleton h-3 w-1/2 rounded" />
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="glass-card rounded-2xl p-3">
                <div className="skeleton aspect-square w-full rounded-xl" />
                <div className="skeleton mt-3 h-3.5 w-4/5 rounded" />
                <div className="skeleton mt-1.5 h-3 w-1/2 rounded" />
              </div>
            ))}
          </div>
        </div>
      )}

      {error && !loading && (
        <div className="glass-card rounded-2xl p-6 text-center">
          <p className="text-[14px] text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => loadHome(activeChip)}
            className="mt-3 rounded-full bg-[var(--accent)] px-4 py-1.5 text-[12.5px] font-semibold text-zinc-950"
          >
            {isEn ? "Retry" : "Thử lại"}
          </button>
        </div>
      )}

      {/* Shelves */}
      {!loading &&
        data?.shelves.map((shelf, sIdx) => {
          const songItems = shelf.items
            .map((it) => homeItemToTrack(it, offlineIds))
            .filter((t): t is TrackItem => t !== null);
          const isQuickPicks =
            sIdx === 0 &&
            songItems.length >= 4 &&
            songItems.length >= Math.floor(shelf.items.length * 0.65);

          if (isQuickPicks) {
            return (
              <section key={`${shelf.title}-${sIdx}`} className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-[19px] font-bold tracking-tight text-white">
                    {shelf.title || (isEn ? "Quick Picks" : "Gợi ý nghe ngay")}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onPlayTracks(songItems, 0)}
                    className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1 text-[12px] font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
                  >
                    {isEn ? "Play all" : "Phát tất cả"}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                  {shelf.items.slice(0, 12).map((item, idx) => {
                    const track = homeItemToTrack(item, offlineIds);
                    const active = track && currentTrackId === track.id;
                    const liked = track ? likedIds.has(track.id) : false;
                    return (
                      <div
                        key={`${item.id}-${idx}`}
                        onClick={() => handleItemClick(item, songItems)}
                        className={`glass-card group flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 ${
                          active ? "!border-[var(--accent)]/45 !bg-[rgba(var(--accent-rgb),0.12)]" : ""
                        }`}
                      >
                        <div className="relative h-13 w-13 shrink-0 overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/10">
                          {(item.artworkUrl || item.thumbnail) && (
                            <img
                              src={item.artworkUrl || item.thumbnail}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          )}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-zinc-950 shadow-lg">
                              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                            </span>
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div
                            className={`truncate text-[13.5px] font-semibold ${
                              active ? "text-[var(--accent)]" : "text-white"
                            }`}
                          >
                            {item.title}
                          </div>
                          <div className="mt-0.5 truncate text-[12px] text-zinc-400">
                            {item.artist || item.subtitle}
                          </div>
                        </div>

                        {track && (
                          <div
                            className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onToggleLike(track)}
                              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                                liked ? "text-[var(--accent)]" : "text-zinc-400 hover:bg-white/10 hover:text-white"
                              }`}
                            >
                              <Heart className={`h-3.5 w-3.5 ${liked ? "fill-current" : ""}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEnqueue(track, false)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
                            >
                              <ListPlus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          }

          return (
            <MediaCarousel
              key={`${shelf.title}-${sIdx}`}
              title={shelf.title}
              items={shelf.items}
              onItemClick={(item) => handleItemClick(item, songItems)}
            />
          );
        })}
    </div>
  );
};

const MediaCarousel: React.FC<{
  title: string;
  items: HomeItem[];
  onItemClick: (item: HomeItem) => void;
}> = ({ title, items, onItemClick }) => {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scroll = (dir: -1 | 1) => {
    scrollerRef.current?.scrollBy({ left: dir * 560, behavior: "smooth" });
  };

  if (!items.length) return null;

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between">
        <h2 className="text-[19px] font-bold tracking-tight text-white">{title}</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => scroll(-1)}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar flex gap-4 overflow-x-auto pb-2"
      >
        {items.map((item, idx) => {
          const isArtist = item.type === "artist";
          return (
            <button
              key={`${item.id}-${idx}`}
              type="button"
              onClick={() => onItemClick(item)}
              className="glass-card group w-[178px] shrink-0 rounded-2xl p-3 text-left hover:-translate-y-0.5"
            >
              <div
                className={`relative aspect-square w-full overflow-hidden bg-white/[0.06] ring-1 ring-white/10 ${
                  isArtist ? "rounded-full" : "rounded-xl"
                }`}
              >
                {(item.artworkUrl || item.thumbnail) && (
                  <img
                    src={item.artworkUrl || item.thumbnail}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                )}
                <span className="absolute bottom-2.5 right-2.5 flex h-10 w-10 translate-y-2 items-center justify-center rounded-full bg-[var(--accent)] text-zinc-950 opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.5)] transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </span>
              </div>
              <div
                className={`mt-3 truncate text-[13.5px] font-semibold text-white ${
                  isArtist ? "text-center" : ""
                }`}
              >
                {item.title}
              </div>
              <div
                className={`mt-0.5 truncate text-[12px] text-zinc-400 ${
                  isArtist ? "text-center" : ""
                }`}
              >
                {item.subtitle || item.artist}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
