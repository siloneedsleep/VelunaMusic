#![allow(dead_code)]

use base64::{engine::general_purpose::STANDARD, Engine};
use crossbeam_channel::{Receiver, Sender};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use tokio::sync::broadcast;

pub const PIPE_NAME: &str = r"\\.\pipe\veluna_halo_v1";
pub const PIPE_NAME_LITE: &str = r"\\.\pipe\veluna_halo_lite_v1";
const MAX_LINE_BYTES: usize = 256 * 1024;
const MAX_ARTWORK_BYTES: usize = 8 * 1024 * 1024;
const MAX_CACHE_FILES: usize = 32;

const ALLOWED_ARTWORK_SUFFIXES: &[&str] = &[
    concat!(".googleusercontent", ".com"),
    concat!(".ggpht", ".com"),
    concat!(".ytimg", ".com"),
];

const ALLOWED_ARTWORK_EXACT: &[&str] = &[
    concat!("lh3.googleusercontent", ".com"),
    concat!("i.ytimg", ".com"),
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HaloTrackPayload {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default = "default_repeat")]
    pub repeat: String,
    #[serde(default)]
    pub accent_hex: String,
    #[serde(default)]
    pub artwork: Option<String>,
    #[serde(default)]
    pub duration_ms: i64,
    #[serde(default)]
    pub position_ms: i64,
    #[serde(default)]
    pub playing: bool,
    #[serde(default)]
    pub liked: bool,
    #[serde(default)]
    pub shuffle: bool,
}

