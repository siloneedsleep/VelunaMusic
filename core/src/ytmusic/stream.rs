use crate::ytmusic::cipher::{extract_query_param_raw, CipherEngine};
use crate::ytmusic::client::{InnerTubeClient, InnerTubeClientKind};
use crate::ytmusic::models::{StreamInfo, YtmError};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

const YOUTUBE_TARGET_LUFS: f64 = -14.0;

pub struct StreamResolver {
    cache: RwLock<HashMap<String, StreamInfo>>,
}

impl Default for StreamResolver {
    fn default() -> Self {
        Self::new()
    }
}

impl StreamResolver {
    pub fn new() -> Self {
        Self {
            cache: RwLock::new(HashMap::new()),
        }
    }

    pub fn invalidate(&self, video_id: &str) {
        if let Ok(mut guard) = self.cache.write() {
            guard.remove(video_id);
        }
    }

    pub async fn resolve_stream(
        &self,
        client: &InnerTubeClient,
        cipher: &CipherEngine,
        video_id: &str,
        force_refresh: bool,
    ) -> Result<StreamInfo, YtmError> {
        let now = now_epoch_sec();
        if !force_refresh {
            if let Some(hit) = self
                .cache
                .read()
                .ok()
                .and_then(|g| g.get(video_id).cloned())
            {
                if now + 120 < hit.expires_at {
                    return Ok(hit);
                }
            }
        }

        let clients = [
            InnerTubeClientKind::VisionOs,
            InnerTubeClientKind::IosProducer,
            InnerTubeClientKind::WebRemix,
            InnerTubeClientKind::TvHtml5,
            InnerTubeClientKind::AndroidMusic,
            InnerTubeClientKind::Android,
        ];

        let mut last_err = format!("No playable audio stream found for {}", video_id);
        let mut cached_sts: Option<u64> = None;

        for kind in clients {
            let needs_sts = matches!(
                kind,
                InnerTubeClientKind::WebRemix | InnerTubeClientKind::TvHtml5
            );
            let sts = if needs_sts {
                if let Some(s) = cached_sts {
                    s
                } else {
                    let s = cipher
                        .ensure_player_context(client)
                        .await
                        .map(|c| c.sts)
                        .unwrap_or(20773);
                    cached_sts = Some(s);
                    s
                }
            } else {
                0
            };

            let payload = if needs_sts {
                json!({
                    "videoId": video_id,
                    "contentCheckOk": true,
                    "racyCheckOk": true,
                    "playbackContext": {
                        "contentPlaybackContext": {
                            "html5Preference": "HTML5_PREF_WANTS",
                            "signatureTimestamp": sts
                        }
                    }
                })
            } else {
                json!({
                    "videoId": video_id,
                    "contentCheckOk": true,
                    "racyCheckOk": true
                })
            };

            let player = match client.post_innertube(kind, "player", payload).await {
                Ok(v) => v,
                Err(e) => {
                    last_err = e.to_string();
                    continue;
                }
            };

            let status = player
                .get("playabilityStatus")
                .and_then(|p| p.get("status"))
                .and_then(|s| s.as_str())
                .unwrap_or("");
            if status != "OK" {
                let reason = player
                    .get("playabilityStatus")
                    .and_then(|p| p.get("reason"))
                    .and_then(|s| s.as_str())
                    .unwrap_or(status);
                last_err = format!("{}: {}", kind.as_str(), reason);
                continue;
            }

            let title = player
                .get("videoDetails")
                .and_then(|d| d.get("title"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let author = player
                .get("videoDetails")
                .and_then(|d| d.get("author"))
                .and_then(|v| v.as_str())
                .map(|s| s.trim_end_matches(" - Topic").to_string());

            let player_loudness = extract_player_loudness_db(&player);

            let Some(streaming) = player.get("streamingData") else {
                last_err = format!("{}: missing streamingData", kind.as_str());
                continue;
            };

            let raw_formats: Vec<&Value> = streaming
                .get("adaptiveFormats")
                .and_then(|a| a.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter(|fmt| {
                            fmt.get("mimeType")
                                .and_then(|v| v.as_str())
                                .is_some_and(|m| m.starts_with("audio/"))
                                && fmt.get("drmFamilies").is_none()
                        })
                        .collect()
                })
                .unwrap_or_default();

            let has_original_dub_tag = raw_formats.iter().any(|f| is_original_audio_track(f));

            let mut candidates = Vec::new();
            for fmt in raw_formats {
                if has_original_dub_tag && !is_original_audio_track(fmt) {
                    continue;
                }
                let itag = fmt.get("itag").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                let mime_type = fmt
                    .get("mimeType")
                    .and_then(|v| v.as_str())
                    .unwrap_or("audio/mp4")
                    .to_string();
                let (container, codec) = parse_mime_type(&mime_type);
                let bitrate = fmt
                    .get("averageBitrate")
                    .or_else(|| fmt.get("bitrate"))
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                let sample_rate = parse_num_field(fmt.get("audioSampleRate"))
                    .map(|v| v as u32)
                    .unwrap_or(if codec.contains("opus") { 48000 } else { 44100 });
                let channels = fmt
                    .get("audioChannels")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(2) as u8;
                let content_length = parse_num_field(fmt.get("contentLength"));
                let duration_ms = parse_num_field(fmt.get("approxDurationMs")).or_else(|| {
                    player
                        .get("videoDetails")
                        .and_then(|d| parse_num_field(d.get("lengthSeconds")))
                        .map(|s| s * 1000)
                });
                let loudness_db = fmt
                    .get("loudnessDb")
                    .and_then(|v| v.as_f64())
                    .or(player_loudness);

                let direct_url = fmt.get("url").and_then(|v| v.as_str());
                let sig_cipher = fmt
                    .get("signatureCipher")
                    .or_else(|| fmt.get("cipher"))
                    .and_then(|v| v.as_str());

                let decode_n_param = sig_cipher.is_some()
                    || matches!(
                        kind,
                        InnerTubeClientKind::WebRemix | InnerTubeClientKind::TvHtml5
                    );
                let url = if !decode_n_param {
                    let Some(u) = direct_url else {
                        continue;
                    };
                    u.to_string()
                } else {
                    let Ok(u) = cipher
                        .deobfuscate_url(client, direct_url, sig_cipher, decode_n_param)
                        .await
                    else {
                        continue;
                    };
                    u
                };

                let fallback_url = second_googlevideo_host(&url);
                let expires_at = parse_expires_at(&url);
                let rank = codec_rank(itag, &mime_type, &codec);

                candidates.push((
                    rank,
                    bitrate,
                    sample_rate,
                    StreamInfo {
                        video_id: video_id.to_string(),
                        url,
                        fallback_url,
                        hls_segments: Vec::new(),
                        codec,
                        container,
                        mime_type,
                        itag,
                        bitrate,
                        bitrate_kbps: ((bitrate + 500) / 1000) as u32,
                        sample_rate,
                        channels,
                        content_length,
                        duration_ms,
                        loudness_db,
                        expires_at,
                        client_used: kind.as_str().to_string(),
                        title: title.clone(),
                        author: author.clone(),
                    },
                ));
            }

            candidates.sort_by(|a, b| {
                b.0.cmp(&a.0)
                    .then_with(|| b.1.cmp(&a.1))
                    .then_with(|| b.2.cmp(&a.2))
            });

            for (_, _, _, mut info) in candidates.into_iter().take(4) {
                if verify_stream_reachable(client, &info.url, kind.user_agent()).await {
                    if let Ok(mut guard) = self.cache.write() {
                        guard.insert(video_id.to_string(), info.clone());
                    }
                    return Ok(info);
                }
                if let Some(ref second) = info.fallback_url.clone() {
                    if verify_stream_reachable(client, second, kind.user_agent()).await {
                        info.url = second.clone();
                        info.fallback_url = None;
                        if let Ok(mut guard) = self.cache.write() {
                            guard.insert(video_id.to_string(), info.clone());
                        }
                        return Ok(info);
                    }
                }
            }

            if let Some(hls_url) = streaming.get("hlsManifestUrl").and_then(|v| v.as_str()) {
                if let Ok((segments, hls_dur_ms)) =
                    resolve_hls_audio_segments(client, hls_url, kind.user_agent()).await
                {
                    if !segments.is_empty() {
                        let info = StreamInfo {
                            video_id: video_id.to_string(),
                            url: hls_url.to_string(),
                            fallback_url: None,
                            hls_segments: segments,
                            codec: "mp4a.40.2".to_string(),
                            container: "hls".to_string(),
                            mime_type: "application/x-mpegURL".to_string(),
                            itag: 234,
                            bitrate: 136_000,
                            bitrate_kbps: 136,
                            sample_rate: 44100,
                            channels: 2,
                            content_length: None,
                            duration_ms: (hls_dur_ms > 0).then_some(hls_dur_ms),
                            loudness_db: player_loudness,
                            expires_at: parse_expires_at(hls_url),
                            client_used: kind.as_str().to_string(),
                            title,
                            author,
                        };
                        if let Ok(mut guard) = self.cache.write() {
                            guard.insert(video_id.to_string(), info.clone());
                        }
                        return Ok(info);
                    }
                }
            }

            last_err = format!("{}: candidate URLs failed HTTP check", kind.as_str());
        }

        Err(YtmError::Protocol(last_err))
    }
}

/// Checks YouTube's `xtags` protobuf (`\x05acont\x12\x08original`) so multi-language
/// dubbed tracks pick the original audio track instead of an auto-dubbed track.
pub fn is_original_audio_track(fmt: &Value) -> bool {
    if fmt["audioTrack"]["audioIsDefault"].as_bool() == Some(true) {
        return true;
    }
    let Some(xtags) = extract_xtags_str(fmt) else {
        return false;
    };
    const NEEDLE: &[u8] = b"\x05acont\x12\x08original";
    URL_SAFE_NO_PAD
        .decode(xtags.trim_end_matches('='))
        .ok()
        .is_some_and(|b| b.windows(NEEDLE.len()).any(|w| w == NEEDLE))
}

fn extract_xtags_str(fmt: &Value) -> Option<&str> {
    if let Some(u) = fmt["url"].as_str() {
        for part in u.split(['?', '&']) {
            if let Some(v) = part.strip_prefix("xtags=") {
                return Some(v);
            }
        }
        let mut segments = u.split('/');
        while let Some(k) = segments.next() {
            if k == "xtags" {
                return segments.next();
            }
        }
    }
    None
}

pub fn extract_player_loudness_db(player: &Value) -> Option<f64> {
    let audio_cfg = &player["playerConfig"]["audioConfig"];
    audio_cfg["loudnessDb"].as_f64().or_else(|| {
        audio_cfg["trackAbsoluteLoudnessLkfs"]
            .as_f64()
            .map(|lkfs| lkfs - YOUTUBE_TARGET_LUFS)
    })
}

/// Builds the failover GoogleVideo CDN URL from `mn=sn-first,sn-second` & `fvip`
/// (ported from `ytm-rs/src/stream.rs::second_host`).
pub fn second_googlevideo_host(raw_url: &str) -> Option<String> {
    let parsed = url::Url::parse(raw_url).ok()?;
    let host = parsed.host_str()?;
    let (rr_prefix, rest) = host.split_once("---sn-")?;
    if !rr_prefix.starts_with("rr") || !rr_prefix[2..].bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let current_sn = format!("sn-{}", rest.strip_suffix(".googlevideo.com")?);

    let (mn, fvip) = if let Some(q_mn) = extract_query_param_raw(raw_url, "mn") {
        let q_fvip = extract_query_param_raw(raw_url, "fvip")?;
        (q_mn, q_fvip)
    } else {
        let mut segs = parsed.path().split('/');
        let (mut p_mn, mut p_fvip) = (None, None);
        while let Some(k) = segs.next() {
            match k {
                "mn" => {
                    p_mn = segs.next().map(|v| {
                        urlencoding::decode(v)
                            .map(|c| c.into_owned())
                            .unwrap_or_else(|_| v.to_string())
                    })
                }
                "fvip" => p_fvip = segs.next().map(str::to_string),
                _ => {}
            }
        }
        (p_mn?, p_fvip?)
    };

    if !fvip.bytes().all(|b| b.is_ascii_digit()) || fvip.is_empty() {
        return None;
    }
    let (first_sn, second_sn) = mn.split_once(',')?;
    if first_sn != current_sn
        || !second_sn.starts_with("sn-")
        || !second_sn
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return None;
    }
    let new_host = format!("rr{fvip}---{second_sn}.googlevideo.com");
    let mut updated = parsed;
    updated.set_host(Some(&new_host)).ok()?;
    Some(updated.into())
}

