#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod engine;
mod settings;
mod updater;

use std::sync::Arc;
use std::sync::atomic::Ordering;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use veluna_desktop_core::autostart;

use crate::engine::EngineState;

fn apply_native_backdrop(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        if window_vibrancy::apply_mica(window, Some(true)).is_err() {
            log::info!("Mica unavailable on this Windows build; using Obsidian backdrop fallback");
        }
    }
}

pub fn show_or_recreate_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }

    if let Ok(window) = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("VelunaMusic")
        .inner_size(1280.0, 820.0)
        .min_inner_size(900.0, 600.0)
        .center()
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .visible(true)
        .build()
    {
        apply_native_backdrop(&window);
        let _ = window.set_focus();
    }
}

pub fn toggle_mini_window(app: &AppHandle) -> bool {
    if let Some(w) = app.get_webview_window("mini") {
        let _ = w.close();
        return false;
    }

    let mut builder = WebviewWindowBuilder::new(app, "mini", WebviewUrl::App("index.html#mini".into()))
        .title("VelunaMusic Mini")
        .inner_size(336.0, 118.0)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(true);

    if let Ok(Some(mon)) = app.primary_monitor() {
        let scale = mon.scale_factor();
        let size = mon.size();
        let x = (size.width as f64 / scale) - 360.0;
        let y = (size.height as f64 / scale) - 180.0;
        builder = builder.position(x.max(24.0), y.max(24.0));
    } else {
        builder = builder.center();
    }

    if let Ok(window) = builder.build() {
        apply_native_backdrop(&window);
        let _ = window.set_focus();
        true
    } else {
        false
    }
}

fn setup_tray(app: &AppHandle, engine: Arc<EngineState>) -> tauri::Result<()> {
    let play_pause = MenuItem::with_id(app, "tray_play_pause", "Phát / Tạm dừng", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "tray_next", "Bài tiếp theo", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "tray_prev", "Bài trước", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let mini = MenuItem::with_id(app, "tray_mini", "Bật / Tắt Trình phát thu nhỏ (PiP)", true, None::<&str>)?;
    let show_hide = MenuItem::with_id(app, "tray_show_hide", "Hiện / Ẩn VelunaMusic", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "tray_quit", "Thoát hoàn toàn", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&play_pause, &next, &prev, &sep1, &mini, &show_hide, &sep2, &quit],
    )?;

    let mut builder = TrayIconBuilder::with_id("veluna-tray")
        .tooltip("VelunaMusic")
        .menu(&menu)
        .show_menu_on_left_click(false);

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let eng_menu = Arc::clone(&engine);
    let eng_click = Arc::clone(&engine);
    builder
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "tray_play_pause" => eng_menu.toggle_play(),
            "tray_next" => eng_menu.next_track(),
            "tray_prev" => eng_menu.prev_track(),
            "tray_mini" => {
                toggle_mini_window(app);
            }
            "tray_show_hide" => {
                if let Some(w) = app.get_webview_window("main") {
                    eng_menu.halo.update_window_minimized(true);
                    if eng_menu.settings.lock().unwrap().minimize_to_tray {
                        let _ = w.destroy();
                    } else {
                        let _ = w.hide();
                    }
                } else {
                    show_or_recreate_main_window(app);
                    eng_menu.halo.update_window_minimized(false);
                }
            }
            "tray_quit" => {
                eng_menu.shutdown();
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(move |tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_or_recreate_main_window(tray.app_handle());
                eng_click.halo.update_window_minimized(false);
            }
        })
        .build(app)?;

    Ok(())
}

