import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import Lenis from "lenis";
import { api, subscribeEngineEvents } from "./api";
import { defaultPaletteForAccent, extractAmbientPalette, hexToRgbString, type RGB } from "./color";
import { effectiveMotion } from "./motion";
import { AmbientCanvas } from "./components/AmbientCanvas";
import { ContextMenu } from "./components/ContextMenu";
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
import { SpotlightSearch } from "./components/SpotlightSearch";
import { Titlebar } from "./components/Titlebar";
import { ToastStack, type ToastItem } from "./components/ToastStack";
import type {
  AppSettings,
  ContextMenuState,
  ContextMenuTarget,
  DownloadProgressPayload,
  FullStatePayload,
  Route,
  SpectrumPayload,
  ToastPayload,
  TrackItem,
  YtmAccountStatus,
  YtmLibrarySnapshot,
} from "./types";

const DEFAULT_SETTINGS: AppSettings = {
  glassPreset: "frost",
  accentColor: "#38bdf8",
  ambientEnabled: true,
  reduceMotion: false,
  motionLevel: "ultra",
  visualizerStyle: "aurora",
  vinylSpin: false,
  minimizeToTray: true,
  autostartEnabled: false,
  normalize: "normal",
  gapless: true,
  crossfadeSecs: 0,
  crossfadeStyle: "smooth",
  playbackSpeed: 1.0,
  keepPitch: true,
  pitchSemitones: 0,
  eqEnabled: false,
  eqPreset: "Flat",
  eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  eqPreamp: 0,
  eqNoClip: true,
  haloIpcEnabled: true,
  smtcEnabled: true,
  discordRpcEnabled: true,
  discordShowButtons: true,
  discordHideWhenPaused: false,
  discordAppId: "",
  listenbrainzToken: "",
  lastfmApiKey: "",
  lastfmApiSecret: "",
  lastfmSessionKey: "",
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
  discordStatus: "waiting",
  sleepTimerMode: null,
  sleepTimerEndsAtMs: null,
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
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("appearance");
  const [account, setAccount] = useState<YtmAccountStatus | null>(null);
  const [ytmLibrary, setYtmLibrary] = useState<YtmLibrarySnapshot | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressPayload | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [ambientColors, setAmbientColors] = useState<[RGB, RGB, RGB, RGB, RGB]>(
    () => defaultPaletteForAccent("#38bdf8").colors
  );

  const spectrumRef = useRef<SpectrumPayload>({ bands: [], bassEnergy: 0, level: 0 });
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);

  const route = history[histIdx] ?? { view: "home" };
  const motionLevel = effectiveMotion(state.settings.motionLevel, state.settings.reduceMotion);

  const pushToast = useCallback((t: ToastPayload) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3600);
  }, []);

  const refreshYtmLibrary = useCallback(() => {
    api
      .ytmLibrarySnapshot()
      .then(setYtmLibrary)
      .catch(() => {});
  }, []);

  // Hydrate backend state & subscribe to real-time events (including 60Hz FFT spectrum & auth-changed)
  useEffect(() => {
    api.getFullState().then(setState).catch(() => {});
    api
      .ytmAccountStatus()
      .then((acc) => {
        setAccount(acc);
        if (acc.signed_in) refreshYtmLibrary();
      })
      .catch(() => {});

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
      onSpectrum: (sp) => {
        spectrumRef.current = sp;
      },
      onAuthChanged: (acc) => {
        setAccount(acc);
        if (acc.signed_in) {
          refreshYtmLibrary();
          setRefreshKey((k) => k + 1);
        } else {
          setYtmLibrary(null);
        }
      },
      onDownloadProgress: (dp) => {
        setDownloadProgress(dp);
        if (dp.done) {
          window.setTimeout(() => setDownloadProgress(null), 1600);
        }
      },
    }).then((fn) => {
      cleanup = fn;
    });

    return () => cleanup?.();
  }, [pushToast, refreshYtmLibrary]);

  // Lenis silky inertia scroll on the main content pane
  useEffect(() => {
    const wrapper = mainScrollRef.current;
    if (!wrapper || motionLevel === "reduced") {
      lenisRef.current?.destroy();
      lenisRef.current = null;
      return;
    }
    const lenis = new Lenis({
      wrapper,
      content: wrapper.firstElementChild as HTMLElement | undefined,
      lerp: motionLevel === "ultra" ? 0.12 : 0.18,
      smoothWheel: true,
      wheelMultiplier: 1.0,
    });
    lenisRef.current = lenis;

    let raf = 0;
    const loop = (time: number) => {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [motionLevel, route.view]);

  // Apply Obsidian Glass preset, Accent, and Motion tokens on root
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.glass = state.settings.glassPreset || "frost";
    root.dataset.motion = motionLevel === "reduced" ? "off" : "on";
    const accent = state.settings.accentColor || "#38bdf8";
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-rgb", hexToRgbString(accent));
  }, [state.settings.glassPreset, state.settings.accentColor, motionLevel]);

  // Extract 5-color WebGL fluid palette from current cover art
  useEffect(() => {
    const accent = state.settings.accentColor || "#38bdf8";
    if (!state.currentTrack?.artworkUrl) {
      const def = defaultPaletteForAccent(accent);
      document.documentElement.style.setProperty("--ambient-a", def.a);
      document.documentElement.style.setProperty("--ambient-b", def.b);
      document.documentElement.style.setProperty("--ambient-c", def.c);
      setAmbientColors(def.colors);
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
      setAmbientColors(pal.colors);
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
        setSpotlightOpen((v) => !v);
        return;
      }

      if (e.key === "Escape") {
        if (contextMenu) setContextMenu(null);
        else if (spotlightOpen) setSpotlightOpen(false);
        else if (eqOpen) setEqOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (queueOpen) setQueueOpen(false);
        else if (nowPlayingOpen) setNowPlayingOpen(false);
        return;
      }

      if (inInput) return;

      if (e.key === "/") {
        e.preventDefault();
        setSpotlightOpen(true);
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
  }, [contextMenu, spotlightOpen, eqOpen, settingsOpen, queueOpen, nowPlayingOpen, state.positionMs]);

  const navigate = useCallback(
    (next: Route) => {
      setHistory((prev) => {
        const trimmed = prev.slice(0, histIdx + 1);
        return [...trimmed, next];
      });
      setHistIdx((i) => i + 1);
      if (lenisRef.current) lenisRef.current.scrollTo(0, { immediate: true });
      else mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    },
    [histIdx]
  );

  const likedIds = useMemo(() => {
    const set = new Set(state.settings.likedTracks.map((t) => t.id));
    if (ytmLibrary?.liked_songs) {
      for (const s of ytmLibrary.liked_songs) set.add(s.video_id);
    }
    return set;
  }, [state.settings.likedTracks, ytmLibrary]);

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

  const handleDownloadBatch = (tracks: TrackItem[]) => {
    if (!tracks.length) return;
    api.downloadTracksOffline(tracks).catch((err) => {
      pushToast({ kind: "error", message: String(err) });
    });
  };

  const openContextTarget = useCallback((e: React.MouseEvent, target: ContextMenuTarget) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, target });
  }, []);

  const handleCopyLink = (url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    pushToast({
      kind: "success",
      message: state.settings.language === "en" ? "Copied link to clipboard" : "Đã sao chép liên kết",
    });
  };

  return (
    <MotionConfig reducedMotion={motionLevel === "reduced" ? "always" : "never"}>
      <div className="glass-shell relative flex h-full w-full flex-col overflow-hidden rounded-[10px] border border-white/[0.08]">
        <AmbientCanvas
          enabled={state.settings.ambientEnabled}
          motionLevel={motionLevel}
          playing={state.playing}
          palette={ambientColors}
          spectrumRef={spectrumRef}
        />

        <Titlebar
          canBack={histIdx > 0}
          canForward={histIdx < history.length - 1}
          onBack={() => setHistIdx((i) => Math.max(0, i - 1))}
          onForward={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))}
          onRefresh={() => {
            setRefreshKey((k) => k + 1);
            if (account?.signed_in) refreshYtmLibrary();
          }}
          onSearch={(q) => navigate({ view: "search", query: q })}
          onOpenSpotlight={() => setSpotlightOpen(true)}
          searchInputRef={searchInputRef}
          onOpenEq={() => setEqOpen(true)}
          onOpenSettings={(t) => {
            setSettingsTab(t || "appearance");
            setSettingsOpen(true);
          }}
          onToggleMini={() => api.toggleMiniPlayer()}
          sleepTimerMode={state.sleepTimerMode}
          sleepTimerEndsAtMs={state.sleepTimerEndsAtMs}
          onSetSleepTimer={(m) => api.setSleepTimer(m)}
          discordStatus={state.discordStatus}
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
            likedCount={likedIds.size}
            offlineCount={state.offlineIds.length}
            lang={state.settings.language}
          />

          <main ref={mainScrollRef} className="min-w-0 flex-1 overflow-y-auto">
            <div>
              {route.view === "home" && (
                <HomeView
                  refreshKey={refreshKey}
                  currentTrackId={state.currentTrack?.id}
                  likedIds={likedIds}
                  offlineIds={offlineIds}
                  motionLevel={motionLevel}
                  onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
                  onToggleLike={(t) => api.toggleLike(t)}
                  onEnqueue={(t, next) => api.enqueueTrack(t, next)}
                  onNavigate={navigate}
                  onContextTarget={openContextTarget}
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
                  motionLevel={motionLevel}
                  onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
                  onToggleLike={(t) => api.toggleLike(t)}
                  onEnqueue={(t, next) => api.enqueueTrack(t, next)}
                  onStartRadio={(t) => api.startRadio(t.id, t)}
                  onDownloadOffline={handleDownloadOffline}
                  onNavigate={navigate}
                  onContextTarget={openContextTarget}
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
                  motionLevel={motionLevel}
                  onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
                  onToggleLike={(t) => api.toggleLike(t)}
                  onEnqueue={(t, next) => api.enqueueTrack(t, next)}
                  onStartRadio={(t) => api.startRadio(t.id, t)}
                  onDownloadOffline={handleDownloadOffline}
                  onNavigate={navigate}
                  onContextTarget={openContextTarget}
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
                  signedIn={Boolean(account?.signed_in)}
                  motionLevel={motionLevel}
                  onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
                  onToggleLike={(t) => api.toggleLike(t)}
                  onEnqueue={(t, next) => api.enqueueTrack(t, next)}
                  onStartRadio={(t) => api.startRadio(t.id, t)}
                  onDownloadOffline={handleDownloadOffline}
                  onDownloadBatch={handleDownloadBatch}
                  onTogglePin={(p) => api.togglePinPlaylist(p)}
                  onNavigate={navigate}
                  onContextTarget={openContextTarget}
                  lang={state.settings.language}
                />
              )}

              {route.view === "library" && (
                <LibraryView
                  tab={route.tab}
                  likedTracks={state.settings.likedTracks}
                  historyTracks={state.settings.historyTracks}
                  pinnedPlaylists={state.settings.pinnedPlaylists}
                  ytmLibrary={ytmLibrary}
                  signedIn={Boolean(account?.signed_in)}
                  onRefreshLibrary={refreshYtmLibrary}
                  currentTrackId={state.currentTrack?.id}
                  playing={state.playing}
                  likedIds={likedIds}
                  offlineIds={offlineIds}
                  motionLevel={motionLevel}
                  onPlayTracks={(tracks, idx) => api.playTracks(tracks, idx)}
                  onToggleLike={(t) => api.toggleLike(t)}
                  onEnqueue={(t, next) => api.enqueueTrack(t, next)}
                  onStartRadio={(t) => api.startRadio(t.id, t)}
                  onDownloadOffline={handleDownloadOffline}
                  onDownloadBatch={handleDownloadBatch}
                  onRemoveOffline={(vid) => api.removeOfflineTrack(vid)}
                  onNavigate={navigate}
                  onContextTarget={openContextTarget}
                  lang={state.settings.language}
                />
              )}
            </div>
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
          playbackSpeed={state.settings.playbackSpeed}
          accentColor={state.settings.accentColor}
          visualizerStyle={state.settings.visualizerStyle}
          motionLevel={motionLevel}
          spectrumRef={spectrumRef}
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
          onToggleMini={() => api.toggleMiniPlayer()}
          onOpenArtist={(id) => navigate({ view: "artist", id })}
          onContextTrack={(e, track) => openContextTarget(e, { kind: "track", track })}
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
          vinylSpin={state.settings.vinylSpin}
          visualizerStyle={state.settings.visualizerStyle}
          accentColor={state.settings.accentColor}
          motionLevel={motionLevel}
          spectrumRef={spectrumRef}
          onChangeOffset={(ms) =>
            handleSaveSettings({ ...state.settings, lyricsOffsetMs: ms })
          }
          onToggleVinyl={() =>
            handleSaveSettings({ ...state.settings, vinylSpin: !state.settings.vinylSpin })
          }
          onChangeVisualizer={(style) =>
            handleSaveSettings({ ...state.settings, visualizerStyle: style })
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
          onPlayIndex={(idx) => api.playQueueIndex(idx)}
          onRemoveIndex={(idx) => api.removeQueueIndex(idx)}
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
          crossfadeSecs={state.settings.crossfadeSecs}
          crossfadeStyle={state.settings.crossfadeStyle}
          playbackSpeed={state.settings.playbackSpeed}
          keepPitch={state.settings.keepPitch}
          pitchSemitones={state.settings.pitchSemitones}
          onApplyEq={(enabled, preset, gains, preamp, noClip) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, eqEnabled: enabled, eqPreset: preset, eqGains: gains, eqPreamp: preamp, eqNoClip: noClip },
            }));
            api.setEq(enabled, preset, gains, preamp, noClip).catch(() => {});
          }}
          onChangeNormalize={(mode) => {
            setState((prev) => ({ ...prev, settings: { ...prev.settings, normalize: mode } }));
            api.setNormalize(mode).catch(() => {});
          }}
          onChangeCrossfade={(secs, style) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, crossfadeSecs: secs, crossfadeStyle: style },
            }));
            api.setCrossfade(secs, style).catch(() => {});
          }}
          onChangeSpeed={(speed, keepPitch, pitchSemitones) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, playbackSpeed: speed, keepPitch, pitchSemitones },
            }));
            api.setPlaybackSpeed(speed, keepPitch, pitchSemitones).catch(() => {});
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
          onAccountChanged={(acc) => {
            setAccount(acc);
            if (acc.signed_in) refreshYtmLibrary();
            else setYtmLibrary(null);
          }}
          discordStatus={state.discordStatus}
        />

        <SpotlightSearch
          open={spotlightOpen}
          onClose={() => setSpotlightOpen(false)}
          onSearch={(q) => navigate({ view: "search", query: q })}
          onNavigate={navigate}
          onOpenNowPlaying={() => setNowPlayingOpen((v) => !v)}
          onToggleQueue={() => setQueueOpen((v) => !v)}
          onOpenEq={() => setEqOpen(true)}
          onOpenSettings={(t) => {
            setSettingsTab(t || "appearance");
            setSettingsOpen(true);
          }}
          onToggleMini={() => api.toggleMiniPlayer()}
          onSetSleep={(m) => api.setSleepTimer(m)}
          lang={state.settings.language}
        />

        <ContextMenu
          menu={contextMenu}
          onClose={() => setContextMenu(null)}
          likedIds={likedIds}
          offlineIds={offlineIds}
          userPlaylists={ytmLibrary?.playlists || []}
          signedIn={Boolean(account?.signed_in)}
          onPlayTrack={(t) => api.playTrack(t)}
          onEnqueue={(t, playNext) => api.enqueueTrack(t, playNext)}
          onStartRadio={(t) => api.startRadio(t.id, t)}
          onToggleLike={(t) => api.toggleLike(t)}
          onDownloadOffline={handleDownloadOffline}
          onAddToPlaylist={(pid, vid) => {
            api.ytmAddToPlaylist(pid, [vid]).catch((err) =>
              pushToast({ kind: "error", message: String(err) })
            );
          }}
          onCreatePlaylistWithTrack={(title, vid) => {
            api
              .ytmCreatePlaylist(title, "", "PRIVATE", [vid])
              .then(refreshYtmLibrary)
              .catch((err) => pushToast({ kind: "error", message: String(err) }));
          }}
          onNavigate={navigate}
          onCopyLink={handleCopyLink}
          lang={state.settings.language}
        />

        <ToastStack toasts={toasts} downloadProgress={downloadProgress} />
      </div>
    </MotionConfig>
  );
}
