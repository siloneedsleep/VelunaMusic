#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod audio;
mod discord_rpc;
mod halo_ipc;
mod nearby;
mod offline;
mod smtc;
mod stream_server;
mod vault;
mod ytmusic;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::Manager;
use tauri_plugin_deep_link::DeepLinkExt;

const REPO: &str = "https://github.com/siloneedsleep/VelunaMusic";
const INSTALLER: &str = "VelunaMusic-Windows-x64.exe";
#[derive(Serialize, Deserialize)]
struct Track {
    id: String,
    title: String,
}

fn library_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("library.json"))
}
fn open_track(app: &tauri::AppHandle, path: PathBuf) -> Option<Track> {
    if !path.is_file() {
        return None;
    }
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    if !["mp3", "flac", "wav", "m4a", "ogg", "aac", "opus"].contains(&extension.as_str()) {
        return None;
    }
    app.asset_protocol_scope().allow_file(&path).ok()?;
    Some(Track {
        title: path.file_stem()?.to_string_lossy().into_owned(),
        id: path.to_string_lossy().into_owned(),
    })
}
#[tauri::command]
fn library(app: tauri::AppHandle) -> Result<Vec<Track>, String> {
    let mut tracks: Vec<_> = local_paths(&app)?
        .into_iter()
        .filter_map(|p| open_track(&app, p))
        .collect();
    tracks.extend(online_tracks(&app)?);
    Ok(tracks)
}
fn local_paths(app: &tauri::AppHandle) -> Result<Vec<PathBuf>, String> {
    read_index(&library_path(app)?)
}

fn read_index<T: serde::de::DeserializeOwned>(path: &std::path::Path) -> Result<Vec<T>, String> {
    match std::fs::read(path) {
        Ok(data) => serde_json::from_slice(&data).map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.to_string()),
    }
}

fn online_tracks(app: &tauri::AppHandle) -> Result<Vec<Track>, String> {
    read_index(&library_path(app)?.with_file_name("online-tracks.json"))
}

fn save_references(app: &tauri::AppHandle, incoming: Vec<Track>) -> Result<(), String> {
    static WRITER: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = WRITER.lock().map_err(|_| "Could not lock online library")?;
    let mut saved = online_tracks(app)?;
    for track in incoming {
        if !track
            .id
            .strip_prefix("ytmusic://")
            .is_some_and(veluna_core::ytmusic::valid_video_id)
            || track.title.is_empty()
            || track.title.chars().count() > 512
        {
            return Err("Invalid online track".into());
        }
        if let Some(old) = saved.iter_mut().find(|t| t.id == track.id) {
            *old = track;
        } else {
            saved.push(track);
        }
    }
    let path = library_path(app)?.with_file_name("online-tracks.json");
    let temp = path.with_extension("tmp");
    std::fs::write(
        &temp,
        serde_json::to_vec(&saved).map_err(|e| e.to_string())?,
    )
    .and_then(|_| std::fs::rename(temp, path))
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn save_online_tracks(app: tauri::AppHandle, items: Vec<Track>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_references(&app, items))
        .await
        .map_err(|e| e.to_string())?
}

