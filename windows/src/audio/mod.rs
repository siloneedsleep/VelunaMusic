pub mod eq;
pub mod limiter;
pub mod opus;
pub mod ytdlp;

use bytes::Bytes;
use crossbeam_channel::{unbounded, Receiver, Sender};
use rodio::{DeviceSinkBuilder, MixerDeviceSink, Player, Source};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use veluna_core::offline::OfflineStore;
use veluna_core::ytmusic::models::{LyricsResult, StreamInfo};
use veluna_core::ytmusic::{normalize_video_id, shared_service};

use crate::discord_rpc::{DiscordPresencePayload, DiscordRpc};
use crate::halo_ipc::{HaloIpcState, HaloLyricPayload, HaloQueueItem, HaloTrackPayload};
use crate::smtc::{SmtcPayload, SmtcState};

const FIRST_BLOCK: u64 = 64 * 1024;
const BLOCK_SIZE: u64 = 256 * 1024;
const RANGE_WORKERS: usize = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerTrack {
    pub id: String,
    #[serde(default)]
    pub video_id: Option<String>,
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub artwork: Option<String>,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub is_explicit: bool,
    #[serde(default)]
    pub codec: Option<String>,
    #[serde(default)]
    pub bitrate_kbps: Option<u32>,
    #[serde(default)]
    pub loudness_db: Option<f64>,
}

impl PlayerTrack {
    pub fn resolved_video_id(&self) -> Option<String> {
        if let Some(ref vid) = self.video_id {
            if let Some(norm) = normalize_video_id(vid) {
                return Some(norm.to_string());
            }
        }
        normalize_video_id(&self.id).map(str::to_string)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EqSettingsPayload {
    pub enabled: bool,
    pub gains: [f32; 10],
    pub preamp_db: f32,
    pub no_clip: bool,
    pub normalize: bool,
    pub limiter: bool,
}

impl Default for EqSettingsPayload {
    fn default() -> Self {
        Self {
            enabled: false,
            gains: [0.0; 10],
            preamp_db: 0.0,
            no_clip: true,
            normalize: true,
            limiter: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStateSnapshot {
    pub track: Option<PlayerTrack>,
    pub playing: bool,
    pub buffering: bool,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub volume: f32,
    pub muted: bool,
    pub shuffle: bool,
    pub repeat: String,
    pub autoplay: bool,
    pub liked: bool,
    pub queue: Vec<PlayerTrack>,
    pub current_index: i32,
    pub eq: EqSettingsPayload,
    pub codec_label: String,
    pub error: Option<String>,
}

// ------------------------------------------------------------------- Parallel HTTP Range Buffer

struct BufferInner {
    blocks: Vec<Option<Bytes>>,
    in_flight: Vec<bool>,
    want: usize,
    error: Option<String>,
    cancelled: bool,
}

struct SharedRangeBuffer {
    inner: Mutex<BufferInner>,
    ready: Condvar,
    total: u64,
}

fn block_start(idx: usize) -> u64 {
    if idx == 0 {
        0
    } else {
        FIRST_BLOCK + (idx as u64 - 1) * BLOCK_SIZE
    }
}

fn block_of(pos: u64) -> usize {
    if pos < FIRST_BLOCK {
        0
    } else {
        1 + ((pos - FIRST_BLOCK) / BLOCK_SIZE) as usize
    }
}

fn block_count(total: u64) -> usize {
    if total == 0 {
        0
    } else {
        block_of(total - 1) + 1
    }
}

impl SharedRangeBuffer {
    fn new(total: u64) -> Arc<Self> {
        let n = block_count(total);
        Arc::new(Self {
            inner: Mutex::new(BufferInner {
                blocks: vec![None; n],
                in_flight: vec![false; n],
                want: 0,
                error: None,
                cancelled: false,
            }),
            ready: Condvar::new(),
            total,
        })
    }

    fn cancel(&self) {
        if let Ok(mut g) = self.inner.lock() {
            g.cancelled = true;
            self.ready.notify_all();
        }
    }

    fn claim(&self) -> Option<usize> {
        let mut g = self.inner.lock().ok()?;
        if g.cancelled || g.error.is_some() {
            return None;
        }
        let n = g.blocks.len();
        let start = g.want.min(n.saturating_sub(1));
        for i in (start..n).chain(0..start) {
            if g.blocks[i].is_none() && !g.in_flight[i] {
                g.in_flight[i] = true;
                return Some(i);
            }
        }
        None
    }

    fn put(&self, idx: usize, data: Bytes) {
        if let Ok(mut g) = self.inner.lock() {
            g.blocks[idx] = Some(data);
            g.in_flight[idx] = false;
            self.ready.notify_all();
        }
    }

    fn fail(&self, msg: String) {
        if let Ok(mut g) = self.inner.lock() {
            if g.error.is_none() {
                g.error = Some(msg);
            }
            self.ready.notify_all();
        }
    }
}

struct HttpRangeReader {
    shared: Arc<SharedRangeBuffer>,
    pos: u64,
}

impl HttpRangeReader {
    fn new(shared: Arc<SharedRangeBuffer>) -> Self {
        Self { shared, pos: 0 }
    }

    fn block_at(&self, idx: usize) -> io::Result<Bytes> {
        let mut g = self
            .shared
            .inner
            .lock()
            .map_err(|_| io::Error::other("buffer lock poisoned"))?;
        g.want = idx;
        loop {
            if let Some(b) = &g.blocks[idx] {
                return Ok(b.clone());
            }
            if let Some(err) = &g.error {
                return Err(io::Error::other(err.clone()));
            }
            if g.cancelled {
                return Err(io::Error::other("stream cancelled"));
            }
            g = self
                .shared
                .ready
                .wait(g)
                .map_err(|_| io::Error::other("buffer wait failed"))?;
        }
    }
}

impl Drop for HttpRangeReader {
    fn drop(&mut self) {
        self.shared.cancel();
    }
}

impl Read for HttpRangeReader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if out.is_empty() || self.pos >= self.shared.total {
            return Ok(0);
        }
        let idx = block_of(self.pos);
        let block = self.block_at(idx)?;
        let off = (self.pos - block_start(idx)) as usize;
        if off >= block.len() {
            return Ok(0);
        }
        let n = out.len().min(block.len() - off);
        out[..n].copy_from_slice(&block[off..off + n]);
        self.pos += n as u64;
        Ok(n)
    }
}

impl Seek for HttpRangeReader {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        let total = self.shared.total as i64;
        let next = match to {
            SeekFrom::Start(p) => p as i64,
            SeekFrom::End(off) => total + off,
            SeekFrom::Current(off) => self.pos as i64 + off,
        };
        if next < 0 {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "seek before 0"));
        }
        self.pos = next as u64;
        Ok(self.pos)
    }
}

