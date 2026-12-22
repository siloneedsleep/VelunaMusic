use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use veluna_core::ytmusic::models::{
    AlbumDetail, ArtistDetail, ExploreResponse, HomeResponse, LyricsResult, PlaylistDetail,
    SearchFilter, SearchResponse, YtmAccountStatus,
};
use veluna_desktop_core::audio::{Normalize, output_devices};
use veluna_desktop_core::destination::Destination;
use veluna_desktop_core::vault;

use crate::engine::{EngineState, EqPayload, FullStatePayload, storage_dir_bytes, ytm_track_to_item};
use crate::settings::{AppSettings, PinnedPlaylist, TrackItem, save_settings};

pub type SharedEngine = Arc<EngineState>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceItem {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub notes: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStats {
    pub downloads_bytes: u64,
    pub cache_bytes: u64,
    pub offline_count: usize,
    pub downloads_dir: String,
}

#[tauri::command]
pub fn get_full_state(engine: State<'_, SharedEngine>) -> FullStatePayload {
    engine.snapshot()
}

#[tauri::command]
pub fn window_minimize(app: AppHandle, engine: State<'_, SharedEngine>) {
    engine.halo.update_window_minimized(true);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}

#[tauri::command]
pub fn window_toggle_maximize(app: AppHandle) -> bool {
    if let Some(w) = app.get_webview_window("main") {
        let is_max = w.is_maximized().unwrap_or(false);
        if is_max {
            let _ = w.unmaximize();
            return false;
        } else {
            let _ = w.maximize();
            return true;
        }
    }
    false
}

#[tauri::command]
pub fn window_is_maximized(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_maximized().ok())
        .unwrap_or(false)
}

#[tauri::command]
pub fn window_close(app: AppHandle, engine: State<'_, SharedEngine>) {
    let minimize_to_tray = engine.settings.lock().unwrap().minimize_to_tray;
    if let Some(w) = app.get_webview_window("main") {
        if minimize_to_tray {
            engine.halo.update_window_minimized(true);
            let _ = w.destroy();
        } else {
            engine.shutdown();
            app.exit(0);
        }
    }
}

#[tauri::command]
pub fn quit_app(app: AppHandle, engine: State<'_, SharedEngine>) {
    engine.shutdown();
    app.exit(0);
}

#[tauri::command]
pub fn play_track(engine: State<'_, SharedEngine>, track: TrackItem) {
    engine.set_queue_and_play(vec![track], 0);
}

#[tauri::command]
pub fn play_tracks(engine: State<'_, SharedEngine>, tracks: Vec<TrackItem>, start_index: usize) {
    engine.set_queue_and_play(tracks, start_index);
}

#[tauri::command]
pub fn enqueue_track(engine: State<'_, SharedEngine>, track: TrackItem, play_next: bool) {
    engine.enqueue(track, play_next);
}

#[tauri::command]
pub fn toggle_play(engine: State<'_, SharedEngine>) {
    engine.toggle_play();
}

#[tauri::command]
pub fn next_track(engine: State<'_, SharedEngine>) {
    engine.next_track();
}

#[tauri::command]
pub fn prev_track(engine: State<'_, SharedEngine>) {
    engine.prev_track();
}

#[tauri::command]
pub fn seek_to(engine: State<'_, SharedEngine>, position_ms: u64) {
    engine.seek_to(position_ms);
}

#[tauri::command]
pub fn set_volume(engine: State<'_, SharedEngine>, volume: f32) {
    engine.set_volume(volume);
}

#[tauri::command]
pub fn toggle_mute(engine: State<'_, SharedEngine>) {
    engine.toggle_mute();
}

#[tauri::command]
pub fn toggle_shuffle(engine: State<'_, SharedEngine>) {
    engine.toggle_shuffle();
}

#[tauri::command]
pub fn cycle_repeat(engine: State<'_, SharedEngine>) {
    engine.cycle_repeat();
}

