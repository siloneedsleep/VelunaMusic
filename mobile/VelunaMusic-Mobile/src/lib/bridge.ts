import { invoke } from "@tauri-apps/api/core";
import type {
  AppConfig,
  AvatarMode,
  HaloBridgeStatus,
  HomeFeed,
  LyricsPayload,
  QueueState,
  Track,
  UpdateInfo
} from "../types/veluna";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    VelunaAndroid?: {
      playTrack?: (json: string) => void;
      togglePlayPause?: () => void;
      seekTo?: (positionMs: number) => void;
      skipNext?: () => void;
      skipPrevious?: () => void;
      setLyricLine?: (line: string, startMs: number, endMs: number, synced: boolean) => void;
      saveCustomAvatar?: (base64Png: string) => void;
      clearCustomAvatar?: () => void;
      installApk?: (filePath: string) => void;
      getHaloStatus?: () => string;
      openPhotoPicker?: () => void;
    };
    __velunaAvatarPicked?: (dataUrl: string) => void;
    __velunaTransportEvent?: (action: string, value: number) => void;
  }
}

const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);

const DEFAULT_CONFIG: AppConfig = {
  language: "vi-VN",
  avatarMode: "veluna",
  customAvatarDataUrl: null,
  autoCheckUpdates: true,
  supabaseSyncEnabled: false,
  supabaseUrl: ""
};

export async function loadConfig(): Promise<AppConfig> {
  if (!isTauriRuntime()) return DEFAULT_CONFIG;
  return invoke<AppConfig>("get_config");
}

export async function saveConfig(next: AppConfig): Promise<AppConfig> {
  if (!isTauriRuntime()) return next;
  return invoke<AppConfig>("save_config", { config: next });
}

export async function fetchHomeFeed(): Promise<HomeFeed> {
  if (!isTauriRuntime()) {
    return { featured: [], recent: [] };
  }
  return invoke<HomeFeed>("get_home_feed");
}

export async function searchTracks(query: string): Promise<Track[]> {
  if (!isTauriRuntime() || !query.trim()) return [];
  return invoke<Track[]>("search_tracks", { query });
}

export async function resolveTrackStream(trackId: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>("resolve_stream", { trackId });
}

export async function fetchSyncedLyrics(
  trackId: string,
  title: string,
  artist: string,
  durationMs: number
): Promise<LyricsPayload> {
  if (!isTauriRuntime()) {
    return { trackId, synced: false, lines: [] };
  }
  return invoke<LyricsPayload>("get_lyrics", { trackId, title, artist, durationMs });
}

export async function getQueueState(): Promise<QueueState | null> {
  if (!isTauriRuntime()) return null;
  return invoke<QueueState>("get_queue");
}

export async function setQueueState(state: QueueState): Promise<QueueState> {
  if (!isTauriRuntime()) return state;
  return invoke<QueueState>("update_queue", { queueState: state });
}

export async function setAvatarChoice(mode: AvatarMode, base64Png: string | null): Promise<AppConfig> {
  if (mode === "custom" && base64Png) {
    window.VelunaAndroid?.saveCustomAvatar?.(base64Png);
  } else {
    window.VelunaAndroid?.clearCustomAvatar?.();
  }
  if (!isTauriRuntime()) {
    return {
      ...DEFAULT_CONFIG,
      avatarMode: mode,
      customAvatarDataUrl: base64Png ? `data:image/png;base64,${base64Png}` : null
    };
  }
  return invoke<AppConfig>("set_avatar", { mode, base64Png });
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  if (!isTauriRuntime()) {
    return {
      currentVersion: "1.0.0",
      latestVersion: "1.0.0",
      hasUpdate: false,
      releaseNotes: "",
      apkDownloadUrl: null,
      apkName: null
    };
  }
  return invoke<UpdateInfo>("check_github_update");
}

export async function downloadUpdateApk(url: string, filename: string): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("Cần chạy trong ứng dụng di động để tải bản cập nhật.");
  }
  const path = await invoke<string>("download_update_apk", { url, filename });
  window.VelunaAndroid?.installApk?.(path);
  return path;
}

export function getHaloBridgeStatus(): HaloBridgeStatus {
  const raw = window.VelunaAndroid?.getHaloStatus?.();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<HaloBridgeStatus>;
      return {
        connected: Boolean(parsed.connected),
        serviceRunning: Boolean(parsed.serviceRunning),
        permissionGranted: Boolean(parsed.permissionGranted),
        platform: "android"
      };
    } catch {
      return {
        connected: false,
        serviceRunning: false,
        permissionGranted: false,
        platform: "android"
      };
    }
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const platform = /iPhone|iPad|iPod/i.test(ua)
    ? "ios"
    : /Android/i.test(ua)
      ? "android"
      : "desktop";
  return {
    connected: false,
    serviceRunning: false,
    permissionGranted: false,
    platform
  };
}

export function pushNativeTrack(track: Track, playing: boolean, positionMs: number): void {
  window.VelunaAndroid?.playTrack?.(
    JSON.stringify({
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      artworkUrl: track.artworkUrl,
      streamUrl: track.streamUrl ?? "",
      durationMs: track.durationMs,
      positionMs,
      playing,
      accentHex: track.accentHex ?? "#38BDF8"
    })
  );
}

export function pushNativeLyric(line: string, startMs: number, endMs: number, synced: boolean): void {
  window.VelunaAndroid?.setLyricLine?.(line, startMs, endMs, synced);
}

export function triggerNativePlayPause(): void {
  window.VelunaAndroid?.togglePlayPause?.();
}

export function triggerNativeSeek(positionMs: number): void {
  window.VelunaAndroid?.seekTo?.(Math.max(0, Math.round(positionMs)));
}

export function triggerNativeNext(): void {
  window.VelunaAndroid?.skipNext?.();
}

export function triggerNativePrevious(): void {
  window.VelunaAndroid?.skipPrevious?.();
}
