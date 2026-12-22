//! Lightweight non-blocking ListenBrainz & Last.fm scrobbling helpers.

use md5::{Digest, Md5};
use serde_json::json;

/// Submit a "playing_now" or "single" listen to ListenBrainz.
pub async fn submit_listenbrainz(
    http: &reqwest::Client,
    token: &str,
    listen_type: &str,
    artist: &str,
    track: &str,
    album: Option<&str>,
    duration_ms: u64,
    listened_at: Option<u64>,
) -> anyhow::Result<()> {
    let tok = token.trim();
    if tok.is_empty() || track.trim().is_empty() || artist.trim().is_empty() {
        return Ok(());
    }
    let mut track_meta = json!({
        "artist_name": artist,
        "track_name": track,
        "additional_info": {
            "media_player": "VelunaMusic",
            "duration_ms": duration_ms,
        }
    });
    if let Some(alb) = album.map(str::trim).filter(|s| !s.is_empty()) {
        track_meta["release_name"] = json!(alb);
    }
    let mut entry = json!({ "track_metadata": track_meta });
    if let Some(ts) = listened_at {
        entry["listened_at"] = json!(ts);
    }
    let body = json!({
        "listen_type": listen_type,
        "payload": [entry],
    });
    let resp = http
        .post("https://api.listenbrainz.org/1/submit-listens")
        .header("Authorization", format!("Token {tok}"))
        .json(&body)
        .send()
        .await?;
    if !resp.status().is_success() {
        anyhow::bail!("ListenBrainz HTTP {}", resp.status());
    }
    Ok(())
}

/// Submit a Last.fm track.updateNowPlaying or track.scrobble request.
#[allow(clippy::too_many_arguments)]
pub async fn submit_lastfm(
    http: &reqwest::Client,
    api_key: &str,
    api_secret: &str,
    session_key: &str,
    method: &str,
    artist: &str,
    track: &str,
    album: Option<&str>,
    timestamp: Option<u64>,
) -> anyhow::Result<()> {
    let (ak, sec, sk) = (api_key.trim(), api_secret.trim(), session_key.trim());
    if ak.is_empty() || sec.is_empty() || sk.is_empty() || track.trim().is_empty() || artist.trim().is_empty() {
        return Ok(());
    }
    let mut params: Vec<(&str, String)> = vec![
        ("api_key", ak.to_string()),
        ("artist", artist.to_string()),
        ("method", method.to_string()),
        ("sk", sk.to_string()),
        ("track", track.to_string()),
    ];
    if let Some(alb) = album.map(str::trim).filter(|s| !s.is_empty()) {
        params.push(("album", alb.to_string()));
    }
    if let Some(ts) = timestamp {
        params.push(("timestamp", ts.to_string()));
    }
    params.sort_by(|a, b| a.0.cmp(b.0));

    let mut sig_src = String::new();
    for (k, v) in &params {
        sig_src.push_str(k);
        sig_src.push_str(v);
    }
    sig_src.push_str(sec);
    let digest = Md5::digest(sig_src.as_bytes());
    let mut api_sig = String::with_capacity(32);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut api_sig, "{b:02x}");
    }
    params.push(("api_sig", api_sig));
    params.push(("format", "json".to_string()));

    let resp = http
        .post("https://ws.audioscrobbler.com/2.0/")
        .form(&params)
        .send()
        .await?;
    if !resp.status().is_success() {
        anyhow::bail!("Last.fm HTTP {}", resp.status());
    }
    Ok(())
}
