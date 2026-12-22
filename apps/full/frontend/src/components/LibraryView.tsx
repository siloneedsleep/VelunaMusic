import React, { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Clock, Disc3, Download, Heart, ListMusic, Play, Plus, RefreshCw, Users } from "lucide-react";
import { api, ytmTrackToItem } from "../api";
import { TiltGlassCard } from "../motion";
import type {
  ContextMenuTarget,
  MotionLevel,
  PinnedPlaylist,
  Route,
  TrackItem,
  YtmLibrarySnapshot,
} from "../types";
import { TrackTable } from "./TrackTable";

interface Props {
  tab: "liked" | "playlists" | "albums" | "artists" | "offline" | "history";
  likedTracks: TrackItem[];
  historyTracks: TrackItem[];
  pinnedPlaylists: PinnedPlaylist[];
  ytmLibrary: YtmLibrarySnapshot | null;
  signedIn: boolean;
  onRefreshLibrary: () => void;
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
  onDownloadBatch?: (tracks: TrackItem[]) => void;
  onRemoveOffline: (videoId: string) => void;
  onNavigate: (r: Route) => void;
  onContextTarget: (e: React.MouseEvent, target: ContextMenuTarget) => void;
  lang: string;
}

export const LibraryView: React.FC<Props> = ({
  tab,
  likedTracks,
  historyTracks,
  pinnedPlaylists,
  ytmLibrary,
  signedIn,
  onRefreshLibrary,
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
  onDownloadBatch,
  onRemoveOffline,
  onNavigate,
  onContextTarget,
  lang,
}) => {
  const isEn = lang === "en";
  const [offlineTracks, setOfflineTracks] = useState<TrackItem[]>([]);
  const [creatingPl, setCreatingPl] = useState(false);
  const [newPlName, setNewPlName] = useState("");

  useEffect(() => {
    if (tab === "offline") {
      api.listOfflineTracks().then(setOfflineTracks).catch(() => {});
    }
  }, [tab, offlineIds.size]);

  // Merge local + cloud YTM library cleanly without duplicates
  const mergedLiked = useMemo(() => {
    const map = new Map<string, TrackItem>();
    for (const t of likedTracks) map.set(t.id, t);
    if (ytmLibrary?.liked_songs) {
      for (const yt of ytmLibrary.liked_songs) {
        if (!map.has(yt.video_id)) map.set(yt.video_id, ytmTrackToItem(yt, offlineIds));
      }
    }
    return Array.from(map.values());
  }, [likedTracks, ytmLibrary, offlineIds]);

  const mergedHistory = useMemo(() => {
    const map = new Map<string, TrackItem>();
    for (const t of historyTracks) map.set(t.id, t);
    if (ytmLibrary?.history) {
      for (const yt of ytmLibrary.history) {
        if (!map.has(yt.video_id)) map.set(yt.video_id, ytmTrackToItem(yt, offlineIds));
      }
    }
    return Array.from(map.values());
  }, [historyTracks, ytmLibrary, offlineIds]);

  const cardItems = useMemo(() => {
    const out: Array<{
      id: string;
      title: string;
      subtitle: string;
      artworkUrl?: string | null;
      kind: "playlist" | "album" | "artist";
    }> = [];
    const seen = new Set<string>();

    for (const p of pinnedPlaylists) {
      const k = p.kind === "album" ? "album" : p.kind === "artist" ? "artist" : "playlist";
      if (
        (tab === "playlists" && k === "playlist") ||
        (tab === "albums" && k === "album") ||
        (tab === "artists" && k === "artist")
      ) {
        if (seen.add(p.id)) {
          out.push({ id: p.id, title: p.title, subtitle: p.subtitle, artworkUrl: p.artworkUrl, kind: k });
        }
      }
    }

    if (tab === "playlists" && ytmLibrary?.playlists) {
      for (const pl of ytmLibrary.playlists) {
        const pid = pl.playlist_id || pl.browse_id;
        if (seen.add(pid)) {
          out.push({
            id: pid,
            title: pl.title,
            subtitle: [pl.author, pl.track_count_text].filter(Boolean).join(" · "),
            artworkUrl: pl.artworkUrl || pl.thumbnail || pl.thumbnails?.[pl.thumbnails.length - 1],
            kind: "playlist",
          });
        }
      }
    } else if (tab === "albums" && ytmLibrary?.albums) {
      for (const alb of ytmLibrary.albums) {
        if (seen.add(alb.browse_id)) {
          out.push({
            id: alb.browse_id,
            title: alb.title,
            subtitle: [alb.artists.map((a) => a.name).join(", "), alb.year].filter(Boolean).join(" · "),
            artworkUrl: alb.artworkUrl || alb.thumbnail || alb.thumbnails?.[alb.thumbnails.length - 1],
            kind: "album",
          });
        }
      }
    } else if (tab === "artists" && ytmLibrary?.artists) {
      for (const art of ytmLibrary.artists) {
        if (seen.add(art.browse_id)) {
          out.push({
            id: art.browse_id,
            title: art.name,
            subtitle: art.subscribers || (isEn ? "Subscribed artist" : "Nghệ sĩ đã đăng ký"),
            artworkUrl: art.artworkUrl || art.thumbnail || art.thumbnails?.[art.thumbnails.length - 1],
            kind: "artist",
          });
        }
      }
    }
    return out;
  }, [tab, pinnedPlaylists, ytmLibrary, isEn]);

  const meta = {
    liked: {
      title: isEn ? "Liked Songs" : "Bài hát đã thích",
      sub: `${mergedLiked.length} ${isEn ? "tracks" : "bài hát"}${signedIn ? " · YouTube Music" : ""}`,
      icon: <Heart className="h-8 w-8 fill-current text-[var(--accent)]" />,
      tracks: mergedLiked,
    },
    offline: {
      title: isEn ? "Offline Downloads" : "Tải ngoại tuyến",
      sub: `${offlineTracks.length} ${isEn ? "tracks saved on disk" : "bài hát đã lưu trên máy"}`,
      icon: <Download className="h-8 w-8 text-emerald-400" />,
      tracks: offlineTracks,
    },
    history: {
      title: isEn ? "Listening History" : "Nghe gần đây",
      sub: `${mergedHistory.length} ${isEn ? "recent tracks" : "bài gần đây"}`,
      icon: <Clock className="h-8 w-8 text-[var(--accent)]" />,
      tracks: mergedHistory,
    },
    playlists: {
      title: isEn ? "Playlists" : "Danh sách phát",
      sub: `${cardItems.length} playlist`,
      icon: <ListMusic className="h-8 w-8 text-[var(--accent)]" />,
      tracks: [] as TrackItem[],
    },
    albums: {
      title: isEn ? "Saved Albums" : "Album đã lưu",
      sub: `${cardItems.length} album`,
      icon: <Disc3 className="h-8 w-8 text-[var(--accent)]" />,
      tracks: [] as TrackItem[],
    },
    artists: {
      title: isEn ? "Artists & Subscriptions" : "Nghệ sĩ & Đăng ký",
      sub: `${cardItems.length} ${isEn ? "artists" : "nghệ sĩ"}`,
      icon: <Users className="h-8 w-8 text-[var(--accent)]" />,
      tracks: [] as TrackItem[],
    },
  }[tab];

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlName.trim()) return;
    try {
      await api.ytmCreatePlaylist(newPlName.trim(), "", "PRIVATE", []);
      setNewPlName("");
      setCreatingPl(false);
      onRefreshLibrary();
    } catch {
      // toast handled by backend or caller
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-6 pb-24 pt-6">
      <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[rgba(var(--accent-rgb),0.12)]">
            {meta.icon}
          </div>
          <div>
            <h1 className="text-[26px] font-bold tracking-tight text-white">{meta.title}</h1>
            <p className="mt-0.5 text-[13px] text-zinc-400">{meta.sub}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {signedIn && (
            <button
              type="button"
              onClick={onRefreshLibrary}
              title={isEn ? "Sync YouTube Music library" : "Đồng bộ thư viện YTM"}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition hover:bg-white/12 hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          )}
          {tab === "playlists" && signedIn && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => setCreatingPl((v) => !v)}
              className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[12.5px] font-medium text-white hover:bg-white/12"
            >
              <Plus className="h-4 w-4" />
              <span>{isEn ? "New Playlist" : "Tạo Playlist mới"}</span>
            </motion.button>
          )}
          {meta.tracks.length > 0 && onDownloadBatch && tab !== "offline" && (
            <button
              type="button"
              onClick={() => onDownloadBatch(meta.tracks)}
              className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-4 py-2 text-[12.5px] font-medium text-zinc-200 hover:bg-white/12 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isEn ? "Download all" : "Tải tất cả"}</span>
            </button>
          )}
          {meta.tracks.length > 0 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => onPlayTracks(meta.tracks, 0)}
              className="flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-zinc-950 shadow-[0_0_24px_rgba(var(--accent-rgb),0.35)]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{isEn ? "Play all" : "Phát tất cả"}</span>
            </motion.button>
          )}
        </div>
      </div>

      {creatingPl && (
        <form
          onSubmit={handleCreatePlaylist}
          className="glass-card flex items-center gap-3 rounded-2xl p-4"
        >
          <input
            type="text"
            value={newPlName}
            onChange={(e) => setNewPlName(e.target.value)}
            placeholder={isEn ? "Enter playlist name..." : "Nhập tên danh sách phát mới..."}
            autoFocus
            className="flex-1 rounded-xl border border-white/12 bg-black/40 px-3.5 py-2 text-[13.5px] text-white outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={!newPlName.trim()}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-zinc-950 disabled:opacity-40"
          >
            {isEn ? "Create" : "Tạo"}
          </button>
        </form>
      )}

      {tab === "liked" || tab === "offline" || tab === "history" ? (
        <TrackTable
          tracks={meta.tracks}
          currentTrackId={currentTrackId}
          playing={playing}
          likedIds={likedIds}
          offlineIds={offlineIds}
          onPlayAt={(i) => onPlayTracks(meta.tracks, i)}
          onToggleLike={onToggleLike}
          onEnqueue={onEnqueue}
          onStartRadio={onStartRadio}
          onDownloadOffline={onDownloadOffline}
          onRemoveOffline={onRemoveOffline}
          showRemoveOffline={tab === "offline"}
          onOpenArtist={(id) => onNavigate({ view: "artist", id })}
          onOpenAlbum={(id) => onNavigate({ view: "album", id })}
          onContextTrack={(e, track) => onContextTarget(e, { kind: "track", track })}
          lang={lang}
        />
      ) : cardItems.length === 0 ? (
        <div className="glass-card rounded-2xl px-6 py-12 text-center text-[13.5px] text-zinc-400">
          {signedIn
            ? isEn
              ? "Nothing saved here yet."
              : "Chưa có mục nào được lưu ở đây."
            : isEn
            ? "Sign in with Google or pin playlists, albums, and artists to see them here."
            : "Đăng nhập Google để đồng bộ Thư viện YouTube Music hoặc bấm Ghim bất kỳ Playlist, Album, Nghệ sĩ nào."}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {cardItems.map((p, idx) => (
            <TiltGlassCard
              key={p.id}
              motionLevel={motionLevel}
              staggerIndex={idx}
              onClick={() =>
                onNavigate(
                  p.kind === "album"
                    ? { view: "album", id: p.id }
                    : p.kind === "artist"
                    ? { view: "artist", id: p.id }
                    : { view: "playlist", id: p.id }
                )
              }
              onContextMenu={(e) => {
                e.preventDefault();
                onContextTarget(e, {
                  kind: p.kind,
                  id: p.id,
                  title: p.title,
                  subtitle: p.subtitle,
                  artworkUrl: p.artworkUrl,
                });
              }}
              className="rounded-2xl p-3 text-left"
            >
              <div
                className={`aspect-square overflow-hidden bg-white/[0.06] ring-1 ring-white/10 ${
                  p.kind === "artist" ? "rounded-full" : "rounded-xl"
                }`}
              >
                {p.artworkUrl && (
                  <img
                    src={p.artworkUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                )}
              </div>
              <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">
                {p.title}
              </div>
              <div className="truncate text-[12px] text-zinc-400">{p.subtitle}</div>
            </TiltGlassCard>
          ))}
        </div>
      )}
    </div>
  );
};
