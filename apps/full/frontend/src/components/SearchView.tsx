import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Play } from "lucide-react";
import { api, homeItemToTrack, ytmTrackToItem } from "../api";
import { SPRINGS, TiltGlassCard } from "../motion";
import type { ContextMenuTarget, MotionLevel, Route, SearchResponse, TrackItem } from "../types";
import { TrackTable } from "./TrackTable";

type TabKey = "all" | "songs" | "videos" | "albums" | "artists" | "playlists";

interface Props {
  query: string;
  currentTrackId?: string | null;
  playing: boolean;
  likedIds: Set<string>;
  offlineIds: Set<string>;
  motionLevel: MotionLevel;
  onPlayTracks: (tracks: TrackItem[], startIndex: number) => void;
  onToggleLike: (track: TrackItem) => void;
  onEnqueue: (track: TrackItem, playNext: boolean) => void;
  onStartRadio: (track: TrackItem) => void;
  onDownloadOffline: (track: TrackItem) => void;
  onNavigate: (r: Route) => void;
  onContextTarget: (e: React.MouseEvent, target: ContextMenuTarget) => void;
  lang: string;
}

export const SearchView: React.FC<Props> = ({
  query,
  currentTrackId,
  playing,
  likedIds,
  offlineIds,
  motionLevel,
  onPlayTracks,
  onToggleLike,
  onEnqueue,
  onStartRadio,
  onDownloadOffline,
  onNavigate,
  onContextTarget,
  lang,
}) => {
  const isEn = lang === "en";
  const [tab, setTab] = useState<TabKey>("all");
  const [res, setRes] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .ytmSearch(query, tab === "all" ? null : tab, null)
      .then((d) => {
        if (active) setRes(d);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, tab]);

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "all", label: isEn ? "All" : "Tất cả" },
    { key: "songs", label: isEn ? "Songs" : "Bài hát" },
    { key: "videos", label: "Video" },
    { key: "albums", label: "Album" },
    { key: "artists", label: isEn ? "Artists" : "Nghệ sĩ" },
    { key: "playlists", label: "Playlist" },
  ];

  const songTracks = (res?.tracks || []).map((t) => ytmTrackToItem(t, offlineIds));
  const videoTracks = (res?.videos || []).map((t) => ytmTrackToItem(t, offlineIds));

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-6 pb-24 pt-6">
      <div>
        <p className="font-mono-num text-[11px] uppercase tracking-[0.14em] text-zinc-500">
          {isEn ? "SEARCH RESULTS" : "KẾT QUẢ TÌM KIẾM"}
        </p>
        <h1 className="mt-1 text-[26px] font-bold tracking-tight text-white">“{query}”</h1>
      </div>

      {/* Shared-Element Gliding Search Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`relative rounded-full border px-4 py-1.5 text-[12.5px] font-medium transition ${
              tab === t.key
                ? "border-[var(--accent)]/60 text-white"
                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09] hover:text-white"
            }`}
          >
            {tab === t.key && (
              <motion.span
                layoutId="search-tab-pill"
                transition={SPRINGS.snappy}
                className="absolute inset-0 -z-10 rounded-full bg-[rgba(var(--accent-rgb),0.22)]"
              />
            )}
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card flex items-center gap-3 rounded-xl p-3">
              <div className="skeleton h-10 w-10 rounded-lg" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-3.5 w-1/3 rounded" />
                <div className="skeleton h-3 w-1/4 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Top Result Hero */}
          {tab === "all" && res?.top_result && (
            <section className="space-y-3">
              <h2 className="text-[17px] font-bold text-white">
                {isEn ? "Top Result" : "Kết quả hàng đầu"}
              </h2>
              <TiltGlassCard
                motionLevel={motionLevel}
                onClick={() => {
                  const top = res.top_result!;
                  if (top.type === "artist" && top.browse_id) {
                    onNavigate({ view: "artist", id: top.browse_id });
                  } else if (top.type === "album" && top.browse_id) {
                    onNavigate({ view: "album", id: top.browse_id });
                  } else if (top.type === "playlist" && (top.playlist_id || top.browse_id)) {
                    onNavigate({ view: "playlist", id: top.playlist_id || top.browse_id! });
                  } else {
                    const tr = homeItemToTrack(top, offlineIds);
                    if (tr) onPlayTracks([tr, ...songTracks.filter((x) => x.id !== tr.id)], 0);
                  }
                }}
                className="flex w-full max-w-[480px] items-center gap-4 rounded-2xl p-4 text-left"
              >
                <div
                  className={`relative h-20 w-20 shrink-0 overflow-hidden bg-white/[0.06] ring-1 ring-white/15 ${
                    res.top_result.type === "artist" ? "rounded-full" : "rounded-2xl"
                  }`}
                >
                  {(res.top_result.artworkUrl || res.top_result.thumbnail) && (
                    <img
                      src={res.top_result.artworkUrl || res.top_result.thumbnail}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-mono-num rounded-full border border-[var(--accent)]/35 bg-[rgba(var(--accent-rgb),0.14)] px-2 py-0.5 text-[10px] uppercase text-[var(--accent)]">
                    {res.top_result.type}
                  </span>
                  <div className="mt-1.5 truncate text-[18px] font-bold text-white">
                    {res.top_result.title}
                  </div>
                  <div className="truncate text-[13px] text-zinc-400">
                    {res.top_result.subtitle || res.top_result.artist}
                  </div>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-zinc-950 shadow-lg transition group-hover:scale-105">
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                </span>
              </TiltGlassCard>
            </section>
          )}

          {songTracks.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[17px] font-bold text-white">{isEn ? "Songs" : "Bài hát"}</h2>
              <TrackTable
                tracks={songTracks}
                currentTrackId={currentTrackId}
                playing={playing}
                likedIds={likedIds}
                offlineIds={offlineIds}
                onPlayAt={(i) => onPlayTracks(songTracks, i)}
                onToggleLike={onToggleLike}
                onEnqueue={onEnqueue}
                onStartRadio={onStartRadio}
                onDownloadOffline={onDownloadOffline}
                onOpenArtist={(id) => onNavigate({ view: "artist", id })}
                onOpenAlbum={(id) => onNavigate({ view: "album", id })}
                onContextTrack={(e, track) => onContextTarget(e, { kind: "track", track })}
                lang={lang}
              />
            </section>
          )}

          {videoTracks.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[17px] font-bold text-white">Video</h2>
              <TrackTable
                tracks={videoTracks}
                currentTrackId={currentTrackId}
                playing={playing}
                likedIds={likedIds}
                offlineIds={offlineIds}
                onPlayAt={(i) => onPlayTracks(videoTracks, i)}
                onToggleLike={onToggleLike}
                onEnqueue={onEnqueue}
                onStartRadio={onStartRadio}
                onDownloadOffline={onDownloadOffline}
                onOpenArtist={(id) => onNavigate({ view: "artist", id })}
                onOpenAlbum={(id) => onNavigate({ view: "album", id })}
                onContextTrack={(e, track) => onContextTarget(e, { kind: "track", track })}
                lang={lang}
              />
            </section>
          )}

          {res?.albums && res.albums.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[17px] font-bold text-white">Albums</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {res.albums.map((alb, idx) => (
                  <TiltGlassCard
                    key={alb.browse_id}
                    motionLevel={motionLevel}
                    staggerIndex={idx}
                    onClick={() => onNavigate({ view: "album", id: alb.browse_id })}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onContextTarget(e, {
                        kind: "album",
                        id: alb.browse_id,
                        title: alb.title,
                        subtitle: alb.artists.map((a) => a.name).join(", "),
                        artworkUrl: alb.artworkUrl || alb.thumbnail || alb.thumbnails?.[alb.thumbnails.length - 1],
                      });
                    }}
                    className="rounded-2xl p-3 text-left"
                  >
                    <div className="aspect-square overflow-hidden rounded-xl bg-white/[0.05]">
                      {(alb.artworkUrl || alb.thumbnail || alb.thumbnails?.[alb.thumbnails.length - 1]) && (
                        <img
                          src={alb.artworkUrl || alb.thumbnail || alb.thumbnails[alb.thumbnails.length - 1]}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      )}
                    </div>
                    <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">{alb.title}</div>
                    <div className="truncate text-[12px] text-zinc-400">
                      {alb.artists.map((a) => a.name).join(", ")}
                    </div>
                  </TiltGlassCard>
                ))}
              </div>
            </section>
          )}

          {res?.artists && res.artists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[17px] font-bold text-white">{isEn ? "Artists" : "Nghệ sĩ"}</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {res.artists.map((art, idx) => (
                  <TiltGlassCard
                    key={art.browse_id}
                    motionLevel={motionLevel}
                    staggerIndex={idx}
                    onClick={() => onNavigate({ view: "artist", id: art.browse_id })}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onContextTarget(e, {
                        kind: "artist",
                        id: art.browse_id,
                        title: art.name,
                        subtitle: art.subscribers || "",
                        artworkUrl: art.artworkUrl || art.thumbnail || art.thumbnails?.[art.thumbnails.length - 1],
                      });
                    }}
                    className="rounded-2xl p-3 text-center"
                  >
                    <div className="mx-auto aspect-square w-36 overflow-hidden rounded-full bg-white/[0.05] ring-1 ring-white/10">
                      {(art.artworkUrl || art.thumbnail || art.thumbnails?.[art.thumbnails.length - 1]) && (
                        <img
                          src={art.artworkUrl || art.thumbnail || art.thumbnails[art.thumbnails.length - 1]}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      )}
                    </div>
                    <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">{art.name}</div>
                    <div className="truncate text-[12px] text-zinc-400">
                      {art.subscribers || (isEn ? "Artist" : "Nghệ sĩ")}
                    </div>
                  </TiltGlassCard>
                ))}
              </div>
            </section>
          )}

          {res?.playlists && res.playlists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[17px] font-bold text-white">Playlists</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {res.playlists.map((pl, idx) => (
                  <TiltGlassCard
                    key={pl.browse_id}
                    motionLevel={motionLevel}
                    staggerIndex={idx}
                    onClick={() => onNavigate({ view: "playlist", id: pl.playlist_id || pl.browse_id })}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onContextTarget(e, {
                        kind: "playlist",
                        id: pl.playlist_id || pl.browse_id,
                        title: pl.title,
                        subtitle: pl.author || "",
                        artworkUrl: pl.artworkUrl || pl.thumbnail || pl.thumbnails?.[pl.thumbnails.length - 1],
                      });
                    }}
                    className="rounded-2xl p-3 text-left"
                  >
                    <div className="aspect-square overflow-hidden rounded-xl bg-white/[0.05]">
                      {(pl.artworkUrl || pl.thumbnail || pl.thumbnails?.[pl.thumbnails.length - 1]) && (
                        <img
                          src={pl.artworkUrl || pl.thumbnail || pl.thumbnails[pl.thumbnails.length - 1]}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      )}
                    </div>
                    <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">{pl.title}</div>
                    <div className="truncate text-[12px] text-zinc-400">{pl.author || "Playlist"}</div>
                  </TiltGlassCard>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
