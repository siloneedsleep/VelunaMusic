use tauri::{AppHandle, Manager, State};

use crate::models::{
    AppConfig, AvatarMode, HomeFeed, LyricsPayload, QueueState, Track, UpdateInfo,
};
use crate::{updater, AppState};

#[tauri::command]
pub async fn get_config(state: State<'_, AppState>) -> Result<AppConfig, String> {
    let guard = state.config.lock().await;
    Ok(guard.get())
}

#[tauri::command]
pub async fn save_config(
    state: State<'_, AppState>,
    config: AppConfig,
) -> Result<AppConfig, String> {
    let sync_enabled = config.supabase_sync_enabled;
    let saved = {
        let mut guard = state.config.lock().await;
        guard.save(config)?
    };
    let mut sync_guard = state.sync.lock().await;
    sync_guard.set_enabled(sync_enabled);
    Ok(saved)
}

#[tauri::command]
pub async fn set_avatar(
    state: State<'_, AppState>,
    mode: AvatarMode,
    base64_png: Option<String>,
) -> Result<AppConfig, String> {
    let mut guard = state.config.lock().await;
    guard.set_avatar(mode, base64_png)
}

#[tauri::command]
pub async fn get_home_feed(state: State<'_, AppState>) -> Result<HomeFeed, String> {
    state.innertube.home_feed().await
}

#[tauri::command]
pub async fn search_tracks(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<Track>, String> {
    state.innertube.search(&query).await
}

#[tauri::command]
pub async fn resolve_stream(
    state: State<'_, AppState>,
    track_id: String,
) -> Result<Option<String>, String> {
    state.innertube.resolve_audio_stream(&track_id).await
}

#[tauri::command]
pub async fn get_lyrics(
    state: State<'_, AppState>,
    track_id: String,
    title: String,
    artist: String,
    duration_ms: u64,
) -> Result<LyricsPayload, String> {
    state
        .lyrics
        .fetch(&track_id, &title, &artist, duration_ms)
        .await
}

#[tauri::command]
pub async fn get_queue(state: State<'_, AppState>) -> Result<QueueState, String> {
    let guard = state.queue.lock().await;
    Ok(guard.get())
}

#[tauri::command]
pub async fn update_queue(
    state: State<'_, AppState>,
    queue_state: QueueState,
) -> Result<QueueState, String> {
    let mut guard = state.queue.lock().await;
    Ok(guard.update(queue_state))
}

#[tauri::command]
pub async fn check_github_update(state: State<'_, AppState>) -> Result<UpdateInfo, String> {
    updater::check_latest(&state.http, env!("CARGO_PKG_VERSION")).await
}

#[tauri::command]
pub async fn download_update_apk(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    filename: String,
) -> Result<String, String> {
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("Khong tim thay thu muc tam: {e}"))?
        .join("updates");
    updater::download_apk(&state.http, &url, &cache_dir, &filename).await
}
