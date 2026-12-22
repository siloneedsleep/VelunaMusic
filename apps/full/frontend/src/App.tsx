import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, subscribeEngineEvents } from "./api";
import { defaultPaletteForAccent, extractAmbientPalette, hexToRgbString } from "./color";
import { AmbientCanvas } from "./components/AmbientCanvas";
import { DetailView } from "./components/DetailView";
import { EqModal } from "./components/EqModal";
import { ExploreView } from "./components/ExploreView";
import { HomeView } from "./components/HomeView";
import { LibraryView } from "./components/LibraryView";
import { NowPlayingOverlay } from "./components/NowPlayingOverlay";
import { PlayerDock } from "./components/PlayerDock";
import { QueueDrawer } from "./components/QueueDrawer";
import { SearchView } from "./components/SearchView";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { Titlebar } from "./components/Titlebar";
import type {
  AppSettings,
  FullStatePayload,
  Route,
  ToastPayload,
  TrackItem,
  YtmAccountStatus,
} from "./types";

const DEFAULT_SETTINGS: AppSettings = {
  glassPreset: "frost",
  accentColor: "#38bdf8",
  ambientEnabled: true,
  reduceMotion: false,
  minimizeToTray: true,
  normalize: "normal",
  eqEnabled: false,
  eqPreset: "Flat",
  eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  eqPreamp: 0,
  eqNoClip: true,
  haloIpcEnabled: true,
  smtcEnabled: true,
  discordRpcEnabled: true,
  autoplay: true,
  language: "vi",
  avatarMode: "veluna",
  customAvatarDataUrl: null,
  outputDevice: null,
  volume: 0.85,
  muted: false,
  lyricsOffsetMs: 0,
  pinnedPlaylists: [],
  likedTracks: [],
  historyTracks: [],
};

const DEFAULT_STATE: FullStatePayload = {
  queue: [],
  currentIndex: null,
  currentTrack: null,
  playing: false,
  loading: false,
  positionMs: 0,
  durationMs: 0,
  volume: 0.85,
  muted: false,
  shuffle: false,
  repeat: "off",
  liked: false,
  streamBadge: null,
  lyrics: null,
  settings: DEFAULT_SETTINGS,
  offlineIds: [],
  haloConnected: true,
};

