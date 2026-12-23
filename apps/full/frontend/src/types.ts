export type RepeatMode = "off" | "all" | "one";
export type GlassPreset = "clear" | "frost" | "dark" | "solid";
export type MotionLevel = "ultra" | "balanced" | "reduced";
export type VisualizerStyle = "aurora" | "bars" | "halo" | "minimal" | "off";
export type DiscordStatus = "disabled" | "waiting" | "connected";

export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  artworkUrl?: string | null;
  artistId?: string | null;
  albumId?: string | null;
  isOffline?: boolean;
}

export interface PinnedPlaylist {
  id: string;
  title: string;
  subtitle: string;
  artworkUrl?: string | null;
  kind: "playlist" | "album" | "artist" | string;
}

export interface StreamBadge {
  codec: string;
  itag?: number | null;
  bitrateKbps?: number | null;
  sampleRate?: number | null;
  lufsLabel?: string | null;
  offline: boolean;
}

export interface SpectrumPayload {
  bands: number[];
  bassEnergy: number;
  level: number;
}

export interface DownloadProgressPayload {
  total: number;
  completed: number;
  failed: number;
  currentTrackId: string;
  currentTitle: string;
  done: boolean;
}

export interface LyricWord {
  start_ms: number;
  end_ms: number;
  text: string;
  bg?: boolean;
}

export interface LyricLine {
  start_ms: number;
  end_ms: number;
  text: string;
  words: LyricWord[];
  romanization?: string | null;
  translation?: string | null;
  agent?: string | null;
  instrumental?: boolean;
}

export interface LyricsResult {
  video_id: string;
  source_provider: string;
  has_time_sync: boolean;
  has_word_sync: boolean;
  synced_lrc?: string | null;
  plain_lyrics: string;
  lines: LyricLine[];
  songwriters: string[];
  language?: string | null;
}

export interface AppSettings {
  glassPreset: GlassPreset;
  accentColor: string;
  ambientEnabled: boolean;
  reduceMotion: boolean;
  motionLevel: MotionLevel;
  visualizerStyle: VisualizerStyle;
  vinylSpin: boolean;
  minimizeToTray: boolean;
  autostartEnabled: boolean;
  autoUpdateEnabled: boolean;
  installedReleaseTag?: string | null;
  installedAssetUpdatedAt?: string | null;
  knownCommitSha?: string | null;
  normalize: "normal" | "quiet" | "off" | string;
  gapless: boolean;
  crossfadeSecs: number;
  crossfadeStyle: "smooth" | "linear" | "bass-swap" | string;
  playbackSpeed: number;
  keepPitch: boolean;
  pitchSemitones: number;
  eqEnabled: boolean;
  eqPreset: string;
  eqGains: number[];
  eqPreamp: number;
  eqNoClip: boolean;
  haloIpcEnabled: boolean;
  smtcEnabled: boolean;
  discordRpcEnabled: boolean;
  discordShowButtons: boolean;
  discordHideWhenPaused: boolean;
  discordAppId: string;
  listenbrainzToken: string;
  lastfmApiKey: string;
  lastfmApiSecret: string;
  lastfmSessionKey: string;
  autoplay: boolean;
  language: "vi" | "en" | string;
  avatarMode: "veluna" | "custom" | string;
  customAvatarDataUrl?: string | null;
  outputDevice?: string | null;
  volume: number;
  muted: boolean;
  lyricsOffsetMs: number;
  pinnedPlaylists: PinnedPlaylist[];
  likedTracks: TrackItem[];
  historyTracks: TrackItem[];
}

export interface FullStatePayload {
  queue: TrackItem[];
  currentIndex: number | null;
  currentTrack: TrackItem | null;
  playing: boolean;
  loading: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  liked: boolean;
  streamBadge: StreamBadge | null;
  lyrics: LyricsResult | null;
  settings: AppSettings;
  offlineIds: string[];
  haloConnected: boolean;
  discordStatus: DiscordStatus;
  sleepTimerMode: string | null;
  sleepTimerEndsAtMs: number | null;
}

export interface ProgressPayload {
  positionMs: number;
  durationMs: number;
  playing: boolean;
  loading: boolean;
}

export interface VolumePayload {
  volume: number;
  muted: boolean;
}

export interface UpdateProgressPayload {
  status: "checking" | "downloading" | "verifying" | "installing" | "ready" | "error" | string;
  percent: number;
  version: string;
  message: string;
}

export interface ToastPayload {
  kind: "info" | "success" | "warning" | "error" | string;
  message: string;
}

export interface ArtistRef {
  id?: string | null;
  name: string;
}

export interface AlbumRef {
  id?: string | null;
  name: string;
}

export interface YtmTrack {
  video_id: string;
  title: string;
  artists: ArtistRef[];
  artist_text: string;
  album?: AlbumRef | null;
  duration_sec?: number | null;
  duration_text?: string | null;
  thumbnails: string[];
  thumbnail?: string;
  artworkUrl?: string;
  is_explicit: boolean;
  recording_label?: string;
}

