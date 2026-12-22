//! Multi-provider synced & word-level karaoke lyrics engine ported from `ytm-rs`.
//!
//! Provider cascade (queried concurrently with priority ranking):
//! 1. Better Lyrics Proxy SSE (`https://ytm-rs-lyrics.grapedjuice.workers.dev/v2/lyrics`)
//!    — Apple-style TTML word/syllable timing, background vocals (`x-bg`), translations,
//!      romanization, plus QRC (QQ syllable), Kugou LRC, and LRCLib LRC.
//! 2. Unison (`https://unison.betterlyrics.org/lyrics`) — word/syllable TTML & synced lines.
//! 3. NetEase Cloud Music (`yrc` word-timed + `lrc` + `romalrc` + `tlyric` with duration match).
//! 4. SimpMusic Lyrics API (`https://api-lyrics.simpmusic.org/v1/{videoId}`).
//! 5. LRCLIB (`https://lrclib.net/api/search`) — line/word LRC within ±4s duration match.
//! 6. YouTube Music `next` -> `browse` (`MPLYt_...`) plain lyrics fallback.

use crate::ytmusic::client::{InnerTubeClient, InnerTubeClientKind};
use crate::ytmusic::models::{LyricLine, LyricWord, LyricsResult, YtmError};
use crate::ytmusic::parser::{clean_track_title, parse_lrc_lines};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};
use std::time::Duration;

const LYRICS_PROXY_URL: &str = "https://ytm-rs-lyrics.grapedjuice.workers.dev/v2/lyrics";
const UNISON_URL: &str = "https://unison.betterlyrics.org/lyrics";
const LRCLIB_SEARCH_URL: &str = "https://lrclib.net/api/search";
const SIMPMUSIC_URL_BASE: &str = "https://api-lyrics.simpmusic.org/v1";
const NETEASE_BASE: &str = "https://music.163.com";
const LYRICS_UA: &str = "VelunaMusic/1.1 (+https://github.com/siloneedsleep/VelunaMusic)";

static MEMORY_CACHE: OnceLock<RwLock<HashMap<String, LyricsResult>>> = OnceLock::new();
static CACHE_DIR: OnceLock<RwLock<Option<PathBuf>>> = OnceLock::new();

fn mem_cache() -> &'static RwLock<HashMap<String, LyricsResult>> {
    MEMORY_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

pub fn set_lyrics_cache_dir(dir: PathBuf) {
    let lock = CACHE_DIR.get_or_init(|| RwLock::new(None));
    if let Ok(mut guard) = lock.write() {
        let lyrics_dir = dir.join("lyrics-cache");
        let _ = std::fs::create_dir_all(&lyrics_dir);
        *guard = Some(lyrics_dir);
    }
}

fn disk_cache_path(video_id: &str) -> Option<PathBuf> {
    if !crate::ytmusic::valid_video_id(video_id) {
        return None;
    }
    let lock = CACHE_DIR.get()?;
    let dir = lock.read().ok()?.clone()?;
    Some(dir.join(format!("{video_id}.json")))
}

fn read_cached_lyrics(video_id: &str) -> Option<LyricsResult> {
    if let Some(hit) = mem_cache()
        .read()
        .ok()
        .and_then(|g| g.get(video_id).cloned())
    {
        return Some(hit);
    }
    let path = disk_cache_path(video_id)?;
    let bytes = std::fs::read(&path).ok()?;
    let parsed: LyricsResult = serde_json::from_slice(&bytes).ok()?;
    if let Ok(mut guard) = mem_cache().write() {
        if guard.len() >= 128 {
            guard.clear();
        }
        guard.insert(video_id.to_string(), parsed.clone());
    }
    Some(parsed)
}

fn store_cached_lyrics(video_id: &str, result: &LyricsResult) {
    if result.lines.is_empty() && result.plain_lyrics.trim().is_empty() {
        return;
    }
    if let Ok(mut guard) = mem_cache().write() {
        if guard.len() >= 128 {
            guard.clear();
        }
        guard.insert(video_id.to_string(), result.clone());
    }
    if let Some(path) = disk_cache_path(video_id) {
        if let Ok(data) = serde_json::to_vec(result) {
            let _ = write_atomic(&path, &data);
        }
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)
}

