pub mod cipher;
pub mod client;
pub mod lyrics;
pub mod models;
pub mod parser;
pub mod stream;

use cipher::CipherEngine;
use client::{InnerTubeClient, InnerTubeClientKind};
use models::{
    AlbumDetail, ArtistDetail, ExploreResponse, HomeResponse, LyricsResult, PlaylistDetail,
    SearchFilter, SearchResponse, StreamInfo, UpNextResponse, YtmAccountStatus, YtmAlbumSummary,
    YtmArtistSummary, YtmError, YtmLibrarySnapshot, YtmPlaylistSummary, YtmTrack,
};
use parser::{
    fetch_lyrics, parse_account_status, parse_album_detail, parse_artist_detail,
    parse_explore_response, parse_home_response, parse_library_albums, parse_library_artists,
    parse_library_playlists, parse_library_tracks, parse_playlist_continuation,
    parse_playlist_detail, parse_search_response, parse_search_suggestions,
    parse_up_next_response, swap_album_videos_for_songs,
};
use serde_json::json;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use stream::StreamResolver;
use tokio::runtime::Runtime;

pub struct YtMusicService {
    client: InnerTubeClient,
    cipher: CipherEngine,
    stream: StreamResolver,
}

impl Default for YtMusicService {
    fn default() -> Self {
        Self::new()
    }
}

impl YtMusicService {
    pub fn new() -> Self {
        Self {
            client: InnerTubeClient::new(),
            cipher: CipherEngine::new(),
            stream: StreamResolver::new(),
        }
    }

    pub fn client(&self) -> &InnerTubeClient {
        &self.client
    }

    pub fn set_cache_dir(&self, dir: PathBuf) {
        lyrics::set_lyrics_cache_dir(dir);
    }

    pub fn set_cookies(&self, raw_cookies: &str) -> bool {
        self.client.set_cookies(raw_cookies)
    }

    pub fn clear_cookies(&self) {
        self.client.clear_cookies();
    }

    pub fn has_auth_cookies(&self) -> bool {
        self.client.has_auth_cookies()
    }

    pub fn cookie_header(&self) -> Option<String> {
        self.client.cookie_header()
    }

    pub async fn get_account_status(&self) -> YtmAccountStatus {
        if !self.client.has_auth_cookies() {
            return YtmAccountStatus::default();
        }
        match self
            .client
            .post_innertube_signed_in("account/account_menu", json!({}))
            .await
        {
            Ok(raw) => parse_account_status(&raw, true),
            Err(_) => YtmAccountStatus {
                signed_in: true,
                account_name: Some("Tài khoản YouTube Music".into()),
                ..Default::default()
            },
        }
    }

    pub async fn set_song_like(&self, video_id: &str, like: bool) -> Result<(), YtmError> {
        if !valid_video_id(video_id) {
            return Err(YtmError::Protocol("Invalid video ID".into()));
        }
        let endpoint = if like { "like/like" } else { "like/removelike" };
        let _ = self
            .client
            .post_innertube_signed_in(endpoint, json!({ "target": { "videoId": video_id } }))
            .await?;
        Ok(())
    }

    pub async fn get_library_playlists(&self) -> Result<Vec<YtmPlaylistSummary>, YtmError> {
        let raw = self
            .client
            .post_innertube_signed_in("browse", json!({ "browseId": "FEmusic_liked_playlists" }))
            .await?;
        Ok(parse_library_playlists(&raw))
    }

    pub async fn get_library_albums(&self) -> Result<Vec<YtmAlbumSummary>, YtmError> {
        let raw = self
            .client
            .post_innertube_signed_in("browse", json!({ "browseId": "FEmusic_liked_albums" }))
            .await?;
        Ok(parse_library_albums(&raw))
    }

    pub async fn get_library_artists(&self) -> Result<Vec<YtmArtistSummary>, YtmError> {
        let raw = self
            .client
            .post_innertube_signed_in(
                "browse",
                json!({ "browseId": "FEmusic_library_corpus_artists" }),
            )
            .await?;
        let mut artists = parse_library_artists(&raw);
        if artists.is_empty() {
            if let Ok(alt) = self
                .client
                .post_innertube_signed_in(
                    "browse",
                    json!({ "browseId": "FEmusic_library_corpus_track_artists" }),
                )
                .await
            {
                artists = parse_library_artists(&alt);
            }
        }
        Ok(artists)
    }

