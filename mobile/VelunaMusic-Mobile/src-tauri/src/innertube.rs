use serde_json::{json, Value};

use crate::models::{HomeFeed, Track};

const INNERTUBE_BASE: &str = "https://music.youtube.com/youtubei/v1";

pub struct InnerTubeClient {
    http: reqwest::Client,
}

impl InnerTubeClient {
    pub fn new(http: reqwest::Client) -> Self {
        Self { http }
    }

    fn web_remix_context() -> Value {
        json!({
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": "1.20250101.01.00",
                "hl": "vi",
                "gl": "VN"
            }
        })
    }

    pub async fn home_feed(&self) -> Result<HomeFeed, String> {
        let body = json!({
            "context": Self::web_remix_context(),
            "browseId": "FEmusic_home"
        });
        let resp = self
            .http
            .post(format!("{INNERTUBE_BASE}/browse?prettyPrint=false"))
            .json(&body)
            .send()
            .await
            .map_err(|_| "Khong the ket noi YouTube Music.".to_string())?;
        if !resp.status().is_success() {
            return Err("Khong tai duoc bang tin trang chu.".to_string());
        }
        let value: Value = resp
            .json()
            .await
            .map_err(|_| "Phan hoi trang chu khong hop le.".to_string())?;
        let mut tracks = Vec::new();
        collect_tracks(&value, &mut tracks, 12);
        Ok(HomeFeed {
            featured: tracks,
            recent: Vec::new(),
        })
    }

    pub async fn search(&self, query: &str) -> Result<Vec<Track>, String> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }
        let body = json!({
            "context": Self::web_remix_context(),
            "query": trimmed,
            "params": "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"
        });
        let resp = self
            .http
            .post(format!("{INNERTUBE_BASE}/search?prettyPrint=false"))
            .json(&body)
            .send()
            .await
            .map_err(|_| "Khong the ket noi may chu tim kiem.".to_string())?;
        if !resp.status().is_success() {
            return Err("Tim kiem that bai.".to_string());
        }
        let value: Value = resp
            .json()
            .await
            .map_err(|_| "Du lieu tim kiem khong hop le.".to_string())?;
        let mut tracks = Vec::new();
        collect_tracks(&value, &mut tracks, 24);
        Ok(tracks)
    }

    pub async fn resolve_audio_stream(&self, video_id: &str) -> Result<Option<String>, String> {
        let body = json!({
            "context": {
                "client": {
                    "clientName": "ANDROID_MUSIC",
                    "clientVersion": "7.21.50",
                    "androidSdkVersion": 34,
                    "hl": "vi",
                    "gl": "VN"
                }
            },
            "videoId": video_id
        });
        let resp = self
            .http
            .post(format!("{INNERTUBE_BASE}/player?prettyPrint=false"))
            .json(&body)
            .send()
            .await
            .map_err(|_| "Khong the lay luong phat nhac.".to_string())?;
        if !resp.status().is_success() {
            return Ok(None);
        }
        let value: Value = resp
            .json()
            .await
            .map_err(|_| "Du lieu luong nhac khong hop le.".to_string())?;
        let formats = value
            .pointer("/streamingData/adaptiveFormats")
            .and_then(|v| v.as_array());
        let Some(formats) = formats else {
            return Ok(None);
        };
        let mut best_url: Option<String> = None;
        let mut best_bitrate: u64 = 0;
        for fmt in formats {
            let mime = fmt.get("mimeType").and_then(|v| v.as_str()).unwrap_or("");
            if !mime.starts_with("audio/") {
                continue;
            }
            let Some(url) = fmt.get("url").and_then(|v| v.as_str()) else {
                continue;
            };
            let bitrate = fmt.get("bitrate").and_then(|v| v.as_u64()).unwrap_or(0);
            if bitrate >= best_bitrate {
                best_bitrate = bitrate;
                best_url = Some(url.to_string());
            }
        }
        Ok(best_url)
    }
}

fn collect_tracks(node: &Value, out: &mut Vec<Track>, limit: usize) {
    if out.len() >= limit {
        return;
    }
    match node {
        Value::Object(map) => {
            if let Some(renderer) = map.get("musicResponsiveListItemRenderer") {
                if let Some(track) = parse_list_item(renderer) {
                    if !out.iter().any(|t| t.id == track.id) {
                        out.push(track);
                        if out.len() >= limit {
                            return;
                        }
                    }
                }
            }
            if let Some(renderer) = map.get("musicTwoRowItemRenderer") {
                if let Some(track) = parse_two_row_item(renderer) {
                    if !out.iter().any(|t| t.id == track.id) {
                        out.push(track);
                        if out.len() >= limit {
                            return;
                        }
                    }
                }
            }
            for v in map.values() {
                collect_tracks(v, out, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        Value::Array(items) => {
            for item in items {
                collect_tracks(item, out, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        _ => {}
    }
}

fn parse_list_item(node: &Value) -> Option<Track> {
    let video_id = node
        .pointer("/playlistItemData/videoId")
        .or_else(|| node.pointer("/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint/videoId"))
        .and_then(|v| v.as_str())?
        .to_string();

    let title = first_flex_text(node, 0)?;
    let artist = first_flex_text(node, 1).unwrap_or_else(|| "Nghe si".to_string());
    let artwork_url = best_thumbnail(node.pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails"))
        .unwrap_or_default();

    Some(Track {
        id: video_id,
        title,
        artist,
        album: String::new(),
        artwork_url,
        duration_ms: 0,
        stream_url: None,
        accent_hex: Some("#38BDF8".to_string()),
    })
}

fn parse_two_row_item(node: &Value) -> Option<Track> {
    let video_id = node
        .pointer("/navigationEndpoint/watchEndpoint/videoId")
        .and_then(|v| v.as_str())?
        .to_string();
    let title = join_runs(node.pointer("/title/runs"))?;
    let artist = join_runs(node.pointer("/subtitle/runs")).unwrap_or_else(|| "Veluna".to_string());
    let artwork_url = best_thumbnail(node.pointer("/thumbnailRenderer/musicThumbnailRenderer/thumbnail/thumbnails"))
        .unwrap_or_default();

    Some(Track {
        id: video_id,
        title,
        artist,
        album: String::new(),
        artwork_url,
        duration_ms: 0,
        stream_url: None,
        accent_hex: Some("#38BDF8".to_string()),
    })
}

fn first_flex_text(node: &Value, index: usize) -> Option<String> {
    let col = node
        .pointer("/flexColumns")?
        .as_array()?
        .get(index)?;
    join_runs(col.pointer("/musicResponsiveListItemFlexColumnRenderer/text/runs"))
}

fn join_runs(runs: Option<&Value>) -> Option<String> {
    let arr = runs?.as_array()?;
    let joined: String = arr
        .iter()
        .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
        .collect::<Vec<_>>()
        .join("")
        .trim()
        .to_string();
    if joined.is_empty() {
        None
    } else {
        Some(joined)
    }
}

fn best_thumbnail(thumbnails: Option<&Value>) -> Option<String> {
    let arr = thumbnails?.as_array()?;
    arr.iter()
        .filter_map(|t| {
            let url = t.get("url")?.as_str()?;
            let w = t.get("width").and_then(|v| v.as_u64()).unwrap_or(0);
            Some((w, url.to_string()))
        })
        .max_by_key(|(w, _)| *w)
        .map(|(_, url)| url)
}