pub async fn fetch_multi_provider_lyrics(
    client: &InnerTubeClient,
    video_id: &str,
    title_opt: Option<&str>,
    artist_opt: Option<&str>,
    duration_opt: Option<u64>,
) -> Result<LyricsResult, YtmError> {
    if let Some(cached) = read_cached_lyrics(video_id) {
        return Ok(cached);
    }

    let mut title = title_opt
        .map(clean_track_title)
        .filter(|s| !s.trim().is_empty());
    let mut artist = artist_opt
        .map(|s| s.trim().trim_end_matches(" - Topic").to_string())
        .filter(|s| !s.is_empty());
    let mut duration_sec = duration_opt.filter(|&d| d > 0);

    if title.is_none() || artist.is_none() || duration_sec.is_none() {
        if let Ok(player) = client
            .post_innertube(
                InnerTubeClientKind::VisionOs,
                "player",
                json!({ "videoId": video_id, "contentCheckOk": true, "racyCheckOk": true }),
            )
            .await
        {
            if title.is_none() {
                title = player
                    .pointer("/videoDetails/title")
                    .and_then(Value::as_str)
                    .map(clean_track_title)
                    .filter(|s| !s.is_empty());
            }
            if artist.is_none() {
                artist = player
                    .pointer("/videoDetails/author")
                    .and_then(Value::as_str)
                    .map(|s| s.trim().trim_end_matches(" - Topic").to_string())
                    .filter(|s| !s.is_empty());
            }
            if duration_sec.is_none() {
                duration_sec = player
                    .pointer("/videoDetails/lengthSeconds")
                    .and_then(|v| {
                        v.as_u64()
                            .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
                    })
                    .filter(|&d| d > 0);
            }
        }
    }

    let song = title.as_deref().unwrap_or("");
    let main_artist = artist
        .as_deref()
        .unwrap_or("")
        .split([',', '&', '•'])
        .next()
        .unwrap_or("")
        .trim();
    let song_ms = duration_sec.unwrap_or(240).saturating_mul(1000);

    let (blyrics, unison, netease, simpmusic, lrclib) = tokio::join!(
        fetch_better_lyrics_proxy(client, video_id, song, artist.as_deref().unwrap_or(""), duration_sec, song_ms),
        fetch_unison(client, video_id, song, artist.as_deref().unwrap_or(""), duration_sec, song_ms),
        fetch_netease(client, video_id, song, main_artist, duration_sec, song_ms),
        fetch_simpmusic(client, video_id, title.as_deref(), duration_sec),
        fetch_lrclib(client, video_id, song, main_artist, duration_sec),
    );

    let mut candidates: Vec<(i32, LyricsResult)> = Vec::new();
    for item in [blyrics, unison, netease, simpmusic, lrclib]
        .into_iter()
        .flatten()
    {
        let rank = score_candidate(&item);
        candidates.push((rank, item));
    }

    candidates.sort_by(|a, b| b.0.cmp(&a.0));

    if let Some((_, best)) = candidates.into_iter().next() {
        if best.has_time_sync || !best.plain_lyrics.trim().is_empty() {
            store_cached_lyrics(video_id, &best);
            return Ok(best);
        }
    }

    if let Some(ytm_plain) = fetch_ytm_browse_lyrics(client, video_id).await {
        store_cached_lyrics(video_id, &ytm_plain);
        return Ok(ytm_plain);
    }

    Err(YtmError::NotFound(format!(
        "Lyrics not found for {}",
        video_id
    )))
}

fn score_candidate(res: &LyricsResult) -> i32 {
    let mut score = match res.source_provider.as_str() {
        "better-lyrics" => 95,
        "unison" => 90,
        "qq-qrc" => 86,
        "netease" => 84,
        "simpmusic" => 78,
        "lrclib" => 75,
        "kugou" => 70,
        _ => 40,
    };
    if res.has_word_sync {
        score += 1000;
    } else if res.has_time_sync {
        score += 500;
    }
    if res
        .lines
        .iter()
        .any(|l| l.romanization.is_some() || l.translation.is_some())
    {
        score += 35;
    }
    score
}

async fn fetch_better_lyrics_proxy(
    client: &InnerTubeClient,
    video_id: &str,
    song: &str,
    artist: &str,
    duration_sec: Option<u64>,
    song_ms: u64,
) -> Option<LyricsResult> {
    let mut form: Vec<(&str, String)> = vec![("videoId", video_id.to_string())];
    if !song.is_empty() {
        form.push(("song", song.to_string()));
    }
    if !artist.is_empty() {
        form.push(("artist", artist.to_string()));
    }
    if let Some(d) = duration_sec {
        form.push(("duration", d.to_string()));
    }
    form.push(("alwaysFetchMetadata", "false".to_string()));

    let resp = tokio::time::timeout(
        Duration::from_secs(9),
        client
            .http()
            .post(LYRICS_PROXY_URL)
            .header(reqwest::header::USER_AGENT, LYRICS_UA)
            .form(&form)
            .send(),
    )
    .await
    .ok()?
    .ok()?;

    if !resp.status().is_success() {
        return None;
    }
    let body = resp.text().await.ok()?;
    parse_better_lyrics_sse(video_id, &body, song_ms)
}

