import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Speaker,
  Square,
  Copy,
  User,
  X,
} from "lucide-react";
import { api } from "../api";
import type { AudioDeviceItem, YtmAccountStatus } from "../types";

interface Props {
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onRefresh: () => void;
  onSearch: (query: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenEq: () => void;
  onOpenSettings: (tab?: string) => void;
  eqActive: boolean;
  account: YtmAccountStatus | null;
  avatarSrc: string;
  outputDevice: string | null | undefined;
  onSelectDevice: (id: string | null) => void;
  lang: string;
}

export const Titlebar: React.FC<Props> = ({
  canBack,
  canForward,
  onBack,
  onForward,
  onRefresh,
  onSearch,
  searchInputRef,
  onOpenEq,
  onOpenSettings,
  eqActive,
  account,
  avatarSrc,
  outputDevice,
  onSelectDevice,
  lang,
}) => {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [openSuggest, setOpenSuggest] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [maximized, setMaximized] = useState(false);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [devices, setDevices] = useState<AudioDeviceItem[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const devRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.windowIsMaximized().then(setMaximized).catch(() => {});
  }, []);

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
    }, 170);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpenSuggest(false);
      }
      if (devRef.current && !devRef.current.contains(e.target as Node)) {
        setDevicesOpen(false);
      }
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
            title={lang === "en" ? "Back" : "Quay lại"}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-zinc-300 transition hover:border-white/10 hover:bg-white/8 hover:text-white disabled:opacity-30 disabled:hover:border-transparent disabled:hover:bg-transparent"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canForward}
            onClick={onForward}
            title={lang === "en" ? "Forward" : "Tiến tới"}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-zinc-300 transition hover:border-white/10 hover:bg-white/8 hover:text-white disabled:opacity-30 disabled:hover:border-transparent disabled:hover:bg-transparent"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            title={lang === "en" ? "Refresh" : "Làm mới"}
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
              lang === "en"
                ? "Search songs, albums, artists..."
                : "Tìm bài hát, album, nghệ sĩ..."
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
            <kbd className="font-mono-num hidden rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-500 sm:inline-block">
              Ctrl K
            </kbd>
          )}
        </div>

        {openSuggest && suggestions.length > 0 && (
          <div className="glass-modal absolute left-0 right-0 top-10 z-50 overflow-hidden rounded-2xl p-1.5">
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
          </div>
        )}
      </div>

      {/* Right: Device / EQ / Settings / Account / Win11 Controls */}
      <div className="flex items-center gap-1">
        <div ref={devRef} className="relative">
          <button
            type="button"
            onClick={toggleDevices}
            title={lang === "en" ? "Output device" : "Thiết bị phát"}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/8 hover:text-white"
          >
            <Speaker className="h-4 w-4" />
          </button>
          {devicesOpen && (
            <div className="glass-modal absolute right-0 top-9 z-50 w-64 rounded-2xl p-2">
              <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                {lang === "en" ? "Audio Output" : "Thiết bị âm thanh"}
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
                <span>{lang === "en" ? "Windows Default" : "Mặc định Windows"}</span>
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
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenEq}
          title={lang === "en" ? "10-Band Equalizer (E)" : "Bộ chỉnh âm EQ 10 băng tần (E)"}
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
          title={lang === "en" ? "Settings" : "Cài đặt"}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/8 hover:text-white"
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onOpenSettings("account")}
          title={account?.account_name || (lang === "en" ? "YouTube Music Account" : "Tài khoản YouTube Music")}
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
              : lang === "en"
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
};