#[tauri::command]
pub fn toggle_like(engine: State<'_, SharedEngine>, track: Option<TrackItem>) {
    engine.toggle_like(track);
}

#[tauri::command]
pub fn play_queue_index(engine: State<'_, SharedEngine>, index: usize) {
    engine.play_index(index);
}

#[tauri::command]
pub fn remove_queue_index(engine: State<'_, SharedEngine>, index: usize) {
    engine.remove_queue_index(index);
}

#[tauri::command]
pub fn move_queue_item(engine: State<'_, SharedEngine>, from: usize, to: usize) {
    engine.move_queue_item(from, to);
}

#[tauri::command]
pub fn clear_queue(engine: State<'_, SharedEngine>) {
    engine.clear_queue();
}

#[tauri::command]
pub async fn start_radio(
    engine: State<'_, SharedEngine>,
    video_id: String,
    seed: Option<TrackItem>,
) -> Result<(), String> {
    let up = engine
        .ytm
        .get_up_next(Some(&video_id), None, true, None)
        .await
        .map_err(|e| e.to_string())?;
    let mut items: Vec<TrackItem> = up.tracks.into_iter().map(ytm_track_to_item).collect();
    if let Some(s) = seed {
        items.retain(|t| t.id != s.id);
        items.insert(0, s);
    }
    if !items.is_empty() {
        engine.set_queue_and_play(items, 0);
    }
    Ok(())
}

