import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Compass,
  Home,
  ListMusic,
  Mic2,
  Moon,
  PictureInPicture2,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import { SPRINGS } from "../motion";
import type { Route } from "../types";

interface QuickCmd {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSearch: (q: string) => void;
  onNavigate: (r: Route) => void;
  onOpenNowPlaying: () => void;
  onToggleQueue: () => void;
  onOpenEq: () => void;
  onOpenSettings: (tab?: string) => void;
  onToggleMini: () => void;
  onSetSleep: (mode: string) => void;
  lang: string;
}

export const SpotlightSearch: React.FC<Props> = ({
  open,
  onClose,
  onSearch,
  onNavigate,
  onOpenNowPlaying,
  onToggleQueue,
  onOpenEq,
  onOpenSettings,
  onToggleMini,
  onSetSleep,
  lang,
}) => {
  const isEn = lang === "en";
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const quickCommands: QuickCmd[] = [
    {
      id: "home",
      label: isEn ? "Go to Home" : "Đi tới Trang chủ",
      hint: "Navigation",
      icon: <Home className="h-4 w-4" />,
      run: () => onNavigate({ view: "home" }),
    },
    {
      id: "explore",
      label: isEn ? "Go to Explore & Charts" : "Đi tới Khám phá & BXH",
      hint: "Navigation",
      icon: <Compass className="h-4 w-4" />,
      run: () => onNavigate({ view: "explore" }),
    },
    {
      id: "lyrics",
      label: isEn ? "Toggle Fullscreen Lyrics Theater" : "Mở Lời bài hát toàn màn hình",
      hint: "L",
      icon: <Mic2 className="h-4 w-4" />,
      run: onOpenNowPlaying,
    },
    {
      id: "mini",
      label: isEn ? "Toggle Floating Mini-Player (PiP)" : "Bật / Tắt Trình phát thu nhỏ (PiP)",
      hint: "PiP",
      icon: <PictureInPicture2 className="h-4 w-4" />,
      run: onToggleMini,
    },
    {
      id: "eq",
      label: isEn ? "Open 10-Band Equalizer & DSP" : "Mở Bộ chỉnh âm EQ 10 băng tần",
      hint: "E",
      icon: <SlidersHorizontal className="h-4 w-4" />,
      run: onOpenEq,
    },
    {
      id: "queue",
      label: isEn ? "Toggle Queue Drawer" : "Mở Danh sách chờ",
      hint: "Q",
      icon: <ListMusic className="h-4 w-4" />,
      run: onToggleQueue,
    },
    {
      id: "sleep30",
      label: isEn ? "Sleep Timer: 30 minutes" : "Hẹn giờ ngủ: 30 phút",
      hint: "30m",
      icon: <Moon className="h-4 w-4" />,
      run: () => onSetSleep("30"),
    },
    {
      id: "settings",
      label: isEn ? "Open Settings" : "Mở Cài đặt",
      hint: "Prefs",
      icon: <Settings className="h-4 w-4" />,
      run: () => onOpenSettings("appearance"),
    },
  ];

  useEffect(() => {
    if (open) {
      setQuery("");
      setSuggestions([]);
      setSelected(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      setSelected(0);
      return;
    }
    const t = window.setTimeout(() => {
      api
        .ytmSearchSuggestions(trimmed)
        .then((res) => {
          setSuggestions(res.slice(0, 7));
          setSelected(0);
        })
        .catch(() => {});
    }, 140);
    return () => window.clearTimeout(t);
  }, [query]);

  const trimmed = query.trim();
  const filteredCmds = trimmed
    ? quickCommands.filter((c) => c.label.toLowerCase().includes(trimmed.toLowerCase()))
    : quickCommands;

  const totalCount = (trimmed ? 1 + suggestions.length : 0) + filteredCmds.length;

  const activateIndex = (idx: number) => {
    if (trimmed) {
      if (idx === 0) {
        onSearch(trimmed);
        onClose();
        return;
      }
      if (idx <= suggestions.length) {
        onSearch(suggestions[idx - 1]);
        onClose();
        return;
      }
      const cmd = filteredCmds[idx - 1 - suggestions.length];
      if (cmd) {
        cmd.run();
        onClose();
      }
    } else {
      const cmd = filteredCmds[idx];
      if (cmd) {
        cmd.run();
        onClose();
      }
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[70] flex items-start justify-center bg-black/55 px-4 pt-[11vh] backdrop-blur-md"
          onMouseDown={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={SPRINGS.snappy}
            onMouseDown={(e) => e.stopPropagation()}
            className="glass-modal w-full max-w-[580px] overflow-hidden rounded-3xl border border-white/14"
          >
            <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
              <Search className="h-4.5 w-4.5 shrink-0 text-[var(--accent)]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelected((i) => (totalCount > 0 ? (i + 1) % totalCount : 0));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelected((i) => (totalCount > 0 ? (i - 1 + totalCount) % totalCount : 0));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    activateIndex(selected);
                  } else if (e.key === "Escape") {
                    onClose();
                  }
                }}
                placeholder={
                  isEn
                    ? "Search YouTube Music or type a command..."
                    : "Tìm bài hát, nghệ sĩ hoặc lệnh nhanh..."
                }
                className="w-full bg-transparent text-[15px] text-white placeholder-zinc-500 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <kbd className="font-mono-num rounded-md border border-white/12 bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-zinc-400">
                ESC
              </kbd>
            </div>

            <div className="max-h-[380px] overflow-y-auto p-2">
              {trimmed && (
                <>
                  <button
                    type="button"
                    onClick={() => activateIndex(0)}
                    onMouseEnter={() => setSelected(0)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] transition ${
                      selected === 0
                        ? "bg-[rgba(var(--accent-rgb),0.20)] text-white"
                        : "text-zinc-200 hover:bg-white/[0.06]"
                    }`}
                  >
                    <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                    <span className="flex-1 truncate">
                      {isEn ? `Search "${trimmed}"` : `Tìm kiếm "${trimmed}"`}
                    </span>
                    <span className="font-mono-num text-[11px] text-zinc-400">Enter</span>
                  </button>

                  {suggestions.map((s, i) => {
                    const idx = i + 1;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => activateIndex(idx)}
                        onMouseEnter={() => setSelected(idx)}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] transition ${
                          selected === idx
                            ? "bg-[rgba(var(--accent-rgb),0.18)] text-white"
                            : "text-zinc-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <Search className="h-3.5 w-3.5 text-zinc-500" />
                        <span className="truncate">{s}</span>
                      </button>
                    );
                  })}
                </>
              )}

              {filteredCmds.length > 0 && (
                <div className={trimmed ? "mt-2 border-t border-white/[0.06] pt-2" : ""}>
                  <div className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                    {isEn ? "Quick Actions" : "Thao tác nhanh"}
                  </div>
                  {filteredCmds.map((c, i) => {
                    const idx = trimmed ? 1 + suggestions.length + i : i;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => activateIndex(idx)}
                        onMouseEnter={() => setSelected(idx)}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] transition ${
                          selected === idx
                            ? "bg-[rgba(var(--accent-rgb),0.18)] text-white"
                            : "text-zinc-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className={selected === idx ? "text-[var(--accent)]" : "text-zinc-400"}>
                          {c.icon}
                        </span>
                        <span className="flex-1 truncate">{c.label}</span>
                        <span className="font-mono-num rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-400">
                          {c.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
