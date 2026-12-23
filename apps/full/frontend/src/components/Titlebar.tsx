import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpCircle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Minus,
  Moon,
  PictureInPicture2,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Speaker,
  Square,
  User,
  X,
} from "lucide-react";
import { api } from "../api";
import { SPRINGS } from "../motion";
import type { AudioDeviceItem, DiscordStatus, YtmAccountStatus } from "../types";

interface Props {
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onRefresh: () => void;
  onSearch: (query: string) => void;
  onOpenSpotlight: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenEq: () => void;
  onOpenSettings: (tab?: string) => void;
  onToggleMini: () => void;
  sleepTimerMode: string | null;
  sleepTimerEndsAtMs: number | null;
  onSetSleepTimer: (mode: string) => void;
  discordStatus: DiscordStatus;
  eqActive: boolean;
  account: YtmAccountStatus | null;
  avatarSrc: string;
  outputDevice: string | null | undefined;
  onSelectDevice: (id: string | null) => void;
  hasUpdate?: boolean;
  lang: string;
}

export const Titlebar: React.FC<Props> = React.memo(({
  canBack,
  canForward,
  onBack,
  onForward,
  onRefresh,
  onSearch,
  onOpenSpotlight,
  searchInputRef,
  onOpenEq,
  onOpenSettings,
  onToggleMini,
  sleepTimerMode,
  sleepTimerEndsAtMs,
  onSetSleepTimer,
  discordStatus,
  eqActive,
  account,
  avatarSrc,
  outputDevice,
  onSelectDevice,
  hasUpdate,
  lang,
}) => {
  const isEn = lang === "en";
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [openSuggest, setOpenSuggest] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [maximized, setMaximized] = useState(false);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [devices, setDevices] = useState<AudioDeviceItem[]>([]);
  const [remainingText, setRemainingText] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const devRef = useRef<HTMLDivElement>(null);
  const sleepRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncMax = () => {
      api.windowIsMaximized().then(setMaximized).catch(() => {});
    };
    syncMax();
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(syncMax, 140);
    };
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    if (!sleepTimerMode) {
      setRemainingText(null);
      return;
    }
    if (sleepTimerMode === "end_of_track") {
      setRemainingText(isEn ? "End" : "Hết bài");
      return;
    }
    const tick = () => {
      if (!sleepTimerEndsAtMs) return;
      const diff = Math.max(0, Math.floor((sleepTimerEndsAtMs - Date.now()) / 1000));
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      setRemainingText(`${m}:${String(s).padStart(2, "0")}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerMode, sleepTimerEndsAtMs, isEn]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      setActiveIdx(-1);
      return;
    }
    const timer = window.setTimeout(() => {
      api
        .ytmSearchSuggestions(trimmed)
        .then((res) => {
          setSuggestions(res.slice(0, 7));
          setActiveIdx(-1);
        })
        .catch(() => {});
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpenSuggest(false);
      if (devRef.current && !devRef.current.contains(e.target as Node)) setDevicesOpen(false);
      if (sleepRef.current && !sleepRef.current.contains(e.target as Node)) setSleepOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, []);

  const submitSearch = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setQuery(clean);
    setOpenSuggest(false);
    onSearch(clean);
  };

  const toggleDevices = async () => {
    const next = !devicesOpen;
    setDevicesOpen(next);
    if (next) {
      try {
        const list = await api.listAudioDevices();
        setDevices(list);
      } catch {
        setDevices([]);
      }
    }
  };

  return (
    <header
      data-tauri-drag-region
      className="glass-chrome relative z-40 flex h-12 shrink-0 items-center justify-between border-b px-3"
    >
      {/* Left: Brand & History Navigation */}
      <div className="flex items-center gap-2" data-tauri-drag-region>
        <div className="flex items-center gap-2 pr-1" data-tauri-drag-region>
          <img
            src={avatarSrc}
            alt="VelunaMusic"
            className="h-6 w-6 rounded-lg object-cover ring-1 ring-white/15"
            draggable={false}
          />
          <span
            data-tauri-drag-region
            className="text-[13px] font-semibold tracking-tight text-white/95"
          >
            VelunaMusic
          </span>
        </div>

        <div className="ml-1 flex items-center gap-1">
          <button
            type="button"
            disabled={!canBack}
            onClick={onBack}
            title={isEn ? "Back" : "Quay lại"}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-zinc-300 transition hover:border-white/10 hover:bg-white/8 hover:text-white disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canForward}
            onClick={onForward}
            title={isEn ? "Forward" : "Tiến tới"}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-zinc-300 transition hover:border-white/10 hover:bg-white/8 hover:text-white disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            title={isEn ? "Refresh" : "Làm mới"}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-zinc-400 transition hover:border-white/10 hover:bg-white/8 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Center: Glass Spotlight Search Pill */}
      <div ref={wrapRef} className="relative mx-4 flex w-full max-w-[440px] items-center">
        <div className="flex h-8 w-full items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 transition focus-within:border-[var(--accent)]/60 focus-within:bg-white/[0.08] focus-within:shadow-[0_0_0_3px_rgba(var(--accent-rgb),0.14)]">
          <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onFocus={() => setOpenSuggest(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpenSuggest(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(i - 1, -1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (activeIdx >= 0 && suggestions[activeIdx]) {
                  submitSearch(suggestions[activeIdx]);
                } else {
                  submitSearch(query);
                }
              } else if (e.key === "Escape") {
                setOpenSuggest(false);
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder={
              isEn ? "Search songs, albums, artists..." : "Tìm bài hát, album, nghệ sĩ..."
            }
            className="w-full bg-transparent text-[13px] text-white placeholder-zinc-500 outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSuggestions([]);
                searchInputRef.current?.focus();
              }}
              className="rounded-full p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSpotlight}
              title="Spotlight (Ctrl+K)"
              className="font-mono-num hidden rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400 transition hover:border-white/25 hover:text-white sm:inline-block"
            >
              Ctrl K
            </button>
          )}
        </div>

        <AnimatePresence>
          {openSuggest && suggestions.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={SPRINGS.snappy}
              className="glass-modal absolute left-0 right-0 top-10 z-50 overflow-hidden rounded-2xl p-1.5"
            >
              {suggestions.map((s, idx) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    submitSearch(s);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] transition ${
                    idx === activeIdx
                      ? "bg-[rgba(var(--accent-rgb),0.18)] text-white"
                      : "text-zinc-200 hover:bg-white/[0.07]"
                  }`}
                >
                  <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span className="truncate">{s}</span>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Right: Update / Sleep Timer / PiP / Device / EQ / Settings / Account / Win11 Caption */}
      <div className="flex items-center gap-1">
        {hasUpdate && (
          <button
            type="button"
            onClick={() => onOpenSettings("offline")}
            title={isEn ? "New update available" : "Có bản cập nhật mới"}
            className="flex h-7 items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[rgba(var(--accent-rgb),0.16)] px-2 text-[11px] font-medium text-[var(--accent)] transition hover:bg-[rgba(var(--accent-rgb),0.26)]"
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{isEn ? "Update" : "Cập nhật"}</span>
          </button>
        )}

        {/* Sleep Timer Popover */}
        <div ref={sleepRef} className="relative">
          <button
            type="button"
            onClick={() => setSleepOpen((v) => !v)}
            title={isEn ? "Sleep timer" : "Hẹn giờ ngủ"}
            className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition ${
              sleepTimerMode
                ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
                : "text-zinc-400 hover:bg-white/8 hover:text-white"
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            {remainingText && <span className="font-mono-num">{remainingText}</span>}
          </button>
          <AnimatePresence>
            {sleepOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={SPRINGS.snappy}
                className="glass-modal absolute right-0 top-9 z-50 w-48 rounded-2xl p-2"
              >
                <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                  {isEn ? "Sleep Timer" : "Hẹn giờ ngủ"}
                </div>
                {[
                  { key: "15", label: isEn ? "15 minutes" : "15 phút" },
                  { key: "30", label: isEn ? "30 minutes" : "30 phút" },
                  { key: "45", label: isEn ? "45 minutes" : "45 phút" },
                  { key: "60", label: isEn ? "60 minutes" : "60 phút" },
                  { key: "end_of_track", label: isEn ? "End of track" : "Hết bài hiện tại" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      onSetSleepTimer(opt.key);
                      setSleepOpen(false);
                    }}
                    className={`mt-0.5 flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[12.5px] transition ${
                      sleepTimerMode === opt.key || sleepTimerMode === `${opt.key}m`
                        ? "bg-[rgba(var(--accent-rgb),0.20)] text-white"
                        : "text-zinc-300 hover:bg-white/[0.07]"
                    }`}
                  >
                    <span>{opt.label}</span>
                  </button>
                ))}
                {sleepTimerMode && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetSleepTimer("off");
                      setSleepOpen(false);
                    }}
                    className="mt-1 flex w-full items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 px-2.5 py-1.5 text-[12px] font-medium text-red-300 hover:bg-red-500/20"
                  >
                    {isEn ? "Cancel timer" : "Tắt hẹn giờ"}
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Floating Mini-Player PiP */}
        <button
          type="button"
          onClick={onToggleMini}
          title={isEn ? "Floating Mini-Player (PiP)" : "Trình phát thu nhỏ nổi (PiP)"}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/8 hover:text-white"
        >
          <PictureInPicture2 className="h-4 w-4" />
        </button>

        {/* Audio Output Device */}
        <div ref={devRef} className="relative">
          <button
            type="button"
            onClick={toggleDevices}
            title={isEn ? "Output device" : "Thiết bị phát"}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/8 hover:text-white"
          >
            <Speaker className="h-4 w-4" />
          </button>
          <AnimatePresence>
            {devicesOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={SPRINGS.snappy}
                className="glass-modal absolute right-0 top-9 z-50 w-64 rounded-2xl p-2"
              >
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {isEn ? "Audio Output" : "Thiết bị âm thanh"}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectDevice(null);
                    setDevicesOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12.5px] transition ${
                    !outputDevice
                      ? "bg-[rgba(var(--accent-rgb),0.18)] text-white"
                      : "text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <span>{isEn ? "Windows Default" : "Mặc định Windows"}</span>
                  {!outputDevice && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>
                {devices.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      onSelectDevice(d.id);
                      setDevicesOpen(false);
                    }}
                    className={`mt-0.5 flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12.5px] transition ${
                      outputDevice === d.id
                        ? "bg-[rgba(var(--accent-rgb),0.18)] text-white"
                        : "text-zinc-300 hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="truncate pr-2">{d.name}</span>
                    {outputDevice === d.id && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                    )}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={onOpenEq}
          title={isEn ? "10-Band Equalizer & DSP (E)" : "Bộ chỉnh âm EQ 10 băng tần & DSP (E)"}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
            eqActive
              ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)]"
              : "text-zinc-400 hover:bg-white/8 hover:text-white"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onOpenSettings("appearance")}
          title={
            discordStatus === "connected"
              ? isEn
                ? "Settings · Discord RPC Connected"
                : "Cài đặt · Discord RPC đang kết nối"
              : isEn
              ? "Settings"
              : "Cài đặt"
          }
          className="relative flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/8 hover:text-white"
        >
          <Settings className="h-4 w-4" />
          {discordStatus === "connected" && (
            <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onOpenSettings("account")}
          title={
            account?.account_name ||
            (isEn ? "YouTube Music Account" : "Tài khoản YouTube Music")
          }
          className="ml-0.5 flex h-7 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] pl-1 pr-2.5 text-[12px] text-zinc-200 transition hover:border-white/20 hover:bg-white/10"
        >
          {account?.avatar_url ? (
            <img
              src={account.avatar_url}
              alt=""
              className="h-5 w-5 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[rgba(var(--accent-rgb),0.2)] text-[var(--accent)]">
              <User className="h-3 w-3" />
            </span>
          )}
          <span className="hidden max-w-[92px] truncate lg:inline">
            {account?.signed_in
              ? account.account_name || "YouTube"
              : isEn
              ? "Sign in"
              : "Đăng nhập"}
          </span>
        </button>

        <div className="mx-1 h-4 w-px bg-white/10" />

        {/* Native-style Windows 11 Caption Controls */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => api.windowMinimize()}
            aria-label="Minimize"
            className="flex h-8 w-9 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={async () => {
              const next = await api.windowToggleMaximize().catch(() => !maximized);
              setMaximized(next);
            }}
            aria-label="Maximize"
            className="flex h-8 w-9 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            {maximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => api.windowClose()}
            aria-label="Close"
            className="flex h-8 w-9 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-red-500/85 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
});