async fn resolve_hls_audio_segments(
    client: &InnerTubeClient,
    manifest_url: &str,
    user_agent: &str,
) -> Result<(Vec<String>, u64), YtmError> {
    let master = client
        .http()
        .get(manifest_url)
        .header("User-Agent", user_agent)
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;

    let mut playlist_url = None;
    for line in master.lines() {
        let Some(attrs) = line.strip_prefix("#EXT-X-MEDIA:") else {
            continue;
        };
        if !attrs.contains("TYPE=AUDIO") || !attrs.contains("/itag/234/") {
            continue;
        }
        let is_default = attrs.contains("DEFAULT=YES") || playlist_url.is_none();
        if is_default {
            if let Some(uri_part) = attrs.split("URI=\"").nth(1) {
                if let Some(u) = uri_part.split('"').next() {
                    playlist_url = Some(u.to_string());
                    if attrs.contains("DEFAULT=YES") {
                        break;
                    }
                }
            }
        }
    }

    let Some(pl_url) = playlist_url else {
        return Err(YtmError::NotFound("No itag 234 HLS audio stream".into()));
    };

    let media_m3u8 = client
        .http()
        .get(&pl_url)
        .header("User-Agent", user_agent)
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;

    let mut segments = Vec::new();
    let mut total_sec = 0.0f64;
    let mut pending_dur = None;
    for line in media_m3u8.lines().map(str::trim) {
        if let Some(rest) = line.strip_prefix("#EXTINF:") {
            let num = rest.split(',').next().unwrap_or("0");
            pending_dur = num.parse::<f64>().ok();
        } else if !line.is_empty() && !line.starts_with('#') {
            if let Some(d) = pending_dur.take() {
                total_sec += d;
                segments.push(line.to_string());
            }
        }
    }
    Ok((segments, (total_sec * 1000.0).round() as u64))
}