pub fn parse_better_lyrics_sse(video_id: &str, body: &str, mut song_ms: u64) -> Option<LyricsResult> {
    let mut best: Option<(i32, LyricsResult)> = None;

    for block in body.split("\n\n").flat_map(|b| b.split("\r\n\r\n")) {
        let mut event = "";
        let mut data = String::new();
        for line in block.lines() {
            if let Some(e) = line.strip_prefix("event:") {
                event = e.trim();
            } else if let Some(d) = line.strip_prefix("data:") {
                data.push_str(d.trim());
            }
        }
        if data.is_empty() || data == "[DONE]" || event == "error" {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(&data) else {
            continue;
        };
        if event == "metadata" {
            if let Some(d) = v["duration"]
                .as_f64()
                .or_else(|| v["duration"].as_str().and_then(|s| s.parse::<f64>().ok()))
            {
                if d > 0.0 {
                    song_ms = (d * 1000.0).round() as u64;
                }
            }
            continue;
        }

        let r = &v["results"];
        let provider = v["provider"].as_str().unwrap_or_default();
        let candidate = match provider {
            "golyrics" | "binimum" => {
                let raw = r["lyrics"].as_str().filter(|s| !s.is_empty())?;
                let ttml = serde_json::from_str::<Value>(raw)
                    .ok()
                    .and_then(|j| j["ttml"].as_str().map(str::to_string))
                    .unwrap_or_else(|| raw.to_string());
                parse_ttml_to_result(video_id, "better-lyrics", &ttml, song_ms)
            }
            "qq" => {
                let raw = r["lyrics"].as_str().filter(|s| !s.is_empty())?;
                let qrc = serde_json::from_str::<Value>(raw)
                    .ok()
                    .and_then(|j| j["lyrics"].as_str().map(str::to_string))
                    .unwrap_or_else(|| raw.to_string());
                parse_qrc_to_result(video_id, &qrc, song_ms)
            }
            "kugou" => {
                let raw = r["lyrics"].as_str().filter(|s| !s.is_empty())?;
                let lrc = serde_json::from_str::<Value>(raw)
                    .ok()
                    .and_then(|j| j["lyrics"].as_str().map(str::to_string))
                    .unwrap_or_else(|| raw.to_string());
                build_result_from_lrc(video_id, "kugou", Some(&lrc), None)
            }
            "lrclib" => {
                let synced = r["synced"].as_str().filter(|s| !s.is_empty());
                let plain = r["plain"].as_str().filter(|s| !s.is_empty());
                build_result_from_lrc(video_id, "lrclib", synced, plain)
            }
            _ => None,
        };

        if let Some(res) = candidate {
            let sc = score_candidate(&res);
            if best.as_ref().is_none_or(|(b, _)| sc > *b) {
                best = Some((sc, res));
            }
        }
    }

    best.map(|(_, r)| r)
}

async fn fetch_unison(
    client: &InnerTubeClient,
    video_id: &str,
    song: &str,
    artist: &str,
    duration_sec: Option<u64>,
    song_ms: u64,
) -> Option<LyricsResult> {
    let params = [
        ("v", video_id.to_string()),
        ("song", song.to_string()),
        ("artist", artist.to_string()),
        ("duration", duration_sec.unwrap_or(0).to_string()),
    ];
    let resp = tokio::time::timeout(
        Duration::from_secs(7),
        client
            .http()
            .get(UNISON_URL)
            .header(reqwest::header::USER_AGENT, LYRICS_UA)
            .query(&params)
            .send(),
    )
    .await
    .ok()?
    .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let json: Value = resp.json().await.ok()?;
    let data = &json["data"];
    if let Some(ttml) = data["ttml"]
        .as_str()
        .or_else(|| data["lyrics"].as_str())
        .filter(|s| s.contains("<tt"))
    {
        return parse_ttml_to_result(video_id, "unison", ttml, song_ms);
    }
    if let Some(lrc) = data["syncedLyrics"]
        .as_str()
        .or_else(|| data["lyrics"].as_str())
        .filter(|s| !s.trim().is_empty())
    {
        return build_result_from_lrc(video_id, "unison", Some(lrc), None);
    }
    None
}

async fn fetch_netease(
    client: &InnerTubeClient,
    video_id: &str,
    song: &str,
    artist: &str,
    duration_sec: Option<u64>,
    song_ms: u64,
) -> Option<LyricsResult> {
    let dur_ms = duration_sec?.saturating_mul(1000);
    if song.trim().is_empty() || artist.trim().is_empty() {
        return None;
    }
    let query = format!("{song} {artist}");
    let search_resp = tokio::time::timeout(
        Duration::from_secs(5),
        client
            .http()
            .get(format!("{NETEASE_BASE}/api/cloudsearch/pc"))
            .header(reqwest::header::REFERER, NETEASE_BASE)
            .header(reqwest::header::USER_AGENT, "Mozilla/5.0")
            .query(&[("s", query.as_str()), ("type", "1"), ("limit", "6")])
            .send(),
    )
    .await
    .ok()?
    .ok()?;
    if !search_resp.status().is_success() {
        return None;
    }
    let found: Value = search_resp.json().await.ok()?;
    let norm = |s: &str| -> String {
        s.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect()
    };
    let want_title = norm(song);
    let want_artist = norm(artist);
    let song_id = found["result"]["songs"]
        .as_array()?
        .iter()
        .filter_map(|item| {
            let id = item["id"].as_u64()?;
            let dt = item["dt"].as_u64().or_else(|| item["duration"].as_u64())?;
            if dt.abs_diff(dur_ms) > 4500 {
                return None;
            }
            let hit_title = norm(item["name"].as_str().unwrap_or(""));
            if hit_title.is_empty() || (!hit_title.contains(&want_title) && !want_title.contains(&hit_title)) {
                return None;
            }
            let artist_ok = item["ar"]
                .as_array()
                .or_else(|| item["artists"].as_array())
                .is_some_and(|arr| {
                    arr.iter().any(|a| {
                        let an = norm(a["name"].as_str().unwrap_or(""));
                        !an.is_empty() && (an.contains(&want_artist) || want_artist.contains(&an))
                    })
                });
            artist_ok.then_some((dt.abs_diff(dur_ms), id))
        })
        .min_by_key(|(delta, _)| *delta)
        .map(|(_, id)| id)?;

    let lyr_resp = tokio::time::timeout(
        Duration::from_secs(5),
        client
            .http()
            .get(format!("{NETEASE_BASE}/api/song/lyric/v1"))
            .header(reqwest::header::REFERER, NETEASE_BASE)
            .header(reqwest::header::USER_AGENT, "Mozilla/5.0")
            .query(&[
                ("id", song_id.to_string().as_str()),
                ("lv", "-1"),
                ("tv", "-1"),
                ("rv", "-1"),
                ("yv", "-1"),
            ])
            .send(),
    )
    .await
    .ok()?
    .ok()?;
    let doc: Value = lyr_resp.json().await.ok()?;
    parse_netease_doc(video_id, &doc, song_ms)
}

fn parse_netease_doc(video_id: &str, doc: &Value, song_ms: u64) -> Option<LyricsResult> {
    let strip_json_meta = |t: &str| -> String {
        t.lines()
            .filter(|l| !l.trim_start().starts_with('{'))
            .collect::<Vec<_>>()
            .join("\n")
    };
    let yrc = doc["yrc"]["lyric"].as_str().unwrap_or_default();
    let lrc_raw = strip_json_meta(doc["lrc"]["lyric"].as_str().unwrap_or_default());
    let tlyric_raw = strip_json_meta(doc["tlyric"]["lyric"].as_str().unwrap_or_default());
    let roma_raw = strip_json_meta(doc["romalrc"]["lyric"].as_str().unwrap_or_default());

    let (trans_lines, _) = parse_lrc_lines(Some(&tlyric_raw), None);
    let (roma_lines, _) = parse_lrc_lines(Some(&roma_raw), None);

    let mut lines = parse_yrc_lines(yrc, song_ms);
    let mut has_word_sync = !lines.is_empty();
    if lines.is_empty() {
        let (l_lines, w_sync) = parse_lrc_lines(Some(&lrc_raw), None);
        lines = l_lines;
        has_word_sync = w_sync;
    }
    if lines.is_empty() {
        return None;
    }

    attach_aux_lines(&mut lines, &trans_lines, false);
    attach_aux_lines(&mut lines, &roma_lines, true);

    let synced_lrc = Some(synthesize_enhanced_lrc(&lines));
    let plain_lyrics = lines
        .iter()
        .filter(|l| !l.instrumental)
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join("\n");

    Some(LyricsResult {
        video_id: video_id.to_string(),
        source_provider: "netease".to_string(),
        has_time_sync: true,
        has_word_sync,
        synced_lrc,
        plain_lyrics,
        lines,
        songwriters: Vec::new(),
        language: None,
    })
}

fn parse_yrc_lines(yrc: &str, song_ms: u64) -> Vec<LyricLine> {
    let mut out = Vec::new();
    for raw in yrc.lines() {
        let trimmed = raw.trim();
        let Some((head, mut rest)) = trimmed.strip_prefix('[').and_then(|r| r.split_once(']'))
        else {
            continue;
        };
        let Some((s_str, d_str)) = head.split_once(',') else {
            continue;
        };
        let (Ok(start_ms), Ok(dur_ms)) = (s_str.trim().parse::<u64>(), d_str.trim().parse::<u64>())
        else {
            continue;
        };
        if start_ms > 86_400_000 {
            continue;
        }
        let mut words: Vec<LyricWord> = Vec::new();
        while !rest.is_empty() {
            if let Some(after_open) = rest.strip_prefix('(') {
                if let Some((inner, after_close)) = after_open.split_once(')') {
                    let mut nums = inner.split(',');
                    if let (Some(ws), Some(wd), Some(_)) = (
                        nums.next().and_then(|x| x.trim().parse::<u64>().ok()),
                        nums.next().and_then(|x| x.trim().parse::<u64>().ok()),
                        nums.next(),
                    ) {
                        words.push(LyricWord {
                            start_ms: ws,
                            end_ms: ws.saturating_add(wd),
                            text: String::new(),
                            bg: false,
                        });
                        rest = after_close;
                        continue;
                    }
                }
            }
            let ch = rest.chars().next().unwrap();
            if let Some(last) = words.last_mut() {
                last.text.push(ch);
            }
            rest = &rest[ch.len_utf8()..];
        }
        words.retain(|w| !w.text.is_empty());
        let text: String = words.iter().map(|w| w.text.as_str()).collect::<String>().trim().to_string();
        if text.is_empty() || text.contains("纯音乐，请欣赏") {
            continue;
        }
        let end_ms = if dur_ms > 0 {
            start_ms.saturating_add(dur_ms)
        } else {
            words.last().map_or(start_ms + 3000, |w| w.end_ms)
        };
        out.push(LyricLine {
            start_ms,
            end_ms: end_ms.min(song_ms.max(end_ms)),
            text,
            words,
            romanization: None,
            translation: None,
            agent: None,
            instrumental: false,
        });
    }
    out
}

fn attach_aux_lines(lines: &mut [LyricLine], extras: &[LyricLine], is_roman: bool) {
    for extra in extras {
        if extra.text.trim().is_empty() {
            continue;
        }
        if let Some(target) = lines
            .iter_mut()
            .filter(|l| !l.instrumental && l.start_ms.abs_diff(extra.start_ms) <= 180)
            .min_by_key(|l| l.start_ms.abs_diff(extra.start_ms))
        {
            if target.text == extra.text {
                continue;
            }
            if is_roman {
                if target.romanization.is_none() {
                    target.romanization = Some(extra.text.clone());
                }
            } else if target.translation.is_none() {
                target.translation = Some(extra.text.clone());
            }
        }
    }
}

async fn fetch_simpmusic(
    client: &InnerTubeClient,
    video_id: &str,
    title: Option<&str>,
    target_dur: Option<u64>,
) -> Option<LyricsResult> {
    let resp = tokio::time::timeout(
        Duration::from_secs(6),
        client
            .http()
            .get(format!("{SIMPMUSIC_URL_BASE}/{video_id}"))
            .header(reqwest::header::USER_AGENT, "SimpMusicLyrics/1.0")
            .send(),
    )
    .await
    .ok()?
    .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let json: Value = resp.json().await.ok()?;
    let items = json.get("data")?.as_array()?;
    let mut best: Option<(i64, LyricsResult)> = None;
    for item in items {
        let synced = item["syncedLyrics"]
            .as_str()
            .filter(|s| !s.trim().is_empty());
        let rich = item["richSyncLyrics"]
            .as_str()
            .filter(|s| !s.trim().is_empty());
        let plain = item["plainLyric"].as_str().unwrap_or("");
        let (lines, has_word_sync) = parse_lrc_lines(synced, rich);
        let has_time_sync = !lines.is_empty();
        if !has_time_sync && plain.trim().is_empty() {
            continue;
        }
        let vote = item["vote"].as_i64().unwrap_or(0);
        let dur = item["durationSeconds"].as_u64();
        let mut score = vote * 10 + if has_word_sync { 700 } else if has_time_sync { 500 } else { 50 };
        if let (Some(td), Some(d)) = (target_dur, dur) {
            let diff = td.abs_diff(d);
            if diff <= 5 {
                score += 120;
            } else if diff > 20 {
                score -= 150;
            }
        }
        let _ = title;
        let plain_out = if plain.trim().is_empty() {
            lines
                .iter()
                .map(|l| l.text.as_str())
                .collect::<Vec<_>>()
                .join("\n")
        } else {
            plain.to_string()
        };
        let synced_lrc = rich.or(synced).map(str::to_string).or_else(|| {
            has_time_sync.then(|| synthesize_enhanced_lrc(&lines))
        });
        let res = LyricsResult {
            video_id: video_id.to_string(),
            source_provider: "simpmusic".to_string(),
            has_time_sync,
            has_word_sync,
            synced_lrc,
            plain_lyrics: plain_out,
            lines,
            songwriters: Vec::new(),
            language: None,
        };
        if best.as_ref().is_none_or(|(b, _)| score > *b) {
            best = Some((score, res));
        }
    }
    best.map(|(_, r)| r)
}

async fn fetch_lrclib(
    client: &InnerTubeClient,
    video_id: &str,
    song: &str,
    artist: &str,
    target_dur: Option<u64>,
) -> Option<LyricsResult> {
    if song.trim().is_empty() {
        return None;
    }
    let mut params = vec![("track_name", song)];
    if !artist.is_empty() {
        params.push(("artist_name", artist));
    }
    let resp = tokio::time::timeout(
        Duration::from_secs(7),
        client
            .http()
            .get(LRCLIB_SEARCH_URL)
            .header(reqwest::header::USER_AGENT, LYRICS_UA)
            .query(&params)
            .send(),
    )
    .await
    .ok()?
    .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let items: Vec<Value> = resp.json().await.ok()?;
    let mut best: Option<(i64, LyricsResult)> = None;
    for item in &items {
        let synced = item["syncedLyrics"]
            .as_str()
            .filter(|s| !s.trim().is_empty());
        let plain = item["plainLyrics"]
            .as_str()
            .filter(|s| !s.trim().is_empty());
        let dur = item["duration"].as_f64().map(|d| d.round() as u64);
        if let (Some(td), Some(d)) = (target_dur, dur) {
            if td.abs_diff(d) > 15 {
                continue;
            }
        }
        let Some(candidate) = build_result_from_lrc(video_id, "lrclib", synced, plain) else {
            continue;
        };
        let mut score = if candidate.has_word_sync {
            700
        } else if candidate.has_time_sync {
            500
        } else {
            100
        };
        if let (Some(td), Some(d)) = (target_dur, dur) {
            let diff = td.abs_diff(d);
            if diff <= 3 {
                score += 200;
            } else if diff <= 8 {
                score += 80;
            }
        }
        if best.as_ref().is_none_or(|(b, _)| score > *b) {
            best = Some((score, candidate));
        }
    }
    best.map(|(_, r)| r)
}

async fn fetch_ytm_browse_lyrics(client: &InnerTubeClient, video_id: &str) -> Option<LyricsResult> {
    let next_json = client
        .post_innertube(
            InnerTubeClientKind::WebRemix,
            "next",
            json!({ "videoId": video_id }),
        )
        .await
        .ok()?;
    let tabs = next_json
        .pointer("/contents/singleColumnMusicWatchNextResultsRenderer/tabbedRenderer/watchNextTabbedResultsRenderer/tabs")
        .and_then(Value::as_array)?;
    let browse_id = tabs.iter().find_map(|tab| {
        tab.pointer("/tabRenderer/endpoint/browseEndpoint/browseId")
            .and_then(Value::as_str)
            .filter(|id| id.starts_with("MPLYt_"))
            .map(str::to_string)
    })?;
    let lyr_json = client
        .post_innertube(
            InnerTubeClientKind::WebRemix,
            "browse",
            json!({ "browseId": browse_id }),
        )
        .await
        .ok()?;
    let desc = lyr_json
        .pointer("/contents/sectionListRenderer/contents/0/musicDescriptionShelfRenderer/description")?;
    let plain = if let Some(s) = desc.get("simpleText").and_then(Value::as_str) {
        s.to_string()
    } else if let Some(runs) = desc.get("runs").and_then(Value::as_array) {
        runs.iter()
            .filter_map(|r| r.get("text").and_then(Value::as_str))
            .collect::<String>()
    } else {
        String::new()
    };
    if plain.trim().is_empty() {
        return None;
    }
    Some(LyricsResult {
        video_id: video_id.to_string(),
        source_provider: "ytmusic".to_string(),
        has_time_sync: false,
        has_word_sync: false,
        synced_lrc: None,
        plain_lyrics: plain,
        lines: Vec::new(),
        songwriters: Vec::new(),
        language: None,
    })
}

fn build_result_from_lrc(
    video_id: &str,
    provider: &str,
    synced: Option<&str>,
    plain: Option<&str>,
) -> Option<LyricsResult> {
    let (lines, has_word_sync) = parse_lrc_lines(synced, None);
    let has_time_sync = !lines.is_empty();
    let plain_out = plain
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| {
            lines
                .iter()
                .map(|l| l.text.as_str())
                .collect::<Vec<_>>()
                .join("\n")
        });
    if !has_time_sync && plain_out.trim().is_empty() {
        return None;
    }
    let synced_lrc = if has_time_sync {
        Some(
            synced
                .map(str::to_string)
                .unwrap_or_else(|| synthesize_enhanced_lrc(&lines)),
        )
    } else {
        None
    };
    Some(LyricsResult {
        video_id: video_id.to_string(),
        source_provider: provider.to_string(),
        has_time_sync,
        has_word_sync,
        synced_lrc,
        plain_lyrics: plain_out,
        lines,
        songwriters: Vec::new(),
        language: None,
    })
}

