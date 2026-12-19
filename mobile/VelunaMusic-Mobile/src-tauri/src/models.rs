use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AvatarMode {
    #[default]
    Veluna,
    Custom,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum RepeatMode {
    #[default]
    Off,
    All,
    One,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub artwork_url: String,
    pub duration_ms: u64,
    #[serde(default)]
    pub stream_url: Option<String>,
    #[serde(default)]
    pub accent_hex: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsPayload {
    pub track_id: String,
    pub synced: bool,
    pub lines: Vec<LyricLine>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueState {
    pub tracks: Vec<Track>,
    pub current_index: i64,
    pub playing: bool,
    pub position_ms: u64,
    pub anchor_ms: u64,
    pub playback_rate: f32,
    pub shuffle: bool,
    pub repeat: RepeatMode,
    pub liked_ids: Vec<String>,
}

impl Default for QueueState {
    fn default() -> Self {
        Self {
            tracks: Vec::new(),
            current_index: -1,
            playing: false,
            position_ms: 0,
            anchor_ms: 0,
            playback_rate: 1.0,
            shuffle: false,
            repeat: RepeatMode::Off,
            liked_ids: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub language: String,
    pub avatar_mode: AvatarMode,
    pub custom_avatar_data_url: Option<String>,
    pub auto_check_updates: bool,
    pub supabase_sync_enabled: bool,
    pub supabase_url: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            language: "vi-VN".to_string(),
            avatar_mode: AvatarMode::Veluna,
            custom_avatar_data_url: None,
            auto_check_updates: true,
            supabase_sync_enabled: false,
            supabase_url: String::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_notes: String,
    pub apk_download_url: Option<String>,
    pub apk_name: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeFeed {
    pub featured: Vec<Track>,
    pub recent: Vec<Track>,
}