fn main() {
    let _ = env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).try_init();
    let engine = EngineState::new();
    let engine_setup = Arc::clone(&engine);
    let engine_win = Arc::clone(&engine);
    let engine_run = Arc::clone(&engine);

    let app = tauri::Builder::default()
        .manage(engine)
        .setup(move |app| {
            engine_setup.attach_app(app.handle().clone());
            if let Some(main_win) = app.get_webview_window("main") {
                apply_native_backdrop(&main_win);
                if autostart::launched_at_login() && engine_setup.settings.lock().unwrap().minimize_to_tray {
                    engine_setup.halo.update_window_minimized(true);
                    let _ = main_win.destroy();
                }
            }
            setup_tray(app.handle(), Arc::clone(&engine_setup))?;

            // Automatic background update check (5s after startup + every 4 hours)
            let eng_upd = Arc::clone(&engine_setup);
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(5)).await;
                loop {
                    if eng_upd.quitting.load(Ordering::Relaxed) {
                        break;
                    }
                    let (enabled, tag, updated_at, commit_sha) = {
                        let s = eng_upd.settings.lock().unwrap();
                        (
                            s.auto_update_enabled,
                            s.installed_release_tag.clone(),
                            s.installed_asset_updated_at.clone(),
                            s.known_commit_sha.clone(),
                        )
                    };
                    if enabled {
                        if let Ok(res) = updater::check_github_updates(
                            tag.as_deref(),
                            updated_at.as_deref(),
                            commit_sha.as_deref(),
                        )
                        .await
                        {
                            if commit_sha.is_none() {
                                if let Some(ref sha) = res.latest_commit_sha {
                                    let mut s = eng_upd.settings.lock().unwrap();
                                    s.known_commit_sha = Some(sha.clone());
                                    settings::save_settings(&eng_upd.config_dir, &s);
                                }
                            }
                            if res.has_update || res.has_newer_commit {
                                eng_upd.emit_event("update-available", res);
                            }
                        }
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(4 * 3600)).await;
                }
            });

            Ok(())
        })
        .on_window_event(move |window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let to_tray = engine_win.settings.lock().unwrap().minimize_to_tray;
                    if to_tray && !engine_win.quitting.load(Ordering::Relaxed) {
                        engine_win.audio.set_spectrum(false);
                        engine_win.halo.update_window_minimized(true);
                        let _ = api;
                    } else {
                        engine_win.shutdown();
                    }
                }
                WindowEvent::Resized(_) => {
                    let minimized = window.is_minimized().unwrap_or(false);
                    engine_win.halo.update_window_minimized(minimized);
                }
                WindowEvent::Focused(true) => {
                    engine_win.halo.update_window_minimized(false);
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_full_state,
            commands::window_minimize,
            commands::window_toggle_maximize,
            commands::window_is_maximized,
            commands::window_close,
            commands::quit_app,
            commands::toggle_mini_player,
            commands::close_mini_player,
            commands::expand_from_mini,
            commands::play_track,
            commands::play_tracks,
            commands::enqueue_track,
            commands::toggle_play,
            commands::next_track,
            commands::prev_track,
            commands::seek_to,
            commands::set_volume,
            commands::toggle_mute,
            commands::toggle_shuffle,
            commands::cycle_repeat,
            commands::toggle_like,
            commands::play_queue_index,
            commands::remove_queue_index,
            commands::move_queue_item,
            commands::clear_queue,
            commands::start_radio,
            commands::ytm_home,
            commands::ytm_explore,
            commands::ytm_mood_category,
            commands::ytm_search,
            commands::ytm_search_suggestions,
            commands::ytm_album,
            commands::ytm_artist,
            commands::ytm_playlist,
            commands::ytm_lyrics,
            commands::ytm_account_status,
            commands::ytm_library_snapshot,
            commands::ytm_create_playlist,
            commands::ytm_add_to_playlist,
            commands::ytm_subscribe_channel,
            commands::login_google_ytm,
            commands::ytm_set_cookies,
            commands::ytm_sign_out,
            commands::set_eq,
            commands::set_normalize,
            commands::set_crossfade,
            commands::set_playback_speed,
            commands::set_sleep_timer,
            commands::set_autostart,
            commands::get_discord_status,
            commands::list_audio_devices,
            commands::set_audio_device,
            commands::get_settings,
            commands::update_settings,
            commands::toggle_pin_playlist,
            commands::download_track_offline,
            commands::download_tracks_offline,
            commands::list_offline_tracks,
            commands::remove_offline_track,
            commands::get_storage_stats,
            commands::clear_audio_cache,
            commands::open_external_url,
            commands::check_for_updates,
            commands::download_and_apply_update,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build VelunaMusic Tauri application");

    app.run(move |_handle, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            if !engine_run.quitting.load(Ordering::Relaxed)
                && engine_run.settings.lock().unwrap().minimize_to_tray
            {
                api.prevent_exit();
            }
        }
    });
}
