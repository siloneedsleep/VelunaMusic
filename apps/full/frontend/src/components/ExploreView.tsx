import React, { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { api, ytmTrackToItem } from "../api";
import type { ExploreResponse, HomeMoodChip, HomeResponse, Route, TrackItem } from "../types";
import { TrackTable } from "./TrackTable";

interface Props {
  refreshKey: number;
  currentTrackId?: string | null;
  playing: boolean;
  likedIds: Set<string>;
  offlineIds: Set<string>;
  onPlayTracks: (tracks: TrackItem[], startIndex: number) => void;
  onToggleLike: (track: TrackItem) => void;
  onEnqueue: (track: TrackItem, playNext: boolean) => void;
  onStartRadio: (track: TrackItem) => void;
  onDownloadOffline: (track: TrackItem) => void;
  onNavigate: (r: Route) => void;
  lang: string;
}

export const ExploreView: React.FC<Props> = ({
  refreshKey,
  currentTrackId,
  playing,
  likedIds,
  offlineIds,
  onPlayTracks,
  onToggleLike,
  onEnqueue,
  onStartRadio,
  onDownloadOffline,
  onNavigate,
  lang,
}) => {
  const isEn = lang === "en";
  const [data, setData] = useState<ExploreResponse | null>(null);
  const [moodData, setMoodData] = useState<{ label: string; res: HomeResponse } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setMoodData(null);
    api
      .ytmExplore()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const openMood = async (chip: HomeMoodChip) => {
    setLoading(true);
    try {
      const res = await api.ytmMoodCategory(chip.browse_id, chip.params);
      setMoodData({ label: chip.label, res });
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-6 px-6 pb-24 pt-6">
        <div className="skeleton h-8 w-48 rounded-lg" />
        <div className="flex gap-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="skeleton h-8 w-24 rounded-full" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="glass-card rounded-2xl p-3">
              <div className="skeleton aspect-square rounded-xl" />
              <div className="skeleton mt-3 h-3.5 w-3/4 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const topTracks = (data?.top_songs || []).map((t) => ytmTrackToItem(t, offlineIds));

  return (
    <div className="mx-auto max-w-[1440px] space-y-8 px-6 pb-24 pt-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.14em] text-[var(--accent)]">
            {isEn ? "DISCOVER & CHARTS" : "KHÁM PHÁ & BẢNG XẾP HẠNG"}
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight text-white">
            {moodData ? moodData.label : isEn ? "Explore" : "Khám phá"}
          </h1>
        </div>
        {moodData && (
          <button
            type="button"
            onClick={() => setMoodData(null)}
            className="rounded-full border border-white/12 bg-white/[0.06] px-4 py-1.5 text-[12.5px] text-white hover:bg-white/12"
          >
            {isEn ? "Back to Explore" : "Quay lại Khám phá"}
          </button>
        )}
      </div>

      {/* Moods & Genres */}
      {!moodData && data?.moods && data.moods.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[18px] font-bold text-white">
            {isEn ? "Moods & Genres" : "Tâm trạng & Thể loại"}
          </h2>
          <div className="chip-scroll-mask no-scrollbar flex items-center gap-2 overflow-x-auto whitespace-nowrap px-1 py-1">
            {data.moods.map((m, idx) => (
              <button
                key={`${m.label}-${idx}`}
                type="button"
                onClick={() => openMood(m)}
                className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-[12.5px] font-medium text-zinc-200 transition hover:border-[var(--accent)]/50 hover:bg-[rgba(var(--accent-rgb),0.15)] hover:text-white"
              >
                {m.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {moodData ? (
        <div className="space-y-7">
          {moodData.res.shelves.map((shelf, idx) => (
            <section key={`${shelf.title}-${idx}`} className="space-y-3">
              <h2 className="text-[18px] font-bold text-white">{shelf.title}</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {shelf.items.map((item, ii) => (
                  <button
                    key={`${item.id}-${ii}`}
                    type="button"
                    onClick={() => {
                      if (item.playlist_id || item.browse_id) {
                        onNavigate({
                          view: item.type === "album" ? "album" : "playlist",
                          id: item.playlist_id || item.browse_id!,
                        });
                      }
                    }}
                    className="glass-card group rounded-2xl p-3 text-left"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-xl bg-white/[0.05]">
                      {(item.artworkUrl || item.thumbnail) && (
                        <img
                          src={item.artworkUrl || item.thumbnail}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      )}
                    </div>
                    <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">
                      {item.title}
                    </div>
                    <div className="truncate text-[12px] text-zinc-400">{item.subtitle}</div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <>
          {/* New Release Albums */}
          {data?.new_albums && data.new_albums.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="text-[19px] font-bold text-white">
                {isEn ? "New Albums & Singles" : "Album & Đĩa đơn mới phát hành"}
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {data.new_albums.slice(0, 12).map((alb) => (
                  <button
                    key={alb.browse_id}
                    type="button"
                    onClick={() => onNavigate({ view: "album", id: alb.browse_id })}
                    className="glass-card group rounded-2xl p-3 text-left hover:-translate-y-0.5"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/10">
                      {(alb.artworkUrl || alb.thumbnail || alb.thumbnails[0]) && (
                        <img
                          src={alb.artworkUrl || alb.thumbnail || alb.thumbnails[alb.thumbnails.length - 1]}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      )}
                      <span className="absolute bottom-2 right-2 flex h-9 w-9 translate-y-2 items-center justify-center rounded-full bg-[var(--accent)] text-zinc-950 opacity-0 shadow-lg transition group-hover:translate-y-0 group-hover:opacity-100">
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                    </div>
                    <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">
                      {alb.title}
                    </div>
                    <div className="truncate text-[12px] text-zinc-400">
                      {alb.artists.map((a) => a.name).join(", ") || alb.year || "Album"}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Top Songs Chart */}
          {topTracks.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[19px] font-bold text-white">
                  {isEn ? "Trending Charts" : "Bảng xếp hạng thịnh hành"}
                </h2>
                <button
                  type="button"
                  onClick={() => onPlayTracks(topTracks, 0)}
                  className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-[12.5px] font-semibold text-zinc-950"
                >
                  {isEn ? "Play chart" : "Phát bảng xếp hạng"}
                </button>
              </div>
              <TrackTable
                tracks={topTracks.slice(0, 20)}
                currentTrackId={currentTrackId}
                playing={playing}
                likedIds={likedIds}
                offlineIds={offlineIds}
                onPlayAt={(i) => onPlayTracks(topTracks, i)}
                onToggleLike={onToggleLike}
                onEnqueue={onEnqueue}
                onStartRadio={onStartRadio}
                onDownloadOffline={onDownloadOffline}
                onOpenArtist={(id) => onNavigate({ view: "artist", id })}
                onOpenAlbum={(id) => onNavigate({ view: "album", id })}
                lang={lang}
              />
            </section>
          )}

          {/* Trending Playlists */}
          {data?.trending_playlists && data.trending_playlists.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="text-[19px] font-bold text-white">
                {isEn ? "Featured Playlists" : "Danh sách phát nổi bật"}
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {data.trending_playlists.slice(0, 10).map((pl) => (
                  <button
                    key={pl.browse_id}
                    type="button"
                    onClick={() =>
                      onNavigate({ view: "playlist", id: pl.playlist_id || pl.browse_id })
                    }
                    className="glass-card group rounded-2xl p-3 text-left"
                  >
                    <div className="aspect-square overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/10">
                      {(pl.artworkUrl || pl.thumbnail || pl.thumbnails[0]) && (
                        <img
                          src={pl.artworkUrl || pl.thumbnail || pl.thumbnails[pl.thumbnails.length - 1]}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      )}
                    </div>
                    <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">
                      {pl.title}
                    </div>
                    <div className="truncate text-[12px] text-zinc-400">
                      {pl.author || pl.track_count_text || "Playlist"}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