fn default_repeat() -> String {
    "off".to_string()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HaloLyricPayload {
    #[serde(default)]
    pub current: String,
    #[serde(default)]
    pub next: String,
    #[serde(default)]
    pub line_start_ms: i64,
    #[serde(default)]
    pub line_end_ms: i64,
    #[serde(default)]
    pub synced: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HaloQueueItem {
    pub index: i32,
    #[serde(default)]
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub artist: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HaloInboundCmd {
    pub cmd: String,
    #[serde(default)]
    pub position_ms: Option<i64>,
    #[serde(default)]
    pub index: Option<i32>,
    #[serde(default)]
    pub id: Option<String>,
}

#[derive(Default)]
struct HaloSnapshot {
    hello_line: Option<String>,
    track_line: Option<String>,
    lyric_line: Option<String>,
    queue_line: Option<String>,
    last_track_payload: Option<HaloTrackPayload>,
    last_artwork_source: Option<String>,
    last_artwork_path: String,
    last_minimized: Option<bool>,
}

pub struct HaloIpcState {
    tx: broadcast::Sender<String>,
    snapshot: Arc<Mutex<HaloSnapshot>>,
    connected_clients: Arc<AtomicUsize>,
    cache_dir: PathBuf,
    pipe_name: &'static str,
    app_name: &'static str,
    rt: Option<tokio::runtime::Handle>,
}

impl Default for HaloIpcState {
    fn default() -> Self {
        Self::new()
    }
}

impl HaloIpcState {
    pub fn new() -> Self {
        Self::new_with_pipe(PIPE_NAME, "VelunaMusic")
    }

    pub fn new_lite() -> Self {
        Self::new_with_pipe(PIPE_NAME_LITE, "VelunaMusic Lite")
    }

    pub fn new_with_pipe(pipe_name: &'static str, app_name: &'static str) -> Self {
        let (tx, _) = broadcast::channel(64);
        let cache_dir = default_halo_cache_dir();
        Self {
            tx,
            snapshot: Arc::new(Mutex::new(HaloSnapshot::default())),
            connected_clients: Arc::new(AtomicUsize::new(0)),
            cache_dir,
            pipe_name,
            app_name,
            rt: None,
        }
    }

    pub fn is_connected(&self) -> bool {
        self.connected_clients.load(Ordering::Relaxed) > 0
    }

    pub fn clear_playback(&self) {
        if let Ok(mut snap) = self.snapshot.lock() {
            snap.track_line = None;
            snap.lyric_line = None;
            snap.last_track_payload = None;
        }
        let empty = HaloTrackPayload {
            id: String::new(),
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            repeat: "off".to_string(),
            accent_hex: String::new(),
            artwork: None,
            duration_ms: 0,
            position_ms: 0,
            playing: false,
            liked: false,
            shuffle: false,
        };
        if let Some(line) = format_track_state_line(&empty, "") {
            let _ = self.tx.send(line);
        }
        let empty_lyr = HaloLyricPayload {
            current: String::new(),
            next: String::new(),
            line_start_ms: 0,
            line_end_ms: 0,
            synced: false,
        };
        if let Some(line) = format_lyric_line(&empty_lyr) {
            let _ = self.tx.send(line);
        }
    }

    pub fn start_background(
        &mut self,
        cmd_tx: Sender<HaloInboundCmd>,
        wake: Arc<dyn Fn() + Send + Sync + 'static>,
        avatar_png: Option<&[u8]>,
    ) {
        let avatar_path = self.prepare_avatar_file(avatar_png).unwrap_or_default();
        if let Some(hello) = format_hello_line_for_app(&avatar_path, self.app_name) {
            if let Ok(mut snap) = self.snapshot.lock() {
                snap.hello_line = Some(hello.clone());
            }
            let _ = self.tx.send(hello);
        }

        let (rt_tx, rt_rx) = crossbeam_channel::bounded(1);
        let tx = self.tx.clone();
        let snapshot = Arc::clone(&self.snapshot);
        let connected = Arc::clone(&self.connected_clients);
        let pipe_name = self.pipe_name;
        let _ = std::thread::Builder::new()
            .name("veluna-halo-ipc".into())
            .spawn(move || {
                let Ok(rt) = tokio::runtime::Builder::new_current_thread()
                    .enable_all()
                    .build()
                else {
                    let _ = rt_tx.send(None);
                    return;
                };
                let _ = rt_tx.send(Some(rt.handle().clone()));
                #[cfg(target_os = "windows")]
                {
                    rt.block_on(run_named_pipe_server(
                        pipe_name, tx, snapshot, connected, cmd_tx, wake,
                    ));
                }
                #[cfg(not(target_os = "windows"))]
                {
                    let _ = (pipe_name, tx, snapshot, connected, cmd_tx, wake);
                }
            });
        if let Ok(Some(handle)) = rt_rx.recv() {
            self.rt = Some(handle);
        }
    }

    fn prepare_avatar_file(&self, avatar_png: Option<&[u8]>) -> Option<String> {
        let dir = &self.cache_dir;
        let _ = std::fs::create_dir_all(dir);
        let dest = dir.join("veluna-avatar.png");
        if dest.is_file() {
            return Some(dest.to_string_lossy().into_owned());
        }
        if let Some(png) = avatar_png {
            if !png.is_empty() && std::fs::write(&dest, png).is_ok() {
                return Some(dest.to_string_lossy().into_owned());
            }
        }
        None
    }

    pub fn update_track(&self, payload: HaloTrackPayload) {
        let source_opt = payload
            .artwork
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        let mut immediate_art_path = String::new();
        let mut remote_to_fetch: Option<String> = None;

        if let Some(ref src) = source_opt {
            let cached_same = self.snapshot.lock().ok().and_then(|s| {
                if s.last_artwork_source.as_deref() == Some(src.as_str())
                    && !s.last_artwork_path.is_empty()
                    && Path::new(&s.last_artwork_path).is_file()
                {
                    Some(s.last_artwork_path.clone())
                } else {
                    None
                }
            });
            if let Some(existing) = cached_same {
                immediate_art_path = existing;
            } else if src.starts_with("data:image/") {
                if let Some(saved) = cache_data_url_artwork(&self.cache_dir, src) {
                    immediate_art_path = saved;
                }
            } else if is_allowed_artwork_url(src) {
                if let Some(existing) = existing_cached_artwork(&self.cache_dir, src) {
                    immediate_art_path = existing;
                } else {
                    remote_to_fetch = Some(src.clone());
                }
            } else if let Some(saved) = cache_local_file_artwork(&self.cache_dir, src) {
                immediate_art_path = saved;
            }
        }

        if let Some(line) = format_track_state_line(&payload, &immediate_art_path) {
            if let Ok(mut snap) = self.snapshot.lock() {
                snap.track_line = Some(line.clone());
                snap.last_track_payload = Some(payload);
                snap.last_artwork_source = source_opt;
                snap.last_artwork_path = immediate_art_path;
            }
            let _ = self.tx.send(line);
        }

        if let (Some(remote_url), Some(rt)) = (remote_to_fetch, self.rt.clone()) {
            let cache_dir = self.cache_dir.clone();
            let snapshot = Arc::clone(&self.snapshot);
            let tx = self.tx.clone();
            rt.spawn(async move {
                if let Some(saved_path) = download_and_cache_artwork(&cache_dir, &remote_url).await {
                    let updated_line = snapshot.lock().ok().and_then(|mut snap| {
                        if snap.last_artwork_source.as_deref() != Some(remote_url.as_str()) {
                            return None;
                        }
                        snap.last_artwork_path = saved_path.clone();
                        let line = snap
                            .last_track_payload
                            .as_ref()
                            .and_then(|p| format_track_state_line(p, &saved_path))?;
                        snap.track_line = Some(line.clone());
                        Some(line)
                    });
                    if let Some(line) = updated_line {
                        let _ = tx.send(line);
                    }
                }
            });
        }
    }

    pub fn update_lyric(&self, payload: &HaloLyricPayload) {
        if let Some(line) = format_lyric_line(payload) {
            let should_send = self
                .snapshot
                .lock()
                .map(|mut snap| {
                    if snap.lyric_line.as_deref() == Some(line.as_str()) {
                        false
                    } else {
                        snap.lyric_line = Some(line.clone());
                        true
                    }
                })
                .unwrap_or(true);
            if should_send {
                let _ = self.tx.send(line);
            }
        }
    }

    pub fn update_queue(&self, items: &[HaloQueueItem]) {
        if let Some(line) = format_queue_update_line(items) {
            let should_send = self
                .snapshot
                .lock()
                .map(|mut snap| {
                    if snap.queue_line.as_deref() == Some(line.as_str()) {
                        false
                    } else {
                        snap.queue_line = Some(line.clone());
                        true
                    }
                })
                .unwrap_or(true);
            if should_send {
                let _ = self.tx.send(line);
            }
        }
    }

    pub fn update_window_minimized(&self, minimized: bool) {
        let changed = self
            .snapshot
            .lock()
            .map(|mut snap| {
                if snap.last_minimized == Some(minimized) {
                    false
                } else {
                    snap.last_minimized = Some(minimized);
                    true
                }
            })
            .unwrap_or(false);
        if changed {
            if let Some(line) = format_window_state_line(minimized) {
                let _ = self.tx.send(line);
            }
        }
    }

    pub fn has_clients(&self) -> bool {
        self.tx.receiver_count() > 0
    }

    pub fn trigger_crossfade(&self, direction: i32) {
        let dir = if direction < 0 { -1 } else { 1 };
        if let Some(line) = format_crossfade_trigger_line(dir) {
            let _ = self.tx.send(line);
        }
    }
}

pub fn default_halo_cache_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("VelunaMusic").join("halo-cache")
}

fn to_ndjson(value: &serde_json::Value) -> Option<String> {
    let mut line = serde_json::to_string(value).ok()?;
    if line.len() + 1 > MAX_LINE_BYTES {
        return None;
    }
    line.push('\n');
    Some(line)
}

pub fn format_hello_line(avatar_path: &str) -> Option<String> {
    format_hello_line_for_app(avatar_path, "VelunaMusic")
}

pub fn format_hello_line_for_app(avatar_path: &str, app_name: &str) -> Option<String> {
    to_ndjson(&serde_json::json!({
        "type": "hello",
        "avatar_path": avatar_path,
        "app": app_name,
    }))
}

pub fn format_track_state_line(payload: &HaloTrackPayload, artwork_path: &str) -> Option<String> {
    let repeat = match payload.repeat.as_str() {
        "one" | "all" | "off" => payload.repeat.as_str(),
        _ => "off",
    };
    let accent = sanitize_hex_color(&payload.accent_hex);
    to_ndjson(&serde_json::json!({
        "type": "track_state",
        "id": payload.id.trim(),
        "title": payload.title.trim(),
        "artist": payload.artist.trim(),
        "album": payload.album.trim(),
        "repeat": repeat,
        "accent_hex": accent,
        "artwork_path": artwork_path,
        "duration_ms": payload.duration_ms.max(0),
        "position_ms": payload.position_ms.max(0),
        "playing": payload.playing,
        "liked": payload.liked,
        "shuffle": payload.shuffle,
    }))
}

pub fn format_lyric_line(payload: &HaloLyricPayload) -> Option<String> {
    to_ndjson(&serde_json::json!({
        "type": "lyric_line",
        "current": payload.current,
        "next": payload.next,
        "line_start_ms": payload.line_start_ms.max(0),
        "line_end_ms": payload.line_end_ms.max(0),
        "synced": payload.synced,
    }))
}

pub fn format_queue_update_line(items: &[HaloQueueItem]) -> Option<String> {
    let capped: Vec<_> = items
        .iter()
        .filter(|item| !item.title.trim().is_empty())
        .take(5)
        .map(|item| {
            serde_json::json!({
                "index": item.index.max(0),
                "id": item.id.trim(),
                "title": item.title.trim(),
                "artist": item.artist.trim(),
            })
        })
        .collect();
    to_ndjson(&serde_json::json!({
        "type": "queue_update",
        "items": capped,
    }))
}

pub fn format_window_state_line(minimized: bool) -> Option<String> {
    to_ndjson(&serde_json::json!({
        "type": "window_state",
        "minimized": minimized,
    }))
}

pub fn format_crossfade_trigger_line(direction: i32) -> Option<String> {
    to_ndjson(&serde_json::json!({
        "type": "crossfade_trigger",
        "direction": if direction < 0 { -1 } else { 1 },
    }))
}

pub fn parse_inbound_command(line: &str) -> Option<HaloInboundCmd> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_LINE_BYTES {
        return None;
    }
    let parsed: HaloInboundCmd = serde_json::from_str(trimmed).ok()?;
    if parsed.cmd.trim().is_empty() {
        return None;
    }
    Some(parsed)
}

fn sanitize_hex_color(raw: &str) -> String {
    let trimmed = raw.trim();
    let hex = trimmed.strip_prefix('#').unwrap_or(trimmed);
    if matches!(hex.len(), 3 | 6 | 8) && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        format!("#{hex}")
    } else {
        String::new()
    }
}

