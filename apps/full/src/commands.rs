use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use veluna_core::ytmusic::models::{
    AlbumDetail, ArtistDetail, ExploreResponse, HomeResponse, LyricsResult, PlaylistDetail,
    SearchFilter, SearchResponse, YtmAccountStatus, YtmLibrarySnapshot,
};
use veluna_desktop_core::audio::{CrossfadeStyle, Normalize, output_devices};
use veluna_desktop_core::autostart;
use veluna_desktop_core::destination::Destination;
use veluna_desktop_core::discord_rpc::DiscordStatus;
use veluna_desktop_core::vault;

use crate::engine::{
    AUTOSTART_REG_NAME, DownloadProgressPayload, EngineState, EqPayload, FullStatePayload,
    storage_dir_bytes, ytm_track_to_item,
};
use crate::settings::{AppSettings, PinnedPlaylist, TrackItem, save_settings};
use crate::updater::{self, UpdateCheckResult};

pub type SharedEngine = Arc<EngineState>;

const GOOGLE_LOGIN_URL: &str =
    "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceItem {
    pub id: String,
    pub name: String,
    pub is_default: bool,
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
            engine.audio.set_spectrum(false);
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
pub fn toggle_mini_player(app: AppHandle) -> bool {
    crate::toggle_mini_window(&app)
}

#[tauri::command]
pub fn close_mini_player(app: AppHandle) {
    if let Some(w) = app.get_webview_window("mini") {
        let _ = w.close();
    }
}