    pub async fn get_library_history(&self) -> Result<Vec<YtmTrack>, YtmError> {
        let raw = self
            .client
            .post_innertube_signed_in("browse", json!({ "browseId": "FEmusic_history" }))
            .await?;
        Ok(parse_library_tracks(&raw))
    }

    pub async fn get_library_snapshot(&self) -> Result<YtmLibrarySnapshot, YtmError> {
        if !self.has_auth_cookies() {
            return Ok(YtmLibrarySnapshot::default());
        }
        let (liked, playlists, albums, artists, history) = tokio::join!(
            self.get_playlist("FEmusic_liked_videos", None),
            self.get_library_playlists(),
            self.get_library_albums(),
            self.get_library_artists(),
            self.get_library_history(),
        );
        Ok(YtmLibrarySnapshot {
            liked_songs: liked.map(|p| p.tracks).unwrap_or_default(),
            playlists: playlists.unwrap_or_default(),
            albums: albums.unwrap_or_default(),
            artists: artists.unwrap_or_default(),
            history: history.unwrap_or_default(),
        })
    }

    pub async fn create_playlist(
        &self,
        title: &str,
        description: &str,
        privacy: &str,
        video_ids: &[String],
    ) -> Result<String, YtmError> {
        let priv_status = match privacy.to_ascii_uppercase().as_str() {
            "PUBLIC" => "PUBLIC",
            "UNLISTED" => "UNLISTED",
            _ => "PRIVATE",
        };
        let mut payload = json!({
            "title": title.trim(),
            "description": description.trim(),
            "privacyStatus": priv_status,
        });
        let valid: Vec<&String> = video_ids.iter().filter(|v| valid_video_id(v)).collect();
        if !valid.is_empty() {
            payload["videoIds"] = json!(valid);
        }
        let raw = self
            .client
            .post_innertube_signed_in("playlist/create", payload)
            .await?;
        raw.get("playlistId")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .ok_or_else(|| YtmError::Protocol("Missing playlistId in response".into()))
    }

    pub async fn add_to_playlist(
        &self,
        playlist_id: &str,
        video_ids: &[String],
    ) -> Result<(), YtmError> {
        let pid = playlist_id.trim().strip_prefix("VL").unwrap_or(playlist_id.trim());
        let actions: Vec<serde_json::Value> = video_ids
            .iter()
            .filter(|v| valid_video_id(v))
            .map(|v| {
                json!({
                    "action": "ACTION_ADD_VIDEO",
                    "addedVideoId": v,
                    "dedupeOption": "DEDUPE_OPTION_SKIP",
                })
            })
            .collect();
        if actions.is_empty() {
            return Err(YtmError::Protocol("No valid video IDs to add".into()));
        }
        let _ = self
            .client
            .post_innertube_signed_in(
                "browse/edit_playlist",
                json!({
                    "playlistId": pid,
                    "actions": actions,
                }),
            )
            .await?;
        Ok(())
    }

    pub async fn subscribe_channel(
        &self,
        channel_id: &str,
        subscribe: bool,
    ) -> Result<(), YtmError> {
        let cid = channel_id.trim();
        if cid.is_empty() {
            return Err(YtmError::Protocol("Empty channel ID".into()));
        }
        let endpoint = if subscribe {
            "subscription/subscribe"
        } else {
            "subscription/unsubscribe"
        };
        let _ = self
            .client
            .post_innertube_signed_in(endpoint, json!({ "channelIds": [cid] }))
            .await?;
        Ok(())
    }

    pub async fn direct_stream(
        &self,
        video_id: &str,
        refresh: bool,
    ) -> Result<StreamInfo, YtmError> {
        if !valid_video_id(video_id) {
            return Err(YtmError::Protocol("Invalid video ID".into()));
        }
        if refresh {
            self.stream.invalidate(video_id);
        }
        self.stream
            .resolve_stream(&self.client, &self.cipher, video_id, refresh)
            .await
    }

