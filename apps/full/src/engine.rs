use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crossbeam_channel::{Receiver, Sender};
use serde::Serialize;
use souvlaki::MediaControlEvent;
use tauri::{AppHandle, Emitter, Manager};
use veluna_core::ytmusic::models::{LyricsResult, StreamInfo};
use veluna_core::ytmusic::{YtMusicService, client::InnerTubeClientKind};
use veluna_desktop_core::audio::{AudioCmd, AudioEvent, AudioHandle, CrossfadeStyle, Normalize};
use veluna_desktop_core::autostart;
use veluna_desktop_core::destination::Destination;
use veluna_desktop_core::discord_rpc::{Card, Discord, DiscordStatus};
use veluna_desktop_core::halo_ipc::{
    HaloInboundCmd, HaloIpcState, HaloLyricPayload, HaloQueueItem, HaloTrackPayload,
};
use veluna_desktop_core::offline;
use veluna_desktop_core::playback::{PlaybackController, Repeat};
use veluna_desktop_core::quality::{Codec, Origin, StreamInfo as QualityInfo};
use veluna_desktop_core::scrobble;
use veluna_desktop_core::smtc::{Direct, Media};
use veluna_desktop_core::stream::{self, Media as StreamMedia, Shared};
use veluna_desktop_core::vault;

use crate::settings::{AppSettings, TrackItem, load_settings, save_settings};