pub fn is_allowed_artwork_url(raw: &str) -> bool {
    let Ok(url) = url::Url::parse(raw.trim()) else {
        return false;
    };
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.to_ascii_lowercase();
    ALLOWED_ARTWORK_EXACT.iter().any(|h| host == *h)
        || ALLOWED_ARTWORK_SUFFIXES.iter().any(|s| host.ends_with(s))
}

fn artwork_cache_key(source: &str) -> String {
    let digest = Sha256::digest(source.as_bytes());
    let mut hex = String::with_capacity(24);
    for b in &digest[..12] {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    hex
}

fn detect_image_ext(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        "png"
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "jpg"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "webp"
    } else {
        "img"
    }
}

fn existing_cached_artwork(cache_dir: &Path, source: &str) -> Option<String> {
    let key = artwork_cache_key(source);
    for ext in ["jpg", "png", "webp", "img"] {
        let candidate = cache_dir.join(format!("art-{key}.{ext}"));
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().into_owned());
        }
    }
    None
}

fn write_cached_bytes(cache_dir: &Path, source: &str, bytes: &[u8]) -> Option<String> {
    if bytes.is_empty() || bytes.len() > MAX_ARTWORK_BYTES {
        return None;
    }
    std::fs::create_dir_all(cache_dir).ok()?;
    let key = artwork_cache_key(source);
    let ext = detect_image_ext(bytes);
    let final_path = cache_dir.join(format!("art-{key}.{ext}"));
    if !final_path.is_file() {
        let tmp_path = cache_dir.join(format!("art-{key}.{ext}.tmp"));
        std::fs::write(&tmp_path, bytes).ok()?;
        if std::fs::rename(&tmp_path, &final_path).is_err() {
            let _ = std::fs::remove_file(&tmp_path);
            return None;
        }
        prune_cache_dir(cache_dir, MAX_CACHE_FILES);
    }
    Some(final_path.to_string_lossy().into_owned())
}

