use crate::ytmusic::client::InnerTubeClient;
use crate::ytmusic::models::{
    AlbumDetail, AlbumRef, ArtistDetail, ArtistRef, ExploreResponse, HomeItem, HomeItemKind,
    HomeMoodChip, HomeResponse, HomeShelf, LyricLine, LyricWord, LyricsResult, PlaylistDetail,
    RecordingKind, SearchResponse, UpNextResponse, YtmAccountStatus, YtmAlbumSummary,
    YtmArtistSummary, YtmError, YtmPlaylistSummary, YtmTrack,
};
use regex::Regex;
use serde_json::Value;
use std::collections::HashSet;
use std::sync::OnceLock;

pub fn classify_recording_kind(
    title: &str,
    subtitle: &str,
    has_live_badge: bool,
    video_type: Option<&str>,
) -> RecordingKind {
    if has_live_badge {
        return RecordingKind::Live;
    }
    static LIVE_RE: OnceLock<Regex> = OnceLock::new();
    static REMIX_RE: OnceLock<Regex> = OnceLock::new();
    static KARAOKE_RE: OnceLock<Regex> = OnceLock::new();
    static COVER_RE: OnceLock<Regex> = OnceLock::new();
    static INST_RE: OnceLock<Regex> = OnceLock::new();

    let live_re = LIVE_RE.get_or_init(|| {
        Regex::new(r"(?i)(?:\blive\b|\btrực tiếp\b|\bunplugged\b|\bconcert\b|\blive at\b|\blive from\b|\bin concert\b)")
            .expect("live re")
    });
    let remix_re = REMIX_RE.get_or_init(|| {
        Regex::new(r"(?i)(?:\bremix\b|\bvip mix\b|\bbootleg\b|\bmashup\b|\brework\b|\bclub mix\b|\bextended mix\b|\bslowed\b|\bsped up\b|\bnightcore\b|\blofi mix\b)")
            .expect("remix re")
    });
    let karaoke_re = KARAOKE_RE.get_or_init(|| Regex::new(r"(?i)\bkaraoke\b").expect("karaoke re"));
    let cover_re = COVER_RE.get_or_init(|| Regex::new(r"(?i)\bcover\b").expect("cover re"));
    let inst_re = INST_RE.get_or_init(|| {
        Regex::new(r"(?i)(?:\binstrumental\b|\boff vocal\b|\bbeat version\b|\binst\.?\b)")
            .expect("inst re")
    });

    let combined = format!("{} {}", title, subtitle);
    if remix_re.is_match(&combined) {
        return RecordingKind::Remix;
    }
    if live_re.is_match(&combined) {
        return RecordingKind::Live;
    }
    if karaoke_re.is_match(&combined) {
        return RecordingKind::Karaoke;
    }
    if cover_re.is_match(&combined) {
        return RecordingKind::Cover;
    }
    if inst_re.is_match(&combined) {
        return RecordingKind::Instrumental;
    }
    if matches!(video_type, Some("MUSIC_VIDEO_TYPE_PRIVATELY_OWNED_TRACK")) {
        return RecordingKind::Original;
    }
    RecordingKind::Original
}

pub fn parse_duration_sec(text: &str) -> Option<u64> {
    let trimmed = text.trim();
    if trimmed.is_empty() || !trimmed.contains(':') {
        return None;
    }
    let parts: Vec<&str> = trimmed.split(':').collect();
    if parts.len() == 2 {
        let m = parts[0].trim().parse::<u64>().ok()?;
        let s = parts[1].trim().parse::<u64>().ok()?;
        Some(m * 60 + s)
    } else if parts.len() == 3 {
        let h = parts[0].trim().parse::<u64>().ok()?;
        let m = parts[1].trim().parse::<u64>().ok()?;
        let s = parts[2].trim().parse::<u64>().ok()?;
        Some(h * 3600 + m * 60 + s)
    } else {
        None
    }
}

fn runs_text(val: Option<&Value>) -> String {
    let Some(v) = val else {
        return String::new();
    };
    if let Some(s) = v.get("simpleText").and_then(|x| x.as_str()) {
        return s.to_string();
    }
    if let Some(arr) = v.get("runs").and_then(|x| x.as_array()) {
        let mut out = String::new();
        for run in arr {
            if let Some(t) = run.get("text").and_then(|x| x.as_str()) {
                out.push_str(t);
            }
        }
        return out;
    }
    String::new()
}

pub fn upgrade_thumbnail_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let normalized = if trimmed.starts_with("//") {
        format!("https:{trimmed}")
    } else {
        trimmed.to_string()
    };
    static SQUARE_SIZE_RE: OnceLock<Regex> = OnceLock::new();
    static S_SIZE_RE: OnceLock<Regex> = OnceLock::new();
    let re = SQUARE_SIZE_RE
        .get_or_init(|| Regex::new(r"=w(\d+)-h(\d+)(-[^&?]*)?$").expect("thumb size re"));
    let s_re = S_SIZE_RE
        .get_or_init(|| Regex::new(r"=s(\d+)(-[^&?]*)?$").expect("thumb s size re"));
    if normalized.contains("lh3.googleusercontent.com") {
        if let Some(caps) = re.captures(&normalized) {
            let w = caps[1].parse::<u32>().unwrap_or(0);
            let h = caps[2].parse::<u32>().unwrap_or(0);
            if w > 0 && w == h && w < 544 {
                return re.replace(&normalized, "=w544-h544-l90-rj").into_owned();
            }
        } else if let Some(caps) = s_re.captures(&normalized) {
            let s = caps[1].parse::<u32>().unwrap_or(0);
            if s > 0 && s < 544 {
                return s_re.replace(&normalized, "=w544-h544-l90-rj").into_owned();
            }
        }
    }
    normalized
}

pub fn default_video_thumbnails(video_id: &str) -> Vec<String> {
    vec![
        format!("https://i.ytimg.com/vi/{video_id}/maxresdefault.jpg"),
        format!("https://i.ytimg.com/vi/{video_id}/sddefault.jpg"),
        format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"),
    ]
}

fn extract_thumbnail_array(val: Option<&Value>) -> Option<&Vec<Value>> {
    let v = val?;
    v.get("musicThumbnailRenderer")
        .and_then(|r| r.get("thumbnail"))
        .and_then(|t| t.get("thumbnails"))
        .or_else(|| {
            v.get("croppedSquareThumbnailRenderer")
                .and_then(|r| r.get("thumbnail"))
                .and_then(|t| t.get("thumbnails"))
        })
        .or_else(|| v.get("thumbnail").and_then(|t| t.get("thumbnails")))
        .or_else(|| v.get("thumbnails"))
        .and_then(|t| t.as_array())
}

pub fn best_thumbnail(val: Option<&Value>) -> String {
    let Some(list) = extract_thumbnail_array(val) else {
        return String::new();
    };
    let best = list
        .iter()
        .enumerate()
        .filter_map(|(idx, item)| {
            let url = item.get("url").and_then(|u| u.as_str())?;
            let width = item.get("width").and_then(|w| w.as_u64()).unwrap_or(0);
            Some((width, idx, url))
        })
        .max_by_key(|(w, idx, _)| (*w, *idx))
        .map(|(_, _, url)| url)
        .unwrap_or("");
    upgrade_thumbnail_url(best)
}

fn thumbnails_from(val: Option<&Value>) -> Vec<String> {
    let Some(list) = extract_thumbnail_array(val) else {
        return Vec::new();
    };
    let mut scored: Vec<(u64, usize, String)> = list
        .iter()
        .enumerate()
        .filter_map(|(idx, item)| {
            let url = item.get("url").and_then(|u| u.as_str())?;
            let upgraded = upgrade_thumbnail_url(url);
            if upgraded.is_empty() {
                return None;
            }
            let width = item.get("width").and_then(|w| w.as_u64()).unwrap_or(0);
            Some((width, idx, upgraded))
        })
        .collect();
    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
    let mut seen = HashSet::new();
    let mut out = Vec::with_capacity(scored.len());
    for (_, _, url) in scored {
        if seen.insert(url.clone()) {
            out.push(url);
        }
    }
    out
}

fn primary_thumbnail(thumbnails: &[String], video_id: Option<&str>) -> String {
    if let Some(first) = thumbnails.iter().find(|u| !u.trim().is_empty()) {
        return upgrade_thumbnail_url(first);
    }
    if let Some(vid) = video_id.filter(|v| !v.trim().is_empty()) {
        return format!("https://i.ytimg.com/vi/{vid}/hqdefault.jpg");
    }
    String::new()
}

fn has_explicit_badge(item: &Value) -> bool {
    item.get("badges")
        .and_then(|b| b.as_array())
        .map(|arr| {
            arr.iter().any(|badge| {
                badge
                    .get("musicInlineBadgeRenderer")
                    .and_then(|r| r.get("icon"))
                    .and_then(|i| i.get("iconType"))
                    .and_then(|t| t.as_str())
                    == Some("MUSIC_EXPLICIT_BADGE")
            })
        })
        .unwrap_or(false)
}

fn has_live_badge(item: &Value) -> bool {
    item.get("badges")
        .and_then(|b| b.as_array())
        .map(|arr| {
            arr.iter().any(|badge| {
                badge.get("liveBadgeRenderer").is_some()
                    || runs_text(
                        badge
                            .get("musicInlineBadgeRenderer")
                            .and_then(|r| r.get("accessibilityData")),
                    )
                    .to_ascii_lowercase()
                    .contains("live")
            })
        })
        .unwrap_or(false)
}

