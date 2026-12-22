"use strict";

(() => {
  const { state, formatTime, normalizeTrack } = VelunaState;
  let activeAmbientLayer = 0;
  let lastAmbientSrc = "";
  let isDraggingScrub = false;
  let suggestTimer = 0;

  function stage() {
    return document.getElementById("stage-content");
  }

  function setAmbientCover(url) {
    if (!url || url === lastAmbientSrc) return;
    lastAmbientSrc = url;
    const a = document.getElementById("ambient-layer-a");
    const b = document.getElementById("ambient-layer-b");
    if (!a || !b) return;
    const next = activeAmbientLayer === 0 ? b : a;
    const prev = activeAmbientLayer === 0 ? a : b;
    next.style.backgroundImage = `url("${url.replace(/"/g, '\\"')}")`;
    next.classList.add("is-visible");
    prev.classList.remove("is-visible");
    activeAmbientLayer = activeAmbientLayer === 0 ? 1 : 0;
  }

  function updatePlaybackUi(snap) {
    if (!snap) return;
    state.playback = { ...state.playback, ...snap };
    const track = snap.track;
    const playing = Boolean(snap.playing);
    document.body.dataset.playing = String(playing);

    const cover = track?.artwork || "icon.png";
    const dockCover = document.getElementById("dock-cover");
    if (dockCover && dockCover.src !== cover) dockCover.src = cover;
    const theaterCover = document.getElementById("theater-cover");
    if (theaterCover && theaterCover.src !== cover) theaterCover.src = cover;
    if (track?.artwork) setAmbientCover(track.artwork);

    const titleEl = document.getElementById("dock-title");
    if (titleEl) titleEl.textContent = track ? track.title : "Chưa phát bài nào";
    const artistEl = document.getElementById("dock-artist");
    if (artistEl) artistEl.textContent = track ? (track.artist || "VelunaMusic") : "Chọn bài hát từ Trang chủ hoặc Tìm kiếm";

    const codecEl = document.getElementById("dock-codec");
    if (codecEl) {
      codecEl.textContent = snap.buffering ? "Đang tải…" : snap.codecLabel || "";
      codecEl.hidden = !codecEl.textContent;
    }

    const tTitle = document.getElementById("theater-title");
    if (tTitle) tTitle.textContent = track ? track.title : "Chưa phát bài nào";
    const tArtist = document.getElementById("theater-artist");
    if (tArtist) tArtist.textContent = track?.artist || "";
    const tAlbum = document.getElementById("theater-album");
    if (tAlbum) tAlbum.textContent = track?.album || "";
    const tCodec = document.getElementById("theater-codec");
    if (tCodec) tCodec.textContent = snap.codecLabel || "";

    const toggleIcons = (pId, paId) => {
      const p = document.getElementById(pId);
      const pa = document.getElementById(paId);
      if (p) p.hidden = playing;
      if (pa) pa.hidden = !playing;
    };
    toggleIcons("play-icon", "pause-icon");
    toggleIcons("theater-play-icon", "theater-pause-icon");

    const likeBtn = document.getElementById("dock-like");
    if (likeBtn) {
      const liked = track ? VelunaState.isFavorite(track.id) : false;
      likeBtn.setAttribute("aria-pressed", String(liked));
    }

    const shufBtn = document.getElementById("btn-shuffle");
    if (shufBtn) shufBtn.setAttribute("aria-pressed", String(Boolean(snap.shuffle)));

    const repBtn = document.getElementById("btn-repeat");
    if (repBtn) {
      repBtn.dataset.repeat = snap.repeat || "off";
      repBtn.setAttribute("aria-pressed", String(snap.repeat !== "off"));
      repBtn.title =
        snap.repeat === "one" ? "Lặp 1 bài" : snap.repeat === "all" ? "Lặp danh sách" : "Lặp lại: Tắt";
    }

    const volSlider = document.getElementById("volume-slider");
    if (volSlider && document.activeElement !== volSlider) {
      volSlider.value = String(Math.round((snap.muted ? 0 : snap.volume) * 100));
    }
    const muteBtn = document.getElementById("btn-mute");
    if (muteBtn) muteBtn.setAttribute("aria-pressed", String(Boolean(snap.muted)));
    const volWave = document.getElementById("vol-wave");
    if (volWave) volWave.style.opacity = snap.muted || snap.volume === 0 ? "0.2" : "1";

    const autoEl = document.getElementById("autoplay-toggle");
    if (autoEl) autoEl.checked = Boolean(snap.autoplay);
    const sAuto = document.getElementById("setting-autoplay");
    if (sAuto) sAuto.checked = Boolean(snap.autoplay);

    updateProgressBar(snap.positionMs || 0, snap.durationMs || 0);
    renderQueueDrawer();
    highlightActiveTrackRows();
  }

  function updateProgressBar(posMs, durMs) {
    state.playback.positionMs = posMs;
    if (durMs > 0) state.playback.durationMs = durMs;
    const total = state.playback.durationMs || 0;
    const ratio = total > 0 ? Math.min(1, Math.max(0, posMs / total)) : 0;

    if (!isDraggingScrub) {
      const fill = document.getElementById("scrub-fill");
      const thumb = document.getElementById("scrub-thumb");
      const elapsed = document.getElementById("time-elapsed");
      const duration = document.getElementById("time-duration");
      const track = document.getElementById("scrub-track");
      if (fill) fill.style.width = `${(ratio * 100).toFixed(2)}%`;
      if (thumb) thumb.style.left = `${(ratio * 100).toFixed(2)}%`;
      if (elapsed) elapsed.textContent = formatTime(posMs);
      if (duration) duration.textContent = formatTime(total);
      if (track) {
        track.setAttribute("aria-valuemax", String(Math.round(total / 1000)));
        track.setAttribute("aria-valuenow", String(Math.round(posMs / 1000)));
      }
    }
    VelunaLyrics.updateProgress(posMs);
  }

  function highlightActiveTrackRows() {
    const activeId = state.playback.track?.id;
    document.querySelectorAll(".track-row").forEach((row) => {
      row.classList.toggle("is-active", row.dataset.trackId === activeId);
    });
  }

  function renderQueueDrawer() {
    const list = document.getElementById("queue-list");
    const sub = document.getElementById("queue-subtitle");
    if (!list) return;
    const q = state.playback.queue || [];
    const curIdx = state.playback.currentIndex;
    if (sub) sub.textContent = `${q.length} bài hát`;
    list.replaceChildren();
    if (!q.length) {
      const p = document.createElement("p");
      p.className = "muted-text";
      p.style.padding = "12px";
      p.textContent = "Hàng chờ đang trống.";
      list.append(p);
      return;
    }

    q.forEach((track, idx) => {
      const row = document.createElement("div");
      row.className = idx === curIdx ? "queue-row is-active" : "queue-row";
      row.draggable = true;

      const img = document.createElement("img");
      img.src = track.artwork || "icon.png";
      img.alt = "";
      img.referrerPolicy = "no-referrer";

      const meta = document.createElement("div");
      meta.className = "quick-meta";
      const t = document.createElement("div");
      t.className = "quick-title";
      t.textContent = track.title;
      const a = document.createElement("div");
      a.className = "quick-sub";
      a.textContent = track.artist || "VelunaMusic";
      meta.append(t, a);

      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "icon-btn sm";
      rm.textContent = "✕";
      rm.title = "Xóa khỏi hàng chờ";
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        VelunaApi.removeQueueItem(idx).then(updatePlaybackUi).catch(() => {});
      });

      row.append(img, meta, rm);
      row.addEventListener("click", () => {
        VelunaApi.playQueueIndex(idx).then(updatePlaybackUi).catch((e) => VelunaModals.showToast(String(e)));
      });
      row.addEventListener("dragstart", (e) => {
        e.dataTransfer?.setData("text/plain", String(idx));
      });
      row.addEventListener("dragover", (e) => e.preventDefault());
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        const from = Number(e.dataTransfer?.getData("text/plain"));
        if (Number.isInteger(from) && from !== idx) {
          VelunaApi.moveQueueItem(from, idx).then(updatePlaybackUi).catch(() => {});
        }
      });

      list.append(row);
    });
  }

  // ---------------- View Handlers ----------------
  const viewHandlers = {
    async onPlayTrack(track, queue = null, startIndex = null, enableShuffle = false) {
      try {
        if (enableShuffle) await VelunaApi.setShuffle(true);
        const norm = normalizeTrack(track);
        VelunaState.recordHistory(norm);
        const normQ = Array.isArray(queue) ? queue.map(normalizeTrack) : null;
        const snap = await VelunaApi.playTrack(norm, normQ, startIndex);
        updatePlaybackUi(snap);
        VelunaApi.setLiked(VelunaState.isFavorite(norm.id)).catch(() => {});
      } catch (err) {
        VelunaModals.showToast(`Không thể phát: ${err}`);
      }
    },

    onToggleFavorite(track) {
      const liked = VelunaState.toggleFavorite(track);
      if (state.playback.track?.id === track.id) {
        VelunaApi.setLiked(liked).catch(() => {});
        const dockLike = document.getElementById("dock-like");
        if (dockLike) dockLike.setAttribute("aria-pressed", String(liked));
      }
      if (state.account.signed_in && track.videoId) {
        VelunaApi.setYtmLike(track.videoId, liked).catch(() => {});
      }
      VelunaModals.showToast(liked ? "Đã thêm vào Yêu thích" : "Đã bỏ khỏi Yêu thích");
      if (state.route.name === "favorites") renderCurrentRoute();
      return liked;
    },

    onEnqueue(track) {
      VelunaApi.enqueue(normalizeTrack(track), false)
        .then((snap) => {
          updatePlaybackUi(snap);
          VelunaModals.showToast(`Đã thêm “${track.title}” vào hàng chờ`);
        })
        .catch(() => {});
    },

    async onDownload(track) {
      if (!track.videoId) return;
      VelunaModals.showToast(`Đang tải ngoại tuyến “${track.title}”…`);
      try {
        await VelunaApi.offlineDownload(track.videoId, track);
        await refreshOfflineList();
        VelunaModals.showToast(`Đã tải xong “${track.title}”`);
      } catch (err) {
        VelunaModals.showToast(`Lỗi tải xuống: ${err}`);
      }
    },

    onOpenItem(item) {
      if (item.type === "song" || item.type === "video" || item.video_id) {
        viewHandlers.onPlayTrack(item);
      } else if (item.type === "album") {
        VelunaState.rememberAlbum(item);
        navigate("album", { browseId: item.browse_id || item.id });
      } else if (item.type === "playlist") {
        VelunaState.rememberPlaylist(item);
        navigate("playlist", { browseId: item.browse_id || item.playlist_id || item.id });
      } else if (item.type === "artist") {
        VelunaState.rememberArtist(item);
        navigate("artist", { browseId: item.browse_id || item.id });
      }
    },

    async onSelectHomeMood(chip) {
      const host = stage();
      if (host) {
        host.replaceChildren(VelunaViews.renderSkeleton(8));
      }
      try {
        const res = chip
          ? await VelunaApi.getHome(chip.params || null, null)
          : await VelunaApi.getHome(null, null);
        state.homeCache = res;
        VelunaViews.renderHome(stage(), res, viewHandlers);
      } catch (err) {
        VelunaModals.showToast(`Lỗi tải danh mục: ${err}`);
      }
    },

    async onOpenMood(chip) {
      const host = stage();
      if (host) host.replaceChildren(VelunaViews.renderSkeleton(8));
      try {
        const res = await VelunaApi.getMoodCategory(chip.browse_id, chip.params);
        VelunaViews.renderHome(stage(), res, viewHandlers);
      } catch (err) {
        VelunaModals.showToast(`Lỗi tải thể loại: ${err}`);
      }
    },

    async onChangeSearchFilter(filter) {
      state.searchFilter = filter;
      if (state.searchQuery) {
        await runSearch(state.searchQuery, filter);
      } else {
        VelunaViews.renderSearch(stage(), "", filter, null, viewHandlers);
      }
    },

    async onStartRadio(videoId, playlistId) {
      VelunaModals.showToast("Đang tạo danh sách Radio…");
      try {
        const res = await VelunaApi.getUpNext(videoId, playlistId, true, null);
        if (res.tracks?.length) {
          const tracks = res.tracks.map(normalizeTrack);
          await viewHandlers.onPlayTrack(tracks[0], tracks, 0);
        } else {
          VelunaModals.showToast("Không tìm thấy bài hát Radio.");
        }
      } catch (err) {
        VelunaModals.showToast(`Lỗi Radio: ${err}`);
      }
    },
  };

  // ---------------- Router & History ----------------
  function updateNavUi() {
    document.querySelectorAll(".sidebar .nav-item").forEach((btn) => {
      const active = btn.dataset.route === state.route.name;
      btn.classList.toggle("is-active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    const back = document.getElementById("nav-back");
    const fwd = document.getElementById("nav-forward");
    if (back) back.disabled = state.navIndex <= 0;
    if (fwd) fwd.disabled = state.navIndex >= state.navStack.length - 1;
  }

  function navigate(name, params = {}, pushHistory = true) {
    const nextRoute = { name, params };
    if (pushHistory) {
      state.navStack = state.navStack.slice(0, state.navIndex + 1);
      state.navStack.push(nextRoute);
      state.navIndex = state.navStack.length - 1;
    }
    state.route = nextRoute;
    updateNavUi();
    renderCurrentRoute();
  }

  async function renderCurrentRoute() {
    const host = stage();
    if (!host) return;
    const { name, params } = state.route;

    if (name === "home") {
      if (state.homeCache) {
        VelunaViews.renderHome(host, state.homeCache, viewHandlers);
        return;
      }
      host.replaceChildren(VelunaViews.renderSkeleton(10));
      try {
        state.homeCache = await VelunaApi.getHome();
        if (state.route.name === "home") VelunaViews.renderHome(host, state.homeCache, viewHandlers);
      } catch (err) {
        host.textContent = `Không thể tải Trang chủ: ${err}`;
      }
      return;
    }

    if (name === "explore") {
      if (state.exploreCache) {
        VelunaViews.renderExplore(host, state.exploreCache, viewHandlers);
        return;
      }
      host.replaceChildren(VelunaViews.renderSkeleton(10));
      try {
        state.exploreCache = await VelunaApi.getExplore();
        if (state.route.name === "explore") VelunaViews.renderExplore(host, state.exploreCache, viewHandlers);
      } catch (err) {
        host.textContent = `Không thể tải Khám phá: ${err}`;
      }
      return;
    }

    if (name === "search") {
      VelunaViews.renderSearch(host, state.searchQuery, state.searchFilter, state.searchResult, viewHandlers);
      return;
    }

    if (name === "album" && params.browseId) {
      host.replaceChildren(VelunaViews.renderSkeleton(6));
      try {
        const detail = await VelunaApi.getAlbum(params.browseId);
        if (state.route.name === "album") {
          VelunaViews.renderCollectionDetail(host, "Album", detail, viewHandlers);
        }
      } catch (err) {
        host.textContent = `Không thể mở album: ${err}`;
      }
      return;
    }

    if (name === "playlist" && params.browseId) {
      host.replaceChildren(VelunaViews.renderSkeleton(6));
      try {
        const detail = await VelunaApi.getPlaylist(params.browseId);
        if (state.route.name === "playlist") {
          VelunaViews.renderCollectionDetail(host, "Playlist", detail, viewHandlers);
        }
      } catch (err) {
        host.textContent = `Không thể mở playlist: ${err}`;
      }
      return;
    }

    if (name === "artist" && params.browseId) {
      host.replaceChildren(VelunaViews.renderSkeleton(6));
      try {
        const detail = await VelunaApi.getArtist(params.browseId);
        if (state.route.name === "artist") VelunaViews.renderArtistDetail(host, detail, viewHandlers);
      } catch (err) {
        host.textContent = `Không thể mở trang nghệ sĩ: ${err}`;
      }
      return;
    }

    if (name === "favorites") {
      VelunaViews.renderSimpleTrackPage(
        host,
        "Bài hát yêu thích",
        "Chưa có bài hát yêu thích nào. Nhấn biểu tượng trái tim để lưu bài hát.",
        state.favorites,
        viewHandlers
      );
      return;
    }

    if (name === "history") {
      VelunaViews.renderSimpleTrackPage(
        host,
        "Nghe gần đây",
        "Lịch sử phát nhạc của bạn sẽ hiển thị tại đây.",
        state.history,
        viewHandlers
      );
      return;
    }

    if (name === "offline") {
      await refreshOfflineList();
      const tracks = state.offline.map((e) => ({
        id: e.id,
        video_id: e.video_id,
        title: e.title,
        artist: e.artist,
        album: e.album,
        artwork: e.cover_path ? VelunaApi.convertFileSrc(e.cover_path) : `https://i.ytimg.com/vi/${e.video_id}/hqdefault.jpg`,
        duration_sec: e.duration_sec,
        source: "offline",
      }));
      VelunaViews.renderSimpleTrackPage(
        host,
        "Nhạc đã tải ngoại tuyến",
        "Nhấn biểu tượng tải xuống trên bất kỳ bài hát nào để lưu nghe không cần mạng.",
        tracks,
        viewHandlers
      );
      return;
    }

    if (name === "local") {
      const tracks = await VelunaApi.getLocalLibrary().catch(() => []);
      state.localTracks = tracks.filter((t) => !t.id.startsWith("ytmusic://"));
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "primary-btn sm";
      addBtn.textContent = "＋ Thêm nhạc";
      addBtn.addEventListener("click", handleAddLocalMusic);
      VelunaViews.renderSimpleTrackPage(
        host,
        "Nhạc trên máy",
        "Chưa có tệp nhạc cục bộ nào. Hỗ trợ MP3, FLAC, WAV, M4A, OGG, AAC, OPUS.",
        state.localTracks,
        viewHandlers,
        addBtn
      );
      return;
    }

    if (name === "playlists") {
      VelunaViews.renderSavedGridPage(
        host,
        "Playlist đã xem",
        "Các playlist bạn mở từ Trang chủ hoặc Tìm kiếm sẽ được lưu nhanh tại đây.",
        state.savedPlaylists,
        "playlist",
        viewHandlers
      );
      return;
    }

    if (name === "albums") {
      VelunaViews.renderSavedGridPage(
        host,
        "Album đã xem",
        "Các album bạn khám phá sẽ được lưu nhanh tại đây.",
        state.savedAlbums,
        "album",
        viewHandlers
      );
      return;
    }

    if (name === "artists") {
      VelunaViews.renderSavedGridPage(
        host,
        "Nghệ sĩ đã xem",
        "Các nghệ sĩ bạn mở sẽ hiển thị tại đây.",
        state.savedArtists,
        "artist",
        viewHandlers
      );
    }
  }

  async function refreshOfflineList() {
    state.offline = await VelunaApi.offlineList().catch(() => []);
    const stats = document.getElementById("offline-stats-text");
    if (stats) {
      const totalMb = state.offline.reduce((acc, e) => acc + (e.size_bytes || 0), 0) / (1024 * 1024);
      stats.textContent = `${state.offline.length} bài hát đã tải (${totalMb.toFixed(1)} MB)`;
    }
  }

  async function handleAddLocalMusic() {
    try {
      await VelunaApi.addLocalMusic();
      navigate("local");
    } catch {}
  }

  async function runSearch(query, filter = state.searchFilter) {
    const q = query.trim();
    state.searchQuery = q;
    state.searchFilter = filter;
    state.searchResult = null;
    hideSuggestions();
    navigate("search");
    if (!q) return;
    try {
      state.searchResult = await VelunaApi.search(q, filter);
      if (state.route.name === "search" && state.searchQuery === q) {
        VelunaViews.renderSearch(stage(), q, filter, state.searchResult, viewHandlers);
      }
    } catch (err) {
      VelunaModals.showToast(`Lỗi tìm kiếm: ${err}`);
    }
  }

  function hideSuggestions() {
    const box = document.getElementById("search-suggestions");
    if (box) box.hidden = true;
  }

  function bindSearch() {
    const input = document.getElementById("search-input");
    const clearBtn = document.getElementById("search-clear");
    const box = document.getElementById("search-suggestions");
    if (!input) return;

    input.addEventListener("input", () => {
      const val = input.value.trim();
      if (clearBtn) clearBtn.hidden = !val;
      clearTimeout(suggestTimer);
      if (!val) {
        hideSuggestions();
        return;
      }
      suggestTimer = setTimeout(async () => {
        try {
          const items = await VelunaApi.searchSuggestions(val);
          if (!box || !items?.length || document.activeElement !== input) {
            hideSuggestions();
            return;
          }
          box.replaceChildren();
          items.slice(0, 7).forEach((text) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "suggestion-item";
            btn.textContent = text;
            btn.addEventListener("mousedown", (e) => {
              e.preventDefault();
              input.value = text;
              if (clearBtn) clearBtn.hidden = false;
              runSearch(text);
            });
            box.append(btn);
          });
          box.hidden = false;
        } catch {
          hideSuggestions();
        }
      }, 180);
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runSearch(input.value);
      } else if (e.key === "Escape") {
        hideSuggestions();
        input.blur();
      }
    });

    input.addEventListener("blur", () => setTimeout(hideSuggestions, 140));
    clearBtn?.addEventListener("click", () => {
      input.value = "";
      clearBtn.hidden = true;
      hideSuggestions();
      input.focus();
    });
  }

  function bindScrubBar() {
    const track = document.getElementById("scrub-track");
    if (!track) return;

    const ratioFromClientX = (clientX) => {
      const rect = track.getBoundingClientRect();
      return rect.width > 0 ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0;
    };

    const preview = (ratio) => {
      const fill = document.getElementById("scrub-fill");
      const thumb = document.getElementById("scrub-thumb");
      const elapsed = document.getElementById("time-elapsed");
      if (fill) fill.style.width = `${(ratio * 100).toFixed(2)}%`;
      if (thumb) thumb.style.left = `${(ratio * 100).toFixed(2)}%`;
      if (elapsed) elapsed.textContent = formatTime(ratio * (state.playback.durationMs || 0));
    };

    track.addEventListener("pointerdown", (e) => {
      isDraggingScrub = true;
      track.classList.add("is-dragging");
      track.setPointerCapture?.(e.pointerId);
      preview(ratioFromClientX(e.clientX));
    });
    track.addEventListener("pointermove", (e) => {
      if (!isDraggingScrub) return;
      preview(ratioFromClientX(e.clientX));
    });
    const finish = (e) => {
      if (!isDraggingScrub) return;
      isDraggingScrub = false;
      track.classList.remove("is-dragging");
      const targetMs = ratioFromClientX(e.clientX) * (state.playback.durationMs || 0);
      VelunaApi.seek(targetMs).then(updatePlaybackUi).catch(() => {});
    };
    track.addEventListener("pointerup", finish);
    track.addEventListener("pointercancel", finish);
  }

  function toggleTheater(force) {
    const theater = document.getElementById("lyrics-theater");
    const btn = document.getElementById("btn-theater");
    if (!theater) return;
    const open = force === undefined ? theater.hidden : Boolean(force);
    theater.hidden = !open;
    if (btn) btn.setAttribute("aria-pressed", String(open));
    if (open) VelunaLyrics.updateProgress(state.playback.positionMs || 0);
  }

  function toggleQueue(force) {
    const drawer = document.getElementById("queue-drawer");
    const btn = document.getElementById("btn-queue");
    if (!drawer) return;
    const open = force === undefined ? drawer.hidden : Boolean(force);
    drawer.hidden = !open;
    if (btn) btn.setAttribute("aria-pressed", String(open));
  }

  function bindControlsAndShortcuts() {
    document.getElementById("brand-home")?.addEventListener("click", () => navigate("home"));
    document.getElementById("nav-back")?.addEventListener("click", () => {
      if (state.navIndex > 0) {
        state.navIndex -= 1;
        state.route = state.navStack[state.navIndex];
        updateNavUi();
        renderCurrentRoute();
      }
    });
    document.getElementById("nav-forward")?.addEventListener("click", () => {
      if (state.navIndex < state.navStack.length - 1) {
        state.navIndex += 1;
        state.route = state.navStack[state.navIndex];
        updateNavUi();
        renderCurrentRoute();
      }
    });

    document.querySelectorAll(".sidebar .nav-item").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.dataset.route));
    });
    document.getElementById("btn-add-local")?.addEventListener("click", handleAddLocalMusic);

    document.getElementById("btn-open-eq")?.addEventListener("click", () => VelunaModals.openEq());
    document.getElementById("btn-dock-eq")?.addEventListener("click", () => VelunaModals.openEq());
    document.getElementById("btn-open-settings")?.addEventListener("click", () => VelunaModals.openSettings("appearance"));
    document.getElementById("btn-open-account")?.addEventListener("click", () => VelunaModals.openSettings("ytm"));

    const togglePlay = () => VelunaApi.togglePlay().then(updatePlaybackUi).catch(() => {});
    const goNext = () => VelunaApi.next().then(updatePlaybackUi).catch(() => {});
    const goPrev = () => VelunaApi.prev().then(updatePlaybackUi).catch(() => {});

    document.getElementById("btn-play")?.addEventListener("click", togglePlay);
    document.getElementById("theater-play")?.addEventListener("click", togglePlay);
    document.getElementById("btn-next")?.addEventListener("click", goNext);
    document.getElementById("theater-next")?.addEventListener("click", goNext);
    document.getElementById("btn-prev")?.addEventListener("click", goPrev);
    document.getElementById("theater-prev")?.addEventListener("click", goPrev);

    document.getElementById("btn-shuffle")?.addEventListener("click", () => {
      VelunaApi.setShuffle(!state.playback.shuffle).then(updatePlaybackUi).catch(() => {});
    });
    document.getElementById("btn-repeat")?.addEventListener("click", () => {
      const next = state.playback.repeat === "off" ? "all" : state.playback.repeat === "all" ? "one" : "off";
      VelunaApi.setRepeat(next).then(updatePlaybackUi).catch(() => {});
    });

    document.getElementById("dock-like")?.addEventListener("click", () => {
      if (state.playback.track) viewHandlers.onToggleFavorite(state.playback.track);
    });

    document.getElementById("btn-mute")?.addEventListener("click", () => {
      VelunaApi.setVolume(state.playback.volume, !state.playback.muted).then(updatePlaybackUi).catch(() => {});
    });
    document.getElementById("volume-slider")?.addEventListener("input", (e) => {
      const v = Number(e.target.value) / 100;
      VelunaApi.setVolume(v, v === 0).then(updatePlaybackUi).catch(() => {});
    });

    document.getElementById("dock-art-btn")?.addEventListener("click", () => toggleTheater());
    document.getElementById("btn-theater")?.addEventListener("click", () => toggleTheater());
    document.getElementById("btn-close-theater")?.addEventListener("click", () => toggleTheater(false));

    document.getElementById("btn-queue")?.addEventListener("click", () => toggleQueue());
    document.getElementById("btn-close-queue")?.addEventListener("click", () => toggleQueue(false));
    document.getElementById("autoplay-toggle")?.addEventListener("change", (e) => {
      VelunaApi.setAutoplay(e.target.checked).then(updatePlaybackUi).catch(() => {});
    });

    const updateOffsetLabel = () => {
      const el = document.getElementById("lyric-offset-value");
      const val = state.prefs.lyricOffsetMs || 0;
      if (el) el.textContent = `${val > 0 ? "+" : ""}${val}ms`;
    };
    updateOffsetLabel();
    document.getElementById("lyric-offset-minus")?.addEventListener("click", () => {
      state.prefs.lyricOffsetMs = (state.prefs.lyricOffsetMs || 0) - 100;
      VelunaState.savePrefs();
      updateOffsetLabel();
      VelunaLyrics.updateProgress(state.playback.positionMs || 0);
    });
    document.getElementById("lyric-offset-plus")?.addEventListener("click", () => {
      state.prefs.lyricOffsetMs = (state.prefs.lyricOffsetMs || 0) + 100;
      VelunaState.savePrefs();
      updateOffsetLabel();
      VelunaLyrics.updateProgress(state.playback.positionMs || 0);
    });

    document.getElementById("btn-dismiss-update")?.addEventListener("click", () => {
      const b = document.getElementById("update-banner");
      if (b) b.hidden = true;
    });
    document.getElementById("btn-install-update")?.addEventListener("click", () => {
      if (state.availableUpdate) {
        VelunaModals.showToast(`Đang tải VelunaMusic ${state.availableUpdate}…`);
        VelunaApi.installUpdate(state.availableUpdate).catch((e) => VelunaModals.showToast(String(e)));
      }
    });

    document.addEventListener("visibilitychange", () => {
      document.body.dataset.windowHidden = String(document.hidden);
    });

    // Global Keyboard Shortcuts
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const inp = document.getElementById("search-input");
        inp?.focus();
        inp?.select();
        return;
      }

      if (e.key === "Escape") {
        toggleTheater(false);
        toggleQueue(false);
        hideSuggestions();
        return;
      }

      if (inInput) return;

      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("search-input")?.focus();
      } else if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        toggleTheater();
      } else if (e.key.toLowerCase() === "q") {
        e.preventDefault();
        toggleQueue();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        VelunaApi.setVolume(state.playback.volume, !state.playback.muted).then(updatePlaybackUi).catch(() => {});
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        VelunaApi.seek((state.playback.positionMs || 0) + 5000).then(updatePlaybackUi).catch(() => {});
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        VelunaApi.seek(Math.max(0, (state.playback.positionMs || 0) - 5000)).then(updatePlaybackUi).catch(() => {});
      }
    });
  }

  async function bindTauriEvents() {
    await VelunaApi.listen("playback-state", (snap) => updatePlaybackUi(snap));
    await VelunaApi.listen("progress", (p) => {
      if (p) updateProgressBar(p.positionMs || 0, p.durationMs || 0);
    });
    await VelunaApi.listen("track-changed", (track) => {
      state.lyrics = null;
      VelunaLyrics.render(null);
      if (track) VelunaState.recordHistory(normalizeTrack(track));
    });
    await VelunaApi.listen("queue-updated", (payload) => {
      if (payload) {
        state.playback.queue = payload.queue || [];
        state.playback.currentIndex = payload.currentIndex ?? -1;
        renderQueueDrawer();
      }
    });
    await VelunaApi.listen("lyrics-updated", (lyrics) => {
      state.lyrics = lyrics;
      VelunaLyrics.render(lyrics);
      VelunaLyrics.updateProgress(state.playback.positionMs || 0);
    });
    await VelunaApi.listen("audio-error", (msg) => {
      VelunaModals.showToast(String(msg));
    });

    window.onVelunaHaloCommand = (cmd) => {
      if (cmd?.cmd === "toggle_like" && state.playback.track) {
        viewHandlers.onToggleFavorite(state.playback.track);
      }
    };
  }

  async function bootstrap() {
    VelunaModals.initEqModal();
    VelunaModals.initSettingsModal(() => navigate("offline"));
    bindSearch();
    bindScrubBar();
    bindControlsAndShortcuts();
    await bindTauriEvents();

    VelunaApi.getPlaybackState().then(updatePlaybackUi).catch(() => {});
    VelunaApi.getYtmAccountStatus().then(VelunaModals.updateAccountUi).catch(() => {});
    refreshOfflineList();
    renderCurrentRoute();

    VelunaApi.checkUpdate()
      .then((ver) => {
        if (!ver) return;
        state.availableUpdate = ver;
        const banner = document.getElementById("update-banner");
        const txt = document.getElementById("update-banner-text");
        if (txt) txt.textContent = `VelunaMusic ${ver} đã sẵn sàng để cập nhật.`;
        if (banner) banner.hidden = false;
      })
      .catch(() => {});
  }

  window.VelunaApp = { navigate, toggleTheater, toggleQueue, updatePlaybackUi };
  document.addEventListener("DOMContentLoaded", bootstrap);
})();
