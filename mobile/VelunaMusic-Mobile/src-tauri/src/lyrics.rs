use std::num::NonZeroUsize;
use std::sync::Arc;

use lru::LruCache;
use serde::Deserialize;
use tokio::sync::Mutex;

use crate::models::{LyricLine, LyricsPayload};

#[derive(Deserialize)]
struct LrcLibResponse {
    #[serde(rename = "syncedLyrics")]
    synced_lyrics: Option<String>,
    #[serde(rename = "plainLyrics")]
    plain_lyrics: Option<String>,
}

pub struct LyricsService {
    http: reqwest::Client,
    cache: Arc<Mutex<LruCache<String, LyricsPayload>>>,
}

impl LyricsService {
    pub fn new(http: reqwest::Client) -> Self {
        let cap = NonZeroUsize::new(64).unwrap_or(NonZeroUsize::MIN);
        Self {
            http,
            cache: Arc::new(Mutex::new(LruCache::new(cap))),
        }
    }

    pub async fn fetch(
        &self,
        track_id: &str,
        title: &str,
        artist: &str,
        duration_ms: u64,
    ) -> Result<LyricsPayload, String> {
        let key = format!("{track_id}|{title}|{artist}");
        {
            let mut guard = self.cache.lock().await;
            if let Some(hit) = guard.get(&key) {
                return Ok(hit.clone());
            }
        }

        let mut req = self
            .http
            .get("https://lrclib.net/api/get")
            .query(&[("track_name", title), ("artist_name", artist)]);
        if duration_ms > 0 {
            let secs = (duration_ms / 1000).to_string();
            req = req.query(&[("duration", secs.as_str())]);
        }

        let resp = req
            .send()
            .await
            .map_err(|_| "Khong the ket noi LRCLIB.".to_string())?;
        if !resp.status().is_success() {
            return Ok(LyricsPayload {
                track_id: track_id.to_string(),
                synced: false,
                lines: Vec::new(),
            });
        }

        let data: LrcLibResponse = resp
            .json()
            .await
            .map_err(|_| "Du lieu loi bai hat khong hop le.".to_string())?;

        let payload = if let Some(synced) = data.synced_lyrics.filter(|s| !s.trim().is_empty()) {
            LyricsPayload {
                track_id: track_id.to_string(),
                synced: true,
                lines: parse_lrc(&synced),
            }
        } else if let Some(plain) = data.plain_lyrics.filter(|s| !s.trim().is_empty()) {
            let lines = plain
                .lines()
                .map(|l| l.trim())
                .filter(|l| !l.is_empty())
                .map(|l| LyricLine {
                    start_ms: 0,
                    end_ms: 0,
                    text: l.to_string(),
                })
                .collect();
            LyricsPayload {
                track_id: track_id.to_string(),
                synced: false,
                lines,
            }
        } else {
            LyricsPayload {
                track_id: track_id.to_string(),
                synced: false,
                lines: Vec::new(),
            }
        };

        {
            let mut guard = self.cache.lock().await;
            guard.put(key, payload.clone());
        }
        Ok(payload)
    }
}

fn parse_lrc(raw: &str) -> Vec<LyricLine> {
    let mut entries: Vec<(u64, String)> = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with('[') {
            continue;
        }
        let Some(end_bracket) = trimmed.find(']') else {
            continue;
        };
        let stamp = &trimmed[1..end_bracket];
        let Some(ms) = parse_timestamp_ms(stamp) else {
            continue;
        };
        let text = trimmed[end_bracket + 1..].trim().to_string();
        if text.is_empty() {
            continue;
        }
        entries.push((ms, text));
    }
    entries.sort_by_key(|(ms, _)| *ms);
    let mut out = Vec::with_capacity(entries.len());
    for i in 0..entries.len() {
        let start_ms = entries[i].0;
        let end_ms = entries
            .get(i + 1)
            .map(|(next_ms, _)| *next_ms)
            .unwrap_or(start_ms + 5000);
        out.push(LyricLine {
            start_ms,
            end_ms,
            text: entries[i].1.clone(),
        });
    }
    out
}

fn parse_timestamp_ms(stamp: &str) -> Option<u64> {
    let mut parts = stamp.split(':');
    let mins: u64 = parts.next()?.trim().parse().ok()?;
    let sec_part = parts.next()?.trim();
    let mut sec_iter = sec_part.split(['.', ',']);
    let secs: u64 = sec_iter.next()?.parse().ok()?;
    let frac_str = sec_iter.next().unwrap_or("0");
    let frac_ms: u64 = match frac_str.len() {
        0 => 0,
        1 => frac_str.parse::<u64>().ok()? * 100,
        2 => frac_str.parse::<u64>().ok()? * 10,
        _ => frac_str[..3].parse::<u64>().ok()?,
    };
    Some(mins * 60_000 + secs * 1_000 + frac_ms)
}