const AVATAR_PNG: &[u8] = include_bytes!("../icons/icon.png");
pub const AUTOSTART_REG_NAME: &str = "VelunaMusic";

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamBadge {
    pub codec: String,
    pub itag: Option<u32>,
    pub bitrate_kbps: Option<u32>,
    pub sample_rate: Option<u32>,
    pub lufs_label: Option<String>,
    pub offline: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullStatePayload {
    pub queue: Vec<TrackItem>,
    pub current_index: Option<usize>,
    pub current_track: Option<TrackItem>,
    pub playing: bool,
    pub loading: bool,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub volume: f32,
    pub muted: bool,
    pub shuffle: bool,
    pub repeat: Repeat,
    pub liked: bool,
    pub stream_badge: Option<StreamBadge>,
    pub lyrics: Option<LyricsResult>,
    pub settings: AppSettings,
    pub offline_ids: Vec<String>,
    pub halo_connected: bool,
    pub discord_status: DiscordStatus,
    pub sleep_timer_mode: Option<String>,
    pub sleep_timer_ends_at_ms: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressPayload {
    pub position_ms: u64,
    pub duration_ms: u64,
    pub playing: bool,
    pub loading: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumePayload {
    pub volume: f32,
    pub muted: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectrumPayload {
    pub bands: Vec<f32>,
    pub bass_energy: f32,
    pub level: f32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressPayload {
    pub total: usize,
    pub completed: usize,
    pub failed: usize,
    pub current_track_id: String,
    pub current_title: String,
    pub done: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EqPayload {
    pub enabled: bool,
    pub preset: String,
    pub gains: [f32; 10],
    pub preamp: f32,
    pub no_clip: bool,
    pub normalize: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToastPayload {
    pub kind: String,
    pub message: String,
}

enum SmtcMsg {
    SetEnabled(bool),
    SetTrack {
        title: String,
        artist: String,
        album: Option<String>,
        cover: Option<String>,
        secs: Option<u32>,
    },
    Start(Duration),
    Seeked {
        playing: bool,
        at: Duration,
    },
    Sync {
        playing: bool,
        loading: bool,
        pos: Duration,
    },
    SetDirect(bool),
    Shutdown,
}

#[derive(Clone)]
struct SmtcHandle {
    tx: Sender<SmtcMsg>,
}

impl SmtcHandle {
    fn spawn(audio: AudioHandle, ev_tx: Sender<MediaControlEvent>, enabled: bool) -> Self {
        let (tx, rx) = crossbeam_channel::unbounded::<SmtcMsg>();
        let _ = std::thread::Builder::new()
            .name("veluna-smtc".into())
            .spawn(move || {
                let direct = Direct::new(audio);
                let mut media = Media::new(None, ev_tx, direct, || {});
                media.set_enabled(enabled);
                while let Ok(msg) = rx.recv() {
                    match msg {
                        SmtcMsg::SetEnabled(on) => media.set_enabled(on),
                        SmtcMsg::SetTrack {
                            title,
                            artist,
                            album,
                            cover,
                            secs,
                        } => {
                            media.set_track(
                                &title,
                                &artist,
                                album.as_deref(),
                                cover.as_deref(),
                                secs,
                            );
                        }
                        SmtcMsg::Start(at) => media.start(at),
                        SmtcMsg::Seeked { playing, at } => media.seeked_to(playing, at),
                        SmtcMsg::Sync {
                            playing,
                            loading,
                            pos,
                        } => media.sync(playing, loading, pos),
                        SmtcMsg::SetDirect(open) => media.set_direct(open),
                        SmtcMsg::Shutdown => {
                            media.set_enabled(false);
                            break;
                        }
                    }
                }
            });
        Self { tx }
    }

    fn send(&self, msg: SmtcMsg) {
        let _ = self.tx.send(msg);
    }
}

struct PrefetchedStream {
    video_id: String,
    shared: Arc<Shared>,
    badge: StreamBadge,
}

struct RuntimeState {
    queue: Vec<TrackItem>,
    current_index: Option<usize>,
    loading: bool,
    active_shared: Option<Arc<Shared>>,
    stream_badge: Option<StreamBadge>,
    lyrics: Option<LyricsResult>,
    prefetched: Option<PrefetchedStream>,
    last_discord_key: Option<(String, bool, bool, bool)>,
    last_halo_lyric_idx: Option<usize>,
    sleep_timer_mode: Option<String>,
    sleep_timer_ends_at_ms: Option<u64>,
    scrobbled_gen: u64,
    track_started_unix_sec: u64,
    cached_offline_ids: Vec<String>,
    last_vol_save_ms: u64,
}

pub struct EngineState {
    pub ytm: Arc<YtMusicService>,
    pub audio: AudioHandle,
    pub playback: PlaybackController,
    pub halo: Arc<HaloIpcState>,
    discord: Option<Discord>,
    smtc: SmtcHandle,
    pub settings: Arc<Mutex<AppSettings>>,
    runtime: Arc<Mutex<RuntimeState>>,
    app_handle: Arc<Mutex<Option<AppHandle>>>,
    generation: Arc<AtomicU64>,
    pub quitting: Arc<AtomicBool>,
    pub data_dir: PathBuf,
    pub config_dir: PathBuf,
    pub downloads_dir: PathBuf,
    pub http: reqwest::Client,
}

impl EngineState {
    pub fn new() -> Arc<Self> {
        let dirs = directories::ProjectDirs::from("", "", "VelunaMusic");
        let data_dir = dirs
            .as_ref()
            .map(|d| d.data_dir().to_path_buf())
            .unwrap_or_else(|| PathBuf::from("."));
        let config_dir = dirs
            .as_ref()
            .map(|d| d.config_dir().to_path_buf())
            .unwrap_or_else(|| data_dir.clone());
        let downloads_dir = offline::default_downloads_dir(&data_dir);
        let _ = std::fs::create_dir_all(&data_dir);
        let _ = std::fs::create_dir_all(&config_dir);
        let _ = std::fs::create_dir_all(&downloads_dir);

        let mut settings = load_settings(&config_dir);
        if autostart::supported() {
            settings.autostart_enabled = autostart::is_enabled(AUTOSTART_REG_NAME);
        }

        let ytm = Arc::new(YtMusicService::new());
        ytm.set_cache_dir(data_dir.join("lyrics_cache"));
        if let Some(raw_cookies) = vault::get("ytm_full_cookies", &data_dir)
            .or_else(|| vault::get("ytm_cookies", &data_dir))
            .and_then(|b| String::from_utf8(b).ok())
        {
            let _ = ytm.set_cookies(&raw_cookies);
        }

        let (audio_ev_tx, audio_ev_rx) = crossbeam_channel::unbounded::<AudioEvent>();
        let dest = settings
            .output_device
            .as_deref()
            .map(Destination::parse)
            .unwrap_or_default();
        let initial_vol = if settings.muted { 0.0 } else { settings.volume };
        let audio = veluna_desktop_core::audio::spawn(initial_vol, true, dest, audio_ev_tx, || {});
        apply_audio_settings(&audio, &settings);

        let playback = PlaybackController::new();
        playback.set_volume(settings.volume, settings.muted);

        let (smtc_ev_tx, smtc_ev_rx) = crossbeam_channel::unbounded::<MediaControlEvent>();
        let smtc = SmtcHandle::spawn(audio.clone(), smtc_ev_tx, settings.smtc_enabled);

        let (halo_cmd_tx, halo_cmd_rx) = crossbeam_channel::unbounded::<HaloInboundCmd>();
        let mut halo_inner = HaloIpcState::new();
        halo_inner.start_background(halo_cmd_tx, Arc::new(|| {}), Some(AVATAR_PNG));
        let halo = Arc::new(halo_inner);
        let initial_offline = scan_offline_ids(&downloads_dir);
        let custom_discord = (!settings.discord_app_id.trim().is_empty())
            .then(|| settings.discord_app_id.trim().to_string());
        let discord = Discord::spawn_with_config(custom_discord, settings.discord_rpc_enabled);

        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .build()
            .unwrap_or_default();

        let engine = Arc::new(Self {
            ytm,
            audio,
            playback,
            halo,
            discord,
            smtc,
            settings: Arc::new(Mutex::new(settings)),
            runtime: Arc::new(Mutex::new(RuntimeState {
                queue: Vec::new(),
                current_index: None,
                loading: false,
                active_shared: None,
                stream_badge: None,
                lyrics: None,
                prefetched: None,
                last_discord_key: None,
                last_halo_lyric_idx: None,
                sleep_timer_mode: None,
                sleep_timer_ends_at_ms: None,
                scrobbled_gen: 0,
                track_started_unix_sec: 0,
                cached_offline_ids: initial_offline,
                last_vol_save_ms: 0,
            })),
            app_handle: Arc::new(Mutex::new(None)),
            generation: Arc::new(AtomicU64::new(0)),
            quitting: Arc::new(AtomicBool::new(false)),
            data_dir,
            config_dir,
            downloads_dir,
            http,
        });

        engine.spawn_coordinator(audio_ev_rx, smtc_ev_rx, halo_cmd_rx);
        engine.spawn_spectrum_stream();
        engine
    }

    pub fn attach_app(&self, handle: AppHandle) {
        if let Ok(mut g) = self.app_handle.lock() {
            *g = Some(handle);
        }
    }

    pub fn emit_event<T: Serialize + Clone>(&self, event: &str, payload: T) {
        if let Ok(guard) = self.app_handle.lock() {
            if let Some(app) = guard.as_ref() {
                let _ = app.emit(event, payload);
            }
        }
    }

    pub fn emit_toast(&self, kind: &str, message: impl Into<String>) {
        self.emit_event(
            "toast",
            ToastPayload {
                kind: kind.to_string(),
                message: message.into(),
            },
        );
    }

    pub fn discord_status(&self) -> DiscordStatus {
        let enabled = self.settings.lock().unwrap().discord_rpc_enabled;
        if !enabled {
            return DiscordStatus::Disabled;
        }
        self.discord
            .as_ref()
            .map(Discord::status)
            .unwrap_or(DiscordStatus::Disabled)
    }

    pub fn shutdown(&self) {
        self.quitting.store(true, Ordering::SeqCst);
        self.audio.set_spectrum(false);
        self.audio.send(AudioCmd::Stop);
        self.smtc.send(SmtcMsg::Shutdown);
        if let Some(d) = &self.discord {
            d.set(None);
            d.set_enabled(false);
        }
    }

    pub fn offline_ids(&self) -> Vec<String> {
        self.runtime.lock().unwrap().cached_offline_ids.clone()
    }

    pub fn refresh_offline_ids(&self) -> Vec<String> {
        let fresh = scan_offline_ids(&self.downloads_dir);
        if let Ok(mut rt) = self.runtime.lock() {
            rt.cached_offline_ids = fresh.clone();
        }
        fresh
    }

    pub fn find_offline_file(&self, video_id: &str) -> Option<PathBuf> {
        for ext in ["webm", "opus", "m4a", "mp3"] {
            let p = self.downloads_dir.join(format!("{video_id}.{ext}"));
            if p.is_file() {
                return Some(p);
            }
        }
        None
    }

    pub fn snapshot(&self) -> FullStatePayload {
        let snap = self.playback.snapshot();
        let settings = self.settings.lock().unwrap().clone();
        let rt = self.runtime.lock().unwrap();
        let current_track = rt.current_index.and_then(|i| rt.queue.get(i)).cloned();
        let liked = current_track
            .as_ref()
            .is_some_and(|t| settings.liked_tracks.iter().any(|l| l.id == t.id));
        let pos_ms = self.audio.status.position_smooth().as_millis() as u64;
        let dur_ms = self
            .audio
            .status
            .duration()
            .map(|d| d.as_millis() as u64)
            .or_else(|| current_track.as_ref().map(|t| t.duration_ms))
            .unwrap_or(snap.duration_ms);
        let sleep_mode = rt.sleep_timer_mode.clone();
        let sleep_ends = rt.sleep_timer_ends_at_ms;
        let discord_status = if !settings.discord_rpc_enabled {
            DiscordStatus::Disabled
        } else {
            self.discord
                .as_ref()
                .map(Discord::status)
                .unwrap_or(DiscordStatus::Disabled)
        };
        FullStatePayload {
            queue: rt.queue.clone(),
            current_index: rt.current_index,
            current_track,
            playing: self.audio.status.playing.load(Ordering::Relaxed),
            loading: rt.loading,
            position_ms: pos_ms.min(dur_ms.max(pos_ms)),
            duration_ms: dur_ms,
            volume: settings.volume,
            muted: settings.muted,
            shuffle: snap.shuffle,
            repeat: snap.repeat,
            liked,
            stream_badge: rt.stream_badge.clone(),
            lyrics: rt.lyrics.clone(),
            settings,
            offline_ids: rt.cached_offline_ids.clone(),
            halo_connected: self.halo.is_connected(),
            discord_status,
            sleep_timer_mode: sleep_mode,
            sleep_timer_ends_at_ms: sleep_ends,
        }
    }

    pub fn emit_full_state(&self) {
        self.emit_event("playback-state", self.snapshot());
    }

    pub fn set_queue_and_play(self: &Arc<Self>, tracks: Vec<TrackItem>, index: usize) {
        if tracks.is_empty() {
            return;
        }
        let idx = index.min(tracks.len() - 1);
        {
            let mut rt = self.runtime.lock().unwrap();
            rt.queue = tracks.clone();
            rt.current_index = Some(idx);
            rt.lyrics = None;
            rt.last_halo_lyric_idx = None;
        }
        let pb_tracks: Vec<_> = tracks.iter().map(Into::into).collect();
        self.playback.set_queue(pb_tracks, Some(idx));
        self.sync_halo_queue();
        self.emit_event("queue-updated", tracks);
        self.play_index(idx);
    }

    pub fn play_index(self: &Arc<Self>, index: usize) {
        let track = {
            let mut rt = self.runtime.lock().unwrap();
            if index >= rt.queue.len() {
                return;
            }
            if let Some(prev) = rt.active_shared.take() {
                prev.cancel();
            }
            rt.current_index = Some(index);
            rt.loading = true;
            rt.lyrics = None;
            rt.stream_badge = None;
            rt.last_halo_lyric_idx = None;
            rt.last_discord_key = None;
            rt.track_started_unix_sec = veluna_desktop_core::unix_secs();
            rt.queue[index].clone()
        };

        let play_gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.audio.status.wanted_gen.store(play_gen, Ordering::SeqCst);

        let crossfade_secs = self.settings.lock().unwrap().crossfade_secs;
        if crossfade_secs > 0 && self.audio.status.playing.load(Ordering::Relaxed) {
            self.audio.send(AudioCmd::Handoff);
        }
        self.audio.send(AudioCmd::Warm);

        // Update history & liked state
        {
            let mut settings = self.settings.lock().unwrap();
            let liked = settings.liked_tracks.iter().any(|t| t.id == track.id);
            self.playback.set_liked(liked);
            settings.history_tracks.retain(|t| t.id != track.id);
            settings.history_tracks.insert(0, track.clone());
            settings.history_tracks.truncate(150);
            save_settings(&self.config_dir, &settings);
        }

        let pb_tracks: Vec<_> = {
            let rt = self.runtime.lock().unwrap();
            rt.queue.iter().map(Into::into).collect()
        };
        self.playback.set_queue(pb_tracks, Some(index));
        self.smtc.send(SmtcMsg::SetTrack {
            title: track.title.clone(),
            artist: track.artist.clone(),
            album: (!track.album.is_empty()).then(|| track.album.clone()),
            cover: track.artwork_url.clone(),
            secs: (track.duration_ms > 0).then(|| (track.duration_ms / 1000) as u32),
        });
        self.smtc.send(SmtcMsg::SetDirect(true));
        self.halo.update_lyric(&HaloLyricPayload {
            current: String::new(),
            next: String::new(),
            line_start_ms: 0,
            line_end_ms: 0,
            synced: false,
        });
        self.push_halo_track(&track, 0, track.duration_ms, true);
        self.sync_halo_queue();
        self.sync_discord_now(Some(&track), 0, track.duration_ms, true, true);
        self.scrobble_now_playing(&track);
        self.emit_event("track-changed", &track);
        self.emit_full_state();

        // Spawn lyrics fetch
        let engine_lyr = Arc::clone(self);
        let track_lyr = track.clone();
        tauri::async_runtime::spawn(async move {
            let dur_sec = (track_lyr.duration_ms > 0).then(|| track_lyr.duration_ms / 1000);
            if let Ok(lyrics) = engine_lyr
                .ytm
                .get_lyrics(
                    &track_lyr.id,
                    Some(&track_lyr.title),
                    Some(&track_lyr.artist),
                    dur_sec,
                )
                .await
            {
                let still_current = engine_lyr.generation.load(Ordering::SeqCst) == play_gen;
                if still_current {
                    if let Ok(mut rt) = engine_lyr.runtime.lock() {
                        rt.lyrics = Some(lyrics.clone());
                    }
                    engine_lyr.emit_event("lyrics-updated", lyrics);
                }
            }
        });

        // Spawn audio resolve + playback
        let engine_play = Arc::clone(self);
        let track_play = track.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(err) = engine_play.resolve_and_start(play_gen, &track_play).await {
                if engine_play.generation.load(Ordering::SeqCst) == play_gen {
                    if let Ok(mut rt) = engine_play.runtime.lock() {
                        rt.loading = false;
                    }
                    engine_play.playback.set_playing(false);
                    engine_play.sync_halo_now_with_playing(Some(false));
                    engine_play.sync_discord_now(Some(&track_play), 0, track_play.duration_ms, false, true);
                    engine_play.emit_toast("error", format!("Không thể phát \"{}\": {err}", track_play.title));
                    engine_play.emit_full_state();
                }
            } else {
                engine_play.prefetch_next();
            }
        });
    }

    async fn resolve_and_start(
        self: &Arc<Self>,
        play_gen: u64,
        track: &TrackItem,
    ) -> anyhow::Result<()> {
        let cached_prefetch = {
            let mut rt = self.runtime.lock().unwrap();
            if rt
                .prefetched
                .as_ref()
                .is_some_and(|p| p.video_id == track.id)
            {
                rt.prefetched.take()
            } else {
                None
            }
        };

        let (shared, badge) = if let Some(p) = cached_prefetch {
            (p.shared, p.badge)
        } else if let Some(offline_path) = self.find_offline_file(&track.id) {
            let bytes = tokio::fs::read(&offline_path).await?;
            let ext = offline_path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("webm");
            let qinfo = QualityInfo::downloaded(ext, &bytes, track.duration_ms);
            let shared = Shared::from_bytes(bytes, track.duration_ms, None);
            shared.set_info(qinfo.clone());
            let badge = StreamBadge {
                codec: format!("{:?}", qinfo.codec).to_uppercase(),
                itag: None,
                bitrate_kbps: qinfo.kbps,
                sample_rate: qinfo.sample_rate,
                lufs_label: self.active_lufs_label(),
                offline: true,
            };
            (shared, badge)
        } else {
            let (shared, badge) = self.prepare_remote_stream(&track.id, track.duration_ms, false).await?;
            (shared, badge)
        };

        if self.generation.load(Ordering::SeqCst) != play_gen {
            shared.cancel();
            return Ok(());
        }

        let shared_dec = Arc::clone(&shared);
        let decoder = tokio::task::spawn_blocking(move || stream::decoder(shared_dec, false))
            .await
            .map_err(|e| anyhow::anyhow!("Decoder join error: {e}"))??;

        if self.generation.load(Ordering::SeqCst) != play_gen {
            shared.cancel();
            return Ok(());
        }

        {
            let mut rt = self.runtime.lock().unwrap();
            rt.active_shared = Some(Arc::clone(&shared));
            rt.stream_badge = Some(badge);
            rt.loading = false;
        }
        self.audio.send(AudioCmd::Start {
            generation: play_gen,
            decoder,
            shared,
            at: Duration::ZERO,
        });
        self.playback.set_playing(true);
        self.smtc.send(SmtcMsg::Start(Duration::ZERO));
        self.emit_full_state();
        Ok(())
    }

    async fn prepare_remote_stream(
        &self,
        video_id: &str,
        fallback_duration_ms: u64,
        head_only: bool,
    ) -> anyhow::Result<(Arc<Shared>, StreamBadge)> {
        let info: StreamInfo = self
            .ytm
            .resolve_stream(video_id, false)
            .await
            .map_err(|e| anyhow::anyhow!(e.to_string()))?;

        let ua = InnerTubeClientKind::VisionOs.user_agent().to_string();
        let dur_ms = info.duration_ms.unwrap_or(fallback_duration_ms);
        let loudness_db = info.loudness_db.map(|v| v as f32);

        let (shared, media) = if !info.hls_segments.is_empty() {
            let starts: Vec<f64> = (0..info.hls_segments.len()).map(|i| i as f64 * 5.0).collect();
            let s = Shared::segmented(starts, dur_ms, loudness_db, head_only);
            (s, StreamMedia::Segments(info.hls_segments.clone()))
        } else {
            let total = match info.content_length.filter(|&n| n > 0) {
                Some(n) => n,
                None => self.probe_content_length(&info.url, &ua).await?,
            };
            let opus = info.codec.to_ascii_lowercase().contains("opus")
                || info.mime_type.to_ascii_lowercase().contains("webm");
            let s = Shared::new(total, dur_ms, loudness_db, opus, head_only);
            (s, StreamMedia::File(info.url.clone()))
        };

        let codec_enum = if info.codec.to_ascii_lowercase().contains("opus") {
            Codec::Opus
        } else if info.codec.to_ascii_lowercase().contains("mp3") {
            Codec::Mp3
        } else {
            Codec::Aac
        };
        shared.set_info(QualityInfo::new(
            codec_enum,
            (info.itag > 0).then_some(info.itag),
            (info.bitrate_kbps > 0).then_some(info.bitrate_kbps),
            Origin::Stream,
        ));

        let http = self.http.clone();
        let shared_dl = Arc::clone(&shared);
        let ytm_refresh = Arc::clone(&self.ytm);
        let vid_refresh = video_id.to_string();
        let refresh: stream::Refresh = Arc::new(move || {
            let ytm = Arc::clone(&ytm_refresh);
            let vid = vid_refresh.clone();
            Box::pin(async move {
                let fresh = ytm
                    .refresh_stream(&vid)
                    .await
                    .map_err(|e| anyhow::anyhow!(e.to_string()))?;
                if !fresh.hls_segments.is_empty() {
                    Ok(StreamMedia::Segments(fresh.hls_segments))
                } else {
                    Ok(StreamMedia::File(fresh.url))
                }
            })
        });

        tauri::async_runtime::spawn(async move {
            stream::download(http, media, ua, shared_dl, Some(refresh)).await;
        });

        let codec_label = match codec_enum {
            Codec::Opus => "OPUS",
            Codec::Aac => "AAC",
            Codec::Mp3 => "MP3",
            Codec::Unknown => "AUDIO",
        };
        let badge = StreamBadge {
            codec: codec_label.to_string(),
            itag: (info.itag > 0).then_some(info.itag),
            bitrate_kbps: (info.bitrate_kbps > 0).then_some(info.bitrate_kbps),
            sample_rate: (info.sample_rate > 0).then_some(info.sample_rate),
            lufs_label: self.active_lufs_label(),
            offline: false,
        };
        Ok((shared, badge))
    }

    async fn probe_content_length(&self, url: &str, ua: &str) -> anyhow::Result<u64> {
        let resp = self
            .http
            .get(format!("{url}&range=0-0"))
            .header("User-Agent", ua)
            .send()
            .await?;
        if let Some(cr) = resp
            .headers()
            .get(reqwest::header::CONTENT_RANGE)
            .and_then(|v| v.to_str().ok())
        {
            if let Some(total) = cr.rsplit('/').next().and_then(|s| s.parse::<u64>().ok()) {
                if total > 0 {
                    return Ok(total);
                }
            }
        }
        if let Some(cl) = resp.content_length().filter(|&n| n > 0) {
            return Ok(cl);
        }
        anyhow::bail!("Không xác định được kích thước luồng âm thanh")
    }

    fn active_lufs_label(&self) -> Option<String> {
        let norm = self.settings.lock().unwrap().normalize.clone();
        match norm.as_str() {
            "normal" | "1" => Some("-14 LUFS".to_string()),
            "quiet" => Some("-19 LUFS".to_string()),
            _ => None,
        }
    }

    pub fn prefetch_next(self: &Arc<Self>) {
        let next_track = {
            let rt = self.runtime.lock().unwrap();
            let Some(idx) = rt.current_index else { return };
            let next_idx = idx + 1;
            if next_idx >= rt.queue.len() {
                return;
            }
            let cand = rt.queue[next_idx].clone();
            if rt
                .prefetched
                .as_ref()
                .is_some_and(|p| p.video_id == cand.id)
                || self.find_offline_file(&cand.id).is_some()
            {
                return;
            }
            cand
        };

        let engine = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            if let Ok((shared, badge)) = engine
                .prepare_remote_stream(&next_track.id, next_track.duration_ms, true)
                .await
            {
                if let Ok(mut rt) = engine.runtime.lock() {
                    if let Some(old) = rt.prefetched.replace(PrefetchedStream {
                        video_id: next_track.id,
                        shared,
                        badge,
                    }) {
                        old.shared.cancel();
                    }
                }
            }
        });
    }

    pub fn toggle_play(&self) {
        let playing = self.audio.status.playing.load(Ordering::Relaxed);
        if playing {
            self.pause();
        } else {
            self.resume();
        }
    }

    pub fn pause(&self) {
        self.audio.send(AudioCmd::Pause);
        self.playback.set_playing(false);
        self.sync_halo_now_with_playing(Some(false));
        let (track, pos_ms, dur_ms) = self.current_track_timing();
        self.sync_discord_now(track.as_ref(), pos_ms, dur_ms, false, true);
        self.emit_full_state();
    }

    pub fn resume(&self) {
        self.audio.send(AudioCmd::Resume);
        self.playback.set_playing(true);
        self.sync_halo_now_with_playing(Some(true));
        let (track, pos_ms, dur_ms) = self.current_track_timing();
        self.sync_discord_now(track.as_ref(), pos_ms, dur_ms, true, true);
        self.emit_full_state();
    }

    fn current_track_timing(&self) -> (Option<TrackItem>, u64, u64) {
        let track = {
            let rt = self.runtime.lock().unwrap();
            rt.current_index.and_then(|i| rt.queue.get(i)).cloned()
        };
        let pos_ms = self.audio.status.position_smooth().as_millis() as u64;
        let dur_ms = self
            .audio
            .status
            .duration()
            .map(|d| d.as_millis() as u64)
            .or_else(|| track.as_ref().map(|t| t.duration_ms))
            .unwrap_or(0);
        (track, pos_ms, dur_ms)
    }

    pub fn seek_to(&self, position_ms: u64) {
        let dur = Duration::from_millis(position_ms);
        self.audio.send(AudioCmd::Seek(dur));
        let playing = self.audio.status.playing.load(Ordering::Relaxed);
        self.smtc.send(SmtcMsg::Seeked { playing, at: dur });
        let dur_ms = self
            .audio
            .status
            .duration()
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        if let Some(track) = {
            let rt = self.runtime.lock().unwrap();
            rt.current_index.and_then(|i| rt.queue.get(i)).cloned()
        } {
            let effective_dur = if dur_ms > 0 { dur_ms } else { track.duration_ms };
            self.push_halo_track(&track, position_ms, effective_dur, playing);
            self.sync_discord_now(Some(&track), position_ms, effective_dur, playing, true);
        }
        self.emit_event(
            "progress",
            ProgressPayload {
                position_ms,
                duration_ms: dur_ms,
                playing,
                loading: false,
            },
        );
    }

    pub fn set_sleep_timer(&self, mode: &str) {
        let clean = mode.trim().to_ascii_lowercase();
        let mut rt = self.runtime.lock().unwrap();
        match clean.as_str() {
            "" | "off" | "none" | "0" => {
                rt.sleep_timer_mode = None;
                rt.sleep_timer_ends_at_ms = None;
                self.audio.status.stop_at_end.store(false, Ordering::Relaxed);
                self.audio.send(AudioCmd::SleepAt(None));
                drop(rt);
                self.emit_toast("info", "Đã tắt hẹn giờ ngủ");
            }
            "end_of_track" | "end" => {
                rt.sleep_timer_mode = Some("end_of_track".to_string());
                rt.sleep_timer_ends_at_ms = None;
                self.audio.status.stop_at_end.store(true, Ordering::Relaxed);
                self.audio.send(AudioCmd::SleepAt(None));
                drop(rt);
                self.emit_toast("success", "Sẽ tạm dừng sau khi kết thúc bài hiện tại");
            }
            mins_str => {
                if let Ok(mins) = mins_str.parse::<u64>() {
                    let clamped = mins.clamp(1, 240);
                    let dur = Duration::from_secs(clamped * 60);
                    let ends_at = veluna_desktop_core::unix_ms() + dur.as_millis() as u64;
                    rt.sleep_timer_mode = Some(format!("{clamped}m"));
                    rt.sleep_timer_ends_at_ms = Some(ends_at);
                    self.audio.status.stop_at_end.store(false, Ordering::Relaxed);
                    self.audio.send(AudioCmd::SleepAt(Some(Instant::now() + dur)));
                    drop(rt);
                    self.emit_toast("success", format!("Hẹn giờ ngủ sau {clamped} phút"));
                } else {
                    drop(rt);
                    return;
                }
            }
        }
        self.emit_full_state();
    }

    pub fn next_track(self: &Arc<Self>) {
        let snap = self.playback.snapshot();
        let (len, cur, repeat, shuffle) = {
            let rt = self.runtime.lock().unwrap();
            (rt.queue.len(), rt.current_index, snap.repeat, snap.shuffle)
        };
        if len == 0 {
            return;
        }
        let next = match (cur, repeat) {
            (Some(i), Repeat::One) => Some(i),
            (Some(i), _) if shuffle && len > 1 => {
                let tick = veluna_desktop_core::unix_ms() as usize;
                let mut cand = (i + 1 + (tick % (len - 1))) % len;
                if cand == i {
                    cand = (i + 1) % len;
                }
                Some(cand)
            }
            (Some(i), _) if i + 1 < len => Some(i + 1),
            (Some(_), Repeat::All) => Some(0),
            (None, _) => Some(0),
            _ => None,
        };
        if let Some(n) = next {
            self.play_index(n);
            return;
        }
        let autoplay = self.settings.lock().unwrap().autoplay;
        let seed = {
            let rt = self.runtime.lock().unwrap();
            rt.current_index.and_then(|i| rt.queue.get(i)).cloned()
        };
        if autoplay {
            if let Some(track) = seed {
                let engine = Arc::clone(self);
                tauri::async_runtime::spawn(async move {
                    if let Ok(up) = engine.ytm.get_up_next(Some(&track.id), None, true, None).await {
                        let existing: HashSet<String> = {
                            let rt = engine.runtime.lock().unwrap();
                            rt.queue.iter().map(|t| t.id.clone()).collect()
                        };
                        let new_items: Vec<TrackItem> = up
                            .tracks
                            .into_iter()
                            .filter(|t| !existing.contains(&t.video_id))
                            .map(ytm_track_to_item)
                            .collect();
                        if !new_items.is_empty() {
                            let start_idx = {
                                let mut rt = engine.runtime.lock().unwrap();
                                let idx = rt.queue.len();
                                rt.queue.extend(new_items);
                                idx
                            };
                            engine.sync_halo_queue();
                            engine.play_index(start_idx);
                        }
                    }
                });
            }
        }
    }

    pub fn prev_track(self: &Arc<Self>) {
        let pos_ms = self.audio.status.position_smooth().as_millis() as u64;
        if pos_ms > 3500 {
            self.seek_to(0);
            return;
        }
        let snap = self.playback.snapshot();
        let prev = {
            let rt = self.runtime.lock().unwrap();
            let len = rt.queue.len();
            match rt.current_index {
                Some(i) if i > 0 => Some(i - 1),
                Some(_) if snap.repeat == Repeat::All && len > 0 => Some(len - 1),
                Some(0) => Some(0),
                _ => None,
            }
        };
        if let Some(p) = prev {
            self.play_index(p);
        }
    }

    pub fn set_volume(&self, volume: f32) {
        let v = volume.clamp(0.0, 1.0);
        let now = veluna_desktop_core::unix_ms();
        let should_save = {
            let mut rt = self.runtime.lock().unwrap();
            if now.saturating_sub(rt.last_vol_save_ms) >= 400 {
                rt.last_vol_save_ms = now;
                true
            } else {
                false
            }
        };
        {
            let mut s = self.settings.lock().unwrap();
            s.volume = v;
            if v > 0.0 && s.muted {
                s.muted = false;
            }
            if should_save {
                save_settings(&self.config_dir, &s);
            }
        }
        self.audio.set_volume(v);
        self.playback.set_volume(v, false);
        self.emit_event("volume-changed", VolumePayload { volume: v, muted: false });
    }

    pub fn toggle_mute(&self) {
        let (vol, muted) = {
            let mut s = self.settings.lock().unwrap();
            s.muted = !s.muted;
            let res = (s.volume, s.muted);
            save_settings(&self.config_dir, &s);
            res
        };
        self.audio.set_volume(if muted { 0.0 } else { vol });
        self.playback.set_volume(vol, muted);
        self.emit_full_state();
    }

    pub fn toggle_shuffle(&self) {
        let snap = self.playback.snapshot();
        self.playback.set_mode(!snap.shuffle, snap.repeat);
        self.sync_halo_now_with_playing(None);
        self.emit_full_state();
    }

    pub fn cycle_repeat(&self) {
        let snap = self.playback.snapshot();
        self.playback.set_mode(snap.shuffle, snap.repeat.next());
        self.sync_halo_now_with_playing(None);
        self.emit_full_state();
    }

    pub fn toggle_like(&self, track_opt: Option<TrackItem>) {
        let target = track_opt.or_else(|| {
            let rt = self.runtime.lock().unwrap();
            rt.current_index.and_then(|i| rt.queue.get(i)).cloned()
        });
        let Some(track) = target else { return };
        let now_liked = {
            let mut s = self.settings.lock().unwrap();
            if let Some(pos) = s.liked_tracks.iter().position(|t| t.id == track.id) {
                s.liked_tracks.remove(pos);
                save_settings(&self.config_dir, &s);
                false
            } else {
                s.liked_tracks.insert(0, track.clone());
                save_settings(&self.config_dir, &s);
                true
            }
        };
        let is_current = {
            let rt = self.runtime.lock().unwrap();
            rt.current_index
                .and_then(|i| rt.queue.get(i))
                .is_some_and(|t| t.id == track.id)
        };
        if is_current {
            self.playback.set_liked(now_liked);
            self.sync_halo_now_with_playing(None);
        }
        if self.ytm.has_auth_cookies() {
            let ytm = Arc::clone(&self.ytm);
            let vid = track.id.clone();
            tauri::async_runtime::spawn(async move {
                let _ = ytm.set_song_like(&vid, now_liked).await;
            });
        }
        self.emit_full_state();
    }

    pub fn enqueue(&self, track: TrackItem, play_next: bool) {
        let queue_clone = {
            let mut rt = self.runtime.lock().unwrap();
            if play_next {
                let insert_at = rt.current_index.map_or(0, |i| (i + 1).min(rt.queue.len()));
                rt.queue.insert(insert_at, track);
            } else {
                rt.queue.push(track);
            }
            rt.queue.clone()
        };
        let cur = self.runtime.lock().unwrap().current_index;
        let pb: Vec<_> = queue_clone.iter().map(Into::into).collect();
        self.playback.set_queue(pb, cur);
        self.sync_halo_queue();
        self.emit_event("queue-updated", queue_clone);
        self.emit_full_state();
    }

    pub fn remove_queue_index(&self, index: usize) {
        let queue_clone = {
            let mut rt = self.runtime.lock().unwrap();
            if index >= rt.queue.len() {
                return;
            }
            rt.queue.remove(index);
            if let Some(cur) = rt.current_index {
                if index < cur {
                    rt.current_index = Some(cur - 1);
                } else if index == cur && cur >= rt.queue.len() {
                    rt.current_index = rt.queue.len().checked_sub(1);
                }
            }
            rt.queue.clone()
        };
        let cur = self.runtime.lock().unwrap().current_index;
        let pb: Vec<_> = queue_clone.iter().map(Into::into).collect();
        self.playback.set_queue(pb, cur);
        self.sync_halo_queue();
        self.emit_event("queue-updated", queue_clone);
        self.emit_full_state();
    }

    pub fn move_queue_item(&self, from: usize, to: usize) {
        let queue_clone = {
            let mut rt = self.runtime.lock().unwrap();
            if from >= rt.queue.len() || to >= rt.queue.len() || from == to {
                return;
            }
            let item = rt.queue.remove(from);
            rt.queue.insert(to, item);
            if let Some(cur) = rt.current_index {
                if cur == from {
                    rt.current_index = Some(to);
                } else if from < cur && to >= cur {
                    rt.current_index = Some(cur - 1);
                } else if from > cur && to <= cur {
                    rt.current_index = Some(cur + 1);
                }
            }
            rt.queue.clone()
        };
        let cur = self.runtime.lock().unwrap().current_index;
        let pb: Vec<_> = queue_clone.iter().map(Into::into).collect();
        self.playback.set_queue(pb, cur);
        self.sync_halo_queue();
        self.emit_event("queue-updated", queue_clone);
        self.emit_full_state();
    }

    pub fn clear_queue(&self) {
        let queue_clone = {
            let mut rt = self.runtime.lock().unwrap();
            if let Some(cur) = rt.current_index.and_then(|i| rt.queue.get(i).cloned()) {
                rt.queue = vec![cur];
                rt.current_index = Some(0);
            } else {
                rt.queue.clear();
                rt.current_index = None;
            }
            rt.queue.clone()
        };
        let cur = self.runtime.lock().unwrap().current_index;
        let pb: Vec<_> = queue_clone.iter().map(Into::into).collect();
        self.playback.set_queue(pb, cur);
        self.sync_halo_queue();
        self.emit_event("queue-updated", queue_clone);
        self.emit_full_state();
    }

    pub fn apply_settings_update(&self, next: AppSettings) {
        let prev = self.settings.lock().unwrap().clone();

        let audio_changed = prev.normalize != next.normalize
            || prev.crossfade_secs != next.crossfade_secs
            || prev.crossfade_style != next.crossfade_style
            || prev.gapless != next.gapless
            || (prev.playback_speed - next.playback_speed).abs() > 0.001
            || prev.keep_pitch != next.keep_pitch
            || prev.pitch_semitones != next.pitch_semitones
            || prev.eq_enabled != next.eq_enabled
            || prev.eq_gains != next.eq_gains
            || (prev.eq_preamp - next.eq_preamp).abs() > 0.01
            || prev.eq_no_clip != next.eq_no_clip;

        if audio_changed {
            apply_audio_settings(&self.audio, &next);
        }

        if prev.smtc_enabled != next.smtc_enabled {
            self.smtc.send(SmtcMsg::SetEnabled(next.smtc_enabled));
        }

        let discord_changed = prev.discord_rpc_enabled != next.discord_rpc_enabled
            || prev.discord_app_id != next.discord_app_id
            || prev.discord_show_buttons != next.discord_show_buttons
            || prev.discord_hide_when_paused != next.discord_hide_when_paused;

        if discord_changed {
            if let Some(d) = &self.discord {
                let custom_id = (!next.discord_app_id.trim().is_empty())
                    .then(|| next.discord_app_id.trim().to_string());
                d.set_app_id(custom_id);
                d.set_enabled(next.discord_rpc_enabled);
            }
        }

        if prev.autostart_enabled != next.autostart_enabled && autostart::supported() {
            if let Err(e) = autostart::set_enabled(next.autostart_enabled, AUTOSTART_REG_NAME) {
                self.emit_toast("error", format!("Không thể cập nhật khởi động cùng Windows: {e}"));
            }
        }

        if prev.output_device != next.output_device {
            let dest = next
                .output_device
                .as_deref()
                .map(Destination::parse)
                .unwrap_or_default();
            self.audio.send(AudioCmd::SetDestination(dest));
        }

        let halo_changed = prev.halo_ipc_enabled != next.halo_ipc_enabled
            || prev.accent_color != next.accent_color;

        {
            let mut guard = self.settings.lock().unwrap();
            *guard = next.clone();
            save_settings(&self.config_dir, &guard);
        }

        if halo_changed {
            if !next.halo_ipc_enabled {
                self.halo.clear_playback();
            } else {
                self.sync_halo_now_with_playing(None);
                self.sync_halo_queue();
            }
        }

        if discord_changed {
            let (track, pos_ms, dur_ms) = self.current_track_timing();
            let playing = self.audio.status.playing.load(Ordering::Relaxed);
            self.sync_discord_now(track.as_ref(), pos_ms, dur_ms, playing, true);
        }

        if audio_changed {
            self.emit_event(
                "eq-updated",
                EqPayload {
                    enabled: next.eq_enabled,
                    preset: next.eq_preset,
                    gains: next.eq_gains,
                    preamp: next.eq_preamp,
                    no_clip: next.eq_no_clip,
                    normalize: next.normalize,
                },
            );
        }
        self.emit_full_state();
    }

    fn sync_discord_now(
        &self,
        track_opt: Option<&TrackItem>,
        pos_ms: u64,
        dur_ms: u64,
        playing: bool,
        force: bool,
    ) {
        let Some(ref d) = self.discord else { return };
        let (enabled, show_buttons, hide_when_paused) = {
            let s = self.settings.lock().unwrap();
            (
                s.discord_rpc_enabled,
                s.discord_show_buttons,
                s.discord_hide_when_paused,
            )
        };
        if !enabled {
            d.set(None);
            return;
        }
        let Some(track) = track_opt else {
            d.set(None);
            return;
        };
        let key = (track.id.clone(), playing, show_buttons, hide_when_paused);
        let should_send = if force {
            if let Ok(mut rt) = self.runtime.lock() {
                rt.last_discord_key = Some(key);
            }
            true
        } else {
            let mut rt = self.runtime.lock().unwrap();
            if rt.last_discord_key.as_ref() != Some(&key) {
                rt.last_discord_key = Some(key);
                true
            } else {
                false
            }
        };
        if !should_send {
            return;
        }
        if !playing && hide_when_paused {
            d.set(None);
            return;
        }
        let now = veluna_desktop_core::unix_ms() as i64;
        let start_ms = now - pos_ms as i64;
        let end_ms = (dur_ms > 0).then(|| start_ms + dur_ms as i64);
        let card = Card::for_veluna(
            &track.id,
            &track.title,
            &track.artist,
            (!track.album.is_empty()).then_some(track.album.as_str()),
            track.artwork_url.as_deref(),
            start_ms,
            end_ms,
            !playing,
            show_buttons,
        );
        d.set(Some(card));
    }

    fn scrobble_now_playing(&self, track: &TrackItem) {
        let (lb_tok, lfm_k, lfm_s, lfm_sk) = {
            let s = self.settings.lock().unwrap();
            (
                s.listenbrainz_token.clone(),
                s.lastfm_api_key.clone(),
                s.lastfm_api_secret.clone(),
                s.lastfm_session_key.clone(),
            )
        };
        if lb_tok.trim().is_empty() && lfm_sk.trim().is_empty() {
            return;
        }
        let http = self.http.clone();
        let t = track.clone();
        tauri::async_runtime::spawn(async move {
            if !lb_tok.trim().is_empty() {
                let _ = scrobble::submit_listenbrainz(
                    &http,
                    &lb_tok,
                    "playing_now",
                    &t.artist,
                    &t.title,
                    (!t.album.is_empty()).then_some(t.album.as_str()),
                    t.duration_ms,
                    None,
                )
                .await;
            }
            if !lfm_sk.trim().is_empty() {
                let _ = scrobble::submit_lastfm(
                    &http,
                    &lfm_k,
                    &lfm_s,
                    &lfm_sk,
                    "track.updateNowPlaying",
                    &t.artist,
                    &t.title,
                    (!t.album.is_empty()).then_some(t.album.as_str()),
                    None,
                )
                .await;
            }
        });
    }

    fn maybe_scrobble_complete(&self, track: &TrackItem, pos_ms: u64, dur_ms: u64) {
        let threshold_ms = if dur_ms > 0 {
            (dur_ms / 2).min(240_000).max(15_000)
        } else {
            30_000
        };
        if pos_ms < threshold_ms {
            return;
        }
        let cur_gen = self.generation.load(Ordering::SeqCst);
        let started_ts = {
            let mut rt = self.runtime.lock().unwrap();
            if rt.scrobbled_gen == cur_gen {
                return;
            }
            rt.scrobbled_gen = cur_gen;
            rt.track_started_unix_sec
        };
        let (lb_tok, lfm_k, lfm_s, lfm_sk) = {
            let s = self.settings.lock().unwrap();
            (
                s.listenbrainz_token.clone(),
                s.lastfm_api_key.clone(),
                s.lastfm_api_secret.clone(),
                s.lastfm_session_key.clone(),
            )
        };
        if lb_tok.trim().is_empty() && lfm_sk.trim().is_empty() {
            return;
        }
        let http = self.http.clone();
        let t = track.clone();
        tauri::async_runtime::spawn(async move {
            if !lb_tok.trim().is_empty() {
                let _ = scrobble::submit_listenbrainz(
                    &http,
                    &lb_tok,
                    "single",
                    &t.artist,
                    &t.title,
                    (!t.album.is_empty()).then_some(t.album.as_str()),
                    t.duration_ms,
                    Some(started_ts),
                )
                .await;
            }
            if !lfm_sk.trim().is_empty() {
                let _ = scrobble::submit_lastfm(
                    &http,
                    &lfm_k,
                    &lfm_s,
                    &lfm_sk,
                    "track.scrobble",
                    &t.artist,
                    &t.title,
                    (!t.album.is_empty()).then_some(t.album.as_str()),
                    Some(started_ts),
                )
                .await;
            }
        });
    }

    fn sync_halo_queue(&self) {
        if !self.settings.lock().unwrap().halo_ipc_enabled {
            return;
        }
        let items: Vec<HaloQueueItem> = {
            let rt = self.runtime.lock().unwrap();
            let start = rt.current_index.map(|i| i + 1).unwrap_or(0);
            rt.queue
                .iter()
                .enumerate()
                .skip(start)
                .take(5)
                .map(|(i, t)| HaloQueueItem {
                    index: i as i32,
                    id: t.id.clone(),
                    title: t.title.clone(),
                    artist: t.artist.clone(),
                })
                .collect()
        };
        self.halo.update_queue(&items);
    }

    fn sync_halo_now_with_playing(&self, playing_override: Option<bool>) {
        let track_opt = {
            let rt = self.runtime.lock().unwrap();
            rt.current_index.and_then(|i| rt.queue.get(i)).cloned()
        };
        if let Some(track) = track_opt {
            let playing = playing_override
                .unwrap_or_else(|| self.audio.status.playing.load(Ordering::Relaxed));
            let pos_ms = self.audio.status.position_smooth().as_millis() as u64;
            let dur_ms = self
                .audio
                .status
                .duration()
                .map(|d| d.as_millis() as u64)
                .unwrap_or(track.duration_ms);
            self.push_halo_track(&track, pos_ms, dur_ms, playing);
        }
    }

    fn push_halo_track(&self, track: &TrackItem, pos_ms: u64, dur_ms: u64, playing: bool) {
        let (enabled, accent_color, liked) = {
            let s = self.settings.lock().unwrap();
            if !s.halo_ipc_enabled {
                return;
            }
            (
                true,
                s.accent_color.clone(),
                s.liked_tracks.iter().any(|t| t.id == track.id),
            )
        };
        if !enabled {
            return;
        }
        let snap = self.playback.snapshot();
        self.halo.update_track(HaloTrackPayload {
            id: track.id.clone(),
            title: track.title.clone(),
            artist: track.artist.clone(),
            album: track.album.clone(),
            repeat: snap.repeat.as_str().to_string(),
            accent_hex: accent_color,
            artwork: track.artwork_url.clone(),
            duration_ms: dur_ms as i64,
            position_ms: pos_ms as i64,
            playing,
            liked,
            shuffle: snap.shuffle,
        });
    }

    fn has_visible_window(&self) -> bool {
        let guard = match self.app_handle.lock() {
            Ok(g) => g,
            Err(_) => return false,
        };
        let Some(app) = guard.as_ref() else {
            return false;
        };
        for label in ["main", "mini"] {
            if let Some(w) = app.get_webview_window(label) {
                let visible = w.is_visible().unwrap_or(false);
                let minimized = w.is_minimized().unwrap_or(false);
                if visible && !minimized {
                    return true;
                }
            }
        }
        false
    }

    fn spawn_spectrum_stream(self: &Arc<Self>) {
        let engine = Arc::clone(self);
        let _ = std::thread::Builder::new()
            .name("veluna-spectrum".into())
            .spawn(move || {
                let mut was_on = false;
                loop {
                    if engine.quitting.load(Ordering::Relaxed) {
                        engine.audio.set_spectrum(false);
                        break;
                    }
                    let playing = engine.audio.status.playing.load(Ordering::Relaxed);
                    let want_spectrum = playing && engine.has_visible_window() && {
                        let s = engine.settings.lock().unwrap();
                        s.visualizer_style != "off" || s.ambient_enabled
                    };
                    if want_spectrum != was_on {
                        engine.audio.set_spectrum(want_spectrum);
                        was_on = want_spectrum;
                        if !want_spectrum {
                            engine.emit_event(
                                "audio-spectrum",
                                SpectrumPayload {
                                    bands: vec![0.0; 48],
                                    bass_energy: 0.0,
                                    level: 0.0,
                                },
                            );
                        }
                    }
                    if want_spectrum {
                        let (bands, bass_energy) = engine.audio.status.spectrum_snapshot();
                        let level = engine.audio.status.level();
                        engine.emit_event(
                            "audio-spectrum",
                            SpectrumPayload {
                                bands,
                                bass_energy,
                                level,
                            },
                        );
                        std::thread::sleep(Duration::from_millis(28));
                    } else {
                        std::thread::sleep(Duration::from_millis(220));
                    }
                }
            });
    }

    fn spawn_coordinator(
        self: &Arc<Self>,
        audio_ev_rx: Receiver<AudioEvent>,
        smtc_ev_rx: Receiver<MediaControlEvent>,
        halo_cmd_rx: Receiver<HaloInboundCmd>,
    ) {
        let engine = Arc::clone(self);
        let _ = std::thread::Builder::new()
            .name("veluna-coordinator".into())
            .spawn(move || {
                let mut last_tick = Instant::now();
                let mut last_halo_heartbeat = Instant::now();
                let mut was_playing = false;
                loop {
                    if engine.quitting.load(Ordering::Relaxed) {
                        break;
                    }
                    // 1. Drain AudioEvents
                    while let Ok(ev) = audio_ev_rx.try_recv() {
                        match ev {
                            AudioEvent::Started { generation } => {
                                if generation == engine.generation.load(Ordering::SeqCst) {
                                    engine.playback.set_playing(true);
                                    engine.emit_full_state();
                                }
                            }
                            AudioEvent::Ending { generation } => {
                                if generation == engine.generation.load(Ordering::SeqCst)
                                    && !engine.audio.status.stop_at_end.load(Ordering::Relaxed)
                                {
                                    engine.next_track();
                                }
                            }
                            AudioEvent::Finished { generation } => {
                                if generation == engine.generation.load(Ordering::SeqCst) {
                                    if engine.audio.status.stop_at_end.swap(false, Ordering::Relaxed) {
                                        if let Ok(mut rt) = engine.runtime.lock() {
                                            rt.sleep_timer_mode = None;
                                            rt.sleep_timer_ends_at_ms = None;
                                        }
                                        engine.pause();
                                        engine.emit_toast("info", "Đã dừng phát nhạc theo hẹn giờ ngủ");
                                    } else {
                                        engine.next_track();
                                    }
                                }
                            }
                            AudioEvent::Error(msg) => {
                                engine.emit_toast("error", msg);
                            }
                            AudioEvent::Interrupted {
                                generation,
                                failure,
                                ..
                            } => {
                                if generation == engine.generation.load(Ordering::SeqCst) {
                                    engine.emit_toast("warning", failure.reason);
                                }
                            }
                            _ => {}
                        }
                    }

                    // 2. Drain SMTC events
                    while let Ok(ev) = smtc_ev_rx.try_recv() {
                        match ev {
                            MediaControlEvent::Play => engine.resume(),
                            MediaControlEvent::Pause | MediaControlEvent::Stop => engine.pause(),
                            MediaControlEvent::Toggle => engine.toggle_play(),
                            MediaControlEvent::Next => engine.next_track(),
                            MediaControlEvent::Previous => engine.prev_track(),
                            MediaControlEvent::SetPosition(p) => {
                                engine.seek_to(p.0.as_millis() as u64)
                            }
                            _ => {}
                        }
                    }

                    // 3. Drain HaloIsland IPC inbound commands
                    while let Ok(cmd) = halo_cmd_rx.try_recv() {
                        match cmd.cmd.as_str() {
                            "toggle" | "play_pause" => engine.toggle_play(),
                            "play" => engine.resume(),
                            "pause" => engine.pause(),
                            "next" => {
                                engine.halo.trigger_crossfade(1);
                                engine.next_track();
                            }
                            "prev" | "previous" => {
                                engine.halo.trigger_crossfade(-1);
                                engine.prev_track();
                            }
                            "like" | "toggle_like" => engine.toggle_like(None),
                            "shuffle" | "toggle_shuffle" => engine.toggle_shuffle(),
                            "repeat" | "cycle_repeat" => engine.cycle_repeat(),
                            "seek" | "seek_ms" => {
                                if let Some(ms) = cmd.position_ms {
                                    engine.seek_to(ms.max(0) as u64);
                                }
                            }
                            "play_queue_item" | "play_queue_index" | "play_index" => {
                                if let Some(idx) = cmd.index.filter(|&i| i >= 0) {
                                    engine.play_index(idx as usize);
                                }
                            }
                            "focus_window" | "show" | "restore" | "focus" => {
                                if let Ok(guard) = engine.app_handle.lock() {
                                    if let Some(app) = guard.as_ref() {
                                        crate::show_or_recreate_main_window(app);
                                        engine.halo.update_window_minimized(false);
                                    }
                                }
                            }
                            _ => {}
                        }
                    }

                    // 4. Periodic 200ms progress & integrations sync
                    if last_tick.elapsed() >= Duration::from_millis(200) {
                        last_tick = Instant::now();
                        let playing = engine.audio.status.playing.load(Ordering::Relaxed);
                        let pos_dur = engine.audio.status.position_smooth();
                        let pos_ms = pos_dur.as_millis() as u64;

                        // Clear expired sleep timer UI badge
                        let sleep_expired = {
                            let mut rt = engine.runtime.lock().unwrap();
                            if let Some(ends) = rt.sleep_timer_ends_at_ms {
                                if veluna_desktop_core::unix_ms() >= ends {
                                    rt.sleep_timer_mode = None;
                                    rt.sleep_timer_ends_at_ms = None;
                                    true
                                } else {
                                    false
                                }
                            } else {
                                false
                            }
                        };
                        if sleep_expired {
                            engine.emit_toast("info", "Đã dừng phát nhạc theo hẹn giờ ngủ");
                            engine.emit_full_state();
                        }

                        let (track_opt, loading, dur_ms, lyrics_opt) = {
                            let rt = engine.runtime.lock().unwrap();
                            let t = rt.current_index.and_then(|i| rt.queue.get(i)).cloned();
                            let d = engine
                                .audio
                                .status
                                .duration()
                                .map(|d| d.as_millis() as u64)
                                .or_else(|| t.as_ref().map(|x| x.duration_ms))
                                .unwrap_or(0);
                            (t, rt.loading, d, rt.lyrics.clone())
                        };

                        if playing || was_playing {
                            was_playing = playing;
                            engine.playback.set_position(pos_ms, dur_ms);
                            engine.smtc.send(SmtcMsg::Sync {
                                playing,
                                loading,
                                pos: pos_dur,
                            });
                            engine.emit_event(
                                "progress",
                                ProgressPayload {
                                    position_ms: pos_ms,
                                    duration_ms: dur_ms,
                                    playing,
                                    loading,
                                },
                            );

                            if let Some(ref track) = track_opt {
                                if engine.halo.is_connected()
                                    && last_halo_heartbeat.elapsed() >= Duration::from_millis(1500)
                                {
                                    last_halo_heartbeat = Instant::now();
                                    engine.push_halo_track(track, pos_ms, dur_ms, playing);
                                }
                                engine.sync_discord_now(Some(track), pos_ms, dur_ms, playing, false);
                                if playing {
                                    engine.maybe_scrobble_complete(track, pos_ms, dur_ms);
                                }

                                // Sync active lyric line to HaloIsland
                                if let Some(ref lyr) = lyrics_opt {
                                    if lyr.has_time_sync && !lyr.lines.is_empty() {
                                        let offset = engine.settings.lock().unwrap().lyrics_offset_ms;
                                        let adj_ms = (pos_ms as i64 + offset).max(0) as u64;
                                        let active_idx = lyr
                                            .lines
                                            .iter()
                                            .rposition(|l| l.start_ms <= adj_ms);
                                        if let Some(idx) = active_idx {
                                            let changed = {
                                                let mut rt = engine.runtime.lock().unwrap();
                                                if rt.last_halo_lyric_idx != Some(idx) {
                                                    rt.last_halo_lyric_idx = Some(idx);
                                                    true
                                                } else {
                                                    false
                                                }
                                            };
                                            if changed {
                                                let cur = &lyr.lines[idx];
                                                let nxt = lyr
                                                    .lines
                                                    .get(idx + 1)
                                                    .map(|l| l.text.clone())
                                                    .unwrap_or_default();
                                                engine.halo.update_lyric(&HaloLyricPayload {
                                                    current: cur.text.clone(),
                                                    next: nxt,
                                                    line_start_ms: cur.start_ms as i64,
                                                    line_end_ms: cur.end_ms as i64,
                                                    synced: true,
                                                });
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    std::thread::sleep(Duration::from_millis(35));
                }
            });
    }
}

pub fn apply_audio_settings(audio: &AudioHandle, settings: &AppSettings) {
    let norm = Normalize::from_key(&settings.normalize);
    audio.set_normalize(norm);
    let cf = settings.crossfade_secs.min(12);
    audio.set_crossfade(cf);
    audio.set_crossfade_style(CrossfadeStyle::from_key(&settings.crossfade_style));
    audio.set_gapless(settings.gapless && cf == 0);
    audio.set_speed(settings.playback_speed.clamp(0.5, 2.0));
    audio.set_keep_pitch(settings.keep_pitch);
    audio.set_pitch(settings.pitch_semitones.clamp(-6, 6));

    let mut gains = settings.eq_gains;
    if settings.eq_enabled && settings.eq_preamp.abs() > 0.01 {
        for g in &mut gains {
            *g = (*g + settings.eq_preamp).clamp(-12.0, 12.0);
        }
    }
    audio.set_eq(settings.eq_enabled, &gains, settings.eq_no_clip);
}

pub fn ytm_track_to_item(t: veluna_core::ytmusic::models::YtmTrack) -> TrackItem {
    let art = if !t.artwork_url.is_empty() {
        Some(t.artwork_url)
    } else if !t.thumbnail.is_empty() {
        Some(t.thumbnail)
    } else {
        t.thumbnails.into_iter().last()
    };
    TrackItem {
        id: t.video_id,
        title: t.title,
        artist: t.artist_text,
        album: t.album.as_ref().map(|a| a.name.clone()).unwrap_or_default(),
        duration_ms: t.duration_sec.unwrap_or(0) * 1000,
        artwork_url: art,
        artist_id: t.artists.first().and_then(|a| a.id.clone()),
        album_id: t.album.and_then(|a| a.id),
        is_offline: false,
    }
}

pub fn storage_dir_bytes(dir: &Path) -> u64 {
    veluna_desktop_core::fs_cache::dir_size(dir)
}

fn scan_offline_ids(downloads_dir: &Path) -> Vec<String> {
    let mut out = HashSet::new();
    if let Ok(entries) = std::fs::read_dir(downloads_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    if stem.len() == 11 {
                        out.insert(stem.to_string());
                    }
                }
            }
        }
    }
    let mut list: Vec<String> = out.into_iter().collect();
    list.sort();
    list
}
