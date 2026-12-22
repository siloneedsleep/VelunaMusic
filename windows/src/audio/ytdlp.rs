//! `yt-dlp` fallback stream resolver for restricted/age-gated tracks when InnerTube fails.

use serde_json::Value;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use veluna_core::ytmusic::models::StreamInfo;
use veluna_core::ytmusic::stream::{parse_expires_at, parse_mime_type};

fn find_ytdlp_binary() -> Option<PathBuf> {
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local)
            .join("VelunaMusic")
            .join("bin")
            .join("yt-dlp.exe");
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            for name in ["yt-dlp.exe", "yt-dlp"] {
                let candidate = dir.join(name);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

pub fn resolve_via_ytdlp(video_id: &str, cookie_header: Option<&str>) -> Result<StreamInfo, String> {
    let bin = find_ytdlp_binary().ok_or_else(|| "yt-dlp is not installed".to_string())?;
    let mut cmd = Command::new(&bin);
    cmd.args([
        "--no-playlist",
        "--no-cache-dir",
        "--color",
        "never",
        "-f",
        "251/bestaudio[acodec=opus]/140/bestaudio[ext=m4a]/bestaudio",
        "-j",
    ]);

    let mut cookie_file_guard: Option<PathBuf> = None;
    if let Some(raw_cookie) = cookie_header.filter(|s| !s.trim().is_empty()) {
        let mut txt = String::from("# Netscape HTTP Cookie File\n");
        for pair in raw_cookie.split(';') {
            if let Some((k, v)) = pair.trim().split_once('=') {
                txt.push_str(&format!(
                    ".youtube.com\tTRUE\t/\tTRUE\t2147483647\t{}\t{}\n",
                    k.trim(),
                    v.trim()
                ));
            }
        }
        let jar = std::env::temp_dir().join(format!(
            "veluna-ytdlp-{}-{}.txt",
            std::process::id(),
            video_id
        ));
        if std::fs::write(&jar, txt.as_bytes()).is_ok() {
            cmd.arg("--cookies").arg(&jar);
            cookie_file_guard = Some(jar);
        }
    }

    cmd.arg(format!("https://music.youtube.com/watch?v={video_id}"));
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }

    let output = cmd.output().map_err(|e| e.to_string())?;
    if let Some(jar) = cookie_file_guard {
        let _ = std::fs::remove_file(jar);
    }
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr
            .lines()
            .rev()
            .find_map(|l| l.strip_prefix("ERROR: "))
            .unwrap_or("yt-dlp failed");
        return Err(msg.trim().to_string());
    }

    let v: Value = serde_json::from_slice(&output.stdout).map_err(|e| e.to_string())?;
    let url = v["url"]
        .as_str()
        .ok_or_else(|| "yt-dlp returned no URL".to_string())?
        .to_string();
    let ext = v["ext"].as_str().unwrap_or("webm");
    let acodec = v["acodec"].as_str().unwrap_or("opus");
    let mime_type = if acodec.contains("opus") || ext == "webm" {
        "audio/webm; codecs=\"opus\"".to_string()
    } else {
        "audio/mp4; codecs=\"mp4a.40.2\"".to_string()
    };
    let (container, codec) = parse_mime_type(&mime_type);
    let abr = v["abr"].as_f64().or_else(|| v["tbr"].as_f64()).unwrap_or(128.0);
    let bitrate = (abr * 1000.0).round() as u64;
    let duration_ms = v["duration"].as_f64().map(|d| (d * 1000.0).round() as u64);
    let content_length = v["filesize"].as_u64().or_else(|| v["filesize_approx"].as_u64());

    Ok(StreamInfo {
        video_id: video_id.to_string(),
        expires_at: parse_expires_at(&url),
        url,
        fallback_url: None,
        hls_segments: Vec::new(),
        codec,
        container,
        mime_type,
        itag: v["format_id"]
            .as_str()
            .and_then(|s| s.split('-').next()?.parse::<u32>().ok())
            .unwrap_or(251),
        bitrate,
        bitrate_kbps: abr.round() as u32,
        sample_rate: v["asr"].as_u64().unwrap_or(48_000) as u32,
        channels: v["audio_channels"].as_u64().unwrap_or(2) as u8,
        content_length,
        duration_ms,
        loudness_db: None,
        client_used: "YT_DLP".to_string(),
        title: v["title"].as_str().map(str::to_string),
        author: v["uploader"].as_str().map(str::to_string),
    })
}