fn extract_nav_id(nav: Option<&Value>) -> (Option<String>, Option<String>, Option<String>) {
    let Some(n) = nav else {
        return (None, None, None);
    };
    let watch_vid = n
        .get("watchEndpoint")
        .and_then(|w| w.get("videoId"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let watch_vtype = n
        .get("watchEndpoint")
        .and_then(|w| w.get("watchEndpointMusicSupportedConfigs"))
        .and_then(|c| c.get("watchEndpointMusicConfig"))
        .and_then(|m| m.get("musicVideoType"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let browse_id = n
        .get("browseEndpoint")
        .and_then(|b| b.get("browseId"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    (watch_vid, browse_id, watch_vtype)
}

struct TrackFields<'a> {
    video_id: String,
    title: String,
    artists: Vec<ArtistRef>,
    album: Option<AlbumRef>,
    duration_text: Option<String>,
    subtitle_for_kind: &'a str,
    thumbnails: Vec<String>,
    is_explicit: bool,
    live_badge: bool,
    video_type: Option<&'a str>,
}

fn build_track(fields: TrackFields<'_>) -> YtmTrack {
    let TrackFields {
        video_id,
        title,
        artists,
        album,
        duration_text,
        subtitle_for_kind,
        thumbnails,
        is_explicit,
        live_badge,
        video_type,
    } = fields;
    let artist_text = artists
        .iter()
        .map(|a| a.name.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    let duration_sec = duration_text.as_deref().and_then(parse_duration_sec);
    let recording_kind = classify_recording_kind(&title, subtitle_for_kind, live_badge, video_type);
    let recording_label = recording_kind.label_vi().to_string();
    let uri = format!("ytmusic://{}", video_id);
    let thumbnails = if thumbnails.is_empty() && !video_id.is_empty() {
        default_video_thumbnails(&video_id)
    } else {
        thumbnails
    };
    let thumbnail = primary_thumbnail(&thumbnails, Some(&video_id));
    let artwork_url = thumbnail.clone();
    YtmTrack {
        video_id,
        title,
        artists,
        artist_text,
        album,
        duration_sec,
        duration_text,
        thumbnails,
        thumbnail,
        artwork_url,
        is_explicit,
        recording_kind,
        recording_label,
        source: "ytmusic".to_string(),
        uri,
    }
}

fn extract_responsive_runs(item: &Value, col_idx: usize) -> Vec<(String, Option<String>)> {
    let Some(runs) = item
        .get("flexColumns")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.get(col_idx))
        .and_then(|col| col.get("musicResponsiveListItemFlexColumnRenderer"))
        .and_then(|r| r.get("text"))
        .and_then(|t| t.get("runs"))
        .and_then(|r| r.as_array())
    else {
        return Vec::new();
    };
    runs.iter()
        .filter_map(|run| {
            let text = run.get("text").and_then(|t| t.as_str())?.to_string();
            let browse_id = run
                .get("navigationEndpoint")
                .and_then(|n| n.get("browseEndpoint"))
                .and_then(|b| b.get("browseId"))
                .and_then(|id| id.as_str())
                .map(|s| s.to_string());
            Some((text, browse_id))
        })
        .collect()
}

fn is_separator_token(s: &str) -> bool {
    matches!(s.trim(), "•" | "·" | "-" | "|" | "," | "&") || s.trim().is_empty()
}

fn is_duration_token(s: &str) -> bool {
    parse_duration_sec(s).is_some()
}

fn is_views_or_type_token(s: &str) -> bool {
    let lower = s.trim().to_ascii_lowercase();
    lower.ends_with("plays")
        || lower.ends_with("views")
        || lower.ends_with("listeners")
        || lower == "song"
        || lower == "video"
        || lower == "album"
        || lower == "single"
        || lower == "ep"
        || lower == "artist"
        || lower == "live"
}

fn split_artists_and_album(
    runs: &[(String, Option<String>)],
) -> (Vec<ArtistRef>, Option<AlbumRef>, Option<String>) {
    let mut artists = Vec::new();
    let mut album = None;
    let mut duration_text = None;

    for (text, browse_opt) in runs {
        let trimmed = text.trim();
        if is_separator_token(trimmed) {
            continue;
        }
        if is_duration_token(trimmed) {
            duration_text = Some(trimmed.to_string());
            continue;
        }
        if is_views_or_type_token(trimmed) {
            continue;
        }
        if let Some(bid) = browse_opt {
            if bid.starts_with("MPREb_") || bid.starts_with("OLAK5uy_") {
                if album.is_none() {
                    album = Some(AlbumRef {
                        id: Some(bid.clone()),
                        name: trimmed.to_string(),
                    });
                }
                continue;
            }
            if bid.starts_with("UC") {
                artists.push(ArtistRef {
                    id: Some(bid.clone()),
                    name: trimmed.to_string(),
                });
                continue;
            }
        }
        if artists.is_empty() {
            artists.push(ArtistRef {
                id: browse_opt.clone(),
                name: trimmed.to_string(),
            });
        }
    }

    (artists, album, duration_text)
}

fn parse_responsive_track(
    item: &Value,
    default_artists: &[ArtistRef],
    default_album: Option<&AlbumRef>,
    default_thumbs: &[String],
) -> Option<(YtmTrack, Option<String>)> {
    let col0_runs = extract_responsive_runs(item, 0);
    let title = col0_runs.first().map(|r| r.0.clone()).unwrap_or_default();
    if title.is_empty() {
        return None;
    }

    let overlay_nav = item
        .get("overlay")
        .and_then(|o| o.get("musicItemThumbnailOverlayRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("musicPlayButtonRenderer"))
        .and_then(|b| b.get("playNavigationEndpoint"));

    let (overlay_vid, _, overlay_vtype) = extract_nav_id(overlay_nav);
    let (title_vid, _, title_vtype) = extract_nav_id(
        item.get("flexColumns")
            .and_then(|c| c.as_array())
            .and_then(|a| a.first())
            .and_then(|col| col.get("musicResponsiveListItemFlexColumnRenderer"))
            .and_then(|r| r.get("text"))
            .and_then(|t| t.get("runs"))
            .and_then(|r| r.as_array())
            .and_then(|a| a.first())
            .and_then(|r| r.get("navigationEndpoint")),
    );
    let playlist_vid = item
        .get("playlistItemData")
        .and_then(|p| p.get("videoId"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let video_id = playlist_vid.or(overlay_vid).or(title_vid)?;
    let video_type = overlay_vtype.or(title_vtype);

    let col1_runs = extract_responsive_runs(item, 1);
    let col2_runs = extract_responsive_runs(item, 2);
    let subtitle_joined = col1_runs
        .iter()
        .chain(col2_runs.iter())
        .map(|r| r.0.as_str())
        .collect::<Vec<_>>()
        .join(" ");

    let (mut artists, mut album, mut duration_text) = split_artists_and_album(&col1_runs);
    if !col2_runs.is_empty() {
        let (a2, alb2, dur2) = split_artists_and_album(&col2_runs);
        if artists.is_empty() {
            artists = a2;
        }
        if album.is_none() {
            album = alb2;
        }
        if duration_text.is_none() {
            duration_text = dur2;
        }
    }

    if duration_text.is_none() {
        if let Some(fixed) = item
            .get("fixedColumns")
            .and_then(|f| f.as_array())
            .and_then(|a| a.first())
        {
            let txt = runs_text(
                fixed
                    .get("musicResponsiveListItemFixedColumnRenderer")
                    .and_then(|r| r.get("text")),
            );
            if is_duration_token(&txt) {
                duration_text = Some(txt.trim().to_string());
            }
        }
    }

    if artists.is_empty() && !default_artists.is_empty() {
        artists = default_artists.to_vec();
    }
    if album.is_none() {
        album = default_album.cloned();
    }

    let mut thumbnails = thumbnails_from(item.get("thumbnail"));
    if thumbnails.is_empty() && !default_thumbs.is_empty() {
        thumbnails = default_thumbs.to_vec();
    }

    let track = build_track(TrackFields {
        video_id,
        title,
        artists,
        album,
        duration_text,
        subtitle_for_kind: &subtitle_joined,
        thumbnails,
        is_explicit: has_explicit_badge(item),
        live_badge: has_live_badge(item),
        video_type: video_type.as_deref(),
    });

    Some((track, video_type))
}

fn parse_responsive_album(item: &Value) -> Option<YtmAlbumSummary> {
    let nav = item.get("navigationEndpoint");
    let (_, browse_opt, _) = extract_nav_id(nav);
    let browse_id =
        browse_opt.filter(|id| id.starts_with("MPREb_") || id.starts_with("OLAK5uy_"))?;
    let title = extract_responsive_runs(item, 0)
        .first()
        .map(|r| r.0.clone())
        .unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let runs = extract_responsive_runs(item, 1);
    let mut year = None;
    let mut artists = Vec::new();
    for (txt, bid) in runs {
        let t = txt.trim();
        if is_separator_token(t) || is_views_or_type_token(t) {
            continue;
        }
        if t.len() == 4 && t.chars().all(|c| c.is_ascii_digit()) {
            year = Some(t.to_string());
        } else {
            artists.push(ArtistRef {
                id: bid,
                name: t.to_string(),
            });
        }
    }
    let playlist_id = item
        .get("overlay")
        .and_then(|o| o.get("musicItemThumbnailOverlayRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("musicPlayButtonRenderer"))
        .and_then(|b| b.get("playNavigationEndpoint"))
        .and_then(|n| n.get("watchPlaylistEndpoint"))
        .and_then(|w| w.get("playlistId"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let thumbnails = thumbnails_from(item.get("thumbnail"));
    let thumbnail = primary_thumbnail(&thumbnails, None);
    let artwork_url = thumbnail.clone();
    Some(YtmAlbumSummary {
        browse_id,
        playlist_id,
        title,
        artists,
        year,
        thumbnails,
        thumbnail,
        artwork_url,
        is_explicit: has_explicit_badge(item),
    })
}

fn parse_responsive_playlist(item: &Value) -> Option<YtmPlaylistSummary> {
    let nav = item.get("navigationEndpoint");
    let (_, browse_opt, _) = extract_nav_id(nav);
    let browse_id = browse_opt?;
    let page_type = extract_browse_page_type(nav);
    let is_playlist = page_type.as_deref() == Some("MUSIC_PAGE_TYPE_PLAYLIST")
        || browse_id.starts_with("VL")
        || browse_id.starts_with("RDCLAK")
        || browse_id.starts_with("PL");
    if !is_playlist {
        return None;
    }
    let title = extract_responsive_runs(item, 0)
        .first()
        .map(|r| r.0.clone())
        .unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let runs = extract_responsive_runs(item, 1);
    let mut author_parts = Vec::new();
    let mut track_count_text = None;
    for (txt, _) in runs {
        let t = txt.trim();
        let lower = t.to_ascii_lowercase();
        if is_separator_token(t) || lower == "playlist" || lower == "community playlist" {
            continue;
        }
        if lower.contains("song") || lower.contains("track") || lower.contains("view") || lower.contains("bài") {
            if track_count_text.is_none() {
                track_count_text = Some(t.to_string());
            }
            continue;
        }
        author_parts.push(t.to_string());
    }
    let playlist_id = item
        .get("overlay")
        .and_then(|o| o.get("musicItemThumbnailOverlayRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("musicPlayButtonRenderer"))
        .and_then(|b| b.get("playNavigationEndpoint"))
        .and_then(|n| n.get("watchPlaylistEndpoint"))
        .and_then(|w| w.get("playlistId"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| browse_id.strip_prefix("VL").map(|s| s.to_string()));
    let thumb = best_thumbnail(item.get("thumbnail"));
    let thumbnails = if thumb.is_empty() {
        thumbnails_from(item.get("thumbnail"))
    } else {
        vec![thumb]
    };
    let thumbnail = primary_thumbnail(&thumbnails, None);
    let artwork_url = thumbnail.clone();
    Some(YtmPlaylistSummary {
        browse_id,
        playlist_id,
        title,
        author: if author_parts.is_empty() {
            None
        } else {
            Some(author_parts.join(", "))
        },
        track_count_text,
        thumbnails,
        thumbnail,
        artwork_url,
    })
}

fn parse_responsive_artist(item: &Value) -> Option<YtmArtistSummary> {
    let nav = item.get("navigationEndpoint");
    let (_, browse_opt, _) = extract_nav_id(nav);
    let browse_id = browse_opt.filter(|id| id.starts_with("UC"))?;
    let name = extract_responsive_runs(item, 0)
        .first()
        .map(|r| r.0.clone())
        .unwrap_or_default();
    if name.is_empty() {
        return None;
    }
    let runs = extract_responsive_runs(item, 1);
    let subscribers = runs.into_iter().map(|r| r.0).find(|t| {
        t.to_ascii_lowercase().contains("subscriber") || t.to_ascii_lowercase().contains("listener")
    });
    let thumbnails = thumbnails_from(item.get("thumbnail"));
    let thumbnail = primary_thumbnail(&thumbnails, None);
    let artwork_url = thumbnail.clone();
    Some(YtmArtistSummary {
        browse_id,
        name,
        subscribers,
        thumbnails,
        thumbnail,
        artwork_url,
    })
}

pub fn parse_search_response(query: &str, root: &Value) -> SearchResponse {
    let mut tracks = Vec::new();
    let mut videos = Vec::new();
    let mut albums = Vec::new();
    let mut playlists = Vec::new();
    let mut artists = Vec::new();
    let mut top_result: Option<HomeItem> = None;

    let mut seen_track_ids = HashSet::new();
    let mut seen_video_ids = HashSet::new();
    let mut seen_album_ids = HashSet::new();
    let mut seen_playlist_ids = HashSet::new();
    let mut seen_artist_ids = HashSet::new();

    let sections = root
        .get("contents")
        .and_then(|c| c.get("tabbedSearchResultsRenderer"))
        .and_then(|t| t.get("tabs"))
        .and_then(|a| a.as_array())
        .and_then(|a| a.first())
        .and_then(|t| t.get("tabRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("sectionListRenderer"))
        .and_then(|s| s.get("contents"))
        .or_else(|| {
            root.get("contents")
                .and_then(|c| c.get("sectionListRenderer"))
                .and_then(|s| s.get("contents"))
        })
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();

    for section in sections {
        if let Some(card) = section.get("musicCardShelfRenderer") {
            let card_title = runs_text(card.get("title"));
            let card_sub = runs_text(card.get("subtitle"));
            let (vid_opt, bid_opt, vtype_opt) = extract_nav_id(card.get("onTap"));
            let thumbs = thumbnails_from(
                card.get("thumbnail")
                    .or_else(|| card.get("thumbnailRenderer")),
            );
            if let Some(vid) = vid_opt {
                if top_result.is_none() && !card_title.is_empty() {
                    let thumb = primary_thumbnail(&thumbs, Some(&vid));
                    let kind = classify_recording_kind(&card_title, &card_sub, false, vtype_opt.as_deref());
                    top_result = Some(HomeItem {
                        id: vid.clone(),
                        title: card_title.clone(),
                        subtitle: card_sub.clone(),
                        artist: card_sub.clone(),
                        artwork_url: thumb.clone(),
                        thumbnail: thumb,
                        item_type: HomeItemKind::Song,
                        video_id: Some(vid.clone()),
                        browse_id: None,
                        playlist_id: None,
                        recording_kind: Some(kind),
                        recording_label: Some(kind.label_vi().to_string()),
                    });
                }
                if seen_track_ids.insert(vid.clone()) {
                    let sub_runs = card
                        .get("subtitle")
                        .and_then(|s| s.get("runs"))
                        .and_then(|r| r.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|r| {
                                    Some((
                                        r.get("text")?.as_str()?.to_string(),
                                        r.get("navigationEndpoint")
                                            .and_then(|n| n.get("browseEndpoint"))
                                            .and_then(|b| b.get("browseId"))
                                            .and_then(|i| i.as_str())
                                            .map(|s| s.to_string()),
                                    ))
                                })
                                .collect::<Vec<_>>()
                        })
                        .unwrap_or_default();
                    let (a, alb, dur) = split_artists_and_album(&sub_runs);
                    let tr = build_track(TrackFields {
                        video_id: vid,
                        title: card_title,
                        artists: a,
                        album: alb,
                        duration_text: dur,
                        subtitle_for_kind: &card_sub,
                        thumbnails: thumbs,
                        is_explicit: false,
                        live_badge: false,
                        video_type: vtype_opt.as_deref(),
                    });
                    tracks.push(tr);
                }
            } else if let Some(bid) = bid_opt {
                let thumbnail = primary_thumbnail(&thumbs, None);
                let artwork_url = thumbnail.clone();
                if bid.starts_with("UC") && seen_artist_ids.insert(bid.clone()) {
                    artists.push(YtmArtistSummary {
                        browse_id: bid,
                        name: card_title,
                        subscribers: Some(card_sub),
                        thumbnails: thumbs,
                        thumbnail,
                        artwork_url,
                    });
                } else if (bid.starts_with("MPREb_") || bid.starts_with("OLAK5uy_"))
                    && seen_album_ids.insert(bid.clone())
                {
                    albums.push(YtmAlbumSummary {
                        browse_id: bid,
                        playlist_id: None,
                        title: card_title,
                        artists: Vec::new(),
                        year: None,
                        thumbnails: thumbs,
                        thumbnail,
                        artwork_url,
                        is_explicit: false,
                    });
                } else if (bid.starts_with("VL") || bid.starts_with("RDCLAK") || bid.starts_with("PL"))
                    && seen_playlist_ids.insert(bid.clone())
                {
                    let pid = bid.strip_prefix("VL").map(|s| s.to_string());
                    playlists.push(YtmPlaylistSummary {
                        browse_id: bid,
                        playlist_id: pid,
                        title: card_title,
                        author: if card_sub.is_empty() { None } else { Some(card_sub) },
                        track_count_text: None,
                        thumbnails: thumbs,
                        thumbnail,
                        artwork_url,
                    });
                }
            }

            if let Some(card_items) = card.get("contents").and_then(|c| c.as_array()) {
                for row in card_items {
                    if let Some(item) = row.get("musicResponsiveListItemRenderer") {
                        if let Some((tr, vtype)) = parse_responsive_track(item, &[], None, &[]) {
                            let is_vid = matches!(
                                vtype.as_deref(),
                                Some("MUSIC_VIDEO_TYPE_OMV" | "MUSIC_VIDEO_TYPE_UGC")
                            );
                            if is_vid {
                                if seen_video_ids.insert(tr.video_id.clone()) {
                                    videos.push(tr);
                                }
                            } else if seen_track_ids.insert(tr.video_id.clone()) {
                                tracks.push(tr);
                            }
                        }
                    }
                }
            }
        }

        if let Some(shelf) = section.get("musicShelfRenderer") {
            let shelf_title = runs_text(shelf.get("title")).to_ascii_lowercase();
            let Some(rows) = shelf.get("contents").and_then(|c| c.as_array()) else {
                continue;
            };
            for row in rows {
                let Some(item) = row.get("musicResponsiveListItemRenderer") else {
                    continue;
                };
                if let Some((tr, vtype)) = parse_responsive_track(item, &[], None, &[]) {
                    let is_video_shelf = shelf_title.contains("video");
                    let is_vid = is_video_shelf
                        || matches!(
                            vtype.as_deref(),
                            Some("MUSIC_VIDEO_TYPE_OMV" | "MUSIC_VIDEO_TYPE_UGC")
                        );
                    if is_vid && !shelf_title.contains("song") {
                        if seen_video_ids.insert(tr.video_id.clone()) {
                            videos.push(tr);
                        }
                    } else if seen_track_ids.insert(tr.video_id.clone()) {
                        tracks.push(tr);
                    }
                    continue;
                }
                if let Some(alb) = parse_responsive_album(item) {
                    if seen_album_ids.insert(alb.browse_id.clone()) {
                        albums.push(alb);
                    }
                    continue;
                }
                if let Some(pl) = parse_responsive_playlist(item) {
                    if seen_playlist_ids.insert(pl.browse_id.clone()) {
                        playlists.push(pl);
                    }
                    continue;
                }
                if let Some(art) = parse_responsive_artist(item) {
                    if seen_artist_ids.insert(art.browse_id.clone()) {
                        artists.push(art);
                    }
                }
            }
        }
    }

    let continuation = root
        .pointer("/contents/tabbedSearchResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicShelfRenderer/continuations/0/nextContinuationData/continuation")
        .or_else(|| root.pointer("/continuationContents/musicShelfContinuation/continuations/0/nextContinuationData/continuation"))
        .and_then(Value::as_str)
        .map(str::to_string);

    SearchResponse {
        query: query.to_string(),
        top_result,
        tracks,
        videos,
        albums,
        playlists,
        artists,
        continuation,
    }
}

pub fn parse_album_detail(browse_id: &str, root: &Value) -> Result<AlbumDetail, YtmError> {
    let two_col = root
        .get("contents")
        .and_then(|c| c.get("twoColumnBrowseResultsRenderer"));
    let header_node = two_col
        .and_then(|tc| tc.get("tabs"))
        .and_then(|t| t.as_array())
        .and_then(|a| a.first())
        .and_then(|t| t.get("tabRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("sectionListRenderer"))
        .and_then(|s| s.get("contents"))
        .and_then(|a| a.as_array())
        .and_then(|a| a.first())
        .and_then(|f| {
            f.get("musicResponsiveHeaderRenderer").or_else(|| {
                f.get("musicEditablePlaylistDetailHeaderRenderer")
                    .and_then(|e| e.get("header"))
                    .and_then(|h| h.get("musicResponsiveHeaderRenderer"))
            })
        })
        .or_else(|| {
            root.get("header")
                .and_then(|h| h.get("musicDetailHeaderRenderer"))
        })
        .ok_or_else(|| YtmError::NotFound(format!("Album header not found for {}", browse_id)))?;

    let title = runs_text(header_node.get("title"));
    let thumbnails = thumbnails_from(header_node.get("thumbnail"));
    let mut artists = Vec::new();
    if let Some(runs) = header_node
        .get("straplineTextOne")
        .or_else(|| header_node.get("subtitle"))
        .and_then(|s| s.get("runs"))
        .and_then(|r| r.as_array())
    {
        for r in runs {
            let txt = r.get("text").and_then(|x| x.as_str()).unwrap_or("").trim();
            if is_separator_token(txt) || is_views_or_type_token(txt) {
                continue;
            }
            let bid = r
                .get("navigationEndpoint")
                .and_then(|n| n.get("browseEndpoint"))
                .and_then(|b| b.get("browseId"))
                .and_then(|id| id.as_str())
                .map(|s| s.to_string());
            if bid.as_deref().is_some_and(|id| id.starts_with("UC"))
                || header_node.get("straplineTextOne").is_some()
            {
                artists.push(ArtistRef {
                    id: bid,
                    name: txt.to_string(),
                });
            }
        }
    }

    let subtitle_text = runs_text(header_node.get("subtitle"));
    let year = subtitle_text
        .split('•')
        .map(|s| s.trim())
        .find(|s| s.len() == 4 && s.chars().all(|c| c.is_ascii_digit()))
        .map(|s| s.to_string());

    let description = header_node
        .get("description")
        .and_then(|d| {
            d.get("musicDescriptionShelfRenderer")
                .map(|r| runs_text(r.get("description")))
                .or_else(|| Some(runs_text(Some(d))))
        })
        .filter(|s| !s.is_empty());

    let second_sub = runs_text(header_node.get("secondSubtitle"));
    let duration_text = if second_sub.is_empty() {
        None
    } else {
        Some(second_sub)
    };

    let playlist_id = header_node
        .get("buttons")
        .and_then(|b| b.as_array())
        .and_then(|arr| {
            arr.iter().find_map(|btn| {
                let nav = btn
                    .get("musicPlayButtonRenderer")
                    .and_then(|p| p.get("playNavigationEndpoint"));
                nav.and_then(|n| {
                    n.get("watchEndpoint")
                        .and_then(|w| w.get("playlistId"))
                        .or_else(|| {
                            n.get("watchPlaylistEndpoint")
                                .and_then(|w| w.get("playlistId"))
                        })
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                })
            })
        });

    let track_rows = two_col
        .and_then(|tc| tc.get("secondaryContents"))
        .and_then(|s| s.get("sectionListRenderer"))
        .and_then(|s| s.get("contents"))
        .and_then(|a| a.as_array())
        .and_then(|arr| {
            arr.iter().find_map(|s| {
                s.get("musicShelfRenderer")
                    .or_else(|| s.get("musicPlaylistShelfRenderer"))
                    .and_then(|m| m.get("contents"))
            })
        })
        .or_else(|| {
            root.get("contents")
                .and_then(|c| c.get("singleColumnBrowseResultsRenderer"))
                .and_then(|s| s.get("tabs"))
                .and_then(|a| a.as_array())
                .and_then(|a| a.first())
                .and_then(|t| t.get("tabRenderer"))
                .and_then(|r| r.get("content"))
                .and_then(|c| c.get("sectionListRenderer"))
                .and_then(|s| s.get("contents"))
                .and_then(|a| a.as_array())
                .and_then(|arr| {
                    arr.iter().find_map(|s| {
                        s.get("musicShelfRenderer")
                            .or_else(|| s.get("musicPlaylistShelfRenderer"))
                            .and_then(|m| m.get("contents"))
                    })
                })
        })
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();

    let album_ref = AlbumRef {
        id: Some(browse_id.to_string()),
        name: title.clone(),
    };
    let mut tracks = Vec::new();
    for row in track_rows {
        if let Some(item) = row.get("musicResponsiveListItemRenderer") {
            if let Some((tr, _)) =
                parse_responsive_track(item, &artists, Some(&album_ref), &thumbnails)
            {
                tracks.push(tr);
            }
        }
    }

    let mix_playlist_id = extract_header_mix_playlist_id(header_node);
    let continuation = two_col
        .and_then(|tc| tc.pointer("/secondaryContents/sectionListRenderer/contents/0/musicPlaylistShelfRenderer"))
        .or_else(|| two_col.and_then(|tc| tc.pointer("/secondaryContents/sectionListRenderer/contents/0/musicShelfRenderer")))
        .and_then(extract_shelf_continuation);

    Ok(AlbumDetail {
        browse_id: browse_id.to_string(),
        playlist_id,
        mix_playlist_id,
        title,
        subtitle: subtitle_text,
        artists,
        year,
        description,
        track_count: tracks.len(),
        duration_text,
        thumbnails,
        tracks,
        continuation,
    })
}

fn parse_two_row_album(item: &Value) -> Option<YtmAlbumSummary> {
    let nav = item.get("navigationEndpoint");
    let (_, bid_opt, _) = extract_nav_id(nav);
    let browse_id = bid_opt?;
    if !browse_id.starts_with("MPREb_") && !browse_id.starts_with("OLAK5uy_") {
        return None;
    }
    let title = runs_text(item.get("title"));
    if title.is_empty() {
        return None;
    }
    let sub = runs_text(item.get("subtitle"));
    let year = sub
        .split('•')
        .map(|s| s.trim())
        .find(|s| s.len() == 4 && s.chars().all(|c| c.is_ascii_digit()))
        .map(|s| s.to_string());
    let playlist_id = item
        .get("thumbnailOverlay")
        .and_then(|o| o.get("musicItemThumbnailOverlayRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("musicPlayButtonRenderer"))
        .and_then(|b| b.get("playNavigationEndpoint"))
        .and_then(|n| n.get("watchPlaylistEndpoint"))
        .and_then(|w| w.get("playlistId"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let thumbnails = thumbnails_from(item.get("thumbnailRenderer"));
    let thumbnail = primary_thumbnail(&thumbnails, None);
    let artwork_url = thumbnail.clone();
    Some(YtmAlbumSummary {
        browse_id,
        playlist_id,
        title,
        artists: Vec::new(),
        year,
        thumbnails,
        thumbnail,
        artwork_url,
        is_explicit: false,
    })
}

fn parse_two_row_track(item: &Value, default_artist: &ArtistRef) -> Option<YtmTrack> {
    let nav = item.get("navigationEndpoint");
    let (vid_opt, _, vtype_opt) = extract_nav_id(nav);
    let video_id = vid_opt?;
    let title = runs_text(item.get("title"));
    if title.is_empty() {
        return None;
    }
    let sub = runs_text(item.get("subtitle"));
    let mut artists = Vec::new();
    if let Some(runs) = item
        .get("subtitle")
        .and_then(|s| s.get("runs"))
        .and_then(|r| r.as_array())
    {
        for r in runs {
            let txt = r.get("text").and_then(|t| t.as_str()).unwrap_or("").trim();
            if is_separator_token(txt) || is_views_or_type_token(txt) || is_duration_token(txt) {
                continue;
            }
            let bid = r
                .get("navigationEndpoint")
                .and_then(|n| n.get("browseEndpoint"))
                .and_then(|b| b.get("browseId"))
                .and_then(|i| i.as_str())
                .map(|s| s.to_string());
            if bid.as_deref().is_some_and(|id| id.starts_with("UC")) {
                artists.push(ArtistRef {
                    id: bid,
                    name: txt.to_string(),
                });
            }
        }
    }
    if artists.is_empty() {
        artists.push(default_artist.clone());
    }
    Some(build_track(TrackFields {
        video_id,
        title,
        artists,
        album: None,
        duration_text: None,
        subtitle_for_kind: &sub,
        thumbnails: thumbnails_from(item.get("thumbnailRenderer")),
        is_explicit: false,
        live_badge: false,
        video_type: vtype_opt.as_deref(),
    }))
}

pub fn parse_artist_detail(browse_id: &str, root: &Value) -> Result<ArtistDetail, YtmError> {
    let header = root
        .get("header")
        .and_then(|h| {
            h.get("musicImmersiveHeaderRenderer")
                .or_else(|| h.get("musicVisualHeaderRenderer"))
        })
        .ok_or_else(|| YtmError::NotFound(format!("Artist header not found for {}", browse_id)))?;

    let name = runs_text(header.get("title"));
    let description = header
        .get("description")
        .map(|d| runs_text(Some(d)))
        .filter(|s| !s.is_empty());
    let subscribers = header
        .get("subscriptionButton")
        .and_then(|b| b.get("subscribeButtonRenderer"))
        .and_then(|r| r.get("subscriberCountText"))
        .map(|t| runs_text(Some(t)))
        .filter(|s| !s.is_empty());
    let views = header
        .get("monthlyListenerCount")
        .map(|m| runs_text(Some(m)))
        .filter(|s| !s.is_empty());
    let thumbnails = thumbnails_from(header.get("thumbnail"));
    let artist_ref = ArtistRef {
        id: Some(browse_id.to_string()),
        name: name.clone(),
    };

    let sections = root
        .get("contents")
        .and_then(|c| c.get("singleColumnBrowseResultsRenderer"))
        .and_then(|s| s.get("tabs"))
        .and_then(|a| a.as_array())
        .and_then(|a| a.first())
        .and_then(|t| t.get("tabRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("sectionListRenderer"))
        .and_then(|s| s.get("contents"))
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();

    let mut top_songs = Vec::new();
    let mut top_playlist_id = None;
    let mut albums = Vec::new();
    let mut singles = Vec::new();
    let mut playlists = Vec::new();
    let mut videos = Vec::new();
    let mut live_performances = Vec::new();
    let mut related_artists = Vec::new();
    let mut extra_desc = None;
    let mix_playlist_id = header
        .pointer("/startRadioButton/buttonRenderer/navigationEndpoint/watchPlaylistEndpoint/playlistId")
        .or_else(|| header.pointer("/startRadioButton/buttonRenderer/navigationEndpoint/watchEndpoint/playlistId"))
        .and_then(Value::as_str)
        .map(str::to_string);

    for sec in sections {
        if let Some(shelf) = sec.get("musicShelfRenderer") {
            if top_playlist_id.is_none() {
                top_playlist_id = shelf
                    .pointer("/bottomEndpoint/browseEndpoint/browseId")
                    .and_then(Value::as_str)
                    .map(|b| b.strip_prefix("VL").unwrap_or(b).to_string());
            }
            if let Some(rows) = shelf.get("contents").and_then(|c| c.as_array()) {
                for row in rows {
                    if let Some(item) = row.get("musicResponsiveListItemRenderer") {
                        if let Some((tr, _)) = parse_responsive_track(
                            item,
                            std::slice::from_ref(&artist_ref),
                            None,
                            &[],
                        ) {
                            top_songs.push(tr);
                        }
                    }
                }
            }
        }
        if let Some(carousel) = sec.get("musicCarouselShelfRenderer") {
            let shelf_title = runs_text(
                carousel
                    .get("header")
                    .and_then(|h| h.get("musicCarouselShelfBasicHeaderRenderer"))
                    .and_then(|r| r.get("title")),
            )
            .to_ascii_lowercase();
            let Some(rows) = carousel.get("contents").and_then(|c| c.as_array()) else {
                continue;
            };
            for row in rows {
                if let Some(two_row) = row.get("musicTwoRowItemRenderer") {
                    if shelf_title.contains("single") || shelf_title.contains("ep") {
                        if let Some(alb) = parse_two_row_album(two_row) {
                            singles.push(alb);
                        }
                    } else if shelf_title.contains("album") {
                        if let Some(alb) = parse_two_row_album(two_row) {
                            albums.push(alb);
                        }
                    } else if shelf_title.contains("live") {
                        if let Some(mut tr) = parse_two_row_track(two_row, &artist_ref) {
                            tr.recording_kind = RecordingKind::Live;
                            tr.recording_label = RecordingKind::Live.label_vi().to_string();
                            live_performances.push(tr);
                        }
                    } else if shelf_title.contains("video") {
                        if let Some(tr) = parse_two_row_track(two_row, &artist_ref) {
                            videos.push(tr);
                        }
                    } else if shelf_title.contains("fan")
                        || shelf_title.contains("similar")
                        || shelf_title.contains("related")
                    {
                        if let Some(rel) = parse_two_row_artist_summary(two_row) {
                            related_artists.push(rel);
                        }
                    } else if let Some(pl) = parse_two_row_playlist_summary(two_row) {
                        playlists.push(pl);
                    }
                }
            }
        }
        if extra_desc.is_none() {
            if let Some(desc_shelf) = sec.get("musicDescriptionShelfRenderer") {
                let d = runs_text(desc_shelf.get("description"));
                if !d.is_empty() {
                    extra_desc = Some(d);
                }
            }
        }
    }

    Ok(ArtistDetail {
        browse_id: browse_id.to_string(),
        name,
        description: description.or(extra_desc),
        subscribers,
        views,
        thumbnails,
        mix_playlist_id,
        top_playlist_id,
        top_songs,
        albums,
        singles,
        playlists,
        videos,
        live_performances,
        related_artists,
    })
}

pub fn clean_track_title(raw: &str) -> String {
    static SUFFIX_RE: OnceLock<Regex> = OnceLock::new();
    let re = SUFFIX_RE.get_or_init(|| {
        Regex::new(r"(?i)\s*[\(\[](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer)|lyrics?|hd|4k|remastered(?:\s*\d+)?|audio)[\)\]]")
            .expect("suffix re")
    });
    re.replace_all(raw, "").trim().to_string()
}

pub fn parse_lrc_lines(
    synced_lrc: Option<&str>,
    rich_sync: Option<&str>,
) -> (Vec<LyricLine>, bool) {
    let source = rich_sync
        .filter(|s| !s.trim().is_empty())
        .or(synced_lrc.filter(|s| !s.trim().is_empty()));
    let Some(raw) = source else {
        return (Vec::new(), false);
    };

    static LINE_TS_RE: OnceLock<Regex> = OnceLock::new();
    static WORD_TS_RE: OnceLock<Regex> = OnceLock::new();
    let line_re = LINE_TS_RE
        .get_or_init(|| Regex::new(r"\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]").expect("line ts re"));
    let word_re = WORD_TS_RE.get_or_init(|| {
        Regex::new(r"<(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?>([^<\r\n]*)").expect("word ts re")
    });

    let mut parsed: Vec<LyricLine> = Vec::new();
    let mut has_word_sync = false;

    for raw_line in raw.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut timestamps = Vec::new();
        for cap in line_re.captures_iter(trimmed) {
            if let Some(ms) = captures_to_ms(&cap[1], &cap[2], cap.get(3).map(|m| m.as_str())) {
                timestamps.push(ms);
            }
        }
        if timestamps.is_empty() {
            continue;
        }

        let body = line_re.replace_all(trimmed, "").trim().to_string();
        let mut words = Vec::new();
        let clean_text = if word_re.is_match(&body) {
            has_word_sync = true;
            let mut joined = String::new();
            for cap in word_re.captures_iter(&body) {
                if let Some(w_ms) = captures_to_ms(&cap[1], &cap[2], cap.get(3).map(|m| m.as_str()))
                {
                    let word_text = cap[4].to_string();
                    joined.push_str(&word_text);
                    words.push(LyricWord {
                        start_ms: w_ms,
                        end_ms: w_ms + 300,
                        text: word_text,
                        bg: false,
                    });
                }
            }
            for idx in 0..words.len().saturating_sub(1) {
                let next_start = words[idx + 1].start_ms;
                words[idx].end_ms = next_start.max(words[idx].start_ms);
            }
            joined.trim().to_string()
        } else {
            body
        };

        for ts in timestamps {
            parsed.push(LyricLine {
                start_ms: ts,
                end_ms: ts + 4000,
                text: clean_text.clone(),
                words: words.clone(),
                romanization: None,
                translation: None,
                agent: None,
                instrumental: false,
            });
        }
    }

    parsed.sort_by_key(|l| l.start_ms);
    for idx in 0..parsed.len().saturating_sub(1) {
        let next_start = parsed[idx + 1].start_ms;
        parsed[idx].end_ms = next_start.max(parsed[idx].start_ms);
    }

    (parsed, has_word_sync)
}

fn captures_to_ms(min_s: &str, sec_s: &str, frac_s: Option<&str>) -> Option<u64> {
    let mins = min_s.parse::<u64>().ok()?;
    let secs = sec_s.parse::<u64>().ok()?;
    let frac_ms = match frac_s {
        Some(f) if f.len() == 1 => f.parse::<u64>().ok()? * 100,
        Some(f) if f.len() == 2 => f.parse::<u64>().ok()? * 10,
        Some(f) if f.len() >= 3 => f[..3].parse::<u64>().ok()?,
        _ => 0,
    };
    Some(mins * 60_000 + secs * 1000 + frac_ms)
}

pub async fn fetch_lyrics(
    client: &InnerTubeClient,
    video_id: &str,
    title_opt: Option<&str>,
    artist_opt: Option<&str>,
    duration_opt: Option<u64>,
) -> Result<LyricsResult, YtmError> {
    crate::ytmusic::lyrics::fetch_multi_provider_lyrics(
        client,
        video_id,
        title_opt,
        artist_opt,
        duration_opt,
    )
    .await
}

fn extract_header_mix_playlist_id(header_node: &Value) -> Option<String> {
    header_node
        .get("buttons")
        .and_then(Value::as_array)?
        .iter()
        .flat_map(|b| {
            b.pointer("/menuRenderer/items")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
        })
        .find_map(|item| {
            let pid = item
                .pointer("/menuNavigationItemRenderer/navigationEndpoint/watchPlaylistEndpoint/playlistId")
                .and_then(Value::as_str)?;
            pid.starts_with("RD").then(|| pid.to_string())
        })
}

fn extract_shelf_continuation(shelf: &Value) -> Option<String> {
    if let Some(tok) = shelf
        .pointer("/continuations/0/nextContinuationData/continuation")
        .and_then(Value::as_str)
    {
        return Some(tok.to_string());
    }
    shelf
        .get("contents")
        .and_then(Value::as_array)?
        .iter()
        .find_map(|item| {
            item.pointer("/continuationItemRenderer/continuationEndpoint/continuationCommand/token")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
}

fn parse_two_row_artist_summary(item: &Value) -> Option<YtmArtistSummary> {
    let (_, bid_opt, _) = extract_nav_id(item.get("navigationEndpoint"));
    let browse_id = bid_opt.filter(|id| id.starts_with("UC"))?;
    let name = runs_text(item.get("title"));
    if name.is_empty() {
        return None;
    }
    let subscribers = Some(runs_text(item.get("subtitle"))).filter(|s| !s.is_empty());
    let thumbnails = thumbnails_from(item.get("thumbnailRenderer"));
    let thumbnail = primary_thumbnail(&thumbnails, None);
    let artwork_url = thumbnail.clone();
    Some(YtmArtistSummary {
        browse_id,
        name,
        subscribers,
        thumbnails,
        thumbnail,
        artwork_url,
    })
}

fn parse_two_row_playlist_summary(item: &Value) -> Option<YtmPlaylistSummary> {
    let nav = item.get("navigationEndpoint");
    let (_, bid_opt, _) = extract_nav_id(nav);
    let playlist_id = extract_watch_playlist_id(nav);
    let browse_id = bid_opt.or_else(|| playlist_id.as_ref().map(|p| format!("VL{p}")))?;
    if !browse_id.starts_with("VL") && !browse_id.starts_with("RD") && !browse_id.starts_with("PL") {
        return None;
    }
    let title = runs_text(item.get("title"));
    if title.is_empty() {
        return None;
    }
    let author = Some(runs_text(item.get("subtitle"))).filter(|s| !s.is_empty());
    let thumbnails = thumbnails_from(item.get("thumbnailRenderer"));
    let thumbnail = primary_thumbnail(&thumbnails, None);
    let artwork_url = thumbnail.clone();
    let pid = playlist_id.or_else(|| Some(browse_id.strip_prefix("VL").unwrap_or(&browse_id).to_string()));
    Some(YtmPlaylistSummary {
        browse_id,
        playlist_id: pid,
        title,
        author,
        track_count_text: None,
        thumbnails,
        thumbnail,
        artwork_url,
    })
}

pub fn swap_album_videos_for_songs(album: &mut AlbumDetail, vr_next: &Value) {
    let Some(contents) = vr_next
        .pointer("/contents/singleColumnWatchNextResults/playlist/playlist/contents")
        .and_then(Value::as_array)
    else {
        return;
    };
    let title_ok = vr_next
        .pointer("/contents/singleColumnWatchNextResults/playlist/playlist/title")
        .and_then(Value::as_str)
        .is_some_and(|t| t.starts_with("Album"));
    if !title_ok || contents.len() != album.tracks.len() {
        return;
    }
    let norm = |s: &str| -> String {
        let base = s.split(['(', '[']).next().unwrap_or(s);
        base.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect()
    };
    for (track, item) in album.tracks.iter_mut().zip(contents.iter()) {
        let r = &item["playlistPanelVideoRenderer"];
        let Some(vid) = r["videoId"].as_str() else {
            continue;
        };
        let vr_title = runs_text(r.get("title"));
        if vid != track.video_id && !vr_title.is_empty() && norm(&track.title) == norm(&vr_title) {
            track.video_id = vid.to_string();
            track.uri = format!("ytmusic://{vid}");
            if let Some(len_txt) = Some(runs_text(r.get("lengthText"))).filter(|s| !s.is_empty()) {
                track.duration_sec = parse_duration_sec(&len_txt).or(track.duration_sec);
                track.duration_text = Some(len_txt);
            }
        }
    }
}

pub fn parse_playlist_detail(browse_id: &str, root: &Value) -> Result<PlaylistDetail, YtmError> {
    if browse_id == "FEmusic_liked_videos" {
        let shelf = root
            .pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
            .and_then(Value::as_array)
            .and_then(|arr| arr.iter().find_map(|s| s.get("musicShelfRenderer")));
        let mut tracks = Vec::new();
        if let Some(rows) = shelf.and_then(|s| s.get("contents")).and_then(Value::as_array) {
            for row in rows {
                if let Some(item) = row.get("musicResponsiveListItemRenderer") {
                    if item["musicItemRendererDisplayPolicy"].as_str()
                        == Some("MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT")
                    {
                        continue;
                    }
                    if let Some((tr, _)) = parse_responsive_track(item, &[], None, &[]) {
                        tracks.push(tr);
                    }
                }
            }
        }
        let continuation = shelf.and_then(extract_shelf_continuation);
        let thumb = tracks.first().map(|t| t.thumbnail.clone()).unwrap_or_default();
        return Ok(PlaylistDetail {
            browse_id: browse_id.to_string(),
            playlist_id: "LM".to_string(),
            mix_playlist_id: None,
            title: "Bài hát đã thích".to_string(),
            subtitle: "YouTube Music".to_string(),
            author: None,
            description: None,
            track_count: tracks.len(),
            duration_text: None,
            thumbnails: if thumb.is_empty() { Vec::new() } else { vec![thumb.clone()] },
            thumbnail: thumb,
            owned: true,
            tracks,
            continuation,
        });
    }

    let detail = parse_album_detail(browse_id, root)?;
    let two_col = root.pointer("/contents/twoColumnBrowseResultsRenderer");
    let owned = two_col
        .and_then(|tc| {
            tc.pointer("/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicEditablePlaylistDetailHeaderRenderer")
        })
        .is_some();
    let author = detail.artists.first().map(|a| a.name.clone()).or_else(|| {
        two_col
            .and_then(|tc| tc.pointer("/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicResponsiveHeaderRenderer/facepile/avatarStackViewModel/text/content"))
            .and_then(Value::as_str)
            .map(str::to_string)
    });
    let playlist_id = browse_id
        .strip_prefix("VL")
        .unwrap_or(browse_id)
        .to_string();
    let thumbnail = primary_thumbnail(&detail.thumbnails, None);
    Ok(PlaylistDetail {
        browse_id: browse_id.to_string(),
        playlist_id,
        mix_playlist_id: detail.mix_playlist_id,
        title: detail.title,
        subtitle: detail.subtitle,
        author,
        description: detail.description,
        track_count: detail.track_count,
        duration_text: detail.duration_text,
        thumbnails: detail.thumbnails,
        thumbnail,
        owned,
        tracks: detail.tracks,
        continuation: detail.continuation,
    })
}

pub fn parse_playlist_continuation(root: &Value) -> (Vec<YtmTrack>, Option<String>) {
    let appended = root
        .pointer("/onResponseReceivedActions/0/appendContinuationItemsAction/continuationItems")
        .and_then(Value::as_array);
    let shelf = root
        .pointer("/continuationContents/musicPlaylistShelfContinuation")
        .or_else(|| root.pointer("/continuationContents/musicShelfContinuation"));
    let rows = appended.or_else(|| shelf.and_then(|s| s.get("contents")).and_then(Value::as_array));

    let mut tracks = Vec::new();
    let mut token = shelf.and_then(extract_shelf_continuation);
    if let Some(items) = rows {
        for row in items {
            if token.is_none() {
                token = row
                    .pointer("/continuationItemRenderer/continuationEndpoint/continuationCommand/token")
                    .and_then(Value::as_str)
                    .map(str::to_string);
            }
            if let Some(item) = row.get("musicResponsiveListItemRenderer") {
                if item["musicItemRendererDisplayPolicy"].as_str()
                    == Some("MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT")
                {
                    continue;
                }
                if let Some((tr, _)) = parse_responsive_track(item, &[], None, &[]) {
                    tracks.push(tr);
                }
            }
        }
    }
    (tracks, token)
}

pub fn parse_up_next_response(root: &Value) -> UpNextResponse {
    let tabs = root
        .pointer("/contents/singleColumnMusicWatchNextResultsRenderer/tabbedRenderer/watchNextTabbedResultsRenderer/tabs")
        .and_then(Value::as_array);
    let lyrics_browse_id = tabs.and_then(|arr| {
        arr.iter().find_map(|tab| {
            tab.pointer("/tabRenderer/endpoint/browseEndpoint/browseId")
                .and_then(Value::as_str)
                .filter(|id| id.starts_with("MPLYt_"))
                .map(str::to_string)
        })
    });

    let panel = root
        .pointer("/contents/singleColumnMusicWatchNextResultsRenderer/tabbedRenderer/watchNextTabbedResultsRenderer/tabs/0/tabRenderer/content/musicQueueRenderer/content/playlistPanelRenderer")
        .or_else(|| root.pointer("/continuationContents/playlistPanelContinuation"));

    let mut tracks = Vec::new();
    let mut seen = HashSet::new();
    if let Some(contents) = panel.and_then(|p| p.get("contents")).and_then(Value::as_array) {
        for entry in contents {
            let renderer = entry
                .pointer("/playlistPanelVideoWrapperRenderer/primaryRenderer/playlistPanelVideoRenderer")
                .or_else(|| entry.get("playlistPanelVideoRenderer"));
            let Some(r) = renderer else {
                continue;
            };
            let Some(video_id) = r["videoId"].as_str().filter(|id| crate::ytmusic::valid_video_id(id)) else {
                continue;
            };
            if !seen.insert(video_id.to_string()) {
                continue;
            }
            let title = runs_text(r.get("title"));
            if title.is_empty() {
                continue;
            }
            let byline_runs = r
                .get("longBylineText")
                .or_else(|| r.get("shortBylineText"))
                .and_then(|b| b.get("runs"))
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|run| {
                            Some((
                                run.get("text")?.as_str()?.to_string(),
                                run.pointer("/navigationEndpoint/browseEndpoint/browseId")
                                    .and_then(Value::as_str)
                                    .map(str::to_string),
                            ))
                        })
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            let byline_text = runs_text(r.get("longBylineText").or_else(|| r.get("shortBylineText")));
            let (artists, album, _) = split_artists_and_album(&byline_runs);
            let dur_text = Some(runs_text(r.get("lengthText"))).filter(|s| !s.is_empty());
            let thumbs = thumbnails_from(r.get("thumbnail"));
            let is_explicit = has_explicit_badge(r);
            let vtype = r
                .pointer("/navigationEndpoint/watchEndpoint/watchEndpointMusicSupportedConfigs/watchEndpointMusicConfig/musicVideoType")
                .and_then(Value::as_str);
            tracks.push(build_track(TrackFields {
                video_id: video_id.to_string(),
                title,
                artists,
                album,
                duration_text: dur_text,
                subtitle_for_kind: &byline_text,
                thumbnails: thumbs,
                is_explicit,
                live_badge: false,
                video_type: vtype,
            }));
        }
    }

    let continuation = panel
        .and_then(|p| p.pointer("/continuations/0/nextRadioContinuationData/continuation"))
        .or_else(|| panel.and_then(|p| p.pointer("/continuations/0/nextContinuationData/continuation")))
        .and_then(Value::as_str)
        .map(str::to_string);

    UpNextResponse {
        tracks,
        continuation,
        lyrics_browse_id,
    }
}

pub fn parse_search_suggestions(root: &Value) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    if let Some(sections) = root.get("contents").and_then(Value::as_array) {
        for sec in sections {
            let Some(items) = sec
                .pointer("/searchSuggestionsSectionRenderer/contents")
                .and_then(Value::as_array)
            else {
                continue;
            };
            for item in items {
                let query = item
                    .pointer("/searchSuggestionRenderer/navigationEndpoint/searchEndpoint/query")
                    .or_else(|| {
                        item.pointer("/historySuggestionRenderer/navigationEndpoint/searchEndpoint/query")
                    })
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|q| !q.is_empty());
                if let Some(q) = query {
                    if seen.insert(q.to_lowercase()) {
                        out.push(q.to_string());
                    }
                }
            }
        }
    }
    out
}

pub fn parse_explore_response(
    explore_root: Option<&Value>,
    moods_root: Option<&Value>,
    charts_root: Option<&Value>,
) -> ExploreResponse {
    let mut moods: Vec<HomeMoodChip> = Vec::new();
    let mut seen_moods = HashSet::new();
    let mut shelves: Vec<HomeShelf> = Vec::new();
    let mut top_songs: Vec<YtmTrack> = Vec::new();
    let mut new_albums: Vec<YtmAlbumSummary> = Vec::new();
    let mut trending_playlists: Vec<YtmPlaylistSummary> = Vec::new();

    if let Some(ex) = explore_root {
        let parsed = parse_home_response(ex);
        for c in parsed.chips {
            if seen_moods.insert((c.label.clone(), c.params.clone())) {
                moods.push(c);
            }
        }
        for shelf in parsed.shelves {
            for item in &shelf.items {
                if item.item_type == HomeItemKind::Album {
                    if let Some(ref bid) = item.browse_id {
                        if !new_albums.iter().any(|a| &a.browse_id == bid) {
                            new_albums.push(YtmAlbumSummary {
                                browse_id: bid.clone(),
                                playlist_id: item.playlist_id.clone(),
                                title: item.title.clone(),
                                artists: vec![ArtistRef {
                                    id: None,
                                    name: item.artist.clone(),
                                }],
                                year: None,
                                thumbnails: vec![item.thumbnail.clone()],
                                thumbnail: item.thumbnail.clone(),
                                artwork_url: item.artwork_url.clone(),
                                is_explicit: false,
                            });
                        }
                    }
                }
            }
            shelves.push(shelf);
        }
    }

    if let Some(md) = moods_root {
        let parsed = parse_home_response(md);
        for c in parsed.chips {
            if seen_moods.insert((c.label.clone(), c.params.clone())) {
                moods.push(c);
            }
        }
    }

    if let Some(ch) = charts_root {
        let parsed = parse_home_response(ch);
        for shelf in parsed.shelves {
            for item in &shelf.items {
                match item.item_type {
                    HomeItemKind::Song | HomeItemKind::Video => {
                        if let Some(ref vid) = item.video_id {
                            if !top_songs.iter().any(|t| &t.video_id == vid) {
                                let kind = item.recording_kind.unwrap_or(RecordingKind::Original);
                                top_songs.push(YtmTrack {
                                    video_id: vid.clone(),
                                    title: item.title.clone(),
                                    artists: vec![ArtistRef {
                                        id: None,
                                        name: item.artist.clone(),
                                    }],
                                    artist_text: item.artist.clone(),
                                    album: None,
                                    duration_sec: None,
                                    duration_text: None,
                                    thumbnails: vec![item.thumbnail.clone()],
                                    thumbnail: item.thumbnail.clone(),
                                    artwork_url: item.artwork_url.clone(),
                                    is_explicit: false,
                                    recording_kind: kind,
                                    recording_label: kind.label_vi().to_string(),
                                    source: "ytmusic".to_string(),
                                    uri: format!("ytmusic://{vid}"),
                                });
                            }
                        }
                    }
                    HomeItemKind::Playlist => {
                        if let Some(ref bid) = item.browse_id {
                            if !trending_playlists.iter().any(|p| &p.browse_id == bid) {
                                trending_playlists.push(YtmPlaylistSummary {
                                    browse_id: bid.clone(),
                                    playlist_id: item.playlist_id.clone(),
                                    title: item.title.clone(),
                                    author: Some(item.artist.clone()).filter(|s| !s.is_empty()),
                                    track_count_text: None,
                                    thumbnails: vec![item.thumbnail.clone()],
                                    thumbnail: item.thumbnail.clone(),
                                    artwork_url: item.artwork_url.clone(),
                                });
                            }
                        }
                    }
                    _ => {}
                }
            }
            if !shelves.iter().any(|s| s.title == shelf.title) {
                shelves.push(shelf);
            }
        }
    }

    ExploreResponse {
        moods,
        shelves,
        top_songs,
        new_albums,
        trending_playlists,
    }
}

pub fn parse_account_status(root: &Value, signed_in: bool) -> YtmAccountStatus {
    fn find_header<'a>(v: &'a Value) -> Option<&'a Value> {
        match v {
            Value::Object(m) => m
                .get("activeAccountHeaderRenderer")
                .or_else(|| m.values().find_map(find_header)),
            Value::Array(a) => a.iter().find_map(find_header),
            _ => None,
        }
    }
    let Some(hdr) = find_header(root) else {
        return YtmAccountStatus {
            signed_in,
            ..Default::default()
        };
    };
    let account_name = Some(runs_text(hdr.get("accountName"))).filter(|s| !s.is_empty());
    let account_handle = Some(runs_text(hdr.get("channelHandle"))).filter(|s| !s.is_empty());
    let avatar_url = Some(best_thumbnail(hdr.get("accountPhoto"))).filter(|s| !s.is_empty());
    YtmAccountStatus {
        signed_in,
        account_name,
        account_handle,
        avatar_url,
    }
}
fn extract_browse_page_type(nav: Option<&Value>) -> Option<String> {
    nav?
        .get("browseEndpoint")?
        .get("browseEndpointContextSupportedConfigs")?
        .get("browseEndpointContextMusicConfig")?
        .get("pageType")?
        .as_str()
        .map(|s| s.to_string())
}

fn extract_watch_playlist_id(nav: Option<&Value>) -> Option<String> {
    let n = nav?;
    n.get("watchPlaylistEndpoint")
        .and_then(|w| w.get("playlistId"))
        .or_else(|| n.get("watchEndpoint").and_then(|w| w.get("playlistId")))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

fn home_artist_from_subtitle(item: &Value, subtitle: &str) -> String {
    let mut parts = Vec::new();
    if let Some(runs) = item
        .get("subtitle")
        .and_then(|s| s.get("runs"))
        .and_then(|r| r.as_array())
    {
        for r in runs {
            let txt = r.get("text").and_then(|t| t.as_str()).unwrap_or("").trim();
            if is_separator_token(txt) || is_views_or_type_token(txt) || is_duration_token(txt) {
                continue;
            }
            let lower = txt.to_ascii_lowercase();
            if lower == "playlist" || lower == "chart" || lower.ends_with("songs") {
                continue;
            }
            if txt.len() == 4 && txt.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            parts.push(txt.to_string());
        }
    }
    if parts.is_empty() {
        subtitle.trim().to_string()
    } else {
        parts.join(", ")
    }
}

fn parse_home_chip_cloud(chip: &Value) -> Option<HomeMoodChip> {
    let label = runs_text(chip.get("text")).trim().to_string();
    if label.is_empty() {
        return None;
    }
    let browse = chip
        .get("navigationEndpoint")
        .and_then(|n| n.get("browseEndpoint"))?;
    let browse_id = browse
        .get("browseId")
        .and_then(|v| v.as_str())
        .unwrap_or("FEmusic_home")
        .to_string();
    let params = browse
        .get("params")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if params.is_empty() && browse_id == "FEmusic_home" {
        return None;
    }
    let selected = chip
        .get("isSelected")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    Some(HomeMoodChip {
        label,
        params,
        browse_id,
        selected,
    })
}

fn parse_home_nav_button(btn: &Value) -> Option<HomeMoodChip> {
    let label = runs_text(btn.get("buttonText")).trim().to_string();
    if label.is_empty() {
        return None;
    }
    let browse = btn
        .get("clickCommand")
        .and_then(|c| c.get("browseEndpoint"))?;
    let browse_id = browse
        .get("browseId")
        .and_then(|v| v.as_str())
        .unwrap_or("FEmusic_home")
        .to_string();
    let params = browse
        .get("params")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if params.is_empty() && browse_id == "FEmusic_home" {
        return None;
    }
    Some(HomeMoodChip {
        label,
        params,
        browse_id,
        selected: false,
    })
}

fn parse_home_two_row_item(item: &Value, shelf_title_lower: &str) -> Option<HomeItem> {
    let title = runs_text(item.get("title")).trim().to_string();
    if title.is_empty() {
        return None;
    }
    let subtitle = runs_text(item.get("subtitle")).trim().to_string();
    let title_nav = item
        .get("title")
        .and_then(|t| t.get("runs"))
        .and_then(|r| r.as_array())
        .and_then(|a| a.first())
        .and_then(|r| r.get("navigationEndpoint"));
    let nav = item.get("navigationEndpoint").or(title_nav);
    let overlay_nav = item
        .get("thumbnailOverlay")
        .or_else(|| item.get("overlay"))
        .and_then(|o| o.get("musicItemThumbnailOverlayRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("musicPlayButtonRenderer"))
        .and_then(|b| b.get("playNavigationEndpoint"));

    let (nav_vid, nav_bid, nav_vtype) = extract_nav_id(nav);
    let (ov_vid, _, ov_vtype) = extract_nav_id(overlay_nav);
    let page_type = extract_browse_page_type(nav);
    let playlist_id = extract_watch_playlist_id(nav).or_else(|| extract_watch_playlist_id(overlay_nav));
    let video_type = nav_vtype.or(ov_vtype);
    let mut thumbnail = best_thumbnail(item.get("thumbnailRenderer").or_else(|| item.get("thumbnail")));
    let artist = home_artist_from_subtitle(item, &subtitle);

    if let Some(vid) = nav_vid {
        if thumbnail.is_empty() {
            thumbnail = format!("https://i.ytimg.com/vi/{vid}/hqdefault.jpg");
        }
        let artwork_url = thumbnail.clone();
        let is_video = shelf_title_lower.contains("video")
            || matches!(
                video_type.as_deref(),
                Some("MUSIC_VIDEO_TYPE_OMV" | "MUSIC_VIDEO_TYPE_UGC")
            );
        let kind = classify_recording_kind(&title, &subtitle, has_live_badge(item), video_type.as_deref());
        return Some(HomeItem {
            id: vid.clone(),
            title,
            subtitle,
            artist,
            thumbnail,
            artwork_url,
            item_type: if is_video {
                HomeItemKind::Video
            } else {
                HomeItemKind::Song
            },
            video_id: Some(vid),
            browse_id: nav_bid,
            playlist_id,
            recording_kind: Some(kind),
            recording_label: Some(kind.label_vi().to_string()),
        });
    }

    if let Some(bid) = nav_bid {
        let item_type = if page_type.as_deref() == Some("MUSIC_PAGE_TYPE_ALBUM")
            || bid.starts_with("MPREb_")
        {
            HomeItemKind::Album
        } else if page_type.as_deref() == Some("MUSIC_PAGE_TYPE_PLAYLIST")
            || bid.starts_with("VL")
            || bid.starts_with("RDCLAK")
            || bid.starts_with("OLAK5uy_")
            || bid.starts_with("PL")
            || playlist_id.is_some()
        {
            HomeItemKind::Playlist
        } else {
            return None;
        };
        let artwork_url = thumbnail.clone();
        return Some(HomeItem {
            id: bid.clone(),
            title,
            subtitle,
            artist,
            thumbnail,
            artwork_url,
            item_type,
            video_id: None,
            browse_id: Some(bid),
            playlist_id,
            recording_kind: None,
            recording_label: None,
        });
    }

    if let Some(pid) = playlist_id {
        let bid = if pid.starts_with("VL") {
            pid.clone()
        } else {
            format!("VL{pid}")
        };
        let artwork_url = thumbnail.clone();
        return Some(HomeItem {
            id: bid.clone(),
            title,
            subtitle,
            artist,
            thumbnail,
            artwork_url,
            item_type: HomeItemKind::Playlist,
            video_id: None,
            browse_id: Some(bid),
            playlist_id: Some(pid),
            recording_kind: None,
            recording_label: None,
        });
    }

    if let Some(vid) = ov_vid {
        if thumbnail.is_empty() {
            thumbnail = format!("https://i.ytimg.com/vi/{vid}/hqdefault.jpg");
        }
        let artwork_url = thumbnail.clone();
        let is_video = shelf_title_lower.contains("video")
            || matches!(
                video_type.as_deref(),
                Some("MUSIC_VIDEO_TYPE_OMV" | "MUSIC_VIDEO_TYPE_UGC")
            );
        let kind = classify_recording_kind(&title, &subtitle, has_live_badge(item), video_type.as_deref());
        return Some(HomeItem {
            id: vid.clone(),
            title,
            subtitle,
            artist,
            thumbnail,
            artwork_url,
            item_type: if is_video {
                HomeItemKind::Video
            } else {
                HomeItemKind::Song
            },
            video_id: Some(vid),
            browse_id: None,
            playlist_id: None,
            recording_kind: Some(kind),
            recording_label: Some(kind.label_vi().to_string()),
        });
    }

    None
}

fn parse_home_responsive_item(item: &Value, shelf_title_lower: &str) -> Option<HomeItem> {
    if let Some((tr, vtype)) = parse_responsive_track(item, &[], None, &[]) {
        let is_video = shelf_title_lower.contains("video")
            || matches!(
                vtype.as_deref(),
                Some("MUSIC_VIDEO_TYPE_OMV" | "MUSIC_VIDEO_TYPE_UGC")
            );
        let mut sub_parts = Vec::new();
        if !tr.artist_text.is_empty() {
            sub_parts.push(tr.artist_text.clone());
        }
        if let Some(alb) = &tr.album {
            if !alb.name.is_empty() {
                sub_parts.push(alb.name.clone());
            }
        }
        if let Some(dur) = &tr.duration_text {
            sub_parts.push(dur.clone());
        }
        let mut thumbnail = best_thumbnail(item.get("thumbnail"));
        if thumbnail.is_empty() {
            thumbnail = tr.thumbnail.clone();
        }
        let artwork_url = thumbnail.clone();
        return Some(HomeItem {
            id: tr.video_id.clone(),
            title: tr.title,
            subtitle: sub_parts.join(" · "),
            artist: tr.artist_text,
            thumbnail,
            artwork_url,
            item_type: if is_video {
                HomeItemKind::Video
            } else {
                HomeItemKind::Song
            },
            video_id: Some(tr.video_id),
            browse_id: None,
            playlist_id: None,
            recording_kind: Some(tr.recording_kind),
            recording_label: Some(tr.recording_label),
        });
    }

    let nav = item.get("navigationEndpoint");
    let (_, bid_opt, _) = extract_nav_id(nav);
    let bid = bid_opt?;
    let page_type = extract_browse_page_type(nav);
    let item_type = if page_type.as_deref() == Some("MUSIC_PAGE_TYPE_ALBUM") || bid.starts_with("MPREb_") {
        HomeItemKind::Album
    } else if page_type.as_deref() == Some("MUSIC_PAGE_TYPE_PLAYLIST")
        || bid.starts_with("VL")
        || bid.starts_with("OLAK5uy_")
        || bid.starts_with("RDCLAK")
    {
        HomeItemKind::Playlist
    } else {
        return None;
    };
    let title = extract_responsive_runs(item, 0)
        .first()
        .map(|r| r.0.clone())
        .unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let subtitle = extract_responsive_runs(item, 1)
        .into_iter()
        .map(|r| r.0)
        .collect::<Vec<_>>()
        .join("");
    let artist = subtitle.trim().to_string();
    let thumbnail = best_thumbnail(item.get("thumbnail"));
    let artwork_url = thumbnail.clone();
    Some(HomeItem {
        id: bid.clone(),
        title,
        subtitle,
        artist,
        thumbnail,
        artwork_url,
        item_type,
        video_id: None,
        browse_id: Some(bid),
        playlist_id: None,
        recording_kind: None,
        recording_label: None,
    })
}

pub fn parse_home_response(root: &Value) -> HomeResponse {
    let section_list = root
        .get("contents")
        .and_then(|c| c.get("singleColumnBrowseResultsRenderer"))
        .and_then(|s| s.get("tabs"))
        .and_then(|t| t.as_array())
        .and_then(|a| a.first())
        .and_then(|t| t.get("tabRenderer"))
        .and_then(|r| r.get("content"))
        .and_then(|c| c.get("sectionListRenderer"))
        .or_else(|| {
            root.get("continuationContents")
                .and_then(|c| c.get("sectionListContinuation"))
        })
        .or_else(|| {
            root.get("contents")
                .and_then(|c| c.get("sectionListRenderer"))
        });

    let mut chips = Vec::new();
    let mut seen_chips = HashSet::new();
    let mut shelves = Vec::new();

    if let Some(list) = section_list {
        if let Some(raw_chips) = list
            .get("header")
            .and_then(|h| h.get("chipCloudRenderer"))
            .and_then(|c| c.get("chips"))
            .and_then(|a| a.as_array())
        {
            for entry in raw_chips {
                if let Some(chip_node) = entry.get("chipCloudChipRenderer") {
                    if let Some(chip) = parse_home_chip_cloud(chip_node) {
                        if seen_chips.insert((chip.label.clone(), chip.params.clone())) {
                            chips.push(chip);
                        }
                    }
                }
            }
        }

        let sections = list
            .get("contents")
            .and_then(|c| c.as_array())
            .cloned()
            .unwrap_or_default();

        for sec in sections {
            if let Some(btn) = sec.get("musicNavigationButtonRenderer") {
                if let Some(chip) = parse_home_nav_button(btn) {
                    if seen_chips.insert((chip.label.clone(), chip.params.clone())) {
                        chips.push(chip);
                    }
                }
                continue;
            }
            if let Some(grid) = sec.get("gridRenderer") {
                if let Some(grid_items) = grid.get("items").and_then(|a| a.as_array()) {
                    for entry in grid_items {
                        if let Some(btn) = entry.get("musicNavigationButtonRenderer") {
                            if let Some(chip) = parse_home_nav_button(btn) {
                                if seen_chips.insert((chip.label.clone(), chip.params.clone())) {
                                    chips.push(chip);
                                }
                            }
                        }
                    }
                }
                continue;
            }

            let shelf_node = sec
                .get("musicCarouselShelfRenderer")
                .or_else(|| sec.get("musicImmersiveCarouselShelfRenderer"))
                .or_else(|| sec.get("musicShelfRenderer"));
            let Some(shelf) = shelf_node else {
                continue;
            };

            let title = runs_text(
                shelf
                    .get("header")
                    .and_then(|h| {
                        h.get("musicCarouselShelfBasicHeaderRenderer")
                            .or_else(|| h.get("musicImmersiveCarouselShelfRenderer"))
                    })
                    .and_then(|r| r.get("title"))
                    .or_else(|| shelf.get("title")),
            )
            .trim()
            .to_string();
            let title_lower = title.to_ascii_lowercase();

            let Some(rows) = shelf.get("contents").and_then(|c| c.as_array()) else {
                continue;
            };

            let mut items = Vec::new();
            let mut seen_ids = HashSet::new();
            for row in rows {
                if let Some(btn) = row.get("musicNavigationButtonRenderer") {
                    if let Some(chip) = parse_home_nav_button(btn) {
                        if seen_chips.insert((chip.label.clone(), chip.params.clone())) {
                            chips.push(chip);
                        }
                    }
                    continue;
                }
                let parsed = if let Some(two_row) = row.get("musicTwoRowItemRenderer") {
                    parse_home_two_row_item(two_row, &title_lower)
                } else if let Some(resp) = row.get("musicResponsiveListItemRenderer") {
                    parse_home_responsive_item(resp, &title_lower)
                } else {
                    None
                };
                if let Some(item) = parsed {
                    if seen_ids.insert(item.id.clone()) {
                        items.push(item);
                    }
                }
            }

            if !items.is_empty() {
                shelves.push(HomeShelf {
                    title: if title.is_empty() {
                        "Đề xuất".to_string()
                    } else {
                        title
                    },
                    items,
                });
            }
        }
    }

    let continuation = section_list
        .and_then(|l| l.get("continuations"))
        .and_then(|c| c.as_array())
        .and_then(|a| a.first())
        .and_then(|c| c.get("nextContinuationData"))
        .and_then(|d| d.get("continuation"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty());

    HomeResponse {
        chips,
        shelves,
        continuation,
    }
}

fn walk_collect<'a>(v: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match v {
        Value::Object(m) => {
            if let Some(found) = m.get(key) {
                out.push(found);
            }
            for child in m.values() {
                walk_collect(child, key, out);
            }
        }
        Value::Array(arr) => {
            for child in arr {
                walk_collect(child, key, out);
            }
        }
        _ => {}
    }
}

pub fn parse_library_playlists(root: &Value) -> Vec<YtmPlaylistSummary> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut two_rows = Vec::new();
    walk_collect(root, "musicTwoRowItemRenderer", &mut two_rows);
    for item in two_rows {
        if let Some(pl) = parse_two_row_playlist_summary(item) {
            if !pl.browse_id.is_empty() && seen.insert(pl.browse_id.clone()) {
                out.push(pl);
            }
        }
    }
    let mut resp = Vec::new();
    walk_collect(root, "musicResponsiveListItemRenderer", &mut resp);
    for item in resp {
        if let Some(pl) = parse_responsive_playlist(item) {
            if !pl.browse_id.is_empty() && seen.insert(pl.browse_id.clone()) {
                out.push(pl);
            }
        }
    }
    out
}

pub fn parse_library_albums(root: &Value) -> Vec<YtmAlbumSummary> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut two_rows = Vec::new();
    walk_collect(root, "musicTwoRowItemRenderer", &mut two_rows);
    for item in two_rows {
        if let Some(alb) = parse_two_row_album(item) {
            if !alb.browse_id.is_empty() && seen.insert(alb.browse_id.clone()) {
                out.push(alb);
            }
        }
    }
    let mut resp = Vec::new();
    walk_collect(root, "musicResponsiveListItemRenderer", &mut resp);
    for item in resp {
        if let Some(alb) = parse_responsive_album(item) {
            if !alb.browse_id.is_empty() && seen.insert(alb.browse_id.clone()) {
                out.push(alb);
            }
        }
    }
    out
}

pub fn parse_library_artists(root: &Value) -> Vec<YtmArtistSummary> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut resp = Vec::new();
    walk_collect(root, "musicResponsiveListItemRenderer", &mut resp);
    for item in resp {
        if let Some(art) = parse_responsive_artist(item) {
            if !art.browse_id.is_empty() && seen.insert(art.browse_id.clone()) {
                out.push(art);
            }
        }
    }
    let mut two_rows = Vec::new();
    walk_collect(root, "musicTwoRowItemRenderer", &mut two_rows);
    for item in two_rows {
        if let Some(art) = parse_two_row_artist_summary(item) {
            if !art.browse_id.is_empty() && seen.insert(art.browse_id.clone()) {
                out.push(art);
            }
        }
    }
    out
}

pub fn parse_library_tracks(root: &Value) -> Vec<YtmTrack> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut resp = Vec::new();
    walk_collect(root, "musicResponsiveListItemRenderer", &mut resp);
    for item in resp {
        if let Some((t, _)) = parse_responsive_track(item, &[], None, &[]) {
            if seen.insert(t.video_id.clone()) {
                out.push(t);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn recording_kind_distinguishes_variants() {
        assert_eq!(
            classify_recording_kind("Waiting For Love", "Avicii • Album", false, None),
            RecordingKind::Original
        );
        assert_eq!(
            classify_recording_kind("Hotel California (Live at The Forum)", "", false, None),
            RecordingKind::Live
        );
        assert_eq!(
            classify_recording_kind("See Tinh (Cukak Remix)", "", false, None),
            RecordingKind::Remix
        );
        assert_eq!(
            classify_recording_kind("Random Song", "", true, None),
            RecordingKind::Live
        );
        assert_eq!(
            classify_recording_kind("River Flows In You (Instrumental)", "", false, None),
            RecordingKind::Instrumental
        );
        assert_eq!(
            classify_recording_kind("My Heart Will Go On (Karaoke)", "", false, None),
            RecordingKind::Karaoke
        );
    }

    #[test]
    fn synced_lrc_line_and_word_parsing() {
        let lrc = "[00:01.33] Is this the real life?\n[00:07.27] Caught in a landslide\n";
        let (lines, word_sync) = parse_lrc_lines(Some(lrc), None);
        assert!(!word_sync);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].start_ms, 1330);
        assert_eq!(lines[0].end_ms, 7270);
        assert_eq!(lines[0].text, "Is this the real life?");

        let rich = "[00:01.00] <00:01.00>Hello <00:01.50>world\n";
        let (w_lines, has_w) = parse_lrc_lines(None, Some(rich));
        assert!(has_w);
        assert_eq!(w_lines[0].words.len(), 2);
        assert_eq!(w_lines[0].words[1].start_ms, 1500);
        assert_eq!(w_lines[0].words[1].text, "world");
    }

    #[test]
    fn home_feed_parses_mood_chips_and_carousels() {
        let fixture = json!({
            "contents": {
                "singleColumnBrowseResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "header": {
                                        "chipCloudRenderer": {
                                            "chips": [
                                                {
                                                    "chipCloudChipRenderer": {
                                                        "text": { "runs": [{ "text": "Energize" }] },
                                                        "isSelected": false,
                                                        "navigationEndpoint": {
                                                            "browseEndpoint": {
                                                                "browseId": "FEmusic_home",
                                                                "params": "ggM8Energize"
                                                            }
                                                        }
                                                    }
                                                },
                                                {
                                                    "chipCloudChipRenderer": {
                                                        "text": { "runs": [{ "text": "Relax" }] },
                                                        "isSelected": true,
                                                        "navigationEndpoint": {
                                                            "browseEndpoint": {
                                                                "browseId": "FEmusic_home",
                                                                "params": "ggM8Relax"
                                                            }
                                                        }
                                                    }
                                                }
                                            ]
                                        }
                                    },
                                    "contents": [
                                        {
                                            "musicCarouselShelfRenderer": {
                                                "header": {
                                                    "musicCarouselShelfBasicHeaderRenderer": {
                                                        "title": { "runs": [{ "text": "Quick picks" }] }
                                                    }
                                                },
                                                "contents": [
                                                    {
                                                        "musicResponsiveListItemRenderer": {
                                                            "playlistItemData": { "videoId": "xukbqwRuN5w" },
                                                            "thumbnail": {
                                                                "musicThumbnailRenderer": {
                                                                    "thumbnail": {
                                                                        "thumbnails": [
                                                                            { "url": "https://lh3.googleusercontent.com/demo=w120-h120-l90-rj", "width": 120, "height": 120 }
                                                                        ]
                                                                    }
                                                                }
                                                            },
                                                            "flexColumns": [
                                                                {
                                                                    "musicResponsiveListItemFlexColumnRenderer": {
                                                                        "text": { "runs": [{ "text": "Midnight Cobalt" }] }
                                                                    }
                                                                },
                                                                {
                                                                    "musicResponsiveListItemFlexColumnRenderer": {
                                                                        "text": {
                                                                            "runs": [
                                                                                {
                                                                                    "text": "Veluna Artist",
                                                                                    "navigationEndpoint": { "browseEndpoint": { "browseId": "UCartist001" } }
                                                                                },
                                                                                { "text": " • " },
                                                                                {
                                                                                    "text": "Cobalt Sessions",
                                                                                    "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_album001" } }
                                                                                }
                                                                            ]
                                                                        }
                                                                    }
                                                                }
                                                            ]
                                                        }
                                                    }
                                                ]
                                            }
                                        },
                                        {
                                            "musicCarouselShelfRenderer": {
                                                "header": {
                                                    "musicCarouselShelfBasicHeaderRenderer": {
                                                        "title": { "runs": [{ "text": "Featured playlists" }] }
                                                    }
                                                },
                                                "contents": [
                                                    {
                                                        "musicTwoRowItemRenderer": {
                                                            "title": {
                                                                "runs": [{
                                                                    "text": "Trending 20 Vietnam",
                                                                    "navigationEndpoint": {
                                                                        "browseEndpoint": {
                                                                            "browseId": "VLOLAK5uy_trend20",
                                                                            "browseEndpointContextSupportedConfigs": {
                                                                                "browseEndpointContextMusicConfig": {
                                                                                    "pageType": "MUSIC_PAGE_TYPE_PLAYLIST"
                                                                                }
                                                                            }
                                                                        }
                                                                    }
                                                                }]
                                                            },
                                                            "subtitle": {
                                                                "runs": [
                                                                    { "text": "Chart" },
                                                                    { "text": " • " },
                                                                    { "text": "YouTube Charts" }
                                                                ]
                                                            },
                                                            "thumbnailRenderer": {
                                                                "musicThumbnailRenderer": {
                                                                    "thumbnail": {
                                                                        "thumbnails": [
                                                                            { "url": "https://lh3.googleusercontent.com/pl=w226-h226-l90-rj", "width": 226, "height": 226 },
                                                                            { "url": "https://lh3.googleusercontent.com/pl=w544-h544-l90-rj", "width": 544, "height": 544 }
                                                                        ]
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    },
                                                    {
                                                        "musicTwoRowItemRenderer": {
                                                            "title": { "runs": [{ "text": "After Hours" }] },
                                                            "subtitle": {
                                                                "runs": [
                                                                    { "text": "Album" },
                                                                    { "text": " • " },
                                                                    { "text": "The Weeknd" }
                                                                ]
                                                            },
                                                            "navigationEndpoint": {
                                                                "browseEndpoint": {
                                                                    "browseId": "MPREb_afterhours",
                                                                    "browseEndpointContextSupportedConfigs": {
                                                                        "browseEndpointContextMusicConfig": {
                                                                            "pageType": "MUSIC_PAGE_TYPE_ALBUM"
                                                                        }
                                                                    }
                                                                }
                                                            },
                                                            "thumbnailRenderer": {
                                                                "musicThumbnailRenderer": {
                                                                    "thumbnail": {
                                                                        "thumbnails": [
                                                                            { "url": "https://lh3.googleusercontent.com/alb=w544-h544-l90-rj", "width": 544, "height": 544 }
                                                                        ]
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                ]
                                            }
                                        },
                                        {
                                            "musicImmersiveCarouselShelfRenderer": {
                                                "header": {
                                                    "musicCarouselShelfBasicHeaderRenderer": {
                                                        "title": { "runs": [{ "text": "Music videos" }] }
                                                    }
                                                },
                                                "contents": [
                                                    {
                                                        "musicTwoRowItemRenderer": {
                                                            "title": { "runs": [{ "text": "Neon Drift (Official Video)" }] },
                                                            "subtitle": {
                                                                "runs": [
                                                                    { "text": "Silo Band" },
                                                                    { "text": " • " },
                                                                    { "text": "2.1M views" }
                                                                ]
                                                            },
                                                            "navigationEndpoint": {
                                                                "watchEndpoint": {
                                                                    "videoId": "dQw4w9WgXcQ",
                                                                    "watchEndpointMusicSupportedConfigs": {
                                                                        "watchEndpointMusicConfig": {
                                                                            "musicVideoType": "MUSIC_VIDEO_TYPE_OMV"
                                                                        }
                                                                    }
                                                                }
                                                            },
                                                            "thumbnailRenderer": {
                                                                "musicThumbnailRenderer": {
                                                                    "thumbnail": {
                                                                        "thumbnails": [
                                                                            { "url": "https://i.ytimg.com/vi/dQw4w9WgXcQ/sddefault.jpg", "width": 640, "height": 480 }
                                                                        ]
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    },
                                                    {
                                                        "musicNavigationButtonRenderer": {
                                                            "buttonText": { "runs": [{ "text": "Chill" }] },
                                                            "clickCommand": {
                                                                "browseEndpoint": {
                                                                    "browseId": "FEmusic_moods_and_genres_category",
                                                                    "params": "ggMPOg1uX1JOQWZFeDByc2Jm"
                                                                }
                                                            }
                                                        }
                                                    }
                                                ]
                                            }
                                        }
                                    ],
                                    "continuations": [{
                                        "nextContinuationData": {
                                            "continuation": "4qmFsgNextPageToken"
                                        }
                                    }]
                                }
                            }
                        }
                    }]
                }
            }
        });

        let home = parse_home_response(&fixture);
        assert_eq!(home.chips.len(), 3);
        assert_eq!(home.chips[0].label, "Energize");
        assert_eq!(home.chips[0].params, "ggM8Energize");
        assert!(!home.chips[0].selected);
        assert_eq!(home.chips[1].label, "Relax");
        assert!(home.chips[1].selected);
        assert_eq!(home.chips[2].label, "Chill");
        assert_eq!(home.chips[2].browse_id, "FEmusic_moods_and_genres_category");

        assert_eq!(home.shelves.len(), 3);
        assert_eq!(home.shelves[0].title, "Quick picks");
        assert_eq!(home.shelves[0].items.len(), 1);
        let song = &home.shelves[0].items[0];
        assert_eq!(song.id, "xukbqwRuN5w");
        assert_eq!(song.item_type, HomeItemKind::Song);
        assert_eq!(song.artist, "Veluna Artist");
        assert_eq!(
            song.thumbnail,
            "https://lh3.googleusercontent.com/demo=w544-h544-l90-rj"
        );
        assert_eq!(song.artwork_url, song.thumbnail);
        let song_json = serde_json::to_value(song).expect("serialize home item");
        assert_eq!(
            song_json.get("artworkUrl").and_then(|v| v.as_str()),
            Some("https://lh3.googleusercontent.com/demo=w544-h544-l90-rj")
        );

        assert_eq!(home.shelves[1].title, "Featured playlists");
        assert_eq!(home.shelves[1].items.len(), 2);
        assert_eq!(home.shelves[1].items[0].id, "VLOLAK5uy_trend20");
        assert_eq!(home.shelves[1].items[0].item_type, HomeItemKind::Playlist);
        assert_eq!(home.shelves[1].items[0].artist, "YouTube Charts");
        assert_eq!(home.shelves[1].items[1].id, "MPREb_afterhours");
        assert_eq!(home.shelves[1].items[1].item_type, HomeItemKind::Album);
        assert_eq!(home.shelves[1].items[1].artist, "The Weeknd");

        assert_eq!(home.shelves[2].title, "Music videos");
        assert_eq!(home.shelves[2].items.len(), 1);
        assert_eq!(home.shelves[2].items[0].id, "dQw4w9WgXcQ");
        assert_eq!(home.shelves[2].items[0].item_type, HomeItemKind::Video);
        assert_eq!(home.shelves[2].items[0].artist, "Silo Band");
        assert_eq!(home.continuation.as_deref(), Some("4qmFsgNextPageToken"));
    }

    #[test]
    fn home_continuation_and_playlist_detail_parsing() {
        let cont_fixture = json!({
            "continuationContents": {
                "sectionListContinuation": {
                    "contents": [{
                        "musicCarouselShelfRenderer": {
                            "header": {
                                "musicCarouselShelfBasicHeaderRenderer": {
                                    "title": { "runs": [{ "text": "Song mixes" }] }
                                }
                            },
                            "contents": [{
                                "musicTwoRowItemRenderer": {
                                    "title": { "runs": [{ "text": "My Supermix" }] },
                                    "subtitle": { "runs": [{ "text": "Mixed for you" }] },
                                    "navigationEndpoint": {
                                        "watchPlaylistEndpoint": { "playlistId": "RDTMAK5uy_mix01" }
                                    },
                                    "thumbnailRenderer": {
                                        "musicThumbnailRenderer": {
                                            "thumbnail": {
                                                "thumbnails": [
                                                    { "url": "https://lh3.googleusercontent.com/mix=w544-h544-l90-rj", "width": 544, "height": 544 }
                                                ]
                                            }
                                        }
                                    }
                                }
                            }]
                        }
                    }]
                }
            }
        });
        let cont = parse_home_response(&cont_fixture);
        assert_eq!(cont.shelves.len(), 1);
        assert_eq!(cont.shelves[0].title, "Song mixes");
        assert_eq!(cont.shelves[0].items[0].item_type, HomeItemKind::Playlist);
        assert_eq!(cont.shelves[0].items[0].id, "VLRDTMAK5uy_mix01");

        let pl_fixture = json!({
            "contents": {
                "twoColumnBrowseResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "contents": [{
                                        "musicResponsiveHeaderRenderer": {
                                            "title": { "runs": [{ "text": "Trending 20 Vietnam" }] },
                                            "subtitle": { "runs": [{ "text": "Playlist • 2026" }] }
                                        }
                                    }]
                                }
                            }
                        }
                    }],
                    "secondaryContents": {
                        "sectionListRenderer": {
                            "contents": [{
                                "musicPlaylistShelfRenderer": {
                                    "contents": [{
                                        "musicResponsiveListItemRenderer": {
                                            "playlistItemData": { "videoId": "aB1_CD-2345" },
                                            "flexColumns": [
                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Track One" }] } } },
                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Artist One" }] } } }
                                            ]
                                        }
                                    }]
                                }
                            }]
                        }
                    }
                }
            }
        });
        let detail = parse_album_detail("VLOLAK5uy_trend20", &pl_fixture).expect("playlist detail");
        assert_eq!(detail.title, "Trending 20 Vietnam");
        assert_eq!(detail.tracks.len(), 1);
        assert_eq!(detail.tracks[0].video_id, "aB1_CD-2345");
    }

    #[test]
    fn search_response_parses_playlists_and_filter_param() {
        use crate::ytmusic::models::SearchFilter;
        assert_eq!(SearchFilter::from_opt(Some("playlists")), SearchFilter::Playlists);
        assert!(SearchFilter::Playlists.params().is_some());

        let fixture = json!({
            "contents": {
                "tabbedSearchResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "contents": [{
                                        "musicShelfRenderer": {
                                            "title": { "runs": [{ "text": "Community playlists" }] },
                                            "contents": [{
                                                "musicResponsiveListItemRenderer": {
                                                    "navigationEndpoint": {
                                                        "browseEndpoint": {
                                                            "browseId": "VLPLchill123",
                                                            "browseEndpointContextSupportedConfigs": {
                                                                "browseEndpointContextMusicConfig": {
                                                                    "pageType": "MUSIC_PAGE_TYPE_PLAYLIST"
                                                                }
                                                            }
                                                        }
                                                    },
                                                    "thumbnail": {
                                                        "musicThumbnailRenderer": {
                                                            "thumbnail": {
                                                                "thumbnails": [
                                                                    { "url": "https://lh3.googleusercontent.com/pl=w120-h120-l90-rj", "width": 120, "height": 120 }
                                                                ]
                                                            }
                                                        }
                                                    },
                                                    "flexColumns": [
                                                        { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Late Night Lo-Fi" }] } } },
                                                        { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [
                                                            { "text": "Playlist" },
                                                            { "text": " • " },
                                                            { "text": "Veluna Curator" },
                                                            { "text": " • " },
                                                            { "text": "42 songs" }
                                                        ] } } }
                                                    ]
                                                }
                                            }]
                                        }
                                    }]
                                }
                            }
                        }
                    }]
                }
            }
        });
        let res = parse_search_response("lofi", &fixture);
        assert_eq!(res.playlists.len(), 1);
        assert_eq!(res.playlists[0].browse_id, "VLPLchill123");
        assert_eq!(res.playlists[0].playlist_id.as_deref(), Some("PLchill123"));
        assert_eq!(res.playlists[0].title, "Late Night Lo-Fi");
        assert_eq!(res.playlists[0].author.as_deref(), Some("Veluna Curator"));
        assert_eq!(res.playlists[0].track_count_text.as_deref(), Some("42 songs"));
        assert_eq!(
            res.playlists[0].thumbnails[0],
            "https://lh3.googleusercontent.com/pl=w544-h544-l90-rj"
        );
        assert_eq!(
            res.playlists[0].thumbnail,
            "https://lh3.googleusercontent.com/pl=w544-h544-l90-rj"
        );
        assert_eq!(
            res.playlists[0].artwork_url,
            "https://lh3.googleusercontent.com/pl=w544-h544-l90-rj"
        );
        let pl_json = serde_json::to_value(&res.playlists[0]).expect("serialize playlist");
        assert_eq!(
            pl_json.get("artworkUrl").and_then(|v| v.as_str()),
            Some("https://lh3.googleusercontent.com/pl=w544-h544-l90-rj")
        );
    }
}
