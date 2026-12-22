import React from "react";
import { motion } from "motion/react";
import {
  Clock,
  Compass,
  Disc3,
  Download,
  Heart,
  Home,
  ListMusic,
  PanelLeftClose,
  PanelLeftOpen,
  PinOff,
  Users,
} from "lucide-react";
import { SPRINGS } from "../motion";
import type { PinnedPlaylist, Route } from "../types";

interface Props {
  route: Route;
  onNavigate: (r: Route) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  pinnedPlaylists: PinnedPlaylist[];
  onUnpin: (p: PinnedPlaylist) => void;
  likedCount: number;
  offlineCount: number;
  lang: string;
}

export const Sidebar: React.FC<Props> = ({
  route,
  onNavigate,
  collapsed,
  onToggleCollapse,
  pinnedPlaylists,
  onUnpin,
  likedCount,
  offlineCount,
  lang,
}) => {
  const isEn = lang === "en";

  const discoverItems: Array<{ label: string; route: Route; icon: React.ReactNode; active: boolean }> = [
    {
      label: isEn ? "Home" : "Trang chủ",
      route: { view: "home" },
      icon: <Home className="h-[17px] w-[17px]" />,
      active: route.view === "home",
    },
    {
      label: isEn ? "Explore" : "Khám phá",
      route: { view: "explore" },
      icon: <Compass className="h-[17px] w-[17px]" />,
      active: route.view === "explore",
    },
  ];

  const libraryItems: Array<{
    label: string;
    route: Route;
    icon: React.ReactNode;
    active: boolean;
    badge?: number;
  }> = [
    {
      label: isEn ? "Liked Songs" : "Bài hát đã thích",
      route: { view: "library", tab: "liked" },
      icon: <Heart className="h-[17px] w-[17px]" />,
      active: route.view === "library" && route.tab === "liked",
      badge: likedCount || undefined,
    },
    {
      label: isEn ? "Playlists" : "Danh sách phát",
      route: { view: "library", tab: "playlists" },
      icon: <ListMusic className="h-[17px] w-[17px]" />,
      active: route.view === "library" && route.tab === "playlists",
    },
    {
      label: isEn ? "Albums" : "Album",
      route: { view: "library", tab: "albums" },
      icon: <Disc3 className="h-[17px] w-[17px]" />,
      active: route.view === "library" && route.tab === "albums",
    },
    {
      label: isEn ? "Artists" : "Nghệ sĩ",
      route: { view: "library", tab: "artists" },
      icon: <Users className="h-[17px] w-[17px]" />,
      active: route.view === "library" && route.tab === "artists",
    },
    {
      label: isEn ? "Offline Downloads" : "Tải ngoại tuyến",
      route: { view: "library", tab: "offline" },
      icon: <Download className="h-[17px] w-[17px]" />,
      active: route.view === "library" && route.tab === "offline",
      badge: offlineCount || undefined,
    },
    {
      label: isEn ? "History" : "Nghe gần đây",
      route: { view: "library", tab: "history" },
      icon: <Clock className="h-[17px] w-[17px]" />,
      active: route.view === "library" && route.tab === "history",
    },
  ];

  const renderNavBtn = (item: {
    label: string;
    route: Route;
    icon: React.ReactNode;
    active: boolean;
    badge?: number;
  }) => (
    <motion.button
      key={item.label}
      type="button"
      whileTap={{ scale: 0.96 }}
      onClick={() => onNavigate(item.route)}
      title={collapsed ? item.label : undefined}
      className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-colors duration-200 ${
        item.active ? "text-white" : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
      } ${collapsed ? "justify-center px-0" : ""}`}
    >
      {item.active && (
        <motion.span
          layoutId="sidebar-active-bg"
          transition={SPRINGS.snappy}
          className="absolute inset-0 -z-10 rounded-xl bg-white/[0.085] shadow-[inset_0_1px_0_rgba(255,255,255,0.11)]"
          aria-hidden="true"
        />
      )}
      {item.active && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={SPRINGS.snappy}
          className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--accent)] shadow-[0_0_12px_var(--accent)]"
          aria-hidden="true"
        />
      )}
      <span className={item.active ? "text-[var(--accent)]" : "text-zinc-400 group-hover:text-zinc-200"}>
        {item.icon}
      </span>
      {!collapsed && <span className="flex-1 truncate text-left">{item.label}</span>}
      {!collapsed && item.badge !== undefined && (
        <span className="font-mono-num rounded-full bg-white/[0.07] px-1.5 py-0.5 text-[10px] text-zinc-300">
          {item.badge}
        </span>
      )}
    </motion.button>
  );

  return (
    <aside
      className={`glass-chrome flex shrink-0 flex-col border-r transition-[width] duration-300 [transition-timing-function:var(--ease-spring)] ${
        collapsed ? "w-[68px]" : "w-[232px]"
      }`}
    >
      <div className="flex items-center justify-between px-3 pb-1 pt-3">
        {!collapsed && (
          <span className="px-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
            {isEn ? "Discover" : "Khám phá"}
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          title={collapsed ? (isEn ? "Expand sidebar" : "Mở rộng") : isEn ? "Collapse sidebar" : "Thu gọn"}
          className={`flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-white/8 hover:text-zinc-200 ${
            collapsed ? "mx-auto" : ""
          }`}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-4">
        {discoverItems.map(renderNavBtn)}

        <div className="my-2.5 border-t border-white/[0.06]" />
        {!collapsed && (
          <span className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
            {isEn ? "Library" : "Thư viện"}
          </span>
        )}
        {libraryItems.map(renderNavBtn)}

        {!collapsed && pinnedPlaylists.length > 0 && (
          <>
            <div className="my-2.5 border-t border-white/[0.06]" />
            <span className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
              {isEn ? "Pinned" : "Đã ghim"}
            </span>
            <div className="flex flex-col gap-0.5">
              {pinnedPlaylists.map((p) => {
                const target: Route =
                  p.kind === "album"
                    ? { view: "album", id: p.id }
                    : p.kind === "artist"
                    ? { view: "artist", id: p.id }
                    : { view: "playlist", id: p.id };
                const active =
                  (route.view === "playlist" || route.view === "album" || route.view === "artist") &&
                  route.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`group flex items-center gap-2 rounded-xl px-2 py-1.5 transition ${
                      active
                        ? "bg-white/[0.08] text-white"
                        : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate(target)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      {p.artworkUrl ? (
                        <img
                          src={p.artworkUrl}
                          alt=""
                          className="h-7 w-7 shrink-0 rounded-md object-cover ring-1 ring-white/10"
                        />
                      ) : (
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/[0.06] text-zinc-400">
                          <ListMusic className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium">{p.title}</div>
                        {p.subtitle && (
                          <div className="truncate text-[11px] text-zinc-500">{p.subtitle}</div>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUnpin(p)}
                      title={isEn ? "Unpin" : "Bỏ ghim"}
                      className="rounded p-1 text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
                    >
                      <PinOff className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </nav>
    </aside>
  );
};