    pub async fn visitor_id(&self) -> String {
        self.client.ensure_visitor_id().await
    }

    pub async fn search(
        &self,
        query: &str,
        filter: SearchFilter,
    ) -> Result<SearchResponse, YtmError> {
        self.search_page(query, filter, None).await
    }

    pub async fn search_page(
        &self,
        query: &str,
        filter: SearchFilter,
        continuation: Option<&str>,
    ) -> Result<SearchResponse, YtmError> {
        if let Some(tok) = continuation.map(str::trim).filter(|s| !s.is_empty()) {
            let raw = self
                .client
                .post_innertube(
                    InnerTubeClientKind::WebRemix,
                    "search",
                    json!({ "continuation": tok }),
                )
                .await?;
            let (more_tracks, next_tok) = parse_playlist_continuation(&raw);
            return Ok(SearchResponse {
                query: query.to_string(),
                top_result: None,
                tracks: more_tracks,
                videos: Vec::new(),
                albums: Vec::new(),
                playlists: Vec::new(),
                artists: Vec::new(),
                continuation: next_tok,
            });
        }

        let mut payload = json!({ "query": query });
        if let Some(params) = filter.params() {
            if let Some(obj) = payload.as_object_mut() {
                obj.insert("params".to_string(), json!(params));
            }
        }
        let raw = self
            .client
            .post_innertube(InnerTubeClientKind::WebRemix, "search", payload)
            .await?;
        Ok(parse_search_response(query, &raw))
    }

