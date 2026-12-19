mod commands;
mod config;
mod innertube;
mod lyrics;
mod models;
mod queue;
mod sync;
mod updater;

use std::sync::Arc;
use tokio::sync::Mutex;

use config::ConfigStore;
use innertube::InnerTubeClient;
use lyrics::LyricsService;
use queue::QueueStore;
use sync::supabase::SupabaseSyncClient;

pub struct AppState {
    pub config: Arc<Mutex<ConfigStore>>,
    pub queue: Arc<Mutex<QueueStore>>,
    pub innertube: InnerTubeClient,
    pub lyrics: LyricsService,
    pub sync: Arc<Mutex<SupabaseSyncClient>>,
    pub http: reqwest::Client,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http = reqwest::Client::builder()
        .user_agent("VelunaMusicMobile/1.0 (https://github.com/siloneedsleep/VelunaMusic)")
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .unwrap_or_default();

    let state = AppState {
        config: Arc::new(Mutex::new(ConfigStore::new_memory())),
        queue: Arc::new(Mutex::new(QueueStore::default())),
        innertube: InnerTubeClient::new(http.clone()),
        lyrics: LyricsService::new(http.clone()),
        sync: Arc::new(Mutex::new(SupabaseSyncClient::new())),
        http,
    };

    tauri::Builder::default()
        .manage(state)
        .setup(|app| {
            use tauri::Manager;
            if let Ok(data_dir) = app.path().app_data_dir() {
                let cfg_arc = app.state::<AppState>().config.clone();
                if let Ok(mut guard) = cfg_arc.try_lock() {
                    guard.attach_dir(data_dir);
                };
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_config,
            commands::save_config,
            commands::set_avatar,
            commands::get_home_feed,
            commands::search_tracks,
            commands::resolve_stream,
            commands::get_lyrics,
            commands::get_queue,
            commands::update_queue,
            commands::check_github_update,
            commands::download_update_apk
        ])
        .run(tauri::generate_context!())
        .expect("Khong the khoi dong VelunaMusic Mobile");
}