fn prune_cache_dir(cache_dir: &Path, max_files: usize) {
    let Ok(read_dir) = std::fs::read_dir(cache_dir) else {
        return;
    };
    let mut entries: Vec<_> = read_dir
        .filter_map(Result::ok)
        .filter(|e| {
            e.file_name()
                .to_str()
                .is_some_and(|n| n.starts_with("art-") && !n.ends_with(".tmp"))
        })
        .filter_map(|e| {
            let modified = e.metadata().ok()?.modified().ok()?;
            Some((modified, e.path()))
        })
        .collect();
    if entries.len() <= max_files {
        return;
    }
    entries.sort_by_key(|(modified, _)| *modified);
    let remove_count = entries.len().saturating_sub(max_files);
    for (_, path) in entries.into_iter().take(remove_count) {
        let _ = std::fs::remove_file(path);
    }
}

pub fn cache_data_url_artwork(cache_dir: &Path, raw: &str) -> Option<String> {
    let rest = raw.trim().strip_prefix("data:image/")?;
    let (_, encoded) = rest.split_once(";base64,")?;
    if encoded.len() > (MAX_ARTWORK_BYTES * 4) / 3 + 16 {
        return None;
    }
    let bytes = STANDARD.decode(encoded.trim()).ok()?;
    write_cached_bytes(cache_dir, raw, &bytes)
}