async fn verify_stream_reachable(client: &InnerTubeClient, url: &str, user_agent: &str) -> bool {
    let separator = if url.contains('?') { '&' } else { '?' };
    if let Ok(resp) = client
        .http()
        .get(format!("{}{}range=0-0", url, separator))
        .header("User-Agent", user_agent)
        .send()
        .await
    {
        let code = resp.status().as_u16();
        if code == 200 || code == 206 {
            return true;
        }
    }

    if let Ok(resp) = client
        .http()
        .get(url)
        .header("User-Agent", user_agent)
        .header("Range", "bytes=0-1023")
        .send()
        .await
    {
        let code = resp.status().as_u16();
        if code == 200 || code == 206 {
            return true;
        }
    }

    false
}

#[allow(dead_code)]
pub(super) fn direct_audio(id: &str, player: &Value) -> Result<StreamInfo, YtmError> {
    let unavailable = || YtmError::NotFound("Open this track in the YouTube player".into());
    if player
        .pointer("/playabilityStatus/status")
        .and_then(Value::as_str)
        != Some("OK")
    {
        return Err(unavailable());
    }
    let formats = player
        .pointer("/streamingData/adaptiveFormats")
        .and_then(Value::as_array)
        .ok_or_else(unavailable)?;
    let has_original = formats.iter().any(is_original_audio_track);
    let (fmt, url, mime) = formats
        .iter()
        .filter(|fmt| !has_original || is_original_audio_track(fmt))
        .filter_map(|fmt| {
            let mime = fmt["mimeType"].as_str()?;
            let url = url::Url::parse(fmt["url"].as_str()?).ok()?;
            (mime.starts_with("audio/")
                && url.scheme() == "https"
                && url.username().is_empty()
                && url.password().is_none()
                && url.port().is_none()
                && url.host_str()?.ends_with(".googlevideo.com")
                && fmt.get("drmFamilies").is_none())
            .then_some((fmt, url, mime))
        })
        .max_by_key(|(fmt, _, mime)| {
            let itag = fmt["itag"].as_u64().unwrap_or(0) as u32;
            let (_, codec) = parse_mime_type(mime);
            (
                codec_rank(itag, mime, &codec),
                parse_num_field(fmt.get("bitrate")).unwrap_or(0),
            )
        })
        .ok_or_else(unavailable)?;
    let (container, codec) = parse_mime_type(mime);
    let bitrate = parse_num_field(fmt.get("averageBitrate"))
        .or_else(|| parse_num_field(fmt.get("bitrate")))
        .unwrap_or(0);
    let raw_url: String = url.into();
    let fallback_url = second_googlevideo_host(&raw_url);
    Ok(StreamInfo {
        video_id: id.into(),
        expires_at: parse_expires_at(&raw_url),
        url: raw_url,
        fallback_url,
        hls_segments: Vec::new(),
        codec,
        container,
        mime_type: mime.into(),
        itag: fmt["itag"].as_u64().unwrap_or(0) as u32,
        bitrate,
        bitrate_kbps: ((bitrate + 500) / 1000) as u32,
        sample_rate: parse_num_field(fmt.get("audioSampleRate")).unwrap_or(0) as u32,
        channels: fmt["audioChannels"].as_u64().unwrap_or(0) as u8,
        content_length: parse_num_field(fmt.get("contentLength")),
        duration_ms: parse_num_field(fmt.get("approxDurationMs")),
        loudness_db: fmt["loudnessDb"]
            .as_f64()
            .or_else(|| extract_player_loudness_db(player)),
        client_used: "VISIONOS".into(),
        title: player
            .pointer("/videoDetails/title")
            .and_then(Value::as_str)
            .map(str::to_owned),
        author: player
            .pointer("/videoDetails/author")
            .and_then(Value::as_str)
            .map(str::to_owned),
    })
}