#[tauri::command]
pub fn expand_from_mini(app: AppHandle, engine: State<'_, SharedEngine>) {
    if let Some(w) = app.get_webview_window("mini") {
        let _ = w.close();
    }
    crate::show_or_recreate_main_window(&app);
    engine.halo.update_window_minimized(false);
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
pub async fn ytm_library_snapshot(
    engine: State<'_, SharedEngine>,
) -> Result<YtmLibrarySnapshot, String> {
    engine
        .ytm
        .get_library_snapshot()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ytm_create_playlist(
    engine: State<'_, SharedEngine>,
    title: String,
    description: Option<String>,
    privacy: Option<String>,
    video_ids: Option<Vec<String>>,
) -> Result<String, String> {
    let pid = engine
        .ytm
        .create_playlist(
            &title,
            description.as_deref().unwrap_or(""),
            privacy.as_deref().unwrap_or("PRIVATE"),
            video_ids.as_deref().unwrap_or(&[]),
        )
        .await
        .map_err(|e| e.to_string())?;
    engine.emit_toast("success", format!("Đã tạo danh sách phát \"{title}\""));
    Ok(pid)
}

#[tauri::command]
pub async fn ytm_add_to_playlist(
    engine: State<'_, SharedEngine>,
    playlist_id: String,
    video_ids: Vec<String>,
) -> Result<(), String> {
    engine
        .ytm
        .add_to_playlist(&playlist_id, &video_ids)
        .await
        .map_err(|e| e.to_string())?;
    engine.emit_toast("success", "Đã thêm bài hát vào danh sách phát");
    Ok(())
}

#[tauri::command]
pub async fn ytm_subscribe_channel(
    engine: State<'_, SharedEngine>,
    channel_id: String,
    subscribe: bool,
) -> Result<(), String> {
    engine
        .ytm
        .subscribe_channel(&channel_id, subscribe)
        .await
        .map_err(|e| e.to_string())?;
    engine.emit_toast(
        "success",
        if subscribe {
            "Đã đăng ký nghệ sĩ"
        } else {
            "Đã hủy đăng ký nghệ sĩ"
        },
    );
    Ok(())
}

/// 1-Click native embedded WebView2 Google / YouTube Music login.
/// Monitors navigation until `music.youtube.com` loads with valid SAPISID cookies,
/// extracts HTTP-only & secure cookies from both `music.youtube.com` and `youtube.com`,
/// stores them encrypted in local vault, closes the auth window, and emits `auth-changed`.
#[tauri::command]
pub async fn login_google_ytm(
    app: AppHandle,
    engine: State<'_, SharedEngine>,
) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("google-auth") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let url = tauri::Url::parse(GOOGLE_LOGIN_URL).map_err(|e| e.to_string())?;
    let auth_win = WebviewWindowBuilder::new(&app, "google-auth", WebviewUrl::External(url))
        .title("Đăng nhập Google — YouTube Music")
        .inner_size(520.0, 740.0)
        .min_inner_size(420.0, 560.0)
        .center()
        .resizable(true)
        .decorations(true)
        .visible(true)
        .user_agent(veluna_core::ytmusic::client::InnerTubeClientKind::WebRemix.user_agent())
        .build()
        .map_err(|e| format!("Không thể mở cửa sổ đăng nhập Google: {e}"))?;

    let _ = auth_win.set_focus();

    let app_poll = app.clone();
    let eng_poll = Arc::clone(&engine);
    tauri::async_runtime::spawn(async move {
        let music_url = tauri::Url::parse("https://music.youtube.com/").unwrap();
        let yt_url = tauri::Url::parse("https://www.youtube.com/").unwrap();
        let root_yt_url = tauri::Url::parse("https://youtube.com/").unwrap();

        for _ in 0..500 {
            tokio::time::sleep(Duration::from_millis(600)).await;
            let Some(win) = app_poll.get_webview_window("google-auth") else {
                break;
            };
            let current_host = win
                .url()
                .ok()
                .and_then(|u| u.host_str().map(str::to_ascii_lowercase))
                .unwrap_or_default();

            if current_host != "music.youtube.com" {
                continue;
            }

            let mut merged = BTreeMap::<String, String>::new();
            for target in [&root_yt_url, &yt_url, &music_url] {
                if let Ok(list) = win.cookies_for_url(target.clone()) {
                    for c in list {
                        let name = c.name().trim();
                        let val = c.value().trim();
                        if !name.is_empty() && !val.is_empty() {
                            merged.insert(name.to_string(), val.to_string());
                        }
                    }
                }
            }

            let has_auth = merged.contains_key("SAPISID")
                || merged.contains_key("__Secure-3PAPISID")
                || merged.contains_key("__Secure-1PAPISID");
            let has_sid = merged.contains_key("SID")
                || merged.contains_key("__Secure-3PSID")
                || merged.contains_key("LOGIN_INFO");

            if has_auth && has_sid {
                let raw_cookie = merged
                    .iter()
                    .map(|(k, v)| format!("{k}={v}"))
                    .collect::<Vec<_>>()
                    .join("; ");
                if eng_poll.ytm.set_cookies(&raw_cookie) {
                    let _ = vault::set("ytm_full_cookies", &eng_poll.data_dir, raw_cookie.as_bytes());
                    let _ = win.close();
                    let status = eng_poll.ytm.get_account_status().await;
                    let _ = app_poll.emit("auth-changed", status);
                    eng_poll.emit_toast("success", "Đã đăng nhập tài khoản Google / YouTube Music");
                    break;
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn ytm_set_cookies(
    app: AppHandle,
    engine: State<'_, SharedEngine>,
    raw_cookies: String,
) -> Result<YtmAccountStatus, String> {
    let ok = engine.ytm.set_cookies(&raw_cookies);
    if !ok {
        return Err("Cookie không hợp lệ (cần SAPISID / __Secure-3PAPISID)".to_string());
    }
    let _ = vault::set("ytm_full_cookies", &engine.data_dir, raw_cookies.as_bytes());
    let status = engine.ytm.get_account_status().await;
    let _ = app.emit("auth-changed", status.clone());
    engine.emit_toast("success", "Đã kết nối tài khoản YouTube Music");
    Ok(status)
}

#[tauri::command]
pub fn ytm_sign_out(app: AppHandle, engine: State<'_, SharedEngine>) {
    engine.ytm.clear_cookies();
    vault::delete("ytm_full_cookies", &engine.data_dir);
    let _ = app.emit("auth-changed", YtmAccountStatus::default());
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
pub fn set_crossfade(engine: State<'_, SharedEngine>, secs: u32, style: Option<String>) {
    let cf = secs.min(12);
    let st = style.unwrap_or_else(|| engine.settings.lock().unwrap().crossfade_style.clone());
    engine.audio.set_crossfade(cf);
    engine.audio.set_crossfade_style(CrossfadeStyle::from_key(&st));
    {
        let mut s = engine.settings.lock().unwrap();
        s.crossfade_secs = cf;
        s.crossfade_style = st;
        engine.audio.set_gapless(s.gapless && cf == 0);
        save_settings(&engine.config_dir, &s);
    }
    engine.emit_full_state();
}

#[tauri::command]
pub fn set_playback_speed(
    engine: State<'_, SharedEngine>,
    speed: f32,
    keep_pitch: bool,
    pitch_semitones: i32,
) {
    let sp = speed.clamp(0.5, 2.0);
    let st = pitch_semitones.clamp(-6, 6);
    engine.audio.set_speed(sp);
    engine.audio.set_keep_pitch(keep_pitch);
    engine.audio.set_pitch(st);
    {
        let mut s = engine.settings.lock().unwrap();
        s.playback_speed = sp;
        s.keep_pitch = keep_pitch;
        s.pitch_semitones = st;
        save_settings(&engine.config_dir, &s);
    }
    engine.emit_full_state();
}

#[tauri::command]
pub fn set_sleep_timer(engine: State<'_, SharedEngine>, mode: String) {
    engine.set_sleep_timer(&mode);
}

#[tauri::command]
pub fn set_autostart(engine: State<'_, SharedEngine>, enabled: bool) -> Result<bool, String> {
    if !autostart::supported() {
        return Err("Không hỗ trợ tự khởi động trên nền tảng này".to_string());
    }
    autostart::set_enabled(enabled, AUTOSTART_REG_NAME).map_err(|e| e.to_string())?;
    {
        let mut s = engine.settings.lock().unwrap();
        s.autostart_enabled = enabled;
        save_settings(&engine.config_dir, &s);
    }
    engine.emit_full_state();
    Ok(enabled)
}

#[tauri::command]
pub fn get_discord_status(engine: State<'_, SharedEngine>) -> DiscordStatus {
    engine.discord_status()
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
pub fn toggle_pin_playlist(
    engine: State<'_, SharedEngine>,
    playlist: PinnedPlaylist,
) -> Vec<PinnedPlaylist> {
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

async fn download_one_track(engine: &EngineState, track: &TrackItem) -> anyhow::Result<String> {
    let stream = engine
        .ytm
        .resolve_stream(&track.id, false)
        .await
        .map_err(|e| anyhow::anyhow!(e.to_string()))?;
    let ext = if stream.codec.to_ascii_lowercase().contains("opus")
        || stream.mime_type.to_ascii_lowercase().contains("webm")
    {
        "webm"
    } else {
        "m4a"
    };
    let dest = engine.downloads_dir.join(format!("{}.{ext}", track.id));
    let resp = engine
        .http
        .get(&stream.url)
        .header(
            "User-Agent",
            veluna_core::ytmusic::client::InnerTubeClientKind::VisionOs.user_agent(),
        )
        .send()
        .await?;
    let bytes = resp.bytes().await?;
    tokio::fs::write(&dest, &bytes).await?;
    let meta_path = engine.downloads_dir.join(format!("{}.json", track.id));
    let mut saved_meta = track.clone();
    saved_meta.is_offline = true;
    if let Ok(json) = serde_json::to_string_pretty(&saved_meta) {
        let _ = tokio::fs::write(&meta_path, json).await;
    }
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn download_track_offline(
    engine: State<'_, SharedEngine>,
    track: TrackItem,
) -> Result<String, String> {
    let path = download_one_track(&engine, &track)
        .await
        .map_err(|e| e.to_string())?;
    engine.refresh_offline_ids();
    engine.emit_toast("success", format!("Đã tải ngoại tuyến \"{}\"", track.title));
    engine.emit_full_state();
    Ok(path)
}

#[tauri::command]
pub async fn download_tracks_offline(
    engine: State<'_, SharedEngine>,
    tracks: Vec<TrackItem>,
) -> Result<usize, String> {
    let total = tracks.len();
    if total == 0 {
        return Ok(0);
    }
    let eng = Arc::clone(&engine);
    tauri::async_runtime::spawn(async move {
        let mut completed = 0usize;
        let mut failed = 0usize;
        for track in &tracks {
            eng.emit_event(
                "download-progress",
                DownloadProgressPayload {
                    total,
                    completed,
                    failed,
                    current_track_id: track.id.clone(),
                    current_title: track.title.clone(),
                    done: false,
                },
            );
            if eng.find_offline_file(&track.id).is_some() {
                completed += 1;
                continue;
            }
            match download_one_track(&eng, track).await {
                Ok(_) => completed += 1,
                Err(_) => failed += 1,
            }
        }
        eng.emit_event(
            "download-progress",
            DownloadProgressPayload {
                total,
                completed,
                failed,
                current_track_id: String::new(),
                current_title: String::new(),
                done: true,
            },
        );
        eng.refresh_offline_ids();
        eng.emit_toast(
            if failed == 0 { "success" } else { "warning" },
            format!("Đã tải ngoại tuyến {completed}/{total} bài hát"),
        );
        eng.emit_full_state();
    });
    Ok(total)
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
    engine.refresh_offline_ids();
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
pub fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return Err("URL không hợp lệ".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn();
    }
    Ok(())
}

#[tauri::command]
pub async fn check_for_updates(
    engine: State<'_, SharedEngine>,
) -> Result<UpdateCheckResult, String> {
    let (tag, updated_at, commit_sha) = {
        let s = engine.settings.lock().unwrap();
        (
            s.installed_release_tag.clone(),
            s.installed_asset_updated_at.clone(),
            s.known_commit_sha.clone(),
        )
    };
    let res = updater::check_github_updates(
        tag.as_deref(),
        updated_at.as_deref(),
        commit_sha.as_deref(),
    )
    .await?;

    // Baseline initial commit SHA if first run so subsequent pushes on main trigger notifications
    if commit_sha.is_none() {
        if let Some(ref sha) = res.latest_commit_sha {
            let mut s = engine.settings.lock().unwrap();
            s.known_commit_sha = Some(sha.clone());
            save_settings(&engine.config_dir, &s);
        }
    }
    Ok(res)
}

#[tauri::command]
pub async fn download_and_apply_update(
    app: AppHandle,
    engine: State<'_, SharedEngine>,
) -> Result<(), String> {
    let (tag, updated_at, commit_sha) = {
        let s = engine.settings.lock().unwrap();
        (
            s.installed_release_tag.clone(),
            s.installed_asset_updated_at.clone(),
            s.known_commit_sha.clone(),
        )
    };
    let info = updater::check_github_updates(
        tag.as_deref(),
        updated_at.as_deref(),
        commit_sha.as_deref(),
    )
    .await?;

    let eng_prog = Arc::clone(&engine);
    let staged = updater::download_update_binary(&engine.data_dir, &info, move |prog| {
        eng_prog.emit_event("update-progress", prog);
    })
    .await?;

    {
        let mut s = engine.settings.lock().unwrap();
        s.installed_release_tag = Some(info.latest_version.clone());
        s.installed_asset_updated_at = info.asset_updated_at.clone();
        if let Some(ref sha) = info.latest_commit_sha {
            s.known_commit_sha = Some(sha.clone());
        }
        save_settings(&engine.config_dir, &s);
    }

    updater::spawn_self_replace_and_relaunch(&staged)?;
    engine.shutdown();
    app.exit(0);
    Ok(())
}