async fn probe_content_length(
    http: &reqwest::Client,
    url: &str,
    ua: &str,
) -> Result<u64, String> {
    let sep = if url.contains('?') { '&' } else { '?' };
    let resp = http
        .get(format!("{url}{sep}range=0-0"))
        .header("User-Agent", ua)
        .send()
        .await
        .map_err(|e| e.without_url().to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    if let Some(cr) = resp
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.rsplit_once('/'))
        .and_then(|(_, t)| t.parse::<u64>().ok())
    {
        return Ok(cr);
    }
    if let Some(cl) = resp.content_length() {
        if cl > 1 {
            return Ok(cl);
        }
    }
    let head = http
        .head(url)
        .header("User-Agent", ua)
        .send()
        .await
        .map_err(|e| e.without_url().to_string())?;
    head.content_length()
        .filter(|&n| n > 0)
        .ok_or_else(|| "Missing audio content length".to_string())
}

fn spawn_range_workers(
    http: reqwest::Client,
    primary_url: String,
    fallback_url: Option<String>,
    ua: String,
    shared: Arc<SharedRangeBuffer>,
) {
    let active_url = Arc::new(Mutex::new(primary_url));
    let fallback = Arc::new(fallback_url);
    for _ in 0..RANGE_WORKERS {
        let http = http.clone();
        let active_url = Arc::clone(&active_url);
        let fallback = Arc::clone(&fallback);
        let ua = ua.clone();
        let shared = Arc::clone(&shared);
        tauri::async_runtime::spawn(async move {
            while let Some(idx) = shared.claim() {
                let start = block_start(idx);
                let end = (block_start(idx + 1).min(shared.total)).saturating_sub(1);
                let mut ok_bytes: Option<Bytes> = None;
                let mut last_err = String::new();
                for attempt in 0..4 {
                    let url = active_url.lock().map(|g| g.clone()).unwrap_or_default();
                    let sep = if url.contains('?') { '&' } else { '?' };
                    let req_url = format!("{url}{sep}range={start}-{end}");
                    let res = tokio::time::timeout(
                        Duration::from_secs(18),
                        http.get(&req_url).header("User-Agent", &ua).send(),
                    )
                    .await;
                    match res {
                        Ok(Ok(resp)) if resp.status().is_success() => {
                            match tokio::time::timeout(Duration::from_secs(20), resp.bytes()).await {
                                Ok(Ok(b)) if !b.is_empty() => {
                                    ok_bytes = Some(b);
                                    break;
                                }
                                Ok(Ok(_)) => last_err = "Empty range response".into(),
                                Ok(Err(e)) => last_err = e.without_url().to_string(),
                                Err(_) => last_err = "Range body timeout".into(),
                            }
                        }
                        Ok(Ok(resp)) => {
                            last_err = format!("HTTP {}", resp.status());
                            if let Some(ref fb) = *fallback {
                                if let Ok(mut g) = active_url.lock() {
                                    if *g != *fb {
                                        *g = fb.clone();
                                    }
                                }
                            }
                        }
                        Ok(Err(e)) => {
                            last_err = e.without_url().to_string();
                            if let Some(ref fb) = *fallback {
                                if let Ok(mut g) = active_url.lock() {
                                    if *g != *fb {
                                        *g = fb.clone();
                                    }
                                }
                            }
                        }
                        Err(_) => last_err = "Range request timeout".into(),
                    }
                    if attempt < 3 {
                        tokio::time::sleep(Duration::from_millis(200 * (attempt + 1))).await;
                    }
                }
                match ok_bytes {
                    Some(b) => shared.put(idx, b),
                    None => {
                        shared.fail(last_err);
                        break;
                    }
                }
            }
        });
    }
}

// ------------------------------------------------------------------- Track Decoder + DSP Pipeline

enum TrackDecoder {
    Rodio(Box<dyn Source<Item = f32> + Send>),
    Opus(Box<opus::OpusSource>),
}

impl Iterator for TrackDecoder {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        match self {
            Self::Rodio(s) => s.next(),
            Self::Opus(o) => o.next(),
        }
    }
}

impl Source for TrackDecoder {
    fn current_span_len(&self) -> Option<usize> {
        match self {
            Self::Rodio(s) => s.current_span_len(),
            Self::Opus(o) => o.current_span_len(),
        }
    }
    fn channels(&self) -> rodio::ChannelCount {
        match self {
            Self::Rodio(s) => s.channels(),
            Self::Opus(o) => o.channels(),
        }
    }
    fn sample_rate(&self) -> rodio::SampleRate {
        match self {
            Self::Rodio(s) => s.sample_rate(),
            Self::Opus(o) => o.sample_rate(),
        }
    }
    fn total_duration(&self) -> Option<Duration> {
        match self {
            Self::Rodio(s) => s.total_duration(),
            Self::Opus(o) => o.total_duration(),
        }
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), rodio::source::SeekError> {
        match self {
            Self::Rodio(s) => s.try_seek(pos),
            Self::Opus(o) => o.try_seek(pos),
        }
    }
}

struct DspSource {
    inner: TrackDecoder,
    eq: eq::Eq,
    limiter: limiter::Limiter,
    normalize_on: Arc<AtomicBool>,
    loudness_db: Option<f32>,
    norm_gain: f32,
    channels: usize,
    ch_idx: usize,
    fade_in_samples: usize,
    fade_in_total: usize,
}

impl DspSource {
    fn new(
        inner: TrackDecoder,
        eq_params: Arc<eq::EqParams>,
        limiter_on: Arc<AtomicBool>,
        normalize_on: Arc<AtomicBool>,
        loudness_db: Option<f32>,
    ) -> Self {
        let rate = inner.sample_rate().get();
        let channels = inner.channels().get();
        let eq = eq::Eq::new(eq_params, rate, channels);
        let limiter = limiter::Limiter::new(limiter_on, rate, channels);
        let target_norm = compute_norm_gain(normalize_on.load(Ordering::Relaxed), loudness_db);
        let fade_in_total = ((rate as usize * 8) / 1000) * (channels as usize);
        Self {
            inner,
            eq,
            limiter,
            normalize_on,
            loudness_db,
            norm_gain: target_norm,
            channels: channels.max(1) as usize,
            ch_idx: 0,
            fade_in_samples: 0,
            fade_in_total: fade_in_total.max(1),
        }
    }
}

fn compute_norm_gain(enabled: bool, loudness_db: Option<f32>) -> f32 {
    if !enabled {
        return 1.0;
    }
    let Some(ldb) = loudness_db else {
        return 1.0;
    };
    let adjust_db = (-ldb).clamp(-12.0, 6.0);
    10f32.powf(adjust_db / 20.0)
}

impl Iterator for DspSource {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let mut s = self.inner.next()?;
        let ch = self.ch_idx;
        if ch == 0 {
            let want = compute_norm_gain(self.normalize_on.load(Ordering::Relaxed), self.loudness_db);
            self.norm_gain += (want - self.norm_gain) * 0.002;
        }
        s *= self.norm_gain;
        s = self.eq.process(s, ch);
        s = self.limiter.process(s, ch);
        if self.fade_in_samples < self.fade_in_total {
            s *= self.fade_in_samples as f32 / self.fade_in_total as f32;
            self.fade_in_samples += 1;
        }
        self.ch_idx = (ch + 1) % self.channels;
        Some(s)
    }
}