    pub async fn search_suggestions(&self, query: &str) -> Result<Vec<String>, YtmError> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }
        let raw = self
            .client
            .post_innertube(
                InnerTubeClientKind::WebRemix,
                "music/get_search_suggestions",
                json!({ "input": trimmed }),
            )
            .await?;
        Ok(parse_search_suggestions(&raw))
    }

    pub async fn resolve_stream(
        &self,
        video_id: &str,
        force_refresh: bool,
    ) -> Result<StreamInfo, YtmError> {
        self.stream
            .resolve_stream(&self.client, &self.cipher, video_id, force_refresh)
            .await
    }

    pub async fn refresh_stream(&self, video_id: &str) -> Result<StreamInfo, YtmError> {
        self.stream.invalidate(video_id);
        self.stream
            .resolve_stream(&self.client, &self.cipher, video_id, true)
            .await
    }

    pub async fn get_album(&self, browse_id: &str) -> Result<AlbumDetail, YtmError> {
        let raw = self
            .client
            .post_innertube(
                InnerTubeClientKind::WebRemix,
                "browse",
                json!({ "browseId": browse_id }),
            )
            .await?;
        let mut album = parse_album_detail(browse_id, &raw)?;
        if let Some(ref olak) = album
            .playlist_id
            .clone()
            .filter(|id| id.starts_with("OLAK"))
        {
            if let Ok(vr_next) = self
                .client
                .post_innertube(
                    InnerTubeClientKind::AndroidVr,
                    "next",
                    json!({ "playlistId": olak }),
                )
                .await
            {
                swap_album_videos_for_songs(&mut album, &vr_next);
            }
        }
        Ok(album)
    }

    pub async fn get_playlist(
        &self,
        playlist_or_browse_id: &str,
        continuation: Option<&str>,
    ) -> Result<PlaylistDetail, YtmError> {
        let trimmed = playlist_or_browse_id.trim();
        if let Some(tok) = continuation.map(str::trim).filter(|s| !s.is_empty()) {
            let raw = self
                .client
                .post_innertube(
                    InnerTubeClientKind::WebRemix,
                    "browse",
                    json!({ "continuation": tok }),
                )
                .await?;
            let (tracks, next) = parse_playlist_continuation(&raw);
            return Ok(PlaylistDetail {
                browse_id: trimmed.to_string(),
                playlist_id: trimmed.strip_prefix("VL").unwrap_or(trimmed).to_string(),
                mix_playlist_id: None,
                title: String::new(),
                subtitle: String::new(),
                author: None,
                description: None,
                track_count: tracks.len(),
                duration_text: None,
                thumbnails: Vec::new(),
                thumbnail: String::new(),
                owned: false,
                tracks,
                continuation: next,
            });
        }

        let browse_id = if trimmed == "FEmusic_liked_videos"
            || trimmed.starts_with("VL")
            || trimmed.starts_with("MPREb_")
        {
            trimmed.to_string()
        } else {
            format!("VL{trimmed}")
        };

        let raw = self
            .client
            .post_innertube(
                InnerTubeClientKind::WebRemix,
                "browse",
                json!({ "browseId": browse_id }),
            )
            .await?;
        let mut pl = parse_playlist_detail(&browse_id, &raw)?;

        if pl.tracks.len() < 100 {
            if let Some(tok) = pl.continuation.take() {
                if let Ok(more_raw) = self
                    .client
                    .post_innertube(
                        InnerTubeClientKind::WebRemix,
                        "browse",
                        json!({ "continuation": tok }),
                    )
                    .await
                {
                    let (more, next) = parse_playlist_continuation(&more_raw);
                    if !more.is_empty() {
                        pl.tracks.extend(more);
                        pl.track_count = pl.track_count.max(pl.tracks.len());
                    }
                    pl.continuation = next;
                }
            }
        }
        Ok(pl)
    }

    pub async fn get_artist(&self, browse_id: &str) -> Result<ArtistDetail, YtmError> {
        let raw = self
            .client
            .post_innertube(
                InnerTubeClientKind::WebRemix,
                "browse",
                json!({ "browseId": browse_id }),
            )
            .await?;
        parse_artist_detail(browse_id, &raw)
    }

    pub async fn get_explore(&self) -> Result<ExploreResponse, YtmError> {
        let (explore_res, moods_res, charts_res) = tokio::join!(
            self.client.post_innertube(
                InnerTubeClientKind::WebRemix,
                "browse",
                json!({ "browseId": "FEmusic_explore" })
            ),
            self.client.post_innertube(
                InnerTubeClientKind::WebRemix,
                "browse",
                json!({ "browseId": "FEmusic_moods_and_genres" })
            ),
            self.client.post_innertube(
                InnerTubeClientKind::WebRemix,
                "browse",
                json!({
                    "browseId": "FEmusic_charts",
                    "params": "sgYPRkVtdXNpY19leHBsb3Jl",
                    "formData": { "selectedValues": ["VN"] }
                })
            )
        );
        if explore_res.is_err() && moods_res.is_err() && charts_res.is_err() {
            return Err(explore_res.unwrap_err());
        }
        Ok(parse_explore_response(
            explore_res.ok().as_ref(),
            moods_res.ok().as_ref(),
            charts_res.ok().as_ref(),
        ))
    }

    pub async fn get_mood_category(
        &self,
        browse_id: &str,
        params: Option<&str>,
    ) -> Result<HomeResponse, YtmError> {
        let bid = if browse_id.trim().is_empty() {
            "FEmusic_moods_and_genres_category"
        } else {
            browse_id.trim()
        };
        let mut body = json!({ "browseId": bid });
        if let Some(p) = params.map(str::trim).filter(|s| !s.is_empty()) {
            body["params"] = json!(p);
        }
        let raw = self
            .client
            .post_innertube(InnerTubeClientKind::WebRemix, "browse", body)
            .await?;
        Ok(parse_home_response(&raw))
    }

    pub async fn get_up_next(
        &self,
        video_id: Option<&str>,
        playlist_id: Option<&str>,
        radio: bool,
        continuation: Option<&str>,
    ) -> Result<UpNextResponse, YtmError> {
        let body = if let Some(tok) = continuation.map(str::trim).filter(|s| !s.is_empty()) {
            json!({
                "continuation": tok,
                "enablePersistentPlaylistPanel": true,
                "isAudioOnly": true
            })
        } else if let Some(pid) = playlist_id.map(str::trim).filter(|s| !s.is_empty()) {
            let mut b = json!({
                "playlistId": pid.strip_prefix("VL").unwrap_or(pid),
                "enablePersistentPlaylistPanel": true,
                "isAudioOnly": true
            });
            if let Some(vid) = video_id.map(str::trim).filter(|s| valid_video_id(s)) {
                b["videoId"] = json!(vid);
            }
            if radio {
                b["params"] = json!("wAEB");
            }
            b
        } else if let Some(vid) = video_id.map(str::trim).filter(|s| valid_video_id(s)) {
            if radio {
                json!({
                    "videoId": vid,
                    "playlistId": format!("RDAMVM{vid}"),
                    "params": "wAEB8gECeAE%3D",
                    "enablePersistentPlaylistPanel": true,
                    "isAudioOnly": true,
                    "tunerSettingValue": "AUTOMIX_SETTING_NORMAL"
                })
            } else {
                json!({
                    "videoId": vid,
                    "enablePersistentPlaylistPanel": true,
                    "isAudioOnly": true
                })
            }
        } else {
            return Err(YtmError::Protocol(
                "Missing videoId or playlistId for Up Next".into(),
            ));
        };

        let raw = self
            .client
            .post_innertube(InnerTubeClientKind::WebRemix, "next", body)
            .await?;
        Ok(parse_up_next_response(&raw))
    }

    pub async fn get_home(&self, params: Option<&str>) -> Result<HomeResponse, YtmError> {
        self.get_home_page(params, None).await
    }

    pub async fn get_home_page(
        &self,
        params: Option<&str>,
        continuation: Option<&str>,
    ) -> Result<HomeResponse, YtmError> {
        let raw = self.client.browse_home(params, continuation).await?;
        let mut page = parse_home_response(&raw);
        if continuation.is_none() && page.shelves.len() < 3 {
            if let Some(next_token) = page.continuation.clone() {
                if let Ok(more_raw) = self.client.browse_home(None, Some(&next_token)).await {
                    let more = parse_home_response(&more_raw);
                    for shelf in more.shelves {
                        if !page.shelves.iter().any(|s| s.title == shelf.title) {
                            page.shelves.push(shelf);
                        }
                    }
                    page.continuation = more.continuation;
                }
            }
        }
        Ok(page)
    }

    pub async fn get_lyrics(
        &self,
        video_id: &str,
        title: Option<&str>,
        artist: Option<&str>,
        duration_sec: Option<u64>,
    ) -> Result<LyricsResult, YtmError> {
        fetch_lyrics(&self.client, video_id, title, artist, duration_sec).await
    }
}

