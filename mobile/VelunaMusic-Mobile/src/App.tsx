import { AnimatePresence } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { BottomNav } from "./components/BottomNav";
import { MiniPlayer } from "./components/MiniPlayer";
import { NowPlayingSheet } from "./components/NowPlayingSheet";
import {
  checkForUpdates,
  downloadUpdateApk,
  fetchHomeFeed,
  fetchSyncedLyrics,
  getHaloBridgeStatus,
  getQueueState,
  loadConfig,
  pushNativeLyric,
  pushNativeTrack,
  resolveTrackStream,
  saveConfig,
  searchTracks,
  setAvatarChoice,
  setQueueState,
  triggerNativeNext,
  triggerNativePlayPause,
  triggerNativePrevious,
  triggerNativeSeek
} from "./lib/bridge";
import { PopupProgressMotion } from "./lib/comet";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import type {
  AppConfig,
  HaloBridgeStatus,
  LyricLine,
  QueueState,
  TabId,
  Track,
  UpdateInfo
} from "./types/veluna";

const INITIAL_CONFIG: AppConfig = {
  language: "vi-VN",
  avatarMode: "veluna",
  customAvatarDataUrl: null,
  autoCheckUpdates: true,
  supabaseSyncEnabled: false,
  supabaseUrl: ""
};

const INITIAL_QUEUE: QueueState = {
  tracks: [],
  currentIndex: -1,
  playing: false,
  positionMs: 0,
  anchorMs: Date.now(),
  playbackRate: 1.0,
  shuffle: false,
  repeat: "off",
  likedIds: []
};