impl Source for DspSource {
    fn current_span_len(&self) -> Option<usize> {
        self.inner.current_span_len()
    }
    fn channels(&self) -> rodio::ChannelCount {
        self.inner.channels()
    }
    fn sample_rate(&self) -> rodio::SampleRate {
        self.inner.sample_rate()
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), rodio::source::SeekError> {
        self.fade_in_samples = 0;
        self.ch_idx = 0;
        self.inner.try_seek(pos)
    }
}

// ------------------------------------------------------------------- Audio Output Thread

enum OutputCmd {
    Load {
        generation: u64,
        source: DspSource,
        duration_ms: u64,
        autoplay: bool,
    },
    Pause,
    Resume,
    Stop,
    Seek(Duration),
    SetVolume(f32),
}

enum OutputEvent {
    Started { generation: u64, duration_ms: u64 },
    Finished { generation: u64 },
    Error(String),
}

struct OutputStatus {
    position_ms: AtomicU64,
    duration_ms: AtomicU64,
    playing: AtomicBool,
    generation: AtomicU64,
}

impl Default for OutputStatus {
    fn default() -> Self {
        Self {
            position_ms: AtomicU64::new(0),
            duration_ms: AtomicU64::new(0),
            playing: AtomicBool::new(false),
            generation: AtomicU64::new(0),
        }
    }
}

fn spawn_audio_thread(
    cmd_rx: Receiver<OutputCmd>,
    evt_tx: Sender<OutputEvent>,
    status: Arc<OutputStatus>,
) {
    let _ = std::thread::Builder::new()
        .name("veluna-audio-engine".to_string())
        .spawn(move || {
            let mut sink_handle: Option<MixerDeviceSink> = None;
            let mut player: Option<Player> = None;
            let mut current_gen: u64 = 0;
            let mut has_track = false;
            let mut volume: f32 = 1.0;

            let ensure_player = |sink_handle: &mut Option<MixerDeviceSink>,
                                 player: &mut Option<Player>,
                                 vol: f32|
             -> Result<(), String> {
                if player.is_some() {
                    return Ok(());
                }
                let mixer_sink = DeviceSinkBuilder::open_default_sink()
                    .map_err(|e| format!("Audio device unavailable: {e}"))?;
                let p = Player::connect_new(mixer_sink.mixer());
                p.set_volume(vol);
                *sink_handle = Some(mixer_sink);
                *player = Some(p);
                Ok(())
            };

            loop {
                match cmd_rx.recv_timeout(Duration::from_millis(80)) {
                    Ok(cmd) => match cmd {
                        OutputCmd::Load {
                            generation,
                            source,
                            duration_ms,
                            autoplay,
                        } => {
                            if let Err(err) = ensure_player(&mut sink_handle, &mut player, volume) {
                                let _ = evt_tx.send(OutputEvent::Error(err));
                                continue;
                            }
                            if let Some(ref p) = player {
                                p.stop();
                                p.set_volume(volume);
                                let source_dur = source
                                    .total_duration()
                                    .map(|d| d.as_millis() as u64)
                                    .filter(|&d| d > 0)
                                    .unwrap_or(duration_ms);
                                p.append(source);
                                if autoplay {
                                    p.play();
                                } else {
                                    p.pause();
                                }
                                current_gen = generation;
                                has_track = true;
                                status.generation.store(generation, Ordering::Relaxed);
                                status.position_ms.store(0, Ordering::Relaxed);
                                status.duration_ms.store(source_dur, Ordering::Relaxed);
                                status.playing.store(autoplay, Ordering::Relaxed);
                                let _ = evt_tx.send(OutputEvent::Started {
                                    generation,
                                    duration_ms: source_dur,
                                });
                            }
                        }
                        OutputCmd::Pause => {
                            if let Some(ref p) = player {
                                p.pause();
                            }
                            status.playing.store(false, Ordering::Relaxed);
                        }
                        OutputCmd::Resume => {
                            if let Some(ref p) = player {
                                p.play();
                                status.playing.store(!p.empty(), Ordering::Relaxed);
                            }
                        }
                        OutputCmd::Stop => {
                            if let Some(ref p) = player {
                                p.stop();
                            }
                            has_track = false;
                            status.playing.store(false, Ordering::Relaxed);
                            status.position_ms.store(0, Ordering::Relaxed);
                        }
                        OutputCmd::Seek(pos) => {
                            if let Some(ref p) = player {
                                if p.try_seek(pos).is_ok() {
                                    status
                                        .position_ms
                                        .store(pos.as_millis() as u64, Ordering::Relaxed);
                                }
                            }
                        }
                        OutputCmd::SetVolume(vol) => {
                            volume = vol.clamp(0.0, 1.0);
                            if let Some(ref p) = player {
                                p.set_volume(volume);
                            }
                        }
                    },
                    Err(crossbeam_channel::RecvTimeoutError::Timeout) => {}
                    Err(crossbeam_channel::RecvTimeoutError::Disconnected) => break,
                }

                if let Some(ref p) = player {
                    if has_track {
                        if p.empty() {
                            has_track = false;
                            status.playing.store(false, Ordering::Relaxed);
                            let _ = evt_tx.send(OutputEvent::Finished {
                                generation: current_gen,
                            });
                        } else {
                            let pos_ms = p.get_pos().as_millis() as u64;
                            status.position_ms.store(pos_ms, Ordering::Relaxed);
                            status.playing.store(!p.is_paused(), Ordering::Relaxed);
                        }
                    }
                }
            }
        });
}

// ------------------------------------------------------------------- High-Level AudioEngine (Tauri State)

struct EngineInner {
    queue: Vec<PlayerTrack>,
    current_index: i32,
    shuffle: bool,
    repeat: String,
    autoplay: bool,
    volume: f32,
    muted: bool,
    liked: bool,
    accent_hex: String,
    buffering: bool,
    codec_label: String,
    error: Option<String>,
    generation: u64,
    eq_settings: EqSettingsPayload,
    current_lyrics: Option<LyricsResult>,
    last_synced_lyric_idx: i32,
    prefetched: HashMap<String, StreamInfo>,
}

impl Default for EngineInner {
    fn default() -> Self {
        Self {
            queue: Vec::new(),
            current_index: -1,
            shuffle: false,
            repeat: "off".to_string(),
            autoplay: true,
            volume: 0.85,
            muted: false,
            liked: false,
            accent_hex: "#38bdf8".to_string(),
            buffering: false,
            codec_label: String::new(),
            error: None,
            generation: 0,
            eq_settings: EqSettingsPayload::default(),
            current_lyrics: None,
            last_synced_lyric_idx: -2,
            prefetched: HashMap::new(),
        }
    }
}

pub struct AudioEngine {
    inner: Arc<Mutex<EngineInner>>,
    cmd_tx: Sender<OutputCmd>,
    status: Arc<OutputStatus>,
    eq_params: Arc<eq::EqParams>,
    limiter_on: Arc<AtomicBool>,
    normalize_on: Arc<AtomicBool>,
    app: Mutex<Option<AppHandle>>,
}

