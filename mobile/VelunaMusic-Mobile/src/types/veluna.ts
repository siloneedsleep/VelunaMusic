export type TabId = "home" | "search" | "library" | "settings";

export type AvatarMode = "veluna" | "custom";

export type RepeatMode = "off" | "all" | "one";

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  durationMs: number;
  streamUrl?: string | null;
  accentHex?: string;
}

export interface LyricLine {
  startMs: number;
  endMs: number;
  text: string;
}

export interface LyricsPayload {
  trackId: string;
  synced: boolean;
  lines: LyricLine[];
}

export interface QueueState {
  tracks: Track[];
  currentIndex: number;
  playing: boolean;
  positionMs: number;
  anchorMs: number;
  playbackRate: number;
  shuffle: boolean;
  repeat: RepeatMode;
  likedIds: string[];
}

export interface AppConfig {
  language: string;
  avatarMode: AvatarMode;
  customAvatarDataUrl: string | null;
  autoCheckUpdates: boolean;
  supabaseSyncEnabled: boolean;
  supabaseUrl: string;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseNotes: string;
  apkDownloadUrl: string | null;
  apkName: string | null;
}

export interface HaloBridgeStatus {
  connected: boolean;
  serviceRunning: boolean;
  permissionGranted: boolean;
  platform: "android" | "ios" | "desktop";
}

export interface HomeFeed {
  featured: Track[];
  recent: Track[];
}