export function App() {
  const [tab, setTab] = useState<TabId>("home");
  const [config, setConfig] = useState<AppConfig>(INITIAL_CONFIG);
  const [featured, setFeatured] = useState<Track[]>([]);
  const [recent, setRecent] = useState<Track[]>([]);
  const [homeLoading, setHomeLoading] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueueState>(INITIAL_QUEUE);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [lyricsSynced, setLyricsSynced] = useState(false);
  const [displayPosMs, setDisplayPosMs] = useState(0);
  const [cometProgress, setCometProgress] = useState(0);
  const [haloStatus, setHaloStatus] = useState<HaloBridgeStatus>(() => getHaloBridgeStatus());
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);

  const cometMotionRef = useRef(new PopupProgressMotion());
  const lastLyricIdxRef = useRef(-1);

  const currentTrack =
    queue.currentIndex >= 0 && queue.currentIndex < queue.tracks.length
      ? queue.tracks[queue.currentIndex]
      : null;

  const avatarSrc =
    config.avatarMode === "custom" && config.customAvatarDataUrl
      ? config.customAvatarDataUrl
      : "/veluna-icon.png";

  const refreshHome = useCallback(async () => {
    setHomeLoading(true);
    setHomeError(null);
    try {
      const feed = await fetchHomeFeed();
      setFeatured(feed.featured);
      setRecent(feed.recent);
    } catch (err) {
      setHomeError(err instanceof Error ? err.message : "Không thể tải trang chủ.");
    } finally {
      setHomeLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const cfg = await loadConfig();
      setConfig(cfg);
      const savedQueue = await getQueueState();
      if (savedQueue) setQueue(savedQueue);
      await refreshHome();
      setHaloStatus(getHaloBridgeStatus());
    })();
  }, [refreshHome]);

  useEffect(() => {
    if (!currentTrack || !queue.playing) {
      setDisplayPosMs(queue.positionMs);
      const target =
        currentTrack && currentTrack.durationMs > 0
          ? queue.positionMs / currentTrack.durationMs
          : 0;
      cometMotionRef.current.reset(target);
      setCometProgress(target);
      return;
    }
    let rafId = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      const elapsedWall = Date.now() - queue.anchorMs;
      const livePos = Math.min(
        currentTrack.durationMs > 0 ? currentTrack.durationMs : Number.MAX_SAFE_INTEGER,
        Math.max(0, queue.positionMs + elapsedWall * queue.playbackRate)
      );
      setDisplayPosMs(livePos);
      const targetFrac =
        currentTrack.durationMs > 0 ? livePos / currentTrack.durationMs : 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      cometMotionRef.current.step(targetFrac, dt);
      setCometProgress(cometMotionRef.current.value);

      if (lyricsSynced && lyrics.length > 0) {
        const idx = lyrics.findIndex((l) => livePos >= l.startMs && livePos < l.endMs);
        if (idx !== -1 && idx !== lastLyricIdxRef.current) {
          lastLyricIdxRef.current = idx;
          const line = lyrics[idx];
          pushNativeLyric(line.text, line.startMs, line.endMs, true);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [currentTrack, queue.playing, queue.positionMs, queue.anchorMs, queue.playbackRate, lyrics, lyricsSynced]);

  const handlePlayTrack = useCallback(async (track: Track, list: Track[]) => {
    const idx = Math.max(0, list.findIndex((item) => item.id === track.id));
    let streamUrl = track.streamUrl ?? null;
    if (!streamUrl) {
      try {
        streamUrl = await resolveTrackStream(track.id);
      } catch {
        streamUrl = null;
      }
    }
    const enriched: Track = { ...track, streamUrl };
    const nextTracks = list.map((item, i) => (i === idx ? enriched : item));
    const nextQueue: QueueState = {
      ...queue,
      tracks: nextTracks,
      currentIndex: idx,
      playing: true,
      positionMs: 0,
      anchorMs: Date.now()
    };
    setQueue(nextQueue);
    setRecent((prev) => [enriched, ...prev.filter((t) => t.id !== enriched.id)].slice(0, 8));
    pushNativeTrack(enriched, true, 0);
    lastLyricIdxRef.current = -1;
    void setQueueState(nextQueue);
    try {
      const lyr = await fetchSyncedLyrics(enriched.id, enriched.title, enriched.artist, enriched.durationMs);
      setLyrics(lyr.lines);
      setLyricsSynced(lyr.synced);
      if (lyr.lines.length > 0) {
        pushNativeLyric(lyr.lines[0].text, lyr.lines[0].startMs, lyr.lines[0].endMs, lyr.synced);
      } else {
        pushNativeLyric("", 0, 0, false);
      }
    } catch {
      setLyrics([]);
      setLyricsSynced(false);
    }
  }, [queue]);

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) return;
    const nowPos = queue.playing
      ? Math.min(currentTrack.durationMs, queue.positionMs + (Date.now() - queue.anchorMs) * queue.playbackRate)
      : queue.positionMs;
    const nextPlaying = !queue.playing;
    const nextQueue: QueueState = {
      ...queue,
      playing: nextPlaying,
      positionMs: nowPos,
      anchorMs: Date.now()
    };
    setQueue(nextQueue);
    triggerNativePlayPause();
    pushNativeTrack(currentTrack, nextPlaying, Math.round(nowPos));
    void setQueueState(nextQueue);
  }, [currentTrack, queue]);

  const handleSkip = useCallback(async (direction: 1 | -1) => {
    if (queue.tracks.length === 0) return;
    if (direction === 1) triggerNativeNext(); else triggerNativePrevious();
    let nextIdx = queue.currentIndex + direction;
    if (queue.shuffle && queue.tracks.length > 1) {
      nextIdx = (queue.currentIndex + 1 + Math.floor(Math.random() * (queue.tracks.length - 1))) % queue.tracks.length;
    } else if (nextIdx < 0) {
      nextIdx = queue.tracks.length - 1;
    } else if (nextIdx >= queue.tracks.length) {
      nextIdx = 0;
    }
    const target = queue.tracks[nextIdx];
    await handlePlayTrack(target, queue.tracks);
  }, [queue, handlePlayTrack]);

  const handleSeek = useCallback((positionMs: number) => {
    if (!currentTrack) return;
    const clamped = Math.min(Math.max(0, positionMs), Math.max(0, currentTrack.durationMs));
    const nextQueue: QueueState = {
      ...queue,
      positionMs: clamped,
      anchorMs: Date.now()
    };
    setQueue(nextQueue);
    setDisplayPosMs(clamped);
    triggerNativeSeek(clamped);
    pushNativeTrack(currentTrack, nextQueue.playing, Math.round(clamped));
    void setQueueState(nextQueue);
  }, [currentTrack, queue]);

  useEffect(() => {
    window.__velunaTransportEvent = (action: string, value: number) => {
      if (action === "playPause") handleTogglePlay();
      else if (action === "next") void handleSkip(1);
      else if (action === "previous") void handleSkip(-1);
      else if (action === "seek") handleSeek(value);
    };
    return () => {
      window.__velunaTransportEvent = undefined;
    };
  }, [handleTogglePlay, handleSkip, handleSeek]);

  const handleSearch = async (query: string) => {
    setSearchLoading(true);
    setSearchError(null);
    try {
      const items = await searchTracks(query);
      setSearchResults(items);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Tìm kiếm thất bại.");
    } finally {
      setSearchLoading(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateMessage(null);
    try {
      const info = await checkForUpdates();
      setUpdateInfo(info);
      setUpdateMessage(
        info.hasUpdate
          ? `Có phiên bản mới v${info.latestVersion}.`
          : "Bạn đang dùng phiên bản mới nhất."
      );
    } catch (err) {
      setUpdateMessage(err instanceof Error ? err.message : "Không thể kiểm tra cập nhật.");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.apkDownloadUrl || !updateInfo.apkName) return;
    setInstallingUpdate(true);
    try {
      await downloadUpdateApk(updateInfo.apkDownloadUrl, updateInfo.apkName);
      setUpdateMessage("Đã tải xong APK và mở trình cài đặt Android.");
    } catch (err) {
      setUpdateMessage(err instanceof Error ? err.message : "Tải APK thất bại.");
    } finally {
      setInstallingUpdate(false);
    }
  };

  const handleToggleLike = () => {
    if (!currentTrack) return;
    const exists = queue.likedIds.includes(currentTrack.id);
    const likedIds = exists
      ? queue.likedIds.filter((id) => id !== currentTrack.id)
      : [...queue.likedIds, currentTrack.id];
    const nextQueue = { ...queue, likedIds };
    setQueue(nextQueue);
    void setQueueState(nextQueue);
  };

  const accent = currentTrack?.accentHex ?? "#38BDF8";

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#08090D]">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-72 ambient-breathe"
        style={{
          background: `radial-gradient(circle at 50% 0%, ${accent}40, transparent 70%)`
        }}
      />

      <main
        className="no-scrollbar relative z-10 flex-1 overflow-y-auto px-4"
        style={{
          paddingTop: "calc(var(--safe-top) + 14px)"
        }}
      >
        {tab === "home" && (
          <HomePage
            featured={featured}
            recent={recent}
            loading={homeLoading}
            error={homeError}
            avatarSrc={avatarSrc}
            onRefresh={() => void refreshHome()}
            onPlayTrack={(track, list) => void handlePlayTrack(track, list)}
          />
        )}
        {tab === "search" && (
          <SearchPage
            results={searchResults}
            loading={searchLoading}
            error={searchError}
            onSearch={(q) => void handleSearch(q)}
            onPlayTrack={(track, list) => void handlePlayTrack(track, list)}
          />
        )}
        {tab === "library" && (
          <LibraryPage
            queue={queue.tracks}
            likedIds={queue.likedIds}
            currentTrackId={currentTrack?.id ?? null}
            onPlayTrack={(track, list) => void handlePlayTrack(track, list)}
          />
        )}
        {tab === "settings" && (
          <SettingsPage
            config={config}
            haloStatus={haloStatus}
            updateInfo={updateInfo}
            checkingUpdate={checkingUpdate}
            installingUpdate={installingUpdate}
            updateMessage={updateMessage}
            onSelectVelunaAvatar={() => {
              void (async () => {
                const updated = await setAvatarChoice("veluna", null);
                setConfig(updated);
              })();
            }}
            onUploadAvatar={(base64Png) => {
              void (async () => {
                const updated = await setAvatarChoice("custom", base64Png);
                setConfig(updated);
              })();
            }}
            onToggleSupabaseSync={(enabled) => {
              void (async () => {
                const updated = await saveConfig({ ...config, supabaseSyncEnabled: enabled });
                setConfig(updated);
              })();
            }}
            onCheckUpdate={() => void handleCheckUpdate()}
            onInstallUpdate={() => void handleInstallUpdate()}
            onRefreshHaloStatus={() => setHaloStatus(getHaloBridgeStatus())}
          />
        )}
      </main>

      <AnimatePresence>
        {currentTrack && !nowPlayingOpen && (
          <MiniPlayer
            track={currentTrack}
            playing={queue.playing}
            progress={cometProgress}
            onOpen={() => setNowPlayingOpen(true)}
            onTogglePlay={handleTogglePlay}
            onNext={() => void handleSkip(1)}
          />
        )}
      </AnimatePresence>

      <BottomNav active={tab} onSelect={setTab} />

      <NowPlayingSheet
        open={nowPlayingOpen}
        track={currentTrack}
        playing={queue.playing}
        positionMs={displayPosMs}
        lyrics={lyrics}
        lyricsSynced={lyricsSynced}
        liked={Boolean(currentTrack && queue.likedIds.includes(currentTrack.id))}
        shuffle={queue.shuffle}
        repeat={queue.repeat}
        onClose={() => setNowPlayingOpen(false)}
        onTogglePlay={handleTogglePlay}
        onNext={() => void handleSkip(1)}
        onPrevious={() => void handleSkip(-1)}
        onSeek={handleSeek}
        onToggleLike={handleToggleLike}
        onToggleShuffle={() => setQueue((prev) => ({ ...prev, shuffle: !prev.shuffle }))}
        onCycleRepeat={() =>
          setQueue((prev) => ({
            ...prev,
            repeat: prev.repeat === "off" ? "all" : prev.repeat === "all" ? "one" : "off"
          }))
        }
      />
    </div>
  );
}