impl Default for AudioEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl AudioEngine {
    pub fn new() -> Self {
        let (cmd_tx, cmd_rx) = unbounded();
        let (evt_tx, evt_rx) = unbounded();
        let status = Arc::new(OutputStatus::default());
        spawn_audio_thread(cmd_rx, evt_tx, Arc::clone(&status));

        let engine = Self {
            inner: Arc::new(Mutex::new(EngineInner::default())),
            cmd_tx,
            status,
            eq_params: Arc::new(eq::EqParams::default()),
            limiter_on: Arc::new(AtomicBool::new(true)),
            normalize_on: Arc::new(AtomicBool::new(true)),
            app: Mutex::new(None),
        };
        engine.spawn_event_pump(evt_rx);
        engine
    }

    pub fn attach_app(&self, app: AppHandle) {
        if let Ok(mut g) = self.app.lock() {
            *g = Some(app);
        }
    }

    fn app_handle(&self) -> Option<AppHandle> {
        self.app.lock().ok().and_then(|g| g.clone())
    }

    fn spawn_event_pump(&self, evt_rx: Receiver<OutputEvent>) {
        let inner = Arc::clone(&self.inner);
        let status = Arc::clone(&self.status);
        let cmd_tx = self.cmd_tx.clone();
        let eq_params = Arc::clone(&self.eq_params);
        let limiter_on = Arc::clone(&self.limiter_on);
        let normalize_on = Arc::clone(&self.normalize_on);

        tauri::async_runtime::spawn(async move {
            let mut last_tick = Instant::now();
            loop {
                while let Ok(evt) = evt_rx.try_recv() {
                    match evt {
                        OutputEvent::Started {
                            generation,
                            duration_ms,
                        } => {
                            if let Ok(mut g) = inner.lock() {
                                if g.generation == generation {
                                    g.buffering = false;
                                    g.error = None;
                                    let cur_idx = g.current_index;
                                    if cur_idx >= 0 {
                                        if let Some(t) = g.queue.get_mut(cur_idx as usize) {
                                            if duration_ms > 0 {
                                                t.duration_ms = duration_ms;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        OutputEvent::Finished { generation } => {
                            let should_advance = inner
                                .lock()
                                .ok()
                                .is_some_and(|g| g.generation == generation);
                            if should_advance {
                                // Handled via emitted event / internal next trigger below
                                let _ = (
                                    &cmd_tx,
                                    &eq_params,
                                    &limiter_on,
                                    &normalize_on,
                                );
                            }
                        }
                        OutputEvent::Error(msg) => {
                            if let Ok(mut g) = inner.lock() {
                                g.buffering = false;
                                g.error = Some(msg);
                            }
                        }
                    }
                }
                if last_tick.elapsed() >= Duration::from_millis(250) {
                    last_tick = Instant::now();
                    let _ = status.position_ms.load(Ordering::Relaxed);
                }
                tokio::time::sleep(Duration::from_millis(80)).await;
            }
        });
    }

    pub fn start_progress_loop(self: &Arc<Self>) {
        let engine = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let mut last_gen: u64 = 0;
            let mut was_playing = false;
            loop {
                tokio::time::sleep(Duration::from_millis(250)).await;
                let playing = engine.status.playing.load(Ordering::Relaxed);
                let pos_ms = engine.status.position_ms.load(Ordering::Relaxed);
                let dur_ms = engine.status.duration_ms.load(Ordering::Relaxed);
                let active_gen = engine.status.generation.load(Ordering::Relaxed);

                let (is_finished, snap_changed) = {
                    let g = engine.inner.lock().ok();
                    let cur_gen = g.as_ref().map_or(0, |x| x.generation);
                    let buffering = g.as_ref().is_some_and(|x| x.buffering);
                    let finished = !playing
                        && was_playing
                        && !buffering
                        && cur_gen == active_gen
                        && cur_gen > 0
                        && dur_ms > 2000
                        && pos_ms + 1500 >= dur_ms;
                    (finished, playing != was_playing || cur_gen != last_gen)
                };

                if is_finished {
                    was_playing = false;
                    engine.handle_track_ended().await;
                    continue;
                }

                if playing || snap_changed {
                    was_playing = playing;
                    last_gen = active_gen;
                    if let Some(app) = engine.app_handle() {
                        let _ = app.emit(
                            "progress",
                            serde_json::json!({
                                "positionMs": pos_ms,
                                "durationMs": dur_ms,
                                "playing": playing,
                            }),
                        );
                    }
                    engine.sync_lyric_line_for_position(pos_ms);
                    if snap_changed {
                        engine.push_native_bridges();
                    }
                }
            }
        });
    }

    fn sync_lyric_line_for_position(&self, pos_ms: u64) {
        let update = {
            let Ok(mut g) = self.inner.lock() else {
                return;
            };
            let idx = {
                let Some(ref lyr) = g.current_lyrics else {
                    return;
                };
                if !lyr.has_time_sync || lyr.lines.is_empty() {
                    return;
                }
                match lyr.lines.binary_search_by_key(&pos_ms, |l| l.start_ms) {
                    Ok(i) => i as i32,
                    Err(0) => -1,
                    Err(i) => (i - 1) as i32,
                }
            };
            if idx == g.last_synced_lyric_idx {
                return;
            }
            g.last_synced_lyric_idx = idx;
            if idx < 0 {
                None
            } else {
                let lyr = g.current_lyrics.as_ref().unwrap();
                let cur = &lyr.lines[idx as usize];
                let next_txt = lyr
                    .lines
                    .get((idx + 1) as usize)
                    .map(|l| l.text.clone())
                    .unwrap_or_default();
                Some(HaloLyricPayload {
                    current: cur.text.clone(),
                    next: next_txt,
                    line_start_ms: cur.start_ms as i64,
                    line_end_ms: cur.end_ms as i64,
                    synced: true,
                })
            }
        };

        if let (Some(payload), Some(app)) = (update, self.app_handle()) {
            app.state::<HaloIpcState>().update_lyric(&payload);
        }
    }

    async fn handle_track_ended(self: &Arc<Self>) {
        let (repeat, cur_idx, len, shuffle, autoplay, last_vid) = {
            let Ok(g) = self.inner.lock() else {
                return;
            };
            let vid = g
                .queue
                .get(g.current_index as usize)
                .and_then(|t| t.resolved_video_id());
            (
                g.repeat.clone(),
                g.current_index,
                g.queue.len() as i32,
                g.shuffle,
                g.autoplay,
                vid,
            )
        };
        if repeat == "one" && cur_idx >= 0 {
            let _ = self.play_queue_index(cur_idx as usize).await;
            return;
        }
        if len == 0 {
            return;
        }
        let next_idx = if shuffle && len > 1 {
            let seed = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(1, |d| d.subsec_nanos() as i32);
            let mut pick = seed.abs() % len;
            if pick == cur_idx {
                pick = (pick + 1) % len;
            }
            Some(pick as usize)
        } else if cur_idx + 1 < len {
            Some((cur_idx + 1) as usize)
        } else if repeat == "all" {
            Some(0)
        } else {
            None
        };

        if let Some(idx) = next_idx {
            let _ = self.play_queue_index(idx).await;
            return;
        }

        if autoplay {
            if let Some(vid) = last_vid {
                if let Ok(up_next) = shared_service()
                    .get_up_next(Some(&vid), None, true, None)
                    .await
                {
                    let new_tracks: Vec<PlayerTrack> = up_next
                        .tracks
                        .into_iter()
                        .filter(|t| t.video_id != vid)
                        .take(12)
                        .map(|t| PlayerTrack {
                            id: format!("ytmusic://{}", t.video_id),
                            video_id: Some(t.video_id),
                            title: t.title,
                            artist: t.artist_text,
                            album: t.album.map(|a| a.name).unwrap_or_default(),
                            artwork: Some(t.thumbnail).filter(|s| !s.is_empty()),
                            duration_ms: t.duration_sec.unwrap_or(0) * 1000,
                            source: "ytmusic".to_string(),
                            is_explicit: t.is_explicit,
                            codec: None,
                            bitrate_kbps: None,
                            loudness_db: None,
                        })
                        .collect();
                    if !new_tracks.is_empty() {
                        let start_idx = {
                            let Ok(mut g) = self.inner.lock() else {
                                return;
                            };
                            let idx = g.queue.len();
                            g.queue.extend(new_tracks);
                            idx
                        };
                        self.emit_queue_updated();
                        let _ = self.play_queue_index(start_idx).await;
                    }
                }
            }
        }
    }

    pub fn snapshot(&self) -> PlaybackStateSnapshot {
        let pos_ms = self.status.position_ms.load(Ordering::Relaxed);
        let dur_ms = self.status.duration_ms.load(Ordering::Relaxed);
        let playing = self.status.playing.load(Ordering::Relaxed);
        let g = self.inner.lock().unwrap();
        let track = if g.current_index >= 0 {
            g.queue.get(g.current_index as usize).cloned()
        } else {
            None
        };
        let eff_dur = if dur_ms > 0 {
            dur_ms
        } else {
            track.as_ref().map_or(0, |t| t.duration_ms)
        };
        PlaybackStateSnapshot {
            track,
            playing,
            buffering: g.buffering,
            position_ms: pos_ms,
            duration_ms: eff_dur,
            volume: g.volume,
            muted: g.muted,
            shuffle: g.shuffle,
            repeat: g.repeat.clone(),
            autoplay: g.autoplay,
            liked: g.liked,
            queue: g.queue.clone(),
            current_index: g.current_index,
            eq: g.eq_settings.clone(),
            codec_label: g.codec_label.clone(),
            error: g.error.clone(),
        }
    }

    fn emit_state(&self) {
        let snap = self.snapshot();
        if let Some(app) = self.app_handle() {
            let _ = app.emit("playback-state", &snap);
        }
        self.push_native_bridges();
    }

    fn emit_queue_updated(&self) {
        let (queue, current_index) = {
            let g = self.inner.lock().unwrap();
            (g.queue.clone(), g.current_index)
        };
        if let Some(app) = self.app_handle() {
            let _ = app.emit(
                "queue-updated",
                serde_json::json!({ "queue": queue, "currentIndex": current_index }),
            );
            let halo_items: Vec<HaloQueueItem> = queue
                .iter()
                .enumerate()
                .skip((current_index + 1).max(0) as usize)
                .take(5)
                .map(|(idx, t)| HaloQueueItem {
                    index: idx as i32,
                    id: t.id.clone(),
                    title: t.title.clone(),
                    artist: t.artist.clone(),
                })
                .collect();
            app.state::<HaloIpcState>().update_queue(&halo_items);
        }
    }

    fn push_native_bridges(&self) {
        let Some(app) = self.app_handle() else {
            return;
        };
        let snap = self.snapshot();
        let accent = self
            .inner
            .lock()
            .map(|g| g.accent_hex.clone())
            .unwrap_or_else(|_| "#38bdf8".to_string());

        if let Some(ref track) = snap.track {
            let _ = app.state::<SmtcState>().update(&SmtcPayload {
                title: track.title.clone(),
                artist: track.artist.clone(),
                album: track.album.clone(),
                artwork: track.artwork.clone(),
                playing: snap.playing,
            });
            app.state::<DiscordRpc>().update(DiscordPresencePayload {
                title: track.title.clone(),
                artist: track.artist.clone(),
                album: track.album.clone(),
                artwork_url: track.artwork.clone(),
                playing: snap.playing,
                position_sec: snap.position_ms as f64 / 1000.0,
                duration_sec: snap.duration_ms as f64 / 1000.0,
            });
            app.state::<HaloIpcState>().update_track(HaloTrackPayload {
                id: track.id.clone(),
                title: track.title.clone(),
                artist: track.artist.clone(),
                album: track.album.clone(),
                repeat: snap.repeat.clone(),
                accent_hex: accent,
                artwork: track.artwork.clone(),
                duration_ms: snap.duration_ms as i64,
                position_ms: snap.position_ms as i64,
                playing: snap.playing,
                liked: snap.liked,
                shuffle: snap.shuffle,
            });
        }
    }

    pub async fn play_track(
        self: &Arc<Self>,
        track: PlayerTrack,
        queue: Option<Vec<PlayerTrack>>,
        start_index: Option<usize>,
    ) -> Result<PlaybackStateSnapshot, String> {
        let target_idx = {
            let mut g = self.inner.lock().unwrap();
            if let Some(q) = queue {
                g.queue = q;
                let idx = start_index.unwrap_or_else(|| {
                    g.queue
                        .iter()
                        .position(|t| t.id == track.id)
                        .unwrap_or(0)
                });
                if g.queue.is_empty() {
                    g.queue.push(track);
                    0
                } else {
                    idx.min(g.queue.len() - 1)
                }
            } else if let Some(pos) = g.queue.iter().position(|t| t.id == track.id) {
                pos
            } else {
                g.queue.push(track);
                g.queue.len() - 1
            }
        };
        self.emit_queue_updated();
        self.play_queue_index(target_idx).await
    }

    pub async fn play_queue_index(
        self: &Arc<Self>,
        index: usize,
    ) -> Result<PlaybackStateSnapshot, String> {
        let (track, generation, prefetched_info) = {
            let mut g = self.inner.lock().unwrap();
            if index >= g.queue.len() {
                return Err("Queue index out of bounds".into());
            }
            g.current_index = index as i32;
            g.generation += 1;
            g.buffering = true;
            g.error = None;
            g.current_lyrics = None;
            g.last_synced_lyric_idx = -2;
            let t = g.queue[index].clone();
            let pre = t
                .resolved_video_id()
                .and_then(|vid| g.prefetched.remove(&vid));
            (t, g.generation, pre)
        };

        if let Some(app) = self.app_handle() {
            let _ = app.emit("track-changed", &track);
        }
        self.emit_state();
        self.emit_queue_updated();

        let app_data_dir = self
            .app_handle()
            .and_then(|a| a.path().app_data_dir().ok());

        let (decoder, duration_ms, loudness_db, codec_label) = self
            .open_track_decoder(&track, prefetched_info, app_data_dir)
            .await
            .map_err(|err| {
                if let Ok(mut g) = self.inner.lock() {
                    if g.generation == generation {
                        g.buffering = false;
                        g.error = Some(err.clone());
                    }
                }
                if let Some(app) = self.app_handle() {
                    let _ = app.emit("audio-error", &err);
                }
                self.emit_state();
                err
            })?;

        let still_current = self
            .inner
            .lock()
            .map(|g| g.generation == generation)
            .unwrap_or(false);
        if !still_current {
            return Ok(self.snapshot());
        }

        if let Ok(mut g) = self.inner.lock() {
            g.codec_label = codec_label;
            g.buffering = false;
            if let Some(t) = g.queue.get_mut(index) {
                if duration_ms > 0 {
                    t.duration_ms = duration_ms;
                }
                t.loudness_db = loudness_db.map(|v| v as f64);
            }
        }

        let dsp = DspSource::new(
            decoder,
            Arc::clone(&self.eq_params),
            Arc::clone(&self.limiter_on),
            Arc::clone(&self.normalize_on),
            loudness_db,
        );

        let _ = self.cmd_tx.send(OutputCmd::Load {
            generation,
            source: dsp,
            duration_ms,
            autoplay: true,
        });

        self.status.duration_ms.store(duration_ms, Ordering::Relaxed);
        self.status.playing.store(true, Ordering::Relaxed);
        self.emit_state();

        self.spawn_lyrics_fetch(track.clone(), generation);
        self.spawn_next_track_prefetch(index);

        Ok(self.snapshot())
    }

    async fn open_track_decoder(
        &self,
        track: &PlayerTrack,
        prefetched: Option<StreamInfo>,
        app_data_dir: Option<PathBuf>,
    ) -> Result<(TrackDecoder, u64, Option<f32>, String), String> {
        // 1. Check offline store if ytmusic://
        if let Some(vid) = track.resolved_video_id() {
            if let Some(ref dir) = app_data_dir {
                let store = OfflineStore::new(dir.clone());
                if let Ok(Some(resolved)) = store.resolve(&vid) {
                    let path = PathBuf::from(&resolved.entry.audio_path);
                    if path.is_file() {
                        let (dec, dur) = open_local_file_decoder(
                            &path,
                            resolved.entry.duration_sec.unwrap_or(0) * 1000,
                        )?;
                        let label = format!(
                            "Offline · {} {} kbps",
                            resolved.entry.codec.to_uppercase(),
                            resolved.entry.bitrate_kbps
                        );
                        return Ok((
                            dec,
                            dur,
                            resolved.entry.loudness_db.map(|v| v as f32),
                            label,
                        ));
                    }
                }
            }

            // 2. Resolve remote stream (prefetched -> InnerTube -> yt-dlp fallback)
            let svc = shared_service();
            let info = match prefetched {
                Some(hit) => hit,
                None => match svc.resolve_stream(&vid, false).await {
                    Ok(s) => s,
                    Err(inner_err) => {
                        let cookie_hdr = svc.cookie_header();
                        let vid_owned = vid.clone();
                        tokio::task::spawn_blocking(move || {
                            ytdlp::resolve_via_ytdlp(&vid_owned, cookie_hdr.as_deref())
                        })
                        .await
                        .map_err(|e| e.to_string())?
                        .map_err(|ytdlp_err| {
                            format!("Không thể phát bài hát ({inner_err}; yt-dlp: {ytdlp_err})")
                        })?
                    }
                },
            };

            let http = veluna_core::http::build_stream_client(
                Duration::from_secs(12),
                Duration::from_secs(30),
            )
            .map_err(|e| e.to_string())?;
            let ua = "AppleCoreMedia/1.0.0.22N581 (Apple Vision; U; CPU OS 2_6 like Mac OS X; en_us)"
                .to_string();

            let total = match info.content_length {
                Some(len) if len > 0 => len,
                _ => probe_content_length(&http, &info.url, &ua).await?,
            };
            let shared = SharedRangeBuffer::new(total);
            spawn_range_workers(
                http,
                info.url.clone(),
                info.fallback_url.clone(),
                ua,
                Arc::clone(&shared),
            );

            let duration_ms = info.duration_ms.unwrap_or(track.duration_ms);
            let is_opus = info.codec.to_ascii_lowercase().contains("opus")
                || info.container.eq_ignore_ascii_case("webm")
                || info.container.eq_ignore_ascii_case("ogg");

            let dec = tokio::task::spawn_blocking(move || -> Result<TrackDecoder, String> {
                let reader = HttpRangeReader::new(shared);
                if is_opus {
                    let src = opus::OpusSource::new(reader, total, duration_ms)?;
                    Ok(TrackDecoder::Opus(Box::new(src)))
                } else {
                    let d = rodio::Decoder::builder()
                        .with_data(reader)
                        .with_byte_len(total)
                        .with_seekable(true)
                        .with_mime_type("audio/mp4")
                        .with_hint("m4a")
                        .build()
                        .map_err(|e| format!("Audio decode error: {e}"))?;
                    Ok(TrackDecoder::Rodio(Box::new(d)))
                }
            })
            .await
            .map_err(|e| e.to_string())??;

            let label = format!(
                "{} · {} kbps · {} kHz",
                if is_opus { "OPUS" } else { "AAC" },
                info.bitrate_kbps,
                info.sample_rate / 1000
            );
            return Ok((
                dec,
                duration_ms,
                info.loudness_db.map(|v| v as f32),
                label,
            ));
        }

        // 3. Local library audio file
        let path = PathBuf::from(&track.id);
        if !path.is_file() {
            return Err("Không tìm thấy tệp âm thanh trên máy".into());
        }
        let (dec, dur) = open_local_file_decoder(&path, track.duration_ms)?;
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("LOCAL")
            .to_ascii_uppercase();
        Ok((dec, dur, None, format!("Local · {ext}")))
    }

    fn spawn_lyrics_fetch(&self, track: PlayerTrack, generation: u64) {
        let Some(vid) = track.resolved_video_id() else {
            return;
        };
        let inner = Arc::clone(&self.inner);
        let app = self.app_handle();
        tauri::async_runtime::spawn(async move {
            let dur_sec = (track.duration_ms > 0).then_some(track.duration_ms / 1000);
            if let Ok(lyrics) = shared_service()
                .get_lyrics(
                    &vid,
                    Some(&track.title),
                    (!track.artist.is_empty()).then_some(track.artist.as_str()),
                    dur_sec,
                )
                .await
            {
                let still_same = inner
                    .lock()
                    .map(|mut g| {
                        if g.generation == generation {
                            g.current_lyrics = Some(lyrics.clone());
                            g.last_synced_lyric_idx = -2;
                            true
                        } else {
                            false
                        }
                    })
                    .unwrap_or(false);
                if still_same {
                    if let Some(ref a) = app {
                        let _ = a.emit("lyrics-updated", &lyrics);
                    }
                }
            }
        });
    }

    fn spawn_next_track_prefetch(&self, current_index: usize) {
        let next_vid = {
            let Ok(g) = self.inner.lock() else {
                return;
            };
            g.queue
                .get(current_index + 1)
                .and_then(|t| t.resolved_video_id())
        };
        let Some(vid) = next_vid else {
            return;
        };
        let inner = Arc::clone(&self.inner);
        tauri::async_runtime::spawn(async move {
            if let Ok(info) = shared_service().resolve_stream(&vid, false).await {
                if let Ok(mut g) = inner.lock() {
                    if g.prefetched.len() >= 8 {
                        g.prefetched.clear();
                    }
                    g.prefetched.insert(vid, info);
                }
            }
        });
    }

    pub fn toggle_play(&self) {
        if self.status.playing.load(Ordering::Relaxed) {
            self.pause();
        } else {
            self.resume();
        }
    }

    pub fn pause(&self) {
        let _ = self.cmd_tx.send(OutputCmd::Pause);
        self.status.playing.store(false, Ordering::Relaxed);
        self.emit_state();
    }

    pub fn resume(&self) {
        let _ = self.cmd_tx.send(OutputCmd::Resume);
        self.status.playing.store(true, Ordering::Relaxed);
        self.emit_state();
    }

    pub fn seek_ms(&self, position_ms: u64) {
        let _ = self.cmd_tx.send(OutputCmd::Seek(Duration::from_millis(position_ms)));
        self.status.position_ms.store(position_ms, Ordering::Relaxed);
        self.emit_state();
    }

    pub async fn next(self: &Arc<Self>) -> Result<PlaybackStateSnapshot, String> {
        let (idx, len, shuffle, repeat) = {
            let g = self.inner.lock().unwrap();
            (g.current_index, g.queue.len() as i32, g.shuffle, g.repeat.clone())
        };
        if len == 0 {
            return Ok(self.snapshot());
        }
        let target = if shuffle && len > 1 {
            let seed = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(1, |d| d.subsec_nanos() as i32);
            let mut pick = seed.abs() % len;
            if pick == idx {
                pick = (pick + 1) % len;
            }
            pick as usize
        } else if idx + 1 < len {
            (idx + 1) as usize
        } else if repeat == "all" {
            0
        } else {
            return Ok(self.snapshot());
        };
        if let Some(app) = self.app_handle() {
            app.state::<HaloIpcState>().trigger_crossfade(1);
        }
        self.play_queue_index(target).await
    }

    pub async fn prev(self: &Arc<Self>) -> Result<PlaybackStateSnapshot, String> {
        let pos_ms = self.status.position_ms.load(Ordering::Relaxed);
        if pos_ms > 3500 {
            self.seek_ms(0);
            return Ok(self.snapshot());
        }
        let (idx, len) = {
            let g = self.inner.lock().unwrap();
            (g.current_index, g.queue.len() as i32)
        };
        if len == 0 {
            return Ok(self.snapshot());
        }
        let target = if idx > 0 {
            (idx - 1) as usize
        } else {
            (len - 1) as usize
        };
        if let Some(app) = self.app_handle() {
            app.state::<HaloIpcState>().trigger_crossfade(-1);
        }
        self.play_queue_index(target).await
    }

    pub fn set_volume(&self, volume: f32, muted: Option<bool>) {
        let eff = {
            let mut g = self.inner.lock().unwrap();
            g.volume = volume.clamp(0.0, 1.0);
            if let Some(m) = muted {
                g.muted = m;
            }
            if g.muted { 0.0 } else { g.volume }
        };
        let _ = self.cmd_tx.send(OutputCmd::SetVolume(eff));
        self.emit_state();
    }

    pub fn set_repeat(&self, mode: String) {
        let norm = match mode.as_str() {
            "one" | "all" | "off" => mode,
            _ => "off".to_string(),
        };
        if let Ok(mut g) = self.inner.lock() {
            g.repeat = norm;
        }
        self.emit_state();
    }

    pub fn cycle_repeat(&self) {
        let next = {
            let g = self.inner.lock().unwrap();
            match g.repeat.as_str() {
                "off" => "all",
                "all" => "one",
                _ => "off",
            }
            .to_string()
        };
        self.set_repeat(next);
    }

    pub fn set_shuffle(&self, enabled: bool) {
        if let Ok(mut g) = self.inner.lock() {
            g.shuffle = enabled;
        }
        self.emit_state();
    }

    pub fn toggle_shuffle(&self) {
        let next = self.inner.lock().map(|g| !g.shuffle).unwrap_or(false);
        self.set_shuffle(next);
    }

    pub fn set_autoplay(&self, enabled: bool) {
        if let Ok(mut g) = self.inner.lock() {
            g.autoplay = enabled;
        }
        self.emit_state();
    }

    pub fn set_liked(&self, liked: bool) {
        if let Ok(mut g) = self.inner.lock() {
            g.liked = liked;
        }
        self.emit_state();
    }

    pub fn set_accent(&self, accent_hex: String) {
        if let Ok(mut g) = self.inner.lock() {
            g.accent_hex = accent_hex;
        }
        self.push_native_bridges();
    }

    pub fn set_eq(&self, payload: EqSettingsPayload) {
        self.eq_params
            .set(payload.enabled, &payload.gains, payload.preamp_db, payload.no_clip);
        self.normalize_on.store(payload.normalize, Ordering::Relaxed);
        self.limiter_on.store(payload.limiter, Ordering::Relaxed);
        if let Ok(mut g) = self.inner.lock() {
            g.eq_settings = payload;
        }
        self.emit_state();
    }

    pub fn enqueue(&self, track: PlayerTrack, play_next: bool) {
        {
            let mut g = self.inner.lock().unwrap();
            if play_next && g.current_index >= 0 {
                let insert_at = ((g.current_index + 1) as usize).min(g.queue.len());
                g.queue.insert(insert_at, track);
            } else {
                g.queue.push(track);
            }
        }
        self.emit_queue_updated();
        self.emit_state();
    }

    pub fn remove_queue_item(&self, index: usize) {
        {
            let mut g = self.inner.lock().unwrap();
            if index >= g.queue.len() {
                return;
            }
            g.queue.remove(index);
            if g.current_index == index as i32 {
                g.current_index = (g.current_index - 1).max(-1);
            } else if g.current_index > index as i32 {
                g.current_index -= 1;
            }
        }
        self.emit_queue_updated();
        self.emit_state();
    }

    pub fn move_queue_item(&self, from: usize, to: usize) {
        {
            let mut g = self.inner.lock().unwrap();
            if from >= g.queue.len() || to >= g.queue.len() || from == to {
                return;
            }
            let item = g.queue.remove(from);
            g.queue.insert(to, item);
            if g.current_index == from as i32 {
                g.current_index = to as i32;
            } else if from < g.current_index as usize && to >= g.current_index as usize {
                g.current_index -= 1;
            } else if from > g.current_index as usize && to <= g.current_index as usize {
                g.current_index += 1;
            }
        }
        self.emit_queue_updated();
        self.emit_state();
    }

    pub fn handle_external_command(self: &Arc<Self>, cmd: &str, position_ms: Option<i64>, index: Option<i32>) {
        let engine = Arc::clone(self);
        let cmd_owned = cmd.to_string();
        tauri::async_runtime::spawn(async move {
            match cmd_owned.as_str() {
                "play" => engine.resume(),
                "pause" => engine.pause(),
                "play_pause" | "toggle" => engine.toggle_play(),
                "stop" => {
                    let _ = engine.cmd_tx.send(OutputCmd::Stop);
                    engine.status.playing.store(false, Ordering::Relaxed);
                    engine.emit_state();
                }
                "next" => {
                    let _ = engine.next().await;
                }
                "previous" | "prev" => {
                    let _ = engine.prev().await;
                }
                "seek_ms" => {
                    if let Some(ms) = position_ms {
                        engine.seek_ms(ms.max(0) as u64);
                    }
                }
                "toggle_shuffle" => engine.toggle_shuffle(),
                "cycle_repeat" => engine.cycle_repeat(),
                "play_queue_item" => {
                    if let Some(i) = index {
                        if i >= 0 {
                            let _ = engine.play_queue_index(i as usize).await;
                        }
                    }
                }
                _ => {}
            }
        });
    }
}

fn open_local_file_decoder(
    path: &std::path::Path,
    fallback_dur_ms: u64,
) -> Result<(TrackDecoder, u64), String> {
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let len = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mut magic = [0u8; 4];
    let n = file.read(&mut magic).unwrap_or(0);
    file.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;

    let is_opus = (n >= 4 && (&magic == b"OggS" || magic == [0x1a, 0x45, 0xdf, 0xa3]))
        || path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("webm") || e.eq_ignore_ascii_case("opus"));

    if is_opus {
        if let Ok(src) = opus::OpusSource::new(file, len, fallback_dur_ms) {
            let dur = src
                .total_duration()
                .map(|d| d.as_millis() as u64)
                .unwrap_or(fallback_dur_ms);
            return Ok((TrackDecoder::Opus(Box::new(src)), dur));
        }
        let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
        let dec = rodio::Decoder::try_from(file).map_err(|e| format!("Audio decode error: {e}"))?;
        let dur = dec
            .total_duration()
            .map(|d| d.as_millis() as u64)
            .unwrap_or(fallback_dur_ms);
        return Ok((TrackDecoder::Rodio(Box::new(dec)), dur));
    }

    let dec = rodio::Decoder::try_from(file).map_err(|e| format!("Audio decode error: {e}"))?;
    let dur = dec
        .total_duration()
        .map(|d| d.as_millis() as u64)
        .unwrap_or(fallback_dur_ms);
    Ok((TrackDecoder::Rodio(Box::new(dec)), dur))
}

// ------------------------------------------------------------------- Tauri Commands

#[tauri::command]
pub async fn audio_play_track(
    state: tauri::State<'_, Arc<AudioEngine>>,
    track: PlayerTrack,
    queue: Option<Vec<PlayerTrack>>,
    start_index: Option<usize>,
) -> Result<PlaybackStateSnapshot, String> {
    state.play_track(track, queue, start_index).await
}

#[tauri::command]
pub fn audio_toggle_play(state: tauri::State<'_, Arc<AudioEngine>>) -> PlaybackStateSnapshot {
    state.toggle_play();
    state.snapshot()
}

#[tauri::command]
pub fn audio_pause(state: tauri::State<'_, Arc<AudioEngine>>) -> PlaybackStateSnapshot {
    state.pause();
    state.snapshot()
}

#[tauri::command]
pub fn audio_resume(state: tauri::State<'_, Arc<AudioEngine>>) -> PlaybackStateSnapshot {
    state.resume();
    state.snapshot()
}

#[tauri::command]
pub fn audio_seek(
    state: tauri::State<'_, Arc<AudioEngine>>,
    position_ms: u64,
) -> PlaybackStateSnapshot {
    state.seek_ms(position_ms);
    state.snapshot()
}

#[tauri::command]
pub async fn audio_next(
    state: tauri::State<'_, Arc<AudioEngine>>,
) -> Result<PlaybackStateSnapshot, String> {
    state.next().await
}

#[tauri::command]
pub async fn audio_prev(
    state: tauri::State<'_, Arc<AudioEngine>>,
) -> Result<PlaybackStateSnapshot, String> {
    state.prev().await
}

#[tauri::command]
pub fn audio_set_volume(
    state: tauri::State<'_, Arc<AudioEngine>>,
    volume: f32,
    muted: Option<bool>,
) -> PlaybackStateSnapshot {
    state.set_volume(volume, muted);
    state.snapshot()
}

#[tauri::command]
pub fn audio_set_repeat(
    state: tauri::State<'_, Arc<AudioEngine>>,
    mode: String,
) -> PlaybackStateSnapshot {
    state.set_repeat(mode);
    state.snapshot()
}

#[tauri::command]
pub fn audio_set_shuffle(
    state: tauri::State<'_, Arc<AudioEngine>>,
    enabled: bool,
) -> PlaybackStateSnapshot {
    state.set_shuffle(enabled);
    state.snapshot()
}

#[tauri::command]
pub fn audio_set_autoplay(
    state: tauri::State<'_, Arc<AudioEngine>>,
    enabled: bool,
) -> PlaybackStateSnapshot {
    state.set_autoplay(enabled);
    state.snapshot()
}

#[tauri::command]
pub fn audio_set_liked(
    state: tauri::State<'_, Arc<AudioEngine>>,
    liked: bool,
) -> PlaybackStateSnapshot {
    state.set_liked(liked);
    state.snapshot()
}

#[tauri::command]
pub fn audio_set_accent(state: tauri::State<'_, Arc<AudioEngine>>, accent_hex: String) {
    state.set_accent(accent_hex);
}

#[tauri::command]
pub fn audio_set_eq(
    state: tauri::State<'_, Arc<AudioEngine>>,
    payload: EqSettingsPayload,
) -> PlaybackStateSnapshot {
    state.set_eq(payload);
    state.snapshot()
}

#[tauri::command]
pub fn audio_enqueue(
    state: tauri::State<'_, Arc<AudioEngine>>,
    track: PlayerTrack,
    play_next: bool,
) -> PlaybackStateSnapshot {
    state.enqueue(track, play_next);
    state.snapshot()
}

#[tauri::command]
pub fn audio_remove_queue_item(
    state: tauri::State<'_, Arc<AudioEngine>>,
    index: usize,
) -> PlaybackStateSnapshot {
    state.remove_queue_item(index);
    state.snapshot()
}

#[tauri::command]
pub fn audio_move_queue_item(
    state: tauri::State<'_, Arc<AudioEngine>>,
    from: usize,
    to: usize,
) -> PlaybackStateSnapshot {
    state.move_queue_item(from, to);
    state.snapshot()
}

#[tauri::command]
pub async fn audio_play_queue_index(
    state: tauri::State<'_, Arc<AudioEngine>>,
    index: usize,
) -> Result<PlaybackStateSnapshot, String> {
    state.play_queue_index(index).await
}

#[tauri::command]
pub fn audio_get_state(state: tauri::State<'_, Arc<AudioEngine>>) -> PlaybackStateSnapshot {
    state.snapshot()
}