#[tauri::command]
pub async fn ytm_home(
    engine: State<'_, SharedEngine>,
    params: Option<String>,
    continuation: Option<String>,
) -> Result<HomeResponse, String> {
    engine
        .ytm
        .get_home_page(params.as_deref(), continuation.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_explore(engine: State<'_, SharedEngine>) -> Result<ExploreResponse, String> {
    engine.ytm.get_explore().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_mood_category(
    engine: State<'_, SharedEngine>,
    browse_id: String,
    params: Option<String>,
) -> Result<HomeResponse, String> {
    engine
        .ytm
        .get_mood_category(&browse_id, params.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_search(
    engine: State<'_, SharedEngine>,
    query: String,
    filter: Option<String>,
    continuation: Option<String>,
) -> Result<SearchResponse, String> {
    let f = SearchFilter::from_opt(filter.as_deref());
    engine
        .ytm
        .search_page(&query, f, continuation.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_search_suggestions(
    engine: State<'_, SharedEngine>,
    query: String,
) -> Result<Vec<String>, String> {
    engine
        .ytm
        .search_suggestions(&query)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_album(
    engine: State<'_, SharedEngine>,
    browse_id: String,
) -> Result<AlbumDetail, String> {
    engine
        .ytm
        .get_album(&browse_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_artist(
    engine: State<'_, SharedEngine>,
    browse_id: String,
) -> Result<ArtistDetail, String> {
    engine
        .ytm
        .get_artist(&browse_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_playlist(
    engine: State<'_, SharedEngine>,
    playlist_id: String,
    continuation: Option<String>,
) -> Result<PlaylistDetail, String> {
    engine
        .ytm
        .get_playlist(&playlist_id, continuation.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_lyrics(
    engine: State<'_, SharedEngine>,
    video_id: String,
    title: Option<String>,
    artist: Option<String>,
    duration_sec: Option<u64>,
) -> Result<LyricsResult, String> {
    engine
        .ytm
        .get_lyrics(&video_id, title.as_deref(), artist.as_deref(), duration_sec)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_account_status(
    engine: State<'_, SharedEngine>,
) -> Result<YtmAccountStatus, String> {
    Ok(engine.ytm.get_account_status().await)
}

#[tauri::command]
pub async fn ytm_set_cookies(
    engine: State<'_, SharedEngine>,
    raw_cookies: String,
) -> Result<YtmAccountStatus, String> {
    let ok = engine.ytm.set_cookies(&raw_cookies);
    if !ok {
        return Err("Cookie không hợp lệ (cần SAPISID / __Secure-3PAPISID)".to_string());
    }
    let _ = vault::set("ytm_full_cookies", &engine.data_dir, raw_cookies.as_bytes());
    let status = engine.ytm.get_account_status().await;
    engine.emit_toast("success", "Đã kết nối tài khoản YouTube Music");
    Ok(status)
}

#[tauri::command]
pub fn ytm_sign_out(engine: State<'_, SharedEngine>) {
    engine.ytm.clear_cookies();
    vault::delete("ytm_full_cookies", &engine.data_dir);
    engine.emit_toast("info", "Đã đăng xuất tài khoản YouTube Music");
}

#[tauri::command]
pub fn set_eq(
    engine: State<'_, SharedEngine>,
    enabled: bool,
    preset: String,
    gains: [f32; 10],
    preamp: f32,
    no_clip: bool,
) {
    let norm = {
        let mut s = engine.settings.lock().unwrap();
        s.eq_enabled = enabled;
        s.eq_preset = preset.clone();
        s.eq_gains = gains;
        s.eq_preamp = preamp.clamp(-12.0, 12.0);
        s.eq_no_clip = no_clip;
        save_settings(&engine.config_dir, &s);
        s.normalize.clone()
    };
    let mut adj = gains;
    if enabled && preamp.abs() > 0.01 {
        for g in &mut adj {
            *g = (*g + preamp).clamp(-12.0, 12.0);
        }
    }
    engine.audio.set_eq(enabled, &adj, no_clip);
    engine.emit_event(
        "eq-updated",
        EqPayload {
            enabled,
            preset,
            gains,
            preamp,
            no_clip,
            normalize: norm,
        },
    );
}

#[tauri::command]
pub fn set_normalize(engine: State<'_, SharedEngine>, mode: String) {
    let norm = Normalize::from_key(&mode);
    engine.audio.set_normalize(norm);
    let eq_payload = {
        let mut s = engine.settings.lock().unwrap();
        s.normalize = mode;
        save_settings(&engine.config_dir, &s);
        EqPayload {
            enabled: s.eq_enabled,
            preset: s.eq_preset.clone(),
            gains: s.eq_gains,
            preamp: s.eq_preamp,
            no_clip: s.eq_no_clip,
            normalize: s.normalize.clone(),
        }
    };
    engine.emit_event("eq-updated", eq_payload);
    engine.emit_full_state();
}

#[tauri::command]
pub fn list_audio_devices(engine: State<'_, SharedEngine>) -> Vec<AudioDeviceItem> {
    let picked = engine.settings.lock().unwrap().output_device.clone();
    output_devices(picked.as_deref())
        .into_iter()
        .map(|d| AudioDeviceItem {
            is_default: d.id.is_empty(),
            id: d.id,
            name: d.name,
        })
        .collect()
}

#[tauri::command]
pub fn set_audio_device(engine: State<'_, SharedEngine>, device_id: Option<String>) {
    {
        let mut s = engine.settings.lock().unwrap();
        s.output_device = device_id.clone();
        save_settings(&engine.config_dir, &s);
    }
    let dest = device_id
        .as_deref()
        .map(Destination::parse)
        .unwrap_or_default();
    engine.audio.send(veluna_desktop_core::audio::AudioCmd::SetDestination(dest));
    engine.emit_full_state();
}

#[tauri::command]
pub fn get_settings(engine: State<'_, SharedEngine>) -> AppSettings {
    engine.settings.lock().unwrap().clone()
}

#[tauri::command]
pub fn update_settings(engine: State<'_, SharedEngine>, settings: AppSettings) {
    engine.apply_settings_update(settings);
}

#[tauri::command]
pub fn toggle_pin_playlist(engine: State<'_, SharedEngine>, playlist: PinnedPlaylist) -> Vec<PinnedPlaylist> {
    let out = {
        let mut s = engine.settings.lock().unwrap();
        if let Some(pos) = s.pinned_playlists.iter().position(|p| p.id == playlist.id) {
            s.pinned_playlists.remove(pos);
        } else {
            s.pinned_playlists.push(playlist);
        }
        save_settings(&engine.config_dir, &s);
        s.pinned_playlists.clone()
    };
    engine.emit_full_state();
    out
}

#[tauri::command]
pub async fn download_track_offline(
    engine: State<'_, SharedEngine>,
    track: TrackItem,
) -> Result<String, String> {
    let stream = engine
        .ytm
        .resolve_stream(&track.id, false)
        .await
        .map_err(|e| e.to_string())?;
    let ext = if stream.codec.to_ascii_lowercase().contains("opus")
        || stream.mime_type.to_ascii_lowercase().contains("webm")
    {
        "webm"
    } else {
        "m4a"
    };
    let dest = engine.downloads_dir.join(format!("{}.{ext}", track.id));
    let client = reqwest::Client::new();
    let resp = client
        .get(&stream.url)
        .header(
            "User-Agent",
            veluna_core::ytmusic::client::InnerTubeClientKind::VisionOs.user_agent(),
        )
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    tokio::fs::write(&dest, &bytes)
        .await
        .map_err(|e| e.to_string())?;
    let meta_path = engine.downloads_dir.join(format!("{}.json", track.id));
    let mut saved_meta = track.clone();
    saved_meta.is_offline = true;
    if let Ok(json) = serde_json::to_string_pretty(&saved_meta) {
        let _ = tokio::fs::write(&meta_path, json).await;
    }
    engine.emit_toast("success", format!("Đã tải ngoại tuyến \"{}\"", track.title));
    engine.emit_full_state();
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn list_offline_tracks(engine: State<'_, SharedEngine>) -> Vec<TrackItem> {
    let mut out = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&engine.downloads_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("json") {
                if let Ok(raw) = std::fs::read_to_string(&p) {
                    if let Ok(mut item) = serde_json::from_str::<TrackItem>(&raw) {
                        item.is_offline = true;
                        out.push(item);
                    }
                }
            }
        }
    }
    out
}

#[tauri::command]
pub fn remove_offline_track(engine: State<'_, SharedEngine>, video_id: String) {
    for ext in ["webm", "opus", "m4a", "mp3", "json"] {
        let _ = std::fs::remove_file(engine.downloads_dir.join(format!("{video_id}.{ext}")));
    }
    engine.emit_full_state();
}

#[tauri::command]
pub fn get_storage_stats(engine: State<'_, SharedEngine>) -> StorageStats {
    let cache_dir = veluna_desktop_core::audio_cache::dir(&engine.data_dir);
    StorageStats {
        downloads_bytes: storage_dir_bytes(&engine.downloads_dir),
        cache_bytes: storage_dir_bytes(&cache_dir),
        offline_count: engine.offline_ids().len(),
        downloads_dir: engine.downloads_dir.to_string_lossy().into_owned(),
    }
}

#[tauri::command]
pub fn clear_audio_cache(engine: State<'_, SharedEngine>) -> StorageStats {
    let cache_dir = veluna_desktop_core::audio_cache::dir(&engine.data_dir);
    let _ = std::fs::remove_dir_all(&cache_dir);
    let _ = std::fs::create_dir_all(&cache_dir);
    engine.emit_toast("info", "Đã dọn dẹp bộ nhớ đệm âm thanh");
    get_storage_stats(engine)
}

#[tauri::command]
pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .user_agent("VelunaMusic/2.0.0")
        .build()
        .map_err(|e| e.to_string())?;
    let resp: serde_json::Value = client
        .get("https://api.github.com/repos/siloneedsleep/VelunaMusic/releases/latest")
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let tag = resp
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("v2.0.0")
        .to_string();
    let url = resp
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/siloneedsleep/VelunaMusic/releases/latest")
        .to_string();
    let notes = resp
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let has_update = veluna_core::newer_release(&current, &tag);
    Ok(UpdateCheckResult {
        current_version: current,
        latest_version: tag,
        has_update,
        release_url: url,
        notes,
    })
}
