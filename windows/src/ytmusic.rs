use veluna_core::ytmusic::{
    models::{
        AlbumDetail, ArtistDetail, ExploreResponse, HomeResponse, LyricsResult, PlaylistDetail,
        SearchFilter, SearchResponse, StreamInfo, UpNextResponse, YtmAccountStatus, YtmError,
    },
    shared_service,
};

fn message(e: YtmError) -> String {
    e.to_string()
}

#[tauri::command]
pub async fn ytmusic_home(
    params: Option<String>,
    continuation: Option<String>,
) -> Result<HomeResponse, String> {
    shared_service()
        .get_home_page(params.as_deref(), continuation.as_deref())
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytm_explore() -> Result<ExploreResponse, String> {
    shared_service().get_explore().await.map_err(message)
}

#[tauri::command]
pub async fn ytm_mood_category(
    browse_id: String,
    params: Option<String>,
) -> Result<HomeResponse, String> {
    shared_service()
        .get_mood_category(&browse_id, params.as_deref())
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytm_search(
    query: String,
    filter: Option<String>,
    continuation: Option<String>,
) -> Result<SearchResponse, String> {
    shared_service()
        .search_page(
            &query,
            SearchFilter::from_opt(filter.as_deref()),
            continuation.as_deref(),
        )
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytmusic_search(
    query: String,
    filter: Option<String>,
) -> Result<SearchResponse, String> {
    ytm_search(query, filter, None).await
}

#[tauri::command]
pub async fn ytm_search_suggestions(query: String) -> Result<Vec<String>, String> {
    shared_service()
        .search_suggestions(&query)
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytm_album(browse_id: String) -> Result<AlbumDetail, String> {
    shared_service().get_album(&browse_id).await.map_err(message)
}

#[tauri::command]
pub async fn ytm_playlist(
    browse_id: String,
    continuation: Option<String>,
) -> Result<PlaylistDetail, String> {
    shared_service()
        .get_playlist(&browse_id, continuation.as_deref())
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytm_artist(browse_id: String) -> Result<ArtistDetail, String> {
    shared_service()
        .get_artist(&browse_id)
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytm_up_next(
    video_id: Option<String>,
    playlist_id: Option<String>,
    radio: Option<bool>,
    continuation: Option<String>,
) -> Result<UpNextResponse, String> {
    shared_service()
        .get_up_next(
            video_id.as_deref(),
            playlist_id.as_deref(),
            radio.unwrap_or(true),
            continuation.as_deref(),
        )
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytm_lyrics(
    video_id: String,
    title: Option<String>,
    artist: Option<String>,
    duration_sec: Option<u64>,
) -> Result<LyricsResult, String> {
    shared_service()
        .get_lyrics(&video_id, title.as_deref(), artist.as_deref(), duration_sec)
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn ytm_stream(video_id: String, force_refresh: bool) -> Result<StreamInfo, String> {
    let mut stream = shared_service()
        .direct_stream(&video_id, force_refresh)
        .await
        .map_err(message)?;
    stream.url = super::stream_server::media_url(&video_id).await?;
    Ok(stream)
}

#[tauri::command]
pub async fn ytm_refresh_stream(video_id: String) -> Result<StreamInfo, String> {
    ytm_stream(video_id, true).await
}

#[tauri::command]
pub async fn ytm_set_cookies(cookies: String) -> Result<YtmAccountStatus, String> {
    let svc = shared_service();
    let ok = svc.set_cookies(&cookies);
    if ok {
        let _ = super::vault::write_local("ytm-cookie", &cookies);
    } else {
        let _ = super::vault::write_local("ytm-cookie", "");
    }
    Ok(svc.get_account_status().await)
}

#[tauri::command]
pub async fn ytm_clear_cookies() -> Result<YtmAccountStatus, String> {
    shared_service().clear_cookies();
    let _ = super::vault::write_local("ytm-cookie", "");
    Ok(YtmAccountStatus::default())
}

#[tauri::command]
pub async fn ytm_account_status() -> Result<YtmAccountStatus, String> {
    Ok(shared_service().get_account_status().await)
}

#[tauri::command]
pub async fn ytm_set_like(video_id: String, like: bool) -> Result<(), String> {
    shared_service()
        .set_song_like(&video_id, like)
        .await
        .map_err(message)
}