// ------------------------------------------------------------------- TTML & QRC Parsers (`ytm-rs`)

pub fn ttml_time_ms(raw: &str) -> u64 {
    let t = raw.trim();
    if t.is_empty() {
        return 0;
    }
    for (suffix, mul) in [
        ("ms", 1.0),
        ("h", 3_600_000.0),
        ("m", 60_000.0),
        ("s", 1000.0),
    ] {
        if let Some(n) = t.strip_suffix(suffix) {
            if !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
                return (n.parse::<f64>().unwrap_or(0.0) * mul).round().max(0.0) as u64;
            }
        }
    }
    let parts: Vec<f64> = t
        .split(':')
        .map(|p| {
            p.chars()
                .filter(|c| c.is_ascii_digit() || *c == '.')
                .collect::<String>()
                .parse::<f64>()
                .unwrap_or(0.0)
        })
        .collect();
    let ms = match parts.len() {
        1 => parts[0] * 1000.0,
        2 => parts[0].trunc() * 60_000.0 + parts[1] * 1000.0,
        3 => parts[0].trunc() * 3_600_000.0 + parts[1].trunc() * 60_000.0 + parts[2] * 1000.0,
        _ => 0.0,
    };
    ms.round().max(0.0) as u64
}

fn bind_unbound_xml_prefixes(t: &str) -> String {
    let Some(start) = t.find("<tt") else {
        return t.to_string();
    };
    let Some(len) = t[start..].find('>') else {
        return t.to_string();
    };
    let tag = &t[start..start + len + 1];
    let mut declared: Vec<String> = vec!["xml".into(), "xmlns".into()];
    for (i, _) in tag.match_indices("xmlns:") {
        let name: String = tag[i + 6..]
            .chars()
            .take_while(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '-'))
            .collect();
        declared.push(name);
    }
    let mut used: Vec<String> = Vec::new();
    let chars: Vec<char> = t.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let at_tag = chars[i] == '<' || (chars[i] == '/' && i > 0 && chars[i - 1] == '<');
        let at_attr = chars[i].is_whitespace();
        if at_tag || at_attr {
            let mut j = i + 1;
            let mut name = String::new();
            while j < chars.len()
                && (chars[j].is_alphanumeric() || matches!(chars[j], '_' | '.' | '-'))
            {
                name.push(chars[j]);
                j += 1;
            }
            if !name.is_empty()
                && name.starts_with(|c: char| c.is_ascii_alphabetic())
                && j < chars.len()
                && chars[j] == ':'
            {
                let ok = if at_attr {
                    let mut k = j + 1;
                    while k < chars.len()
                        && (chars[k].is_alphanumeric() || matches!(chars[k], '_' | '.' | '-'))
                    {
                        k += 1;
                    }
                    while k < chars.len() && chars[k].is_whitespace() {
                        k += 1;
                    }
                    k < chars.len() && chars[k] == '='
                } else {
                    true
                };
                if ok && !used.contains(&name) {
                    used.push(name);
                }
            }
        }
        i += 1;
    }
    let missing: Vec<&String> = used.iter().filter(|u| !declared.contains(u)).collect();
    if missing.is_empty() {
        return t.to_string();
    }
    let extra: String = missing
        .iter()
        .map(|m| format!(" xmlns:{m}=\"urn:veluna:unbound:{m}\""))
        .collect();
    let new_tag = format!("{}{}>", &tag[..tag.len() - 1], extra);
    t.replacen(tag, &new_tag, 1)
}