export interface YtmAlbumSummary {
  browse_id: string;
  playlist_id?: string | null;
  title: string;
  artists: ArtistRef[];
  year?: string | null;
  thumbnails: string[];
  thumbnail?: string;
  artworkUrl?: string;
  is_explicit: boolean;
}

export interface YtmArtistSummary {
  browse_id: string;
  name: string;
  subscribers?: string | null;
  thumbnails: string[];
  thumbnail?: string;
  artworkUrl?: string;
}

export interface YtmPlaylistSummary {
  browse_id: string;
  playlist_id?: string | null;
  title: string;
  author?: string | null;
  track_count_text?: string | null;
  thumbnails: string[];
  thumbnail?: string;
  artworkUrl?: string;
}

export interface HomeMoodChip {
  label: string;
  params: string;
  browse_id: string;
  selected: boolean;
}

export interface HomeItem {
  id: string;
  title: string;
  subtitle: string;
  artist: string;
  thumbnail: string;
  artworkUrl?: string;
  type: "song" | "playlist" | "album" | "video" | "artist";
  video_id?: string | null;
  browse_id?: string | null;
  playlist_id?: string | null;
  recording_label?: string | null;
}

export interface HomeShelf {
  title: string;
  items: HomeItem[];
}

export interface HomeResponse {
  chips: HomeMoodChip[];
  shelves: HomeShelf[];
  continuation?: string | null;
}

export interface ExploreResponse {
  moods: HomeMoodChip[];
  shelves: HomeShelf[];
  top_songs: YtmTrack[];
  new_albums: YtmAlbumSummary[];
  trending_playlists: YtmPlaylistSummary[];
}

export interface SearchResponse {
  query: string;
  top_result?: HomeItem | null;
  tracks: YtmTrack[];
  videos: YtmTrack[];
  albums: YtmAlbumSummary[];
  playlists: YtmPlaylistSummary[];
  artists: YtmArtistSummary[];
  continuation?: string | null;
}

export interface AlbumDetail {
  browse_id: string;
  playlist_id?: string | null;
  mix_playlist_id?: string | null;
  title: string;
  subtitle: string;
  artists: ArtistRef[];
  year?: string | null;
  description?: string | null;
  track_count: number;
  duration_text?: string | null;
  thumbnails: string[];
  tracks: YtmTrack[];
  continuation?: string | null;
}

export interface PlaylistDetail {
  browse_id: string;
  playlist_id: string;
  mix_playlist_id?: string | null;
  title: string;
  subtitle: string;
  author?: string | null;
  description?: string | null;
  track_count: number;
  duration_text?: string | null;
  thumbnails: string[];
  thumbnail: string;
  owned: boolean;
  tracks: YtmTrack[];
  continuation?: string | null;
}

export interface ArtistDetail {
  browse_id: string;
  name: string;
  description?: string | null;
  subscribers?: string | null;
  views?: string | null;
  thumbnails: string[];
  top_songs: YtmTrack[];
  albums: YtmAlbumSummary[];
  singles: YtmAlbumSummary[];
  videos: YtmTrack[];
  related_artists: YtmArtistSummary[];
}

export interface YtmAccountStatus {
  signed_in: boolean;
  account_name?: string | null;
  account_handle?: string | null;
  avatar_url?: string | null;
}

export interface YtmLibrarySnapshot {
  liked_songs: YtmTrack[];
  playlists: YtmPlaylistSummary[];
  albums: YtmAlbumSummary[];
  artists: YtmArtistSummary[];
  history: YtmTrack[];
}

export interface AudioDeviceItem {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface StorageStats {
  downloadsBytes: number;
  cacheBytes: number;
  offlineCount: number;
  downloadsDir: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl?: string | null;
  sha256Url?: string | null;
  assetName?: string | null;
  assetSize?: number;
  assetUpdatedAt?: string | null;
  notes: string;
  latestCommitSha?: string | null;
  latestCommitMsg?: string | null;
  hasNewerCommit?: boolean;
}

export type ContextMenuTarget =
  | { kind: "track"; track: TrackItem }
  | { kind: "album"; id: string; title: string; subtitle?: string; artworkUrl?: string | null }
  | { kind: "playlist"; id: string; title: string; subtitle?: string; artworkUrl?: string | null }
  | { kind: "artist"; id: string; title: string; subtitle?: string; artworkUrl?: string | null };

export interface ContextMenuState {
  x: number;
  y: number;
  target: ContextMenuTarget;
}

export type Route =
  | { view: "home" }
  | { view: "explore" }
  | { view: "search"; query: string }
  | { view: "album"; id: string }
  | { view: "playlist"; id: string }
  | { view: "artist"; id: string }
  | { view: "library"; tab: "liked" | "playlists" | "albums" | "artists" | "offline" | "history" };
