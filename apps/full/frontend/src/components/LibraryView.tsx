import React, { useEffect, useState } from "react";
import { Clock, Disc3, Download, Heart, ListMusic, Play, Users } from "lucide-react";
import { api } from "../api";
import type { PinnedPlaylist, Route, TrackItem } from "../types";
import { TrackTable } from "./TrackTable";

interface Props {
  tab: "liked" | "playlists" | "albums" | "artists" | "offline" | "history";
  likedTracks: TrackItem[];
  historyTracks: TrackItem[];
  pinnedPlaylists: PinnedPlaylist[];
  currentTrackId?: string | null;
  playing: boolean;
  likedIds: Set<string>;
  offlineIds: Set<string>;
  onPlayTracks: (tracks: TrackItem[], startIndex: number) => void;
  onToggleLike: (track: TrackItem) => void;
  onEnqueue: (track: TrackItem, playNext: boolean) => void;
  onStartRadio: (track: TrackItem) => void;
  onDownloadOffline: (track: TrackItem) => void;
  onRemoveOffline: (videoId: string) => void;
  onNavigate: (r: Route) => void;
  lang: string;
}

export const LibraryView: React.FC<Props> = ({
  tab,
  likedTracks,
  historyTracks,
  pinnedPlaylists,
  currentTrackId,
  playing,
  likedIds,
  offlineIds,
  onPlayTracks,
  onToggleLike,
  onEnqueue,
  onStartRadio,
  onDownloadOffline,
  onRemoveOffline,
  onNavigate,
  lang,
}) => {
  const isEn = lang === "en";
  const [offlineTracks, setOfflineTracks] = useState<TrackItem[]>([]);

  useEffect(() => {
    if (tab === "offline") {
      api.listOfflineTracks().then(setOfflineTracks).catch(() => {});
    }
  }, [tab, offlineIds.size]);

  const meta = {
    liked: {
      title: isEn ? "Liked Songs" : "Bài hát đã thích",
      sub: `${likedTracks.length} ${isEn ? "tracks" : "bài hát"}`,
      icon: <Heart className="h-8 w-8 fill-current text-[var(--accent)]" />,
      tracks: likedTracks,
    },
    offline: {
      title: isEn ? "Offline Downloads" : "Tải ngoại tuyến",
      sub: `${offlineTracks.length} ${isEn ? "tracks saved on disk" : "bài hát đã lưu trên máy"}`,
      icon: <Download className="h-8 w-8 text-emerald-400" />,
      tracks: offlineTracks,
    },
    history: {
      title: isEn ? "Listening History" : "Nghe gần đây",
      sub: `${historyTracks.length} ${isEn ? "recent tracks" : "bài gần đây"}`,
      icon: <Clock className="h-8 w-8 text-[var(--accent)]" />,
      tracks: historyTracks,
    },
    playlists: {
      title: isEn ? "Pinned Playlists" : "Danh sách phát đã ghim",
      sub: `${pinnedPlaylists.filter((p) => p.kind === "playlist").length} playlist`,
      icon: <ListMusic className="h-8 w-8 text-[var(--accent)]" />,
      tracks: [] as TrackItem[],
    },
    albums: {
      title: isEn ? "Saved Albums" : "Album đã lưu",
      sub: `${pinnedPlaylists.filter((p) => p.kind === "album").length} album`,
      icon: <Disc3 className="h-8 w-8 text-[var(--accent)]" />,
      tracks: [] as TrackItem[],
    },
    artists: {
      title: isEn ? "Followed Artists" : "Nghệ sĩ đã ghim",
      sub: `${pinnedPlaylists.filter((p) => p.kind === "artist").length} ${isEn ? "artists" : "nghệ sĩ"}`,
      icon: <Users className="h-8 w-8 text-[var(--accent)]" />,
      tracks: [] as TrackItem[],
    },
  }[tab];

  const filteredPins = pinnedPlaylists.filter((p) =>
    tab === "playlists"
      ? p.kind === "playlist"
      : tab === "albums"
      ? p.kind === "album"
      : p.kind === "artist"
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-6 pb-24 pt-6">
      <div className="glass-card flex items-center justify-between gap-4 rounded-3xl p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[rgba(var(--accent-rgb),0.12)]">
            {meta.icon}
          </div>
          <div>
            <h1 className="text-[26px] font-bold tracking-tight text-white">{meta.title}</h1>
            <p className="mt-0.5 text-[13px] text-zinc-400">{meta.sub}</p>
          </div>
        </div>

        {meta.tracks.length > 0 && (
          <button
            type="button"
            onClick={() => onPlayTracks(meta.tracks, 0)}
            className="flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-zinc-950 shadow-[0_0_24px_rgba(var(--accent-rgb),0.35)]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{isEn ? "Play all" : "Phát tất cả"}</span>
          </button>
        )}
      </div>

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
          lang={lang}
        />
      ) : filteredPins.length === 0 ? (
        <div className="glass-card rounded-2xl px-6 py-12 text-center text-[13.5px] text-zinc-400">
          {isEn
            ? "Pin any playlist, album, or artist to see it here."
            : "Bấm nút Ghim trên bất kỳ Playlist, Album hoặc Nghệ sĩ nào để lưu nhanh vào đây."}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredPins.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                onNavigate(
                  p.kind === "album"
                    ? { view: "album", id: p.id }
                    : p.kind === "artist"
                    ? { view: "artist", id: p.id }
                    : { view: "playlist", id: p.id }
                )
              }
              className="glass-card rounded-2xl p-3 text-left"
            >
              <div
                className={`aspect-square overflow-hidden bg-white/[0.06] ${
                  p.kind === "artist" ? "rounded-full" : "rounded-xl"
                }`}
              >
                {p.artworkUrl && (
                  <img src={p.artworkUrl} alt="" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="mt-2.5 truncate text-[13.5px] font-semibold text-white">
                {p.title}
              </div>
              <div className="truncate text-[12px] text-zinc-400">{p.subtitle}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
