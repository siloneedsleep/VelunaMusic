use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use veluna_desktop_core::playback::PlaybackTrack;

#[derive(Clone, Debug, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackItem {
    pub id: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub artwork_url: Option<String>,
    #[serde(default)]
    pub artist_id: Option<String>,
    #[serde(default)]
    pub album_id: Option<String>,
    #[serde(default)]
    pub is_offline: bool,
}

impl From<&TrackItem> for PlaybackTrack {
    fn from(t: &TrackItem) -> Self {
        Self {
            id: t.id.clone(),
            title: t.title.clone(),
            artist: t.artist.clone(),
            album: t.album.clone(),
            duration_ms: t.duration_ms,
            artwork_url: t.artwork_url.clone(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedPlaylist {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub artwork_url: Option<String>,
    #[serde(default = "default_playlist_kind")]
    pub kind: String,
}

fn default_playlist_kind() -> String {
    "playlist".to_string()
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub glass_preset: String,
    pub accent_color: String,
    pub ambient_enabled: bool,
    pub reduce_motion: bool,
    pub motion_level: String,
    pub visualizer_style: String,
    pub vinyl_spin: bool,
    pub minimize_to_tray: bool,
    pub autostart_enabled: bool,
    pub auto_update_enabled: bool,
    pub installed_release_tag: Option<String>,
    pub installed_asset_updated_at: Option<String>,
    pub known_commit_sha: Option<String>,
    pub normalize: String,
    pub gapless: bool,
    pub crossfade_secs: u32,
    pub crossfade_style: String,
    pub playback_speed: f32,
    pub keep_pitch: bool,
    pub pitch_semitones: i32,
    pub eq_enabled: bool,
    pub eq_preset: String,
    pub eq_gains: [f32; 10],
    pub eq_preamp: f32,
    pub eq_no_clip: bool,
    pub halo_ipc_enabled: bool,
    pub smtc_enabled: bool,
    pub discord_rpc_enabled: bool,
    pub discord_show_buttons: bool,
    pub discord_hide_when_paused: bool,
    pub discord_app_id: String,
    pub listenbrainz_token: String,
    pub lastfm_api_key: String,
    pub lastfm_api_secret: String,
    pub lastfm_session_key: String,
    pub autoplay: bool,
    pub language: String,
    pub avatar_mode: String,
    pub custom_avatar_data_url: Option<String>,
    pub output_device: Option<String>,
    pub volume: f32,
    pub muted: bool,
    pub lyrics_offset_ms: i64,
    pub pinned_playlists: Vec<PinnedPlaylist>,
    pub liked_tracks: Vec<TrackItem>,
    pub history_tracks: Vec<TrackItem>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            glass_preset: "frost".to_string(),
            accent_color: "#38bdf8".to_string(),
            ambient_enabled: true,
            reduce_motion: false,
            motion_level: "ultra".to_string(),
            visualizer_style: "aurora".to_string(),
            vinyl_spin: false,
            minimize_to_tray: true,
            autostart_enabled: false,
            auto_update_enabled: true,
            installed_release_tag: None,
            installed_asset_updated_at: None,
            known_commit_sha: None,
            normalize: "normal".to_string(),
            gapless: true,
            crossfade_secs: 0,
            crossfade_style: "smooth".to_string(),
            playback_speed: 1.0,
            keep_pitch: true,
            pitch_semitones: 0,
            eq_enabled: false,
            eq_preset: "Flat".to_string(),
            eq_gains: [0.0; 10],
            eq_preamp: 0.0,
            eq_no_clip: true,
            halo_ipc_enabled: true,
            smtc_enabled: true,
            discord_rpc_enabled: true,
            discord_show_buttons: true,
            discord_hide_when_paused: false,
            discord_app_id: String::new(),
            listenbrainz_token: String::new(),
            lastfm_api_key: String::new(),
            lastfm_api_secret: String::new(),
            lastfm_session_key: String::new(),
            autoplay: true,
            language: "vi".to_string(),
            avatar_mode: "veluna".to_string(),
            custom_avatar_data_url: None,
            output_device: None,
            volume: 0.85,
            muted: false,
            lyrics_offset_ms: 0,
            pinned_playlists: Vec::new(),
            liked_tracks: Vec::new(),
            history_tracks: Vec::new(),
        }
    }
}

pub fn settings_path(config_dir: &Path) -> PathBuf {
    config_dir.join("full-settings.json")
}

pub fn load_settings(config_dir: &Path) -> AppSettings {
    let path = settings_path(config_dir);
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<AppSettings>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_settings(config_dir: &Path, settings: &AppSettings) {
    let _ = std::fs::create_dir_all(config_dir);
    let path = settings_path(config_dir);
    let tmp = path.with_extension("json.tmp");
    if let Ok(json) = serde_json::to_string_pretty(settings) {
        if std::fs::write(&tmp, json).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}