pub fn now_epoch_sec() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn parse_expires_at(url: &str) -> u64 {
    if let Some(exp) = extract_query_param_raw(url, "expire").and_then(|s| s.parse::<u64>().ok()) {
        return exp;
    }
    if let Some(seg) = url.split("/expire/").nth(1) {
        if let Some(num) = seg.split('/').next().and_then(|s| s.parse::<u64>().ok()) {
            return num;
        }
    }
    now_epoch_sec() + 18000
}

pub fn parse_mime_type(mime: &str) -> (String, String) {
    let base = mime.split(';').next().unwrap_or("").trim();
    let container = match base {
        "audio/webm" => "webm",
        "audio/mp4" => "mp4",
        "audio/ogg" => "ogg",
        other => other.strip_prefix("audio/").unwrap_or("unknown"),
    }
    .to_string();

    let codec = if let Some(after) = mime.split("codecs=").nth(1) {
        after
            .trim()
            .trim_matches('"')
            .trim_matches('\'')
            .split('"')
            .next()
            .unwrap_or("")
            .trim()
            .to_string()
    } else if container == "webm" {
        "opus".to_string()
    } else {
        "mp4a.40.2".to_string()
    }
    ;

    (container, codec)
}

pub fn codec_rank(itag: u32, mime: &str, codec: &str) -> i32 {
    match itag {
        774 => 1000,
        251 => 950,
        141 => 900,
        140 => 850,
        250 => 700,
        139 => 620,
        249 => 580,
        _ => {
            let c = codec.to_ascii_lowercase();
            let m = mime.to_ascii_lowercase();
            if c.contains("opus") || m.contains("opus") {
                820
            } else if c.contains("mp4a") || c.contains("aac") {
                760
            } else {
                200
            }
        }
    }
}