fn xml_attr<'a>(node: roxmltree::Node<'a, '_>, name: &str) -> Option<&'a str> {
    node.attributes()
        .find(|a| a.name() == name)
        .map(|a| a.value())
}

fn xml_span_text(node: roxmltree::Node) -> String {
    let mut s = String::new();
    for c in node.children() {
        if c.is_text() {
            if let Some(t) = c.text() {
                s.push_str(t);
            }
        } else if c.is_element() && c.tag_name().name() == "span" {
            s.push_str(&xml_span_text(c));
        }
    }
    s
}

fn extract_ttml_words(node: roxmltree::Node, line_start: u64) -> (Vec<LyricWord>, String, bool) {
    let mut full = String::new();
    let mut words: Vec<LyricWord> = Vec::new();
    let mut timed = false;
    for child in node.children() {
        let is_bg = child.is_element() && xml_attr(child, "role") == Some("x-bg");
        let group: Vec<roxmltree::Node> = if is_bg {
            child.children().collect()
        } else {
            vec![child]
        };
        for item in group {
            if item.is_text() {
                let txt = item.text().unwrap_or_default();
                if txt.is_empty() {
                    continue;
                }
                full.push_str(txt);
                if let Some(prev) = words.last_mut() {
                    if txt.trim().is_empty() {
                        prev.text.push_str(txt);
                        continue;
                    }
                }
                let st = words.last().map_or(line_start, |w| w.end_ms);
                words.push(LyricWord {
                    start_ms: st,
                    end_ms: st,
                    text: txt.to_string(),
                    bg: is_bg,
                });
            } else if item.is_element() && item.tag_name().name() == "span" {
                let txt = xml_span_text(item);
                if txt.is_empty() {
                    continue;
                }
                let b = ttml_time_ms(xml_attr(item, "begin").unwrap_or_default());
                let e = ttml_time_ms(xml_attr(item, "end").unwrap_or_default()).max(b);
                words.push(LyricWord {
                    start_ms: b,
                    end_ms: e,
                    text: txt.clone(),
                    bg: is_bg,
                });
                full.push_str(&txt);
                timed = true;
            }
        }
    }
    if !timed {
        words.clear();
    }
    (words, full.trim().to_string(), timed)
}

