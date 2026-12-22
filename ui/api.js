"use strict";

const VelunaApi = (() => {
  function invoke(cmd, args = {}) {
    const core = window.__TAURI__?.core;
    if (!core?.invoke) {
      return Promise.reject(new Error("Tauri IPC unavailable"));
    }
    return core.invoke(cmd, args);
  }

  function listen(eventName, handler) {
    const ev = window.__TAURI__?.event;
    if (!ev?.listen) return Promise.resolve(() => {});
    return ev.listen(eventName, (event) => handler(event.payload));
  }

  function convertFileSrc(path) {
    return window.__TAURI__?.core?.convertFileSrc?.(path) || path;
  }

  return {
    invoke,
    listen,
    convertFileSrc,

    // Playback engine
    playTrack: (track, queue = null, startIndex = null) =>
      invoke("audio_play_track", { track, queue, startIndex }),
    togglePlay: () => invoke("audio_toggle_play"),
    pause: () => invoke("audio_pause"),
    resume: () => invoke("audio_resume"),
    seek: (positionMs) => invoke("audio_seek", { positionMs: Math.max(0, Math.round(positionMs)) }),
    next: () => invoke("audio_next"),
    prev: () => invoke("audio_prev"),
    setVolume: (volume, muted = null) => invoke("audio_set_volume", { volume, muted }),
    setRepeat: (mode) => invoke("audio_set_repeat", { mode }),
    setShuffle: (enabled) => invoke("audio_set_shuffle", { enabled }),
    setAutoplay: (enabled) => invoke("audio_set_autoplay", { enabled }),
    setLiked: (liked) => invoke("audio_set_liked", { liked }),
    setAccent: (accentHex) => invoke("audio_set_accent", { accentHex }),
    setEq: (payload) => invoke("audio_set_eq", { payload }),
    enqueue: (track, playNext = false) => invoke("audio_enqueue", { track, playNext }),
    removeQueueItem: (index) => invoke("audio_remove_queue_item", { index }),
    moveQueueItem: (from, to) => invoke("audio_move_queue_item", { from, to }),
    playQueueIndex: (index) => invoke("audio_play_queue_index", { index }),
    getPlaybackState: () => invoke("audio_get_state"),

    // YouTube Music InnerTube
    getHome: (params = null, continuation = null) => invoke("ytmusic_home", { params, continuation }),
    getExplore: () => invoke("ytm_explore"),
    getMoodCategory: (browseId, params = null) => invoke("ytm_mood_category", { browseId, params }),
    search: (query, filter = "all", continuation = null) =>
      invoke("ytm_search", { query, filter, continuation }),
    searchSuggestions: (query) => invoke("ytm_search_suggestions", { query }),
    getAlbum: (browseId) => invoke("ytm_album", { browseId }),
    getPlaylist: (browseId, continuation = null) => invoke("ytm_playlist", { browseId, continuation }),
    getArtist: (browseId) => invoke("ytm_artist", { browseId }),
    getUpNext: (videoId = null, playlistId = null, radio = true, continuation = null) =>
      invoke("ytm_up_next", { videoId, playlistId, radio, continuation }),
    getLyrics: (videoId, title = null, artist = null, durationSec = null) =>
      invoke("ytm_lyrics", { videoId, title, artist, durationSec }),
    setYtmCookies: (cookies) => invoke("ytm_set_cookies", { cookies }),
    clearYtmCookies: () => invoke("ytm_clear_cookies"),
    getYtmAccountStatus: () => invoke("ytm_account_status"),
    setYtmLike: (videoId, like) => invoke("ytm_set_like", { videoId, like }),

    // Local & Offline Library
    getLocalLibrary: () => invoke("library"),
    addLocalMusic: () => invoke("add_music"),
    offlineList: () => invoke("offline_list"),
    offlineDownload: (videoId, meta = {}) =>
      invoke("offline_download", {
        videoId,
        title: meta.title || null,
        artist: meta.artist || null,
        album: meta.album || null,
        thumbnail: meta.artwork || null,
        lyrics: null,
      }),
    offlineDelete: (videoId) => invoke("offline_delete", { videoId }),

    // Integrations & Updates
    setDiscordRpcEnabled: (enabled) => invoke("discord_rpc_set_enabled", { enabled }),
    checkUpdate: () => invoke("check_update"),
    installUpdate: (version) => invoke("install_update", { version }),
  };
})();

window.VelunaApi = VelunaApi;