fn parse_num_field(val: Option<&Value>) -> Option<u64> {
    val.and_then(|v| {
        v.as_u64()
            .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_direct_audio_requires_playability_and_a_provider_media_url() {
        let mut player = json!({"playabilityStatus":{"status":"OK"},"streamingData":{"adaptiveFormats":[
            {"mimeType":"audio/webm; codecs=\"opus\"","itag":251,"bitrate":140000,"audioSampleRate":"48000","url":"https://music.googlevideo.com/file"},
            {"mimeType":"audio/mp4","bitrate":500000,"url":"https://googlevideo.com.example.org/file"}
        ]}});
        let info = direct_audio("abcdefghijk", &player).unwrap();
        assert_eq!((info.bitrate_kbps, info.sample_rate), (140, 48000));
        player["playabilityStatus"]["status"] = json!("UNPLAYABLE");
        assert!(direct_audio("abcdefghijk", &player).is_err());
    }

    #[test]
    fn xtags_filters_dubbed_audio_and_second_host_switches_cdn() {
        let orig_xtags = URL_SAFE_NO_PAD.encode(b"\x0a\x11\x0a\x05acont\x12\x08original");
        let dub_xtags = URL_SAFE_NO_PAD.encode(b"\x0a\x0f\x0a\x05acont\x12\x06dubbed");
        let player = json!({
            "playabilityStatus": { "status": "OK" },
            "playerConfig": { "audioConfig": { "trackAbsoluteLoudnessLkfs": -11.5 } },
            "streamingData": {
                "adaptiveFormats": [
                    {
                        "itag": 251,
                        "mimeType": "audio/webm; codecs=\"opus\"",
                        "bitrate": 160000,
                        "audioSampleRate": "48000",
                        "url": format!("https://rr1---sn-a.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=3&xtags={dub_xtags}")
                    },
                    {
                        "itag": 251,
                        "mimeType": "audio/webm; codecs=\"opus\"",
                        "bitrate": 150000,
                        "audioSampleRate": "48000",
                        "url": format!("https://rr1---sn-a.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=3&xtags={orig_xtags}")
                    }
                ]
            }
        });
        let info = direct_audio("abcdefghijk", &player).unwrap();
        assert_eq!(info.bitrate_kbps, 150);
        assert_eq!(info.loudness_db, Some(2.5));
        assert_eq!(
            info.fallback_url.as_deref(),
            Some(
                format!(
                    "https://rr3---sn-b.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=3&xtags={orig_xtags}"
                )
                .as_str()
            )
        );
    }

    #[test]
    fn codec_selection_prefers_opus_and_high_aac() {
        assert!(
            codec_rank(251, "audio/webm; codecs=\"opus\"", "opus")
                > codec_rank(140, "audio/mp4; codecs=\"mp4a.40.2\"", "mp4a.40.2")
        );
        assert!(
            codec_rank(774, "audio/webm; codecs=\"opus\"", "opus")
                > codec_rank(251, "audio/webm; codecs=\"opus\"", "opus")
        );
        assert!(
            codec_rank(140, "audio/mp4; codecs=\"mp4a.40.2\"", "mp4a.40.2")
                > codec_rank(250, "audio/webm; codecs=\"opus\"", "opus")
        );
    }

    #[test]
    fn mime_and_expire_parsing() {
        let (container, codec) = parse_mime_type("audio/webm; codecs=\"opus\"");
        assert_eq!(container, "webm");
        assert_eq!(codec, "opus");

        let (container_aac, codec_aac) = parse_mime_type("audio/mp4; codecs=\"mp4a.40.2\"");
        assert_eq!(container_aac, "mp4");
        assert_eq!(codec_aac, "mp4a.40.2");

        assert_eq!(
            parse_expires_at(
                "https://example.googlevideo.com/videoplayback?expire=1799999999&itag=251"
            ),
            1799999999
        );
    }
}