pub fn parse_ttml_to_result(
    video_id: &str,
    provider: &str,
    ttml_raw: &str,
    song_ms: u64,
) -> Option<LyricsResult> {
    let cleaned = bind_unbound_xml_prefixes(&ttml_raw.replace("\\\"", "\""));
    let doc = roxmltree::Document::parse_with_options(
        &cleaned,
        roxmltree::ParsingOptions {
            allow_dtd: true,
            ..Default::default()
        },
    )
    .ok()?;
    let tt = doc.root_element();
    if tt.tag_name().name() != "tt" {
        return None;
    }
    let body = tt.children().find(|n| n.tag_name().name() == "body")?;
    let language = xml_attr(tt, "lang")
        .or_else(|| xml_attr(body, "lang"))
        .map(str::to_string);
    let head_meta = tt
        .children()
        .find(|n| n.tag_name().name() == "head")
        .and_then(|h| h.children().find(|n| n.tag_name().name() == "metadata"));

    let mut lines: Vec<LyricLine> = Vec::new();
    let mut key_map: HashMap<String, Vec<usize>> = HashMap::new();
    let mut has_word_sync = false;

    for div in body.children().filter(|n| n.tag_name().name() == "div") {
        for p in div.children().filter(|n| n.tag_name().name() == "p") {
            let Some(begin) = xml_attr(p, "begin") else {
                continue;
            };
            let start_ms = ttml_time_ms(begin);
            let end_raw = ttml_time_ms(xml_attr(p, "end").unwrap_or_default());
            let (words, text, timed) = extract_ttml_words(p, start_ms);
            if text.is_empty() {
                continue;
            }
            has_word_sync |= timed;
            let end_ms = if end_raw > start_ms {
                end_raw
            } else {
                words.last().map_or(start_ms + 3500, |w| w.end_ms.max(start_ms + 500))
            };
            let agent = xml_attr(p, "agent").map(str::to_string);
            if let Some(k) = xml_attr(p, "key") {
                key_map.entry(k.to_string()).or_default().push(lines.len());
            }
            lines.push(LyricLine {
                start_ms,
                end_ms,
                text,
                words,
                romanization: None,
                translation: None,
                agent,
                instrumental: false,
            });
        }
    }

    if lines.is_empty() {
        return None;
    }

    for idx in 0..lines.len().saturating_sub(1) {
        if lines[idx].end_ms <= lines[idx].start_ms {
            lines[idx].end_ms = lines[idx + 1].start_ms.max(lines[idx].start_ms + 500);
        }
    }
    if let Some(last) = lines.last_mut() {
        if last.end_ms <= last.start_ms {
            last.end_ms = song_ms.max(last.start_ms + 3000);
        }
    }

    let mut songwriters = Vec::new();
    if let Some(meta) = head_meta {
        if let Some(sw_node) = meta
            .descendants()
            .find(|n| n.tag_name().name() == "songwriters")
        {
            for w in sw_node
                .children()
                .filter(|n| n.tag_name().name() == "songwriter")
            {
                let name = xml_span_text(w).trim().to_string();
                if !name.is_empty() && !songwriters.contains(&name) {
                    songwriters.push(name);
                }
            }
        }
        if let Some(translations) = meta
            .descendants()
            .find(|n| n.tag_name().name() == "translations")
        {
            for tr in translations
                .children()
                .filter(|n| n.tag_name().name() == "translation")
            {
                for item in tr.children().filter(|n| n.is_element()) {
                    let Some(k) = xml_attr(item, "for").or_else(|| xml_attr(tr, "for")) else {
                        continue;
                    };
                    let txt = xml_span_text(item).trim().to_string();
                    if txt.is_empty() {
                        continue;
                    }
                    for &idx in key_map.get(k).map(Vec::as_slice).unwrap_or_default() {
                        if lines[idx].translation.is_none() {
                            lines[idx].translation = Some(txt.clone());
                        }
                    }
                }
            }
        }
        if let Some(translit) = meta
            .descendants()
            .find(|n| n.tag_name().name() == "transliterations")
        {
            for tr in translit
                .children()
                .filter(|n| n.tag_name().name() == "transliteration")
            {
                for item in tr.children().filter(|n| n.is_element()) {
                    let Some(k) = xml_attr(item, "for") else {
                        continue;
                    };
                    let txt = xml_span_text(item).trim().to_string();
                    if txt.is_empty() {
                        continue;
                    }
                    for &idx in key_map.get(k).map(Vec::as_slice).unwrap_or_default() {
                        if lines[idx].romanization.is_none() {
                            lines[idx].romanization = Some(txt.clone());
                        }
                    }
                }
            }
        }
    }

    let synced_lrc = Some(synthesize_enhanced_lrc(&lines));
    let plain_lyrics = lines
        .iter()
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join("\n");

    Some(LyricsResult {
        video_id: video_id.to_string(),
        source_provider: provider.to_string(),
        has_time_sync: true,
        has_word_sync,
        synced_lrc,
        plain_lyrics,
        lines,
        songwriters,
        language,
    })
}