export function App() {
  const [state, setState] = useState<FullStatePayload>(DEFAULT_STATE);
  const [history, setHistory] = useState<Route[]>([{ view: "home" }]);
  const [histIdx, setHistIdx] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("appearance");
  const [account, setAccount] = useState<YtmAccountStatus | null>(null);
  const [toasts, setToasts] = useState<Array<ToastPayload & { id: number }>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);

  const route = history[histIdx] ?? { view: "home" };

  const pushToast = useCallback((t: ToastPayload) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3600);
  }, []);

  // Hydrate full backend state immediately (instant recovery after tray restore!)
  useEffect(() => {
    api.getFullState().then(setState).catch(() => {});
    api.ytmAccountStatus().then(setAccount).catch(() => {});

    let cleanup: (() => void) | undefined;
    subscribeEngineEvents({
      onState: (s) => setState(s),
      onProgress: (p) =>
        setState((prev) => ({
          ...prev,
          positionMs: p.positionMs,
          durationMs: p.durationMs > 0 ? p.durationMs : prev.durationMs,
          playing: p.playing,
          loading: p.loading,
        })),
      onLyrics: (l) => setState((prev) => ({ ...prev, lyrics: l })),
      onToast: pushToast,
    }).then((fn) => {
      cleanup = fn;
    });

    return () => cleanup?.();
  }, [pushToast]);

  // Apply Obsidian Glass preset, Accent, and Reduce Motion tokens on root
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.glass = state.settings.glassPreset || "frost";
    root.dataset.motion = state.settings.reduceMotion ? "off" : "on";
    const accent = state.settings.accentColor || "#38bdf8";
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-rgb", hexToRgbString(accent));
  }, [state.settings.glassPreset, state.settings.accentColor, state.settings.reduceMotion]);

  // Dynamic Fluid Ambient Canvas cross-fading to current cover palette
  useEffect(() => {
    const accent = state.settings.accentColor || "#38bdf8";
    if (!state.currentTrack?.artworkUrl) {
      const def = defaultPaletteForAccent(accent);
      document.documentElement.style.setProperty("--ambient-a", def.a);
      document.documentElement.style.setProperty("--ambient-b", def.b);
      document.documentElement.style.setProperty("--ambient-c", def.c);
      return;
    }
    let alive = true;
    extractAmbientPalette(
      state.currentTrack.artworkUrl,
      state.currentTrack.id,
      accent
    ).then((pal) => {
      if (!alive) return;
      document.documentElement.style.setProperty("--ambient-a", pal.a);
      document.documentElement.style.setProperty("--ambient-b", pal.b);
      document.documentElement.style.setProperty("--ambient-c", pal.c);
    });
    return () => {
      alive = false;
    };
  }, [state.currentTrack?.id, state.currentTrack?.artworkUrl, state.settings.accentColor]);

  // Global Desktop Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "Escape") {
        if (eqOpen) setEqOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (queueOpen) setQueueOpen(false);
        else if (nowPlayingOpen) setNowPlayingOpen(false);
        return;
      }

      if (inInput) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.code === "Space") {
        e.preventDefault();
        api.togglePlay();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setNowPlayingOpen((v) => !v);
      } else if (e.key.toLowerCase() === "q") {
        e.preventDefault();
        setQueueOpen((v) => !v);
      } else if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        setEqOpen((v) => !v);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        api.toggleMute();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        api.seekTo(state.positionMs + 5000);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        api.seekTo(Math.max(0, state.positionMs - 5000));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [eqOpen, settingsOpen, queueOpen, nowPlayingOpen, state.positionMs]);

  const navigate = useCallback((next: Route) => {
    setHistory((prev) => {
      const trimmed = prev.slice(0, histIdx + 1);
      return [...trimmed, next];
    });
    setHistIdx((i) => i + 1);
    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [histIdx]);

  const likedIds = useMemo(
    () => new Set(state.settings.likedTracks.map((t) => t.id)),
    [state.settings.likedTracks]
  );
  const offlineIds = useMemo(() => new Set(state.offlineIds), [state.offlineIds]);
  const pinnedIds = useMemo(
    () => new Set(state.settings.pinnedPlaylists.map((p) => p.id)),
    [state.settings.pinnedPlaylists]
  );

  const avatarSrc =
    state.settings.avatarMode === "custom" && state.settings.customAvatarDataUrl
      ? state.settings.customAvatarDataUrl
      : "/icon.png";

  const handleSaveSettings = (next: AppSettings) => {
    setState((prev) => ({ ...prev, settings: next }));
    api.updateSettings(next).catch(() => {});
  };

  const handleDownloadOffline = (track: TrackItem) => {
    pushToast({
      kind: "info",
      message:
        state.settings.language === "en"
          ? `Downloading "${track.title}"...`
          : `Đang tải ngoại tuyến "${track.title}"...`,
    });
    api.downloadTrackOffline(track).catch((err) => {
      pushToast({ kind: "error", message: String(err) });
    });
  };

  return (
    <div className="glass-shell relative flex h-full w-full flex-col overflow-hidden rounded-[10px] border border-white/[0.08]">
      <AmbientCanvas
        enabled={state.settings.ambientEnabled}
        reduceMotion={state.settings.reduceMotion}
        playing={state.playing}
      />

      <Titlebar
        canBack={histIdx > 0}
        canForward={histIdx < history.length - 1}
        onBack={() => setHistIdx((i) => Math.max(0, i - 1))}
        onForward={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))}
        onRefresh={() => setRefreshKey((k) => k + 1)}
        onSearch={(q) => navigate({ view: "search", query: q })}
        searchInputRef={searchInputRef}
        onOpenEq={() => setEqOpen(true)}
        onOpenSettings={(t) => {
          setSettingsTab(t || "appearance");
          setSettingsOpen(true);
        }}
        eqActive={state.settings.eqEnabled}
        account={account}
        avatarSrc={avatarSrc}
        outputDevice={state.settings.outputDevice}
        onSelectDevice={(id) => api.setAudioDevice(id)}
        lang={state.settings.language}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          route={route}
          onNavigate={navigate}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          pinnedPlaylists={state.settings.pinnedPlaylists}
          onUnpin={(p) => api.togglePinPlaylist(p)}
          likedCount={state.settings.likedTracks.length}
          offlineCount={state.offlineIds.length}
          lang={state.settings.language}
        />

        <main ref={mainScrollRef} className="min-w-0 flex-1 overflow-y-auto">
          {route.view === "home" && (
            <HomeView
              refreshKey={refreshKey}
              currentTrackId={state.currentTrack?.id}
              likedIds={likedIds}
              offlineIds={offlineIds}
              onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
              onToggleLike={(t) => api.toggleLike(t)}
              onEnqueue={(t, next) => api.enqueueTrack(t, next)}
              onNavigate={navigate}
              lang={state.settings.language}
            />
          )}

          {route.view === "explore" && (
            <ExploreView
              refreshKey={refreshKey}
              currentTrackId={state.currentTrack?.id}
              playing={state.playing}
              likedIds={likedIds}
              offlineIds={offlineIds}
              onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
              onToggleLike={(t) => api.toggleLike(t)}
              onEnqueue={(t, next) => api.enqueueTrack(t, next)}
              onStartRadio={(t) => api.startRadio(t.id, t)}
              onDownloadOffline={handleDownloadOffline}
              onNavigate={navigate}
              lang={state.settings.language}
            />
          )}

          {route.view === "search" && (
            <SearchView
              query={route.query}
              currentTrackId={state.currentTrack?.id}
              playing={state.playing}
              likedIds={likedIds}
              offlineIds={offlineIds}
              onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
              onToggleLike={(t) => api.toggleLike(t)}
              onEnqueue={(t, next) => api.enqueueTrack(t, next)}
              onStartRadio={(t) => api.startRadio(t.id, t)}
              onDownloadOffline={handleDownloadOffline}
              onNavigate={navigate}
              lang={state.settings.language}
            />
          )}

          {(route.view === "album" || route.view === "playlist" || route.view === "artist") && (
            <DetailView
              kind={route.view}
              id={route.id}
              currentTrackId={state.currentTrack?.id}
              playing={state.playing}
              likedIds={likedIds}
              offlineIds={offlineIds}
              pinnedIds={pinnedIds}
              onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
              onToggleLike={(t) => api.toggleLike(t)}
              onEnqueue={(t, next) => api.enqueueTrack(t, next)}
              onStartRadio={(t) => api.startRadio(t.id, t)}
              onDownloadOffline={handleDownloadOffline}
              onTogglePin={(p) => api.togglePinPlaylist(p)}
              onNavigate={navigate}
              lang={state.settings.language}
            />
          )}

          {route.view === "library" && (
            <LibraryView
              tab={route.tab}
              likedTracks={state.settings.likedTracks}
              historyTracks={state.settings.historyTracks}
              pinnedPlaylists={state.settings.pinnedPlaylists}
              currentTrackId={state.currentTrack?.id}
              playing={state.playing}
              likedIds={likedIds}
              offlineIds={offlineIds}
              onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
              onToggleLike={(t) => api.toggleLike(t)}
              onEnqueue={(t, next) => api.enqueueTrack(t, next)}
              onStartRadio={(t) => api.startRadio(t.id, t)}
              onDownloadOffline={handleDownloadOffline}
              onRemoveOffline={(vid) => api.removeOfflineTrack(vid)}
              onNavigate={navigate}
              lang={state.settings.language}
            />
          )}
        </main>
      </div>

      <PlayerDock
        track={state.currentTrack}
        playing={state.playing}
        loading={state.loading}
        positionMs={state.positionMs}
        durationMs={state.durationMs}
        volume={state.volume}
        muted={state.muted}
        shuffle={state.shuffle}
        repeat={state.repeat}
        liked={state.liked}
        streamBadge={state.streamBadge}
        lyricsOpen={nowPlayingOpen}
        queueOpen={queueOpen}
        eqActive={state.settings.eqEnabled}
        onTogglePlay={() => api.togglePlay()}
        onPrev={() => api.prevTrack()}
        onNext={() => api.nextTrack()}
        onSeek={(ms) => api.seekTo(ms)}
        onVolume={(v) => api.setVolume(v)}
        onToggleMute={() => api.toggleMute()}
        onToggleShuffle={() => api.toggleShuffle()}
        onCycleRepeat={() => api.cycleRepeat()}
        onToggleLike={() => api.toggleLike(null)}
        onOpenNowPlaying={() => setNowPlayingOpen((v) => !v)}
        onToggleQueue={() => setQueueOpen((v) => !v)}
        onOpenEq={() => setEqOpen(true)}
        onOpenArtist={(id) => navigate({ view: "artist", id })}
        lang={state.settings.language}
      />

      <NowPlayingOverlay
        open={nowPlayingOpen}
        onClose={() => setNowPlayingOpen(false)}
        track={state.currentTrack}
        playing={state.playing}
        loading={state.loading}
        positionMs={state.positionMs}
        durationMs={state.durationMs}
        shuffle={state.shuffle}
        repeat={state.repeat}
        liked={state.liked}
        streamBadge={state.streamBadge}
        lyrics={state.lyrics}
        offsetMs={state.settings.lyricsOffsetMs}
        onChangeOffset={(ms) =>
          handleSaveSettings({ ...state.settings, lyricsOffsetMs: ms })
        }
        onTogglePlay={() => api.togglePlay()}
        onPrev={() => api.prevTrack()}
        onNext={() => api.nextTrack()}
        onSeek={(ms) => api.seekTo(ms)}
        onToggleShuffle={() => api.toggleShuffle()}
        onCycleRepeat={() => api.cycleRepeat()}
        onToggleLike={() => api.toggleLike(null)}
        onToggleQueue={() => setQueueOpen((v) => !v)}
        lang={state.settings.language}
      />

      <QueueDrawer
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        queue={state.queue}
        currentIndex={state.currentIndex}
        autoplay={state.settings.autoplay}
        shuffle={state.shuffle}
        onPlayIndex={(i) => api.playQueueIndex(i)}
        onRemoveIndex={(i) => api.removeQueueIndex(i)}
        onMoveItem={(from, to) => api.moveQueueItem(from, to)}
        onClearQueue={() => api.clearQueue()}
        onToggleShuffle={() => api.toggleShuffle()}
        onToggleAutoplay={() =>
          handleSaveSettings({ ...state.settings, autoplay: !state.settings.autoplay })
        }
        lang={state.settings.language}
      />

      <EqModal
        open={eqOpen}
        onClose={() => setEqOpen(false)}
        enabled={state.settings.eqEnabled}
        preset={state.settings.eqPreset}
        gains={state.settings.eqGains}
        preamp={state.settings.eqPreamp}
        noClip={state.settings.eqNoClip}
        normalize={state.settings.normalize}
        onApplyEq={(enabled, preset, gains, preamp, noClip) => {
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              eqEnabled: enabled,
              eqPreset: preset,
              eqGains: gains,
              eqPreamp: preamp,
              eqNoClip: noClip,
            },
          }));
          api.setEq(enabled, preset, gains, preamp, noClip).catch(() => {});
        }}
        onChangeNormalize={(mode) => {
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, normalize: mode },
          }));
          api.setNormalize(mode).catch(() => {});
        }}
        lang={state.settings.language}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        settings={state.settings}
        onSaveSettings={handleSaveSettings}
        account={account}
        onAccountChanged={setAccount}
      />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-24 right-5 z-[60] flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`glass-modal pointer-events-auto rounded-2xl px-4 py-2.5 text-[12.5px] font-medium shadow-2xl ${
                t.kind === "error"
                  ? "border-red-400/35 text-red-200"
                  : t.kind === "success"
                  ? "border-emerald-400/35 text-emerald-200"
                  : "text-zinc-100"
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export default App;
