import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AlbumDetail,
  AppSettings,
  ArtistDetail,
  AudioDeviceItem,
  DiscordStatus,
  DownloadProgressPayload,
  ExploreResponse,
  FullStatePayload,
  HomeItem,
  HomeResponse,
  LyricsResult,
  PinnedPlaylist,
  PlaylistDetail,
  ProgressPayload,
  SearchResponse,
  SpectrumPayload,
  StorageStats,
  ToastPayload,
  TrackItem,
  UpdateCheckResult,
  UpdateProgressPayload,
  VolumePayload,
  YtmAccountStatus,
  YtmLibrarySnapshot,
  YtmTrack,
} from "./types";

export function isTauriEnv(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function ytmTrackToItem(t: YtmTrack, offlineSet?: Set<string>): TrackItem {
  const artworkUrl = t.artworkUrl || t.thumbnail || t.thumbnails?.[t.thumbnails.length - 1] || null;
  return {
    id: t.video_id,
    title: t.title,
    artist: t.artist_text || t.artists?.map((a) => a.name).join(", ") || "Unknown Artist",
    album: t.album?.name || "",
    durationMs: (t.duration_sec || 0) * 1000,
    artworkUrl,
    artistId: t.artists?.[0]?.id || null,
    albumId: t.album?.id || null,
    isOffline: offlineSet?.has(t.video_id) || false,
  };
}

export function homeItemToTrack(item: HomeItem, offlineSet?: Set<string>): TrackItem | null {
  const vid = item.video_id || (item.type === "song" || item.type === "video" ? item.id : null);
  if (!vid) return null;
  return {
    id: vid,
    title: item.title,
    artist: item.artist || item.subtitle || "YouTube Music",
    album: "",
    durationMs: 0,
    artworkUrl: item.artworkUrl || item.thumbnail || null,
    isOffline: offlineSet?.has(vid) || false,
  };
}

export function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function getGreeting(lang: string): string {
  const h = new Date().getHours();
  if (lang === "en") {
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  }
  if (h < 12) return "Chào buổi sáng";
  if (h < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

export const api = {
  getFullState: () => invoke<FullStatePayload>("get_full_state"),
  windowMinimize: () => invoke<void>("window_minimize"),
  windowToggleMaximize: () => invoke<boolean>("window_toggle_maximize"),
  windowIsMaximized: () => invoke<boolean>("window_is_maximized"),
  windowClose: () => invoke<void>("window_close"),
  quitApp: () => invoke<void>("quit_app"),
  toggleMiniPlayer: () => invoke<boolean>("toggle_mini_player"),
  closeMiniPlayer: () => invoke<void>("close_mini_player"),
  expandFromMini: () => invoke<void>("expand_from_mini"),

  playTrack: (track: TrackItem) => invoke<void>("play_track", { track }),
  playTracks: (tracks: TrackItem[], startIndex: number) =>
    invoke<void>("play_tracks", { tracks, startIndex }),
  enqueueTrack: (track: TrackItem, playNext: boolean) =>
    invoke<void>("enqueue_track", { track, playNext }),
  togglePlay: () => invoke<void>("toggle_play"),
  nextTrack: () => invoke<void>("next_track"),
  prevTrack: () => invoke<void>("prev_track"),
  seekTo: (positionMs: number) =>
    invoke<void>("seek_to", { positionMs: Math.max(0, Math.round(positionMs)) }),
  setVolume: (volume: number) => invoke<void>("set_volume", { volume }),
  toggleMute: () => invoke<void>("toggle_mute"),
  toggleShuffle: () => invoke<void>("toggle_shuffle"),
  cycleRepeat: () => invoke<void>("cycle_repeat"),
  toggleLike: (track?: TrackItem | null) => invoke<void>("toggle_like", { track: track ?? null }),
  playQueueIndex: (index: number) => invoke<void>("play_queue_index", { index }),
  removeQueueIndex: (index: number) => invoke<void>("remove_queue_index", { index }),
  moveQueueItem: (from: number, to: number) => invoke<void>("move_queue_item", { from, to }),
  clearQueue: () => invoke<void>("clear_queue"),
  startRadio: (videoId: string, seed?: TrackItem | null) =>
    invoke<void>("start_radio", { videoId, seed: seed ?? null }),

  ytmHome: (params?: string | null, continuation?: string | null) =>
    invoke<HomeResponse>("ytm_home", { params: params ?? null, continuation: continuation ?? null }),
  ytmExplore: () => invoke<ExploreResponse>("ytm_explore"),
  ytmMoodCategory: (browseId: string, params?: string | null) =>
    invoke<HomeResponse>("ytm_mood_category", { browseId, params: params ?? null }),
  ytmSearch: (query: string, filter?: string | null, continuation?: string | null) =>
    invoke<SearchResponse>("ytm_search", { query, filter: filter ?? null, continuation: continuation ?? null }),
  ytmSearchSuggestions: (query: string) => invoke<string[]>("ytm_search_suggestions", { query }),
  ytmAlbum: (browseId: string) => invoke<AlbumDetail>("ytm_album", { browseId }),
  ytmArtist: (browseId: string) => invoke<ArtistDetail>("ytm_artist", { browseId }),
  ytmPlaylist: (playlistId: string, continuation?: string | null) =>
    invoke<PlaylistDetail>("ytm_playlist", { playlistId, continuation: continuation ?? null }),
  ytmLyrics: (videoId: string, title?: string, artist?: string, durationSec?: number) =>
    invoke<LyricsResult>("ytm_lyrics", {
      videoId,
      title: title ?? null,
      artist: artist ?? null,
      durationSec: durationSec ?? null,
    }),
  ytmAccountStatus: () => invoke<YtmAccountStatus>("ytm_account_status"),
  ytmLibrarySnapshot: () => invoke<YtmLibrarySnapshot>("ytm_library_snapshot"),
  ytmCreatePlaylist: (title: string, description?: string, privacy?: string, videoIds?: string[]) =>
    invoke<string>("ytm_create_playlist", {
      title,
      description: description ?? null,
      privacy: privacy ?? "PRIVATE",
      videoIds: videoIds ?? null,
    }),
  ytmAddToPlaylist: (playlistId: string, videoIds: string[]) =>
    invoke<void>("ytm_add_to_playlist", { playlistId, videoIds }),
  ytmSubscribeChannel: (channelId: string, subscribe: boolean) =>
    invoke<void>("ytm_subscribe_channel", { channelId, subscribe }),
  loginGoogleYtm: () => invoke<void>("login_google_ytm"),
  ytmSetCookies: (rawCookies: string) => invoke<YtmAccountStatus>("ytm_set_cookies", { rawCookies }),
  ytmSignOut: () => invoke<void>("ytm_sign_out"),

  setEq: (enabled: boolean, preset: string, gains: number[], preamp: number, noClip: boolean) =>
    invoke<void>("set_eq", { enabled, preset, gains, preamp, noClip }),
  setNormalize: (mode: string) => invoke<void>("set_normalize", { mode }),
  setCrossfade: (secs: number, style?: string) =>
    invoke<void>("set_crossfade", { secs, style: style ?? null }),
  setPlaybackSpeed: (speed: number, keepPitch: boolean, pitchSemitones: number) =>
    invoke<void>("set_playback_speed", { speed, keepPitch, pitchSemitones }),
  setSleepTimer: (mode: string) => invoke<void>("set_sleep_timer", { mode }),
  setAutostart: (enabled: boolean) => invoke<boolean>("set_autostart", { enabled }),
  getDiscordStatus: () => invoke<DiscordStatus>("get_discord_status"),
  listAudioDevices: () => invoke<AudioDeviceItem[]>("list_audio_devices"),
  setAudioDevice: (deviceId: string | null) => invoke<void>("set_audio_device", { deviceId }),

  getSettings: () => invoke<AppSettings>("get_settings"),
  updateSettings: (settings: AppSettings) => invoke<void>("update_settings", { settings }),
  togglePinPlaylist: (playlist: PinnedPlaylist) =>
    invoke<PinnedPlaylist[]>("toggle_pin_playlist", { playlist }),

  downloadTrackOffline: (track: TrackItem) => invoke<string>("download_track_offline", { track }),
  downloadTracksOffline: (tracks: TrackItem[]) =>
    invoke<number>("download_tracks_offline", { tracks }),
  listOfflineTracks: () => invoke<TrackItem[]>("list_offline_tracks"),
  removeOfflineTrack: (videoId: string) => invoke<void>("remove_offline_track", { videoId }),
  getStorageStats: () => invoke<StorageStats>("get_storage_stats"),
  clearAudioCache: () => invoke<StorageStats>("clear_audio_cache"),
  openExternalUrl: (url: string) => invoke<void>("open_external_url", { url }),
  checkForUpdates: () => invoke<UpdateCheckResult>("check_for_updates"),
  downloadAndApplyUpdate: () => invoke<void>("download_and_apply_update"),
};

export async function subscribeEngineEvents(handlers: {
  onState: (state: FullStatePayload) => void;
  onProgress: (p: ProgressPayload) => void;
  onLyrics: (l: LyricsResult) => void;
  onToast: (t: ToastPayload) => void;
  onVolumeChanged?: (v: VolumePayload) => void;
  onSpectrum?: (s: SpectrumPayload) => void;
  onAuthChanged?: (a: YtmAccountStatus) => void;
  onDownloadProgress?: (d: DownloadProgressPayload) => void;
  onUpdateAvailable?: (u: UpdateCheckResult) => void;
  onUpdateProgress?: (p: UpdateProgressPayload) => void;
}): Promise<() => void> {
  if (!isTauriEnv()) return () => {};
  const tasks: Promise<UnlistenFn>[] = [
    listen<FullStatePayload>("playback-state", (e) => handlers.onState(e.payload)),
    listen<ProgressPayload>("progress", (e) => handlers.onProgress(e.payload)),
    listen<LyricsResult>("lyrics-updated", (e) => handlers.onLyrics(e.payload)),
    listen<ToastPayload>("toast", (e) => handlers.onToast(e.payload)),
  ];
  if (handlers.onVolumeChanged) {
    const fn = handlers.onVolumeChanged;
    tasks.push(listen<VolumePayload>("volume-changed", (e) => fn(e.payload)));
  }
  if (handlers.onSpectrum) {
    const fn = handlers.onSpectrum;
    tasks.push(listen<SpectrumPayload>("audio-spectrum", (e) => fn(e.payload)));
  }
  if (handlers.onAuthChanged) {
    const fn = handlers.onAuthChanged;
    tasks.push(listen<YtmAccountStatus>("auth-changed", (e) => fn(e.payload)));
  }
  if (handlers.onDownloadProgress) {
    const fn = handlers.onDownloadProgress;
    tasks.push(listen<DownloadProgressPayload>("download-progress", (e) => fn(e.payload)));
  }
  if (handlers.onUpdateAvailable) {
    const fn = handlers.onUpdateAvailable;
    tasks.push(listen<UpdateCheckResult>("update-available", (e) => fn(e.payload)));
  }
  if (handlers.onUpdateProgress) {
    const fn = handlers.onUpdateProgress;
    tasks.push(listen<UpdateProgressPayload>("update-progress", (e) => fn(e.payload)));
  }
  const unlisteners = await Promise.all(tasks);
  return () => {
    for (const u of unlisteners) u();
  };
}