fn parse_qrc_to_result(video_id: &str, raw_qrc: &str, song_ms: u64) -> Option<LyricsResult> {
    let content = if let Some(idx) = raw_qrc.find("LyricContent=\"") {
        let rest = &raw_qrc[idx + 14..];
        rest.split("\"/>")
            .next()
            .unwrap_or(rest)
            .replace("&quot;", "\"")
            .replace("&amp;", "&")
    } else {
        raw_qrc.to_string()
    };

    let mut lines = Vec::new();
    for line in content.lines().map(str::trim) {
        let Some(inner) = line.strip_prefix('[') else {
            continue;
        };
        let Some((hdr, body)) = inner.split_once(']') else {
            continue;
        };
        let Some((st_s, dur_s)) = hdr.split_once(',') else {
            continue;
        };
        let (Ok(start_ms), Ok(dur_ms)) = (st_s.parse::<u64>(), dur_s.parse::<u64>()) else {
            continue;
        };
        let mut words = Vec::new();
        let mut s = 0usize;
        let mut i = 0usize;
        while let Some(open_rel) = body[i..].find('(') {
            let open = i + open_rel;
            let parsed = body[open + 1..].find(')').and_then(|close_rel| {
                let (a, b) = body[open + 1..open + 1 + close_rel].split_once(',')?;
                Some((
                    a.parse::<u64>().ok()?,
                    b.parse::<u64>().ok()?,
                    open + 2 + close_rel,
                ))
            });
            if let Some((ws, wd, end_pos)) = parsed {
                let seg = &body[s..open];
                if !seg.is_empty() {
                    words.push(LyricWord {
                        start_ms: ws,
                        end_ms: ws.saturating_add(wd),
                        text: seg.to_string(),
                        bg: false,
                    });
                }
                s = end_pos;
                i = end_pos;
            } else {
                i = open + 1;
            }
        }
        let text: String = words
            .iter()
            .map(|w| w.text.as_str())
            .collect::<String>()
            .trim()
            .to_string();
        if text.is_empty() {
            continue;
        }
        lines.push(LyricLine {
            start_ms,
            end_ms: if dur_ms > 0 {
                start_ms + dur_ms
            } else {
                song_ms.max(start_ms + 3000)
            },
            text,
            words,
            romanization: None,
            translation: None,
            agent: None,
            instrumental: false,
        });
    }

    if lines.is_empty() {
        return None;
    }
    let has_word_sync = lines.iter().any(|l| !l.words.is_empty());
    let synced_lrc = Some(synthesize_enhanced_lrc(&lines));
    let plain_lyrics = lines
        .iter()
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join("\n");

    Some(LyricsResult {
        video_id: video_id.to_string(),
        source_provider: "qq-qrc".to_string(),
        has_time_sync: true,
        has_word_sync,
        synced_lrc,
        plain_lyrics,
        lines,
        songwriters: Vec::new(),
        language: None,
    })
}