pub use parser::{best_thumbnail, default_video_thumbnails, upgrade_thumbnail_url};

pub fn valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
}

pub fn normalize_video_id(raw: &str) -> Option<&str> {
    let trimmed = raw.trim();
    let candidate = trimmed.strip_prefix("ytmusic://").unwrap_or(trimmed);
    valid_video_id(candidate).then_some(candidate)
}

fn shared_runtime() -> &'static Runtime {
    static RT: OnceLock<Runtime> = OnceLock::new();
    RT.get_or_init(|| {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .expect("ytmusic runtime")
    })
}

pub fn shared_service() -> &'static Arc<YtMusicService> {
    static SVC: OnceLock<Arc<YtMusicService>> = OnceLock::new();
    SVC.get_or_init(|| Arc::new(YtMusicService::new()))
}

fn json_result<T: serde::Serialize>(
    task: impl std::future::Future<Output = Result<T, YtmError>>,
) -> Result<String, String> {
    let result = shared_runtime().block_on(task).map_err(|e| e.to_string())?;
    serde_json::to_string(&result).map_err(|e| e.to_string())
}

pub fn search_json(query: &str, filter: Option<&str>) -> Result<String, String> {
    let filter_enum = SearchFilter::from_opt(filter);
    json_result(shared_service().search(query, filter_enum))
}

pub fn resolve_stream_json(video_id: &str, force_refresh: bool) -> Result<String, String> {
    json_result(shared_service().resolve_stream(video_id, force_refresh))
}