fn cache_local_file_artwork(cache_dir: &Path, raw: &str) -> Option<String> {
    let path = Path::new(raw.trim());
    if raw.contains('\0')
        || path
            .components()
            .any(|c| matches!(c, Component::ParentDir))
        || !path.is_file()
    {
        return None;
    }
    let meta = std::fs::metadata(path).ok()?;
    if meta.len() == 0 || meta.len() > MAX_ARTWORK_BYTES as u64 {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    write_cached_bytes(cache_dir, raw, &bytes)
}

async fn download_and_cache_artwork(cache_dir: &Path, url: &str) -> Option<String> {
    if !is_allowed_artwork_url(url) {
        return None;
    }
    if let Some(existing) = existing_cached_artwork(cache_dir, url) {
        return Some(existing);
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .user_agent("VelunaMusic")
        .build()
        .ok()?;
    let mut resp = client.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = resp.chunk().await.ok()? {
        if bytes.len() + chunk.len() > MAX_ARTWORK_BYTES {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    write_cached_bytes(cache_dir, url, &bytes)
}

#[cfg(target_os = "windows")]
struct ClientGuard(Arc<AtomicUsize>);

#[cfg(target_os = "windows")]
impl Drop for ClientGuard {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
}

#[cfg(target_os = "windows")]
async fn run_named_pipe_server(
    pipe_name: &str,
    tx: broadcast::Sender<String>,
    snapshot: Arc<Mutex<HaloSnapshot>>,
    connected: Arc<AtomicUsize>,
    cmd_tx: Sender<HaloInboundCmd>,
    wake: Arc<dyn Fn() + Send + Sync + 'static>,
) {
    use tokio::net::windows::named_pipe::ServerOptions;
    let mut first_instance = true;
    loop {
        let mut opts = ServerOptions::new();
        opts.first_pipe_instance(first_instance)
            .reject_remote_clients(true)
            .in_buffer_size(65536)
            .out_buffer_size(65536);

        let server = match opts.create(pipe_name) {
            Ok(s) => {
                first_instance = false;
                s
            }
            Err(_) => {
                first_instance = false;
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
                continue;
            }
        };

        if server.connect().await.is_err() {
            tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            continue;
        }

        let rx = tx.subscribe();
        let initial_lines = snapshot
            .lock()
            .ok()
            .map(|s| {
                [
                    s.hello_line.clone(),
                    s.track_line.clone(),
                    s.queue_line.clone(),
                    s.lyric_line.clone(),
                ]
                .into_iter()
                .flatten()
                .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        let cmd_tx_clone = cmd_tx.clone();
        let wake_clone = Arc::clone(&wake);
        let conn_clone = Arc::clone(&connected);

        tokio::spawn(async move {
            conn_clone.fetch_add(1, Ordering::Relaxed);
            let _guard = ClientGuard(conn_clone);
            handle_pipe_client(server, rx, initial_lines, cmd_tx_clone, wake_clone).await;
        });
    }
}

#[cfg(target_os = "windows")]
async fn handle_pipe_client(
    pipe: tokio::net::windows::named_pipe::NamedPipeServer,
    mut rx: broadcast::Receiver<String>,
    initial_lines: Vec<String>,
    cmd_tx: Sender<HaloInboundCmd>,
    wake: Arc<dyn Fn() + Send + Sync + 'static>,
) {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

    let (read_half, mut write_half) = tokio::io::split(pipe);

    for line in initial_lines {
        if write_half.write_all(line.as_bytes()).await.is_err() {
            return;
        }
    }
    if write_half.flush().await.is_err() {
        return;
    }

    let writer_task = tokio::spawn(async move {
        loop {
            match rx.recv().await {
                Ok(line) => {
                    if write_half.write_all(line.as_bytes()).await.is_err()
                        || write_half.flush().await.is_err()
                    {
                        break;
                    }
                }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(broadcast::error::RecvError::Closed) => break,
            }
        }
    });

    let mut reader = BufReader::new(read_half);
    let mut buf = Vec::with_capacity(4096);
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf).await {
            Ok(0) => break,
            Ok(n) => {
                if n > MAX_LINE_BYTES {
                    continue;
                }
                let raw = String::from_utf8_lossy(&buf);
                if let Some(cmd) = parse_inbound_command(&raw) {
                    let _ = cmd_tx.send(cmd);
                    wake();
                }
            }
            Err(_) => break,
        }
    }

    writer_task.abort();
}

pub fn create_channel() -> (Sender<HaloInboundCmd>, Receiver<HaloInboundCmd>) {
    crossbeam_channel::unbounded()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_all_halo_bridge_messages_matching_windhawk_contract() {
        let hello = format_hello_line(r"C:\Users\test\AppData\Local\VelunaMusic\halo-cache\a.png")
            .expect("hello");
        assert!(hello.ends_with('\n'));
        let hello_json: serde_json::Value = serde_json::from_str(&hello).unwrap();
        assert_eq!(hello_json["type"], "hello");

        let track = HaloTrackPayload {
            id: "ytmusic://aB1_CD-2345".into(),
            title: "Midnight Horizon".into(),
            artist: "Veluna Sessions".into(),
            album: "Liquid Glass".into(),
            repeat: "all".into(),
            accent_hex: "#38bdf8".into(),
            artwork: None,
            duration_ms: 216_000,
            position_ms: 42_500,
            playing: true,
            liked: true,
            shuffle: true,
        };
        let track_line = format_track_state_line(&track, r"C:\cache\art.png").expect("track");
        let tj: serde_json::Value = serde_json::from_str(&track_line).unwrap();
        assert_eq!(tj["type"], "track_state");
        assert_eq!(tj["id"], "ytmusic://aB1_CD-2345");
        assert_eq!(tj["repeat"], "all");
        assert_eq!(tj["accent_hex"], "#38bdf8");
        assert_eq!(tj["duration_ms"], 216_000);
        assert_eq!(tj["position_ms"], 42_500);
        assert_eq!(tj["playing"], true);
        assert_eq!(tj["liked"], true);
        assert_eq!(tj["shuffle"], true);

        let lyric_line = format_lyric_line(&HaloLyricPayload {
            current: "Line one".into(),
            next: "Line two".into(),
            line_start_ms: 1000,
            line_end_ms: 4000,
            synced: true,
        })
        .expect("lyric");
        let lj: serde_json::Value = serde_json::from_str(&lyric_line).unwrap();
        assert_eq!(lj["type"], "lyric_line");
        assert_eq!(lj["line_start_ms"], 1000);
        assert_eq!(lj["line_end_ms"], 4000);
        assert_eq!(lj["synced"], true);

        let queue_items: Vec<_> = (0..7)
            .map(|i| HaloQueueItem {
                index: i,
                id: format!("id-{i}"),
                title: format!("Track {i}"),
                artist: "Artist".into(),
            })
            .collect();
        let queue_line = format_queue_update_line(&queue_items).expect("queue");
        let qj: serde_json::Value = serde_json::from_str(&queue_line).unwrap();
        assert_eq!(qj["type"], "queue_update");
        assert_eq!(qj["items"].as_array().unwrap().len(), 5);

        let win_line = format_window_state_line(true).expect("window");
        let wj: serde_json::Value = serde_json::from_str(&win_line).unwrap();
        assert_eq!(wj["type"], "window_state");
        assert_eq!(wj["minimized"], true);

        let cf_line = format_crossfade_trigger_line(-2).expect("crossfade");
        let cj: serde_json::Value = serde_json::from_str(&cf_line).unwrap();
        assert_eq!(cj["type"], "crossfade_trigger");
        assert_eq!(cj["direction"], -1);
    }

    #[test]
    fn parses_inbound_commands_and_guards_artwork_sources() {
        assert_eq!(
            parse_inbound_command(r#"{"cmd":"toggle_shuffle"}"#)
                .unwrap()
                .cmd,
            "toggle_shuffle"
        );
        let seek = parse_inbound_command(r#"{"cmd":"seek_ms","position_ms":12345}"#).unwrap();
        assert_eq!(seek.cmd, "seek_ms");
        assert_eq!(seek.position_ms, Some(12345));

        let play_item = parse_inbound_command(r#"{"cmd":"play_queue_item","index":2}"#).unwrap();
        assert_eq!(play_item.index, Some(2));
        assert!(parse_inbound_command(r#"{"cmd":""}"#).is_none());
        assert!(parse_inbound_command("not-json").is_none());

        let allowed_google = concat!("https://lh3.googleusercontent", ".com/abc=w544-h544");
        let allowed_yt = concat!("https://i.ytimg", ".com/vi/dQw4w9WgXcQ/hqdefault.jpg");
        let insecure_google = concat!("http://lh3.googleusercontent", ".com/abc");
        let foreign_host = concat!("https://", "evil.example", "/a.png");
        let loopback_host = concat!("https://", "127.0.0.1", "/secret.png");
        assert!(is_allowed_artwork_url(allowed_google));
        assert!(is_allowed_artwork_url(allowed_yt));
        assert!(!is_allowed_artwork_url(insecure_google));
        assert!(!is_allowed_artwork_url(foreign_host));
        assert!(!is_allowed_artwork_url(loopback_host));

        let temp = tempfile::tempdir().unwrap();
        let png_b64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        let saved = cache_data_url_artwork(temp.path(), png_b64).expect("cached png");
        assert!(saved.ends_with(".png"));
        assert!(Path::new(&saved).is_file());
    }

    #[cfg(target_os = "windows")]
    #[tokio::test]
    async fn named_pipe_ndjson_roundtrip_exchanges_state_and_commands() {
        use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
        use tokio::net::windows::named_pipe::{ClientOptions, ServerOptions};

        let pipe_name = format!(r"\\.\pipe\veluna_halo_test_{}", std::process::id());
        let server = ServerOptions::new()
            .first_pipe_instance(true)
            .reject_remote_clients(true)
            .create(&pipe_name)
            .expect("create test pipe");

        let server_task = tokio::spawn(async move {
            server.connect().await.expect("connect");
            let (read_half, mut write_half) = tokio::io::split(server);
            let hello = format_hello_line("").unwrap();
            write_half.write_all(hello.as_bytes()).await.unwrap();
            write_half.flush().await.unwrap();

            let mut reader = BufReader::new(read_half);
            let mut line = String::new();
            reader.read_line(&mut line).await.unwrap();
            parse_inbound_command(&line).expect("parsed cmd")
        });

        let client = ClientOptions::new().open(&pipe_name).expect("open client");
        let (read_half, mut write_half) = tokio::io::split(client);
        let mut reader = BufReader::new(read_half);
        let mut line = String::new();
        reader.read_line(&mut line).await.unwrap();
        let val: serde_json::Value = serde_json::from_str(&line).unwrap();
        assert_eq!(val["type"], "hello");

        write_half
            .write_all(b"{\"cmd\":\"toggle_like\"}\n")
            .await
            .unwrap();
        write_half.flush().await.unwrap();

        let received = server_task.await.unwrap();
        assert_eq!(received.cmd, "toggle_like");
    }
}
