import React, { useEffect, useState } from "react";
import { Pin, Play, Radio, Shuffle } from "lucide-react";
import { api, ytmTrackToItem } from "../api";
import type {
  AlbumDetail,
  ArtistDetail,
  PinnedPlaylist,
  PlaylistDetail,
  Route,
  TrackItem,
} from "../types";
import { TrackTable } from "./TrackTable";

interface Props {
  kind: "album" | "playlist" | "artist";
  id: string;
  currentTrackId?: string | null;
  playing: boolean;
  likedIds: Set<string>;
  offlineIds: Set<string>;
  pinnedIds: Set<string>;
  onPlayTracks: (tracks: TrackItem[], startIndex: number) => void;
  onToggleLike: (track: TrackItem) => void;
  onEnqueue: (track: TrackItem, playNext: boolean) => void;
  onStartRadio: (track: TrackItem) => void;
  onDownloadOffline: (track: TrackItem) => void;
  onTogglePin: (p: PinnedPlaylist) => void;
  onNavigate: (r: Route) => void;
  lang: string;
}

export const DetailView: React.FC<Props> = ({
  kind,
  id,
  currentTrackId,
  playing,
  likedIds,
  offlineIds,
  pinnedIds,
  onPlayTracks,
  onToggleLike,
  onEnqueue,
  onStartRadio,
  onDownloadOffline,
  onTogglePin,
  onNavigate,
  lang,
}) => {
  const isEn = lang === "en";
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [artist, setArtist] = useState<ArtistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setAlbum(null);
    setPlaylist(null);
    setArtist(null);

    const run = async () => {
      try {
        if (kind === "album") {
          const res = await api.ytmAlbum(id);
          if (active) setAlbum(res);
        } else if (kind === "playlist") {
          const res = await api.ytmPlaylist(id, null);
          if (active) setPlaylist(res);
        } else {
          const res = await api.ytmArtist(id);
          if (active) setArtist(res);
        }
      } catch (e) {
        if (active) setError(String(e));
      } finally {
        if (active) setLoading(false);
      }
    };
    run();
    return () => {
      active = false;
    };
  }, [kind, id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-6 px-6 pb-24 pt-6">
        <div className="glass-card flex items-end gap-6 rounded-3xl p-6">
          <div className="skeleton h-48 w-48 shrink-0 rounded-2xl" />
          <div className="flex-1 space-y-3">
            <div className="skeleton h-4 w-24 rounded" />
            <div className="skeleton h-9 w-2/3 rounded-lg" />
            <div className="skeleton h-4 w-1/3 rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-[1440px] px-6 py-12">
        <div className="glass-card rounded-2xl p-6 text-center text-red-300">{error}</div>
      </div>
    );
  }

  const heroArt =
    album?.thumbnails[album.thumbnails.length - 1] ||
    playlist?.thumbnail ||
    playlist?.thumbnails[playlist.thumbnails.length - 1] ||
    artist?.thumbnails[artist.thumbnails.length - 1] ||
    null;

  const title = album?.title || playlist?.title || artist?.name || "";
  const subtitle = album
    ? [album.artists.map((a) => a.name).join(", "), album.year, album.duration_text]
        .filter(Boolean)
        .join(" · ")
    : playlist
    ? [playlist.author, `${playlist.tracks.length} ${isEn ? "songs" : "bài"}`, playlist.duration_text]
        .filter(Boolean)
        .join(" · ")
    : [artist?.subscribers, artist?.views].filter(Boolean).join(" · ");

  const tracks: TrackItem[] = (
    album?.tracks ||
    playlist?.tracks ||
    artist?.top_songs ||
    []
  ).map((t) => ytmTrackToItem(t, offlineIds));

  const isPinned = pinnedIds.has(id);

  const playShuffled = () => {
    if (!tracks.length) return;
    const copy = [...tracks];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    onPlayTracks(copy, 0);
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-8 px-6 pb-24 pt-6">
      {/* Full-Bleed Adaptive Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]">
        {heroArt && (
          <img
            src={heroArt}
            alt=""
            className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-110 object-cover opacity-20 blur-3xl saturate-150"
          />
        )}
        <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-[#06070a]/90 via-[#06070a]/45 to-transparent" />

        <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
          <div
            className={`h-44 w-44 shrink-0 overflow-hidden bg-white/[0.06] shadow-2xl ring-1 ring-white/15 ${
              kind === "artist" ? "rounded-full" : "rounded-2xl"
            }`}
          >
            {heroArt && <img src={heroArt} alt={title} className="h-full w-full object-cover" />}
          </div>

          <div className="min-w-0 flex-1">
            <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
              {kind === "album" ? "ALBUM" : kind === "artist" ? (isEn ? "ARTIST" : "NGHỆ SĨ") : "PLAYLIST"}
            </span>
            <h1 className="mt-1.5 text-[30px] font-extrabold leading-tight tracking-tight text-white">
              {title}
            </h1>
            {subtitle && <p className="mt-1.5 text-[13.5px] text-zinc-300">{subtitle}</p>}
            {(album?.description || playlist?.description || artist?.description) && (
              <p className="mt-2 line-clamp-2 max-w-2xl text-[12.5px] text-zinc-400">
                {album?.description || playlist?.description || artist?.description}
              </p>
            )}

            {/* Action Bar */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!tracks.length}
                onClick={() => onPlayTracks(tracks, 0)}
                className="flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-zinc-950 shadow-[0_0_24px_rgba(var(--accent-rgb),0.35)] transition hover:brightness-110 disabled:opacity-40"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{isEn ? "Play all" : "Phát tất cả"}</span>
              </button>

              <button
                type="button"
                disabled={!tracks.length}
                onClick={playShuffled}
                className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-medium text-white transition hover:bg-white/12 disabled:opacity-40"
              >
                <Shuffle className="h-4 w-4" />
                <span>{isEn ? "Shuffle" : "Trộn bài"}</span>
              </button>

              {tracks[0] && (
                <button
                  type="button"
                  onClick={() => onStartRadio(tracks[0])}
                  className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-medium text-white transition hover:bg-white/12"
                >
                  <Radio className="h-4 w-4" />
                  <span>Radio</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  onTogglePin({
                    id,
                    title,
                    subtitle,
                    artworkUrl: heroArt,
                    kind,
                  })
                }
                className={`flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-medium transition ${
                  isPinned
                    ? "border-[var(--accent)]/50 bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]"
                    : "border-white/12 bg-white/[0.06] text-zinc-200 hover:bg-white/12"
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
                <span>{isPinned ? (isEn ? "Pinned" : "Đã ghim") : isEn ? "Pin" : "Ghim"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Tracklist */}
      <section className="space-y-3">
        {kind === "artist" && (
          <h2 className="text-[19px] font-bold text-white">
            {isEn ? "Top Songs" : "Bài hát hàng đầu"}
          </h2>
        )}
        <TrackTable
          tracks={tracks}
          currentTrackId={currentTrackId}
          playing={playing}
          likedIds={likedIds}
          offlineIds={offlineIds}
          onPlayAt={(i) => onPlayTracks(tracks, i)}
          onToggleLike={onToggleLike}
          onEnqueue={onEnqueue}
          onStartRadio={onStartRadio}
          onDownloadOffline={onDownloadOffline}
          onOpenArtist={(aid) => onNavigate({ view: "artist", id: aid })}
          onOpenAlbum={(bid) => onNavigate({ view: "album", id: bid })}
          lang={lang}
        />
      </section>

      {/* Artist Discography */}
      {artist && (artist.albums.length > 0 || artist.singles.length > 0) && (
        <section className="space-y-3.5">
          <h2 className="text-[19px] font-bold text-white">
            {isEn ? "Albums & Singles" : "Album & Đĩa đơn"}
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {[...artist.albums, ...artist.singles].slice(0, 15).map((alb) => (
              <button
                key={alb.browse_id}
                type="button"
                onClick={() => onNavigate({ view: "album", id: alb.browse_id })}
                className="glass-card rounded-2xl p-3 text-left"
              >
                <div className="aspect-square overflow-hidden rounded-xl bg-white/[0.06]">
                  {(alb.artworkUrl || alb.thumbnail || alb.thumbnails[0]) && (
                    <img
                      src={alb.artworkUrl || alb.thumbnail || alb.thumbnails[alb.thumbnails.length - 1]}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">
                  {alb.title}
                </div>
                <div className="truncate text-[12px] text-zinc-400">{alb.year || "Release"}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