pub fn refresh_stream_json(video_id: &str) -> Result<String, String> {
    json_result(shared_service().refresh_stream(video_id))
}

pub fn album_json(browse_id: &str) -> Result<String, String> {
    json_result(shared_service().get_album(browse_id))
}

pub fn artist_json(browse_id: &str) -> Result<String, String> {
    json_result(shared_service().get_artist(browse_id))
}

pub fn home_json(params: Option<&str>, continuation: Option<&str>) -> Result<String, String> {
    json_result(shared_service().get_home_page(params, continuation))
}

pub fn lyrics_json(
    video_id: &str,
    title: Option<&str>,
    artist: Option<&str>,
    duration_sec: Option<u64>,
) -> Result<String, String> {
    json_result(shared_service().get_lyrics(video_id, title, artist, duration_sec))
}

#[cfg(test)]
mod tests {
    use super::*;
    use models::RecordingKind;

    #[test]
    #[ignore = "requires residential IP"]
    fn ytmusic_live_search_and_stream_200_ok() {
        let rt = shared_runtime();
        let svc = YtMusicService::new();
        rt.block_on(async {
            let visitor = svc.visitor_id().await;
            assert!(visitor.starts_with("Cg"), "invalid visitor identifier");

            let search = svc
                .search("Rick Astley Never Gonna Give You Up", SearchFilter::Songs)
                .await
                .expect("live search failed");
            assert!(
                !search.tracks.is_empty(),
                "expected at least one track from live search"
            );
            let first = &search.tracks[0];

            let live_search = svc
                .search("Hotel California Live Eagles", SearchFilter::All)
                .await
                .expect("live version search failed");
            let has_live = live_search
                .tracks
                .iter()
                .chain(live_search.videos.iter())
                .any(|t| t.recording_kind == RecordingKind::Live);
            assert!(has_live, "expected at least one Live classification");

            let remix_search = svc
                .search("See Tinh Remix", SearchFilter::All)
                .await
                .expect("remix search failed");
            let has_remix = remix_search
                .tracks
                .iter()
                .chain(remix_search.videos.iter())
                .any(|t| t.recording_kind == RecordingKind::Remix);
            assert!(has_remix, "expected at least one Remix classification");

            let stream = svc
                .resolve_stream(&first.video_id, true)
                .await
                .expect("resolve stream failed");
            assert!(stream.bitrate > 0);
            assert!(stream.sample_rate > 0);
            assert!(stream.expires_at > stream::now_epoch_sec());
            assert!(
                stream.codec.contains("opus")
                    || stream.codec.contains("mp4a")
                    || stream.codec.contains("aac")
            );

            let head_resp = svc
                .client
                .http()
                .get(format!("{}&range=0-0", stream.url))
                .header("User-Agent", InnerTubeClientKind::VisionOs.user_agent())
                .send()
                .await
                .map_err(reqwest::Error::without_url)
                .expect("stream range probe failed");
            assert!(matches!(head_resp.status().as_u16(), 200 | 206));

            let refreshed = svc
                .refresh_stream(&first.video_id)
                .await
                .expect("refresh stream failed");
            assert!(!refreshed.url.is_empty());
        });
    }

    #[test]
    fn ytmusic_live_album_artist_and_lyrics() {
        let rt = shared_runtime();
        let svc = YtMusicService::new();
        rt.block_on(async {
            let album = svc
                .get_album("MPREb_dcYZhAh5urI")
                .await
                .expect("album browse failed");
            assert!(!album.title.is_empty());
            assert!(!album.tracks.is_empty());

            let artist = svc
                .get_artist("UCwZEU0wAwIyZb4x5G_KJp2w")
                .await
                .expect("artist browse failed");
            assert!(!artist.name.is_empty());
            assert!(!artist.top_songs.is_empty());

            let lyrics = svc
                .get_lyrics(
                    "fJ9rUzIMcZQ",
                    Some("Bohemian Rhapsody"),
                    Some("Queen"),
                    Some(354),
                )
                .await
                .expect("lyrics fetch failed");
            assert!(lyrics.has_time_sync);
            assert!(!lyrics.lines.is_empty());
        });
    }
}
