import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Copy,
  Disc3,
  Download,
  ExternalLink,
  Heart,
  ListMusic,
  ListPlus,
  Play,
  Plus,
  Radio,
  SkipForward,
  User,
} from "lucide-react";
import { SPRINGS } from "../motion";
import type { ContextMenuState, Route, TrackItem, YtmPlaylistSummary } from "../types";

interface Props {
  menu: ContextMenuState | null;
  onClose: () => void;
  likedIds: Set<string>;
  offlineIds: Set<string>;
  userPlaylists: YtmPlaylistSummary[];
  signedIn: boolean;
  onPlayTrack: (t: TrackItem) => void;
  onEnqueue: (t: TrackItem, playNext: boolean) => void;
  onStartRadio: (t: TrackItem) => void;
  onToggleLike: (t: TrackItem) => void;
  onDownloadOffline: (t: TrackItem) => void;
  onAddToPlaylist: (playlistId: string, videoId: string) => void;
  onCreatePlaylistWithTrack: (title: string, videoId: string) => void;
  onNavigate: (r: Route) => void;
  onCopyLink: (url: string) => void;
  lang: string;
}

export const ContextMenu: React.FC<Props> = ({
  menu,
  onClose,
  likedIds,
  offlineIds,
  userPlaylists,
  signedIn,
  onPlayTrack,
  onEnqueue,
  onStartRadio,
  onToggleLike,
  onDownloadOffline,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onNavigate,
  onCopyLink,
  lang,
}) => {
  const isEn = lang === "en";
  const [playlistSubOpen, setPlaylistSubOpen] = useState(false);
  const [newPlTitle, setNewPlTitle] = useState("");

  useEffect(() => {
    if (!menu) {
      setPlaylistSubOpen(false);
      setNewPlTitle("");
      return;
    }
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu, onClose]);

  const x = menu ? Math.min(menu.x, window.innerWidth - 256) : 0;
  const y = menu ? Math.min(menu.y, window.innerHeight - 360) : 0;

  return (
    <AnimatePresence>
      {menu && (
        <motion.div
          key={`${menu.x}-${menu.y}`}
          initial={{ opacity: 0, scale: 0.94, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -4 }}
          transition={SPRINGS.snappy}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: Math.max(8, x), top: Math.max(8, y) }}
          className="glass-modal fixed z-[80] w-[240px] overflow-hidden rounded-2xl p-1.5 text-[12.5px] text-zinc-200"
        >
          {menu.target.kind === "track" ? (
            <>
              <div className="mb-1 flex items-center gap-2.5 border-b border-white/[0.07] px-2.5 py-2">
                {menu.target.track.artworkUrl && (
                  <img
                    src={menu.target.track.artworkUrl}
                    alt=""
                    className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-white">{menu.target.track.title}</div>
                  <div className="truncate text-[11px] text-zinc-400">{menu.target.track.artist}</div>
                </div>
              </div>

              <MenuRow
                icon={<Play className="h-3.5 w-3.5 fill-current" />}
                label={isEn ? "Play now" : "Phát ngay"}
                onClick={() => {
                  onPlayTrack(menu.target.kind === "track" ? menu.target.track : ({} as TrackItem));
                  onClose();
                }}
              />
              <MenuRow
                icon={<SkipForward className="h-3.5 w-3.5" />}
                label={isEn ? "Play next" : "Phát tiếp theo"}
                onClick={() => {
                  if (menu.target.kind === "track") onEnqueue(menu.target.track, true);
                  onClose();
                }}
              />
              <MenuRow
                icon={<ListPlus className="h-3.5 w-3.5" />}
                label={isEn ? "Add to queue" : "Thêm vào danh sách chờ"}
                onClick={() => {
                  if (menu.target.kind === "track") onEnqueue(menu.target.track, false);
                  onClose();
                }}
              />
              <MenuRow
                icon={<Radio className="h-3.5 w-3.5" />}
                label={isEn ? "Start radio" : "Phát đài tương tự"}
                onClick={() => {
                  if (menu.target.kind === "track") onStartRadio(menu.target.track);
                  onClose();
                }}
              />

              <div className="my-1 border-t border-white/[0.06]" />

              <MenuRow
                icon={
                  <Heart
                    className={`h-3.5 w-3.5 ${
                      likedIds.has(menu.target.track.id) ? "fill-current text-[var(--accent)]" : ""
                    }`}
                  />
                }
                label={
                  likedIds.has(menu.target.track.id)
                    ? isEn
                      ? "Remove from Liked"
                      : "Bỏ thích bài hát"
                    : isEn
                    ? "Like song"
                    : "Thích bài hát"
                }
                onClick={() => {
                  if (menu.target.kind === "track") onToggleLike(menu.target.track);
                  onClose();
                }}
              />

              {signedIn && (
                <div>
                  <MenuRow
                    icon={<ListMusic className="h-3.5 w-3.5" />}
                    label={isEn ? "Add to playlist..." : "Thêm vào danh sách phát..."}
                    onClick={() => setPlaylistSubOpen((v) => !v)}
                  />
                  {playlistSubOpen && (
                    <div className="mx-1 mb-1 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-black/40 p-1.5">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (newPlTitle.trim() && menu.target.kind === "track") {
                            onCreatePlaylistWithTrack(newPlTitle.trim(), menu.target.track.id);
                            onClose();
                          }
                        }}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="text"
                          value={newPlTitle}
                          onChange={(e) => setNewPlTitle(e.target.value)}
                          placeholder={isEn ? "New playlist..." : "Tạo playlist mới..."}
                          className="min-w-0 flex-1 rounded-lg bg-white/[0.06] px-2 py-1 text-[11.5px] text-white outline-none"
                        />
                        <button
                          type="submit"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-zinc-950"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </form>
                      {userPlaylists.map((pl) => (
                        <button
                          key={pl.browse_id}
                          type="button"
                          onClick={() => {
                            if (menu.target.kind === "track") {
                              onAddToPlaylist(pl.playlist_id || pl.browse_id, menu.target.track.id);
                            }
                            onClose();
                          }}
                          className="flex w-full items-center truncate rounded-lg px-2 py-1 text-left text-[11.5px] text-zinc-300 hover:bg-white/10 hover:text-white"
                        >
                          <span className="truncate">{pl.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!offlineIds.has(menu.target.track.id) && (
                <MenuRow
                  icon={<Download className="h-3.5 w-3.5" />}
                  label={isEn ? "Download offline" : "Tải nghe ngoại tuyến"}
                  onClick={() => {
                    if (menu.target.kind === "track") onDownloadOffline(menu.target.track);
                    onClose();
                  }}
                />
              )}

              <div className="my-1 border-t border-white/[0.06]" />

              {menu.target.track.artistId && (
                <MenuRow
                  icon={<User className="h-3.5 w-3.5" />}
                  label={isEn ? "Go to artist" : "Đi tới nghệ sĩ"}
                  onClick={() => {
                    if (menu.target.kind === "track" && menu.target.track.artistId) {
                      onNavigate({ view: "artist", id: menu.target.track.artistId });
                    }
                    onClose();
                  }}
                />
              )}
              {menu.target.track.albumId && (
                <MenuRow
                  icon={<Disc3 className="h-3.5 w-3.5" />}
                  label={isEn ? "Go to album" : "Đi tới album"}
                  onClick={() => {
                    if (menu.target.kind === "track" && menu.target.track.albumId) {
                      onNavigate({ view: "album", id: menu.target.track.albumId });
                    }
                    onClose();
                  }}
                />
              )}
              <MenuRow
                icon={<Copy className="h-3.5 w-3.5" />}
                label={isEn ? "Copy YouTube Music link" : "Sao chép liên kết YTM"}
                onClick={() => {
                  if (menu.target.kind === "track") {
                    onCopyLink(`https://music.youtube.com/watch?v=${menu.target.track.id}`);
                  }
                  onClose();
                }}
              />
            </>
          ) : (
            <>
              <div className="mb-1 border-b border-white/[0.07] px-2.5 py-2">
                <div className="truncate font-semibold text-white">{menu.target.title}</div>
                {menu.target.subtitle && (
                  <div className="truncate text-[11px] text-zinc-400">{menu.target.subtitle}</div>
                )}
              </div>
              <MenuRow
                icon={<ExternalLink className="h-3.5 w-3.5" />}
                label={isEn ? "Open page" : "Mở chi tiết"}
                onClick={() => {
                  if (menu.target.kind === "album") onNavigate({ view: "album", id: menu.target.id });
                  else if (menu.target.kind === "playlist") onNavigate({ view: "playlist", id: menu.target.id });
                  else if (menu.target.kind === "artist") onNavigate({ view: "artist", id: menu.target.id });
                  onClose();
                }}
              />
              <MenuRow
                icon={<Copy className="h-3.5 w-3.5" />}
                label={isEn ? "Copy link" : "Sao chép liên kết"}
                onClick={() => {
                  const t = menu.target;
                  if (t.kind === "artist") onCopyLink(`https://music.youtube.com/channel/${t.id}`);
                  else if (t.kind === "album") onCopyLink(`https://music.youtube.com/browse/${t.id}`);
                  else if (t.kind === "playlist") onCopyLink(`https://music.youtube.com/playlist?list=${t.id.replace(/^VL/, "")}`);
                  onClose();
                }}
              />
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const MenuRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ icon, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-zinc-200 transition hover:bg-white/[0.09] hover:text-white"
  >
    <span className="text-zinc-400">{icon}</span>
    <span className="truncate">{label}</span>
  </button>
);