pub fn format_lrc_timestamp(ms: u64) -> String {
    let mins = ms / 60_000;
    let secs = (ms % 60_000) / 1000;
    let cs = (ms % 1000) / 10;
    format!("{mins:02}:{secs:02}.{cs:02}")
}

pub fn synthesize_enhanced_lrc(lines: &[LyricLine]) -> String {
    let mut out = String::new();
    for line in lines {
        if line.instrumental {
            continue;
        }
        out.push('[');
        out.push_str(&format_lrc_timestamp(line.start_ms));
        out.push(']');
        if !line.words.is_empty() {
            for w in &line.words {
                out.push('<');
                out.push_str(&format_lrc_timestamp(w.start_ms));
                out.push('>');
                out.push_str(&w.text);
            }
            if let Some(last) = line.words.last() {
                if last.end_ms > last.start_ms {
                    out.push('<');
                    out.push_str(&format_lrc_timestamp(last.end_ms));
                    out.push('>');
                }
            }
        } else {
            out.push_str(&line.text);
        }
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_apple_ttml_word_karaoke_and_translations_from_sse() {
        let ttml = r#"<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="ja" xmlns:itunes="http://music.apple.com/lyric-ttml-internal">
          <head>
            <metadata>
              <iTunesMetadata>
                <songwriters><songwriter>Kenshi Yonezu</songwriter></songwriters>
                <translations><translation xml:lang="en"><text for="L1">Dreaming in the night</text></translation></translations>
                <transliterations><transliteration><text for="L1">Yoru ni yume wo miru</text></transliteration></transliterations>
              </iTunesMetadata>
            </metadata>
          </head>
          <body dur="03:30.000">
            <div>
              <p begin="00:12.500" end="00:16.000" itunes:key="L1"><span begin="00:12.500" end="00:13.400">夜に </span><span begin="00:13.400" end="00:16.000">夢を見る</span></p>
            </div>
          </body>
        </tt>"#;
        let sse = format!(
            "event: metadata\ndata: {{\"duration\":210}}\n\nevent: lyrics\ndata: {}\n\nevent: done\ndata: {{}}\n\n",
            serde_json::json!({
                "provider": "golyrics",
                "results": { "lyrics": ttml }
            })
        );
        let res = parse_better_lyrics_sse("aB1_CD-2345", &sse, 210_000).expect("parsed ttml");
        assert_eq!(res.source_provider, "better-lyrics");
        assert!(res.has_time_sync);
        assert!(res.has_word_sync);
        assert_eq!(res.songwriters, vec!["Kenshi Yonezu"]);
        assert_eq!(res.lines.len(), 1);
        assert_eq!(res.lines[0].start_ms, 12_500);
        assert_eq!(res.lines[0].end_ms, 16_000);
        assert_eq!(res.lines[0].words.len(), 2);
        assert_eq!(res.lines[0].words[0].text, "夜に ");
        assert_eq!(
            res.lines[0].translation.as_deref(),
            Some("Dreaming in the night")
        );
        assert_eq!(
            res.lines[0].romanization.as_deref(),
            Some("Yoru ni yume wo miru")
        );
        assert!(res
            .synced_lrc
            .as_deref()
            .unwrap()
            .contains("[00:12.50]<00:12.50>夜に <00:13.40>夢を見る"));
    }
}
