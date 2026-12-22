"use strict";

const VelunaState = (() => {
  const KEYS = {
    prefs: "veluna.desktop.prefs.v2",
    favorites: "veluna.desktop.favorites.v2",
    history: "veluna.desktop.history.v2",
    eq: "veluna.desktop.eq.v2",
    savedPlaylists: "veluna.desktop.playlists.v2",
    savedAlbums: "veluna.desktop.albums.v2",
    savedArtists: "veluna.desktop.artists.v2",
  };

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  const EQ_PRESETS = {
    Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    "Bass boost": [6, 5, 4, 2, 0.5, 0, 0, 0, 0, 0],
    "Treble boost": [0, 0, 0, 0, 0, 0.5, 2, 4, 5, 6],
    Vocal: [-2, -2, -1, 0, 2, 3, 3, 2, 0, -1],
    Rock: [4, 3, 2, 0, -1, -1, 1, 2, 3, 4],
    Pop: [-1, 1, 2, 3, 2, 0, -1, -1, 1, 1],
    Electronic: [5, 4, 1, 0, -2, 0, 1, 2, 4, 5],
    Acoustic: [3, 3, 2, 1, 1, 1, 2, 3, 2, 2],
    Classical: [3, 2, 1, 0, 0, 0, -1, 1, 2, 3],
    "Late night": [5, 4, 2, 0, 0, 0, 0, 1, 3, 4],
  };

  const state = {
    route: { name: "home", params: {} },
    navStack: [{ name: "home", params: {} }],
    navIndex: 0,

    prefs: {
      glass: "frost",
      accent: "#38bdf8",
      coverBg: true,
      reducedMotion: false,
      discordRpc: false,
      lyricOffsetMs: 0,
      ...readJson(KEYS.prefs, {}),
    },

    eq: {
      enabled: false,
      preset: "Flat",
      gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      preampDb: 0,
      noClip: true,
      normalize: true,
      limiter: true,
      ...readJson(KEYS.eq, {}),
    },

    playback: {
      track: null,
      playing: false,
      buffering: false,
      positionMs: 0,
      durationMs: 0,
      volume: 0.85,
      muted: false,
      shuffle: false,
      repeat: "off",
      autoplay: true,
      liked: false,
      queue: [],
      currentIndex: -1,
      codecLabel: "",
      error: null,
    },

    lyrics: null,
    account: { signed_in: false, account_name: null, account_handle: null, avatar_url: null },
    favorites: readJson(KEYS.favorites, []),
    history: readJson(KEYS.history, []),
    savedPlaylists: readJson(KEYS.savedPlaylists, []),
    savedAlbums: readJson(KEYS.savedAlbums, []),
    savedArtists: readJson(KEYS.savedArtists, []),
    offline: [],
    localTracks: [],

    homeCache: null,
    exploreCache: null,
    searchQuery: "",
    searchFilter: "all",
    searchResult: null,
    availableUpdate: null,
  };

  function savePrefs() {
    writeJson(KEYS.prefs, state.prefs);
  }

  function saveEq() {
    writeJson(KEYS.eq, state.eq);
  }

  function isFavorite(trackId) {
    return state.favorites.some((t) => t.id === trackId);
  }

  function toggleFavorite(track) {
    if (!track?.id) return false;
    const idx = state.favorites.findIndex((t) => t.id === track.id);
    let liked = false;
    if (idx >= 0) {
      state.favorites.splice(idx, 1);
      liked = false;
    } else {
      state.favorites.unshift({ ...track, likedAt: Date.now() });
      liked = true;
    }
    writeJson(KEYS.favorites, state.favorites.slice(0, 500));
    return liked;
  }

  function recordHistory(track) {
    if (!track?.id) return;
    state.history = state.history.filter((t) => t.id !== track.id);
    state.history.unshift({ ...track, playedAt: Date.now() });
    if (state.history.length > 100) state.history.length = 100;
    writeJson(KEYS.history, state.history);
  }

  function rememberAlbum(item) {
    if (!item?.browse_id) return;
    state.savedAlbums = state.savedAlbums.filter((a) => a.browse_id !== item.browse_id);
    state.savedAlbums.unshift(item);
    if (state.savedAlbums.length > 60) state.savedAlbums.length = 60;
    writeJson(KEYS.savedAlbums, state.savedAlbums);
  }

  function rememberPlaylist(item) {
    if (!item?.browse_id) return;
    state.savedPlaylists = state.savedPlaylists.filter((p) => p.browse_id !== item.browse_id);
    state.savedPlaylists.unshift(item);
    if (state.savedPlaylists.length > 60) state.savedPlaylists.length = 60;
    writeJson(KEYS.savedPlaylists, state.savedPlaylists);
  }

  function rememberArtist(item) {
    if (!item?.browse_id) return;
    state.savedArtists = state.savedArtists.filter((a) => a.browse_id !== item.browse_id);
    state.savedArtists.unshift(item);
    if (state.savedArtists.length > 60) state.savedArtists.length = 60;
    writeJson(KEYS.savedArtists, state.savedArtists);
  }

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function normalizeTrack(raw) {
    const vid = raw.video_id || raw.videoId || (raw.id?.startsWith("ytmusic://") ? raw.id.slice(10) : null);
    const id = raw.id || (vid ? `ytmusic://${vid}` : "");
    const artwork = raw.artwork || raw.artworkUrl || raw.thumbnail || (raw.thumbnails?.[0]) || (vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : null);
    const durationMs =
      raw.durationMs ||
      raw.duration_ms ||
      (raw.duration_sec ? raw.duration_sec * 1000 : 0);
    return {
      id,
      videoId: vid || null,
      title: raw.title || "Không rõ tên bài hát",
      artist: raw.artist || raw.artist_text || (Array.isArray(raw.artists) ? raw.artists.map((a) => a.name).join(", ") : ""),
      album: typeof raw.album === "string" ? raw.album : raw.album?.name || "",
      artwork,
      durationMs,
      source: raw.source || (vid ? "ytmusic" : "local"),
      isExplicit: Boolean(raw.isExplicit || raw.is_explicit),
      codec: raw.codec || null,
      bitrateKbps: raw.bitrateKbps || raw.bitrate_kbps || null,
      loudnessDb: raw.loudnessDb ?? raw.loudness_db ?? null,
    };
  }

  return {
    state,
    EQ_PRESETS,
    savePrefs,
    saveEq,
    isFavorite,
    toggleFavorite,
    recordHistory,
    rememberAlbum,
    rememberPlaylist,
    rememberArtist,
    formatTime,
    normalizeTrack,
  };
})();

window.VelunaState = VelunaState;