fn library_file(app: &tauri::AppHandle, id: &str) -> Result<std::fs::File, String> {
    let path = std::path::Path::new(id);
    if id.contains('\0')
        || path
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("Invalid track path".into());
    }
    if !local_paths(app)?.iter().any(|p| p == path) {
        return Err("Track is missing from this library".into());
    }
    std::fs::File::open(path).map_err(|e| e.to_string())
}
#[tauri::command]
async fn media_tags(
    app: tauri::AppHandle,
    id: String,
    artwork: bool,
) -> Result<veluna_core::media::MediaTags, String> {
    tauri::async_runtime::spawn_blocking(move || {
        veluna_core::media::read(library_file(&app, &id)?, artwork)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn analyze_audio(
    app: tauri::AppHandle,
    id: String,
) -> Result<veluna_core::dj::Analysis, String> {
    tauri::async_runtime::spawn_blocking(move || veluna_core::dj::analyze(library_file(&app, &id)?))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn track_digest(app: tauri::AppHandle, id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut file = library_file(&app, &id)?;
        let mut digest = Sha256::new();
        std::io::copy(&mut file, &mut digest).map_err(|e| e.to_string())?;
        Ok(format!("{:x}", digest.finalize()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn add_music(app: tauri::AppHandle) -> Result<Vec<Track>, String> {
    let picked = rfd::AsyncFileDialog::new()
        .add_filter(
            "Audio",
            &["mp3", "flac", "wav", "m4a", "ogg", "aac", "opus"],
        )
        .pick_files()
        .await;
    let paths = picked.into_iter().flatten().map(|f| f.path().to_owned());
    import_paths(&app, paths).map(|(library, _)| library)
}

#[tauri::command]
async fn pick_album(app: tauri::AppHandle) -> Result<(Vec<Track>, Vec<String>), String> {
    let Some(folder) = rfd::AsyncFileDialog::new().pick_folder().await else {
        return Ok((library(app)?, vec![]));
    };
    let mut files = std::fs::read_dir(folder.path())
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_ok_and(|t| t.is_file()))
        .map(|entry| entry.path())
        .collect::<Vec<_>>();
    files.sort();
    import_paths(&app, files)
}

fn import_paths(
    app: &tauri::AppHandle,
    paths: impl IntoIterator<Item = PathBuf>,
) -> Result<(Vec<Track>, Vec<String>), String> {
    static WRITER: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = WRITER.lock().map_err(|_| "Could not lock library")?;
    let mut tracks: Vec<_> = local_paths(app)?
        .into_iter()
        .filter_map(|p| open_track(app, p))
        .collect();
    let mut ids = Vec::new();
    for path in paths {
        if let Some(t) = open_track(app, path) {
            ids.push(t.id.clone());
            if !tracks.iter().any(|other| other.id == t.id) {
                tracks.push(t);
            }
        }
    }
    let index = library_path(app)?;
    let temp = index.with_extension("tmp");
    let data = serde_json::to_vec(&tracks.iter().map(|t| &t.id).collect::<Vec<_>>())
        .map_err(|e| e.to_string())?;
    std::fs::write(&temp, data)
        .and_then(|_| std::fs::rename(temp, index))
        .map_err(|e| e.to_string())?;
    tracks.extend(online_tracks(app)?);
    Ok((tracks, ids))
}
#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    assets: Vec<Asset>,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
    digest: Option<String>,
    size: u64,
}
async fn update() -> Result<Option<(String, Asset)>, String> {
    let http = veluna_core::http::build_client(
        std::time::Duration::from_secs(15),
        Some("VelunaMusic"),
    )
    .map_err(|e| e.to_string())?;
    let res = http
        .get("https://api.github.com/repos/siloneedsleep/VelunaMusic/releases/latest")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if res.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let release: Release = res
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    if release.draft
        || release.prerelease
        || !veluna_core::newer_release(env!("CARGO_PKG_VERSION"), &release.tag_name)
    {
        return Ok(None);
    }
    let versioned_name = format!("VelunaMusic-{}-windows-x64.exe", release.tag_name);
    let versioned_url = format!("{REPO}/releases/download/{}/{versioned_name}", release.tag_name);
    let legacy_url = format!("{REPO}/releases/download/{}/{INSTALLER}", release.tag_name);
    let asset = release
        .assets
        .into_iter()
        .find(|a| {
            let valid_pair = (a.name == versioned_name && a.browser_download_url == versioned_url)
                || (a.name == INSTALLER && a.browser_download_url == legacy_url);
            valid_pair
                && a.digest
                    .as_ref()
                    .is_some_and(|d| d.starts_with("sha256:") && d.len() == 71)
                && a.size > 0
                && a.size <= 256 * 1024 * 1024
        })
        .ok_or("Missing verified Windows installer")?;
    Ok(Some((release.tag_name, asset)))
}
#[tauri::command]
async fn check_update() -> Result<Option<String>, String> {
    Ok(update().await?.map(|(v, _)| v))
}
#[tauri::command]
async fn install_update(app: tauri::AppHandle, version: String) -> Result<(), String> {
    let (tag, asset) = update().await?.ok_or("No update available")?;
    if tag != version {
        return Err("Release changed. Please check again.".into());
    }
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("updates");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("VelunaMusic-{tag}.exe"));
    let mut res = veluna_core::http::build_client(std::time::Duration::from_secs(180), None)
        .map_err(|e| e.to_string())?
        .get(&asset.browser_download_url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    let mut content = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        if content.len() as u64 + chunk.len() as u64 > asset.size {
            return Err("Invalid download length".into());
        }
        content.extend_from_slice(&chunk);
    }
    if content.len() as u64 != asset.size
        || Some(format!("sha256:{:x}", Sha256::digest(&content))) != asset.digest
    {
        return Err("Installer verification failed".into());
    }
    std::fs::write(&file, content).map_err(|e| e.to_string())?;
    std::process::Command::new(file)
        .spawn()
        .map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}
#[tauri::command]
async fn open_youtube(app: tauri::AppHandle, id: String) -> Result<(), String> {
    if !veluna_core::ytmusic::valid_video_id(&id) {
        return Err("Invalid YouTube video".into());
    }
    let url: tauri::Url = format!("https://veluna.siloneedsleep.xyz/watch?v={id}")
        .parse()
        .map_err(|_| "Invalid player URL")?;
    if let Some(window) = app.get_webview_window("youtube") {
        window.navigate(url).map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    tauri::WebviewWindowBuilder::new(&app, "youtube", tauri::WebviewUrl::External(url))
        .title("YouTube · VelunaMusic")
        .inner_size(860.0, 620.0)
        .min_inner_size(360.0, 300.0)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn open_spotify(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|e| e.to_string())?;
    if parsed.scheme() != "https"
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
    {
        return Err("Invalid Spotify URL".into());
    }
    match (parsed.host_str(), parsed.path()) {
        (Some("accounts.spotify.com"), "/authorize") => {
            #[cfg(debug_assertions)]
            app.deep_link().register_all().map_err(|e| e.to_string())?;
            let _ = app;
        }
        (Some("open.spotify.com"), _) | (Some("www.spotify.com"), "/account/apps/") => (),
        _ => return Err("Unsupported Spotify URL".into()),
    }
    open::that_detached(parsed.as_str()).map_err(|e| e.to_string())
}
#[tauri::command]
fn spotify_callback(app: tauri::AppHandle) -> Result<Option<String>, String> {
    Ok(app
        .deep_link()
        .get_current()
        .map_err(|e| e.to_string())?
        .unwrap_or_default()
        .into_iter()
        .find(|url| {
            url.scheme() == "velunamusic"
                && url.host_str() == Some("spotify")
                && url.path() == "/callback"
        })
        .map(String::from))
}
#[derive(Default)]
struct PlayerWindow(std::sync::Mutex<Option<(tauri::PhysicalSize<u32>, bool)>>);

#[tauri::command]
fn compact_player(
    window: tauri::WebviewWindow,
    state: tauri::State<PlayerWindow>,
) -> Result<bool, String> {
    let mut previous = state.0.lock().map_err(|_| "Window state unavailable")?;
    let error = |e: tauri::Error| e.to_string();
    if let Some((size, maximized)) = *previous {
        window.set_size(size).map_err(error)?;
        window
            .set_min_size(Some(tauri::LogicalSize::new(540, 500)))
            .map_err(error)?;
        if maximized {
            window.maximize().map_err(error)?;
        }
        *previous = None;
        return Ok(false);
    }
    let maximized = window.is_maximized().map_err(error)?;
    if maximized {
        window.unmaximize().map_err(error)?;
    }
    let size = window.inner_size().map_err(error)?;
    window
        .set_min_size(Some(tauri::LogicalSize::new(320, 200)))
        .map_err(error)?;
    window
        .set_size(tauri::LogicalSize::new(420, 275))
        .map_err(error)?;
    *previous = Some((size, maximized));
    Ok(true)
}
#[tauri::command]
fn hide_to_tray(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())
}
#[cfg(target_os = "windows")]
fn apply_dark_window_chrome(window: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_CAPTION_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DWM_WINDOW_CORNER_PREFERENCE,
    };
    let Ok(raw) = window.hwnd() else {
        return;
    };
    let hwnd = HWND(raw.0);
    let dark = windows::core::BOOL::from(true);
    let round: DWM_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND;
    let obsidian_caption: u32 = 0x0008_0606;
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const _ as *const _,
            std::mem::size_of_val(&dark) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &round as *const _ as *const _,
            std::mem::size_of_val(&round) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_CAPTION_COLOR,
            &obsidian_caption as *const _ as *const _,
            std::mem::size_of_val(&obsidian_caption) as u32,
        );
    }
}

fn main() {
    let audio_engine = Arc::new(audio::AudioEngine::new());
    tauri::Builder::default()
        .manage(Arc::clone(&audio_engine))
        .manage(nearby::Nearby::default())
        .manage(PlayerWindow::default())
        .manage(smtc::SmtcState::default())
        .manage(discord_rpc::DiscordRpc::default())
        .manage(halo_ipc::HaloIpcState::default())
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            use tauri::menu::{Menu, MenuItem};
            let open = MenuItem::with_id(app, "show", "Mở VelunaMusic", true, None::<&str>)?;
            let play = MenuItem::with_id(app, "play", "Phát / tạm dừng", true, None::<&str>)?;
            let exit = MenuItem::with_id(app, "quit", "Thoát", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &play, &exit])?;
            let mut tray = tauri::tray::TrayIconBuilder::with_id("veluna-player")
                .tooltip("VelunaMusic")
                .menu(&menu);
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.on_menu_event(|app, event| {
                if event.id.as_ref() == "quit" {
                    app.exit(0);
                    return;
                }
                if let Some(win) = app.get_webview_window("main") {
                    match event.id.as_ref() {
                        "show" => {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                        "play" => {
                            if let Some(eng) = app.try_state::<Arc<audio::AudioEngine>>() {
                                eng.toggle_play();
                            }
                            let _ = win.eval("window.onVelunaSmtcCommand?.('play_pause')");
                        }
                        _ => (),
                    }
                }
            })
            .build(app)?;
            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |_| {
                if let Some(win) = handle.get_webview_window("main") {
                    let _ = win.eval("window.dispatchEvent(new Event('spotify-return'))");
                }
            });
            if let Ok(data_dir) = app.path().app_data_dir() {
                veluna_core::ytmusic::shared_service().set_cache_dir(data_dir);
            }
            if let Ok(saved_cookie) = vault::read_local("ytm-cookie") {
                if !saved_cookie.trim().is_empty() {
                    veluna_core::ytmusic::shared_service().set_cookies(&saved_cookie);
                }
            }
            let engine = app.state::<Arc<audio::AudioEngine>>().inner().clone();
            engine.attach_app(app.handle().clone());
            engine.start_progress_loop();
            if let Some(win) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                apply_dark_window_chrome(&win);
                let smtc_state = app.state::<smtc::SmtcState>();
                let _ = smtc_state.attach(app.handle(), &win);
            }
            app.state::<halo_ipc::HaloIpcState>().start(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Focused(_) = event {
                    if let Ok(minimized) = window.is_minimized() {
                        window
                            .app_handle()
                            .state::<halo_ipc::HaloIpcState>()
                            .update_window_minimized(minimized);
                    }
                }
            }
        })
        .invoke_handler({
            let commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![
                ytmusic::ytmusic_home,
                ytmusic::ytm_explore,
                ytmusic::ytm_mood_category,
                ytmusic::ytmusic_search,
                ytmusic::ytm_search,
                ytmusic::ytm_search_suggestions,
                ytmusic::ytm_album,
                ytmusic::ytm_playlist,
                ytmusic::ytm_artist,
                ytmusic::ytm_up_next,
                ytmusic::ytm_lyrics,
                ytmusic::ytm_stream,
                ytmusic::ytm_refresh_stream,
                ytmusic::ytm_set_cookies,
                ytmusic::ytm_clear_cookies,
                ytmusic::ytm_account_status,
                ytmusic::ytm_set_like,
                audio::audio_play_track,
                audio::audio_toggle_play,
                audio::audio_pause,
                audio::audio_resume,
                audio::audio_seek,
                audio::audio_next,
                audio::audio_prev,
                audio::audio_set_volume,
                audio::audio_set_repeat,
                audio::audio_set_shuffle,
                audio::audio_set_autoplay,
                audio::audio_set_liked,
                audio::audio_set_accent,
                audio::audio_set_eq,
                audio::audio_enqueue,
                audio::audio_remove_queue_item,
                audio::audio_move_queue_item,
                audio::audio_play_queue_index,
                audio::audio_get_state,
                save_online_tracks,
                library,
                add_music,
                pick_album,
                track_digest,
                nearby::nearby_interfaces,
                nearby::nearby_start,
                nearby::nearby_status,
                nearby::nearby_stop,
                nearby::nearby_decide,
                nearby::nearby_forget,
                open_spotify,
                open_youtube,
                compact_player,
                hide_to_tray,
                spotify_callback,
                analyze_audio,
                media_tags,
                vault::read_secret,
                vault::write_secret,
                smtc::smtc_update,
                discord_rpc::discord_rpc_set_enabled,
                discord_rpc::discord_rpc_update,
                halo_ipc::halo_sync_track,
                halo_ipc::halo_sync_lyric,
                halo_ipc::halo_sync_queue,
                halo_ipc::halo_crossfade_trigger,
                offline::offline_list,
                offline::offline_download,
                offline::offline_delete,
                offline::offline_resolve,
                check_update,
                install_update
            ];
            move |invoke: tauri::ipc::Invoke<tauri::Wry>| {
                let view = invoke.message.webview_ref();
                let local = view.url().is_ok_and(|url| {
                    matches!(
                        (url.scheme(), url.host_str()),
                        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
                    )
                });
                if view.label() != "main" || !local {
                    invoke.resolver.reject("Commands require the local player.");
                    return true;
                }
                commands(invoke)
            }
        })
        .run(tauri::generate_context!())
        .expect("VelunaMusic startup failed");
}
