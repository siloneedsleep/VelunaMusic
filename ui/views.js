"use strict";

const VelunaViews = (() => {
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderSkeleton(count = 8) {
    const grid = el("div", "skeleton-grid");
    for (let i = 0; i < count; i++) grid.append(el("div", "skeleton-card"));
    return grid;
  }

  function playIconSvg() {
    const span = document.createElement("span");
    span.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>`;
    return span.firstElementChild;
  }

  function buildTrackTable(rawTracks, handlers) {
    const table = el("div", "track-table");
    const tracks = rawTracks.map(VelunaState.normalizeTrack);
    const activeId = VelunaState.state.playback.track?.id;

    tracks.forEach((track, idx) => {
      const isActive = activeId === track.id;
      const row = el("div", isActive ? "track-row is-active" : "track-row");
      row.dataset.trackId = track.id;

      const idxCell = el("div", "track-idx time-num");
      if (isActive) {
        const bars = el("span", "eq-bars");
        bars.append(el("span"), el("span"), el("span"));
        idxCell.append(bars);
      } else {
        idxCell.textContent = String(idx + 1);
      }

      const thumb = el("img", "track-thumb");
      thumb.src = track.artwork || "icon.png";
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.referrerPolicy = "no-referrer";

      const main = el("div", "track-main");
      const nameRow = el("div", "track-name-row");
      nameRow.append(el("span", "track-name", track.title));
      if (track.isExplicit) nameRow.append(el("span", "explicit-tag", "E"));
      main.append(nameRow, el("div", "track-artist", track.artist || "Nghệ sĩ"));
      main.addEventListener("click", () => handlers.onPlayTrack(track, tracks, idx));

      const album = el("div", "track-album", track.album || "—");
      const dur = el("div", "track-dur time-num", track.durationMs ? VelunaState.formatTime(track.durationMs) : "—");

      const actions = el("div", "track-actions");

      const likeBtn = el("button", "icon-btn sm like-btn");
      likeBtn.type = "button";
      const liked = VelunaState.isFavorite(track.id);
      likeBtn.setAttribute("aria-pressed", String(liked));
      likeBtn.title = "Yêu thích";
      likeBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
      likeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const nowLiked = handlers.onToggleFavorite(track);
        likeBtn.setAttribute("aria-pressed", String(nowLiked));
      });

      const queueBtn = el("button", "icon-btn sm");
      queueBtn.type = "button";
      queueBtn.title = "Thêm vào hàng chờ";
      queueBtn.textContent = "＋";
      queueBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onEnqueue(track);
      });

      actions.append(likeBtn, queueBtn);

      if (track.videoId) {
        const dlBtn = el("button", "icon-btn sm");
        dlBtn.type = "button";
        dlBtn.title = "Tải nghe ngoại tuyến";
        dlBtn.innerHTML = `<i class="glyph" style="--glyph:url(simpmusic/download.svg);width:15px;height:15px"></i>`;
        dlBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onDownload(track);
        });
        actions.append(dlBtn);
      }

      row.append(idxCell, thumb, main, album, dur, actions);
      row.addEventListener("dblclick", () => handlers.onPlayTrack(track, tracks, idx));
      table.append(row);
    });

    return table;
  }

  function buildMediaCard(item, handlers) {
    const isArtist = item.type === "artist";
    const card = el("button", isArtist ? "media-card is-artist" : "media-card");
    card.type = "button";

    const artWrap = el("div", "card-art-wrap");
    const img = el("img");
    img.src = item.artworkUrl || item.thumbnail || "icon.png";
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    artWrap.append(img);

    const fab = el("span", "card-fab");
    fab.append(playIconSvg());
    artWrap.append(fab);

    const title = el("div", "card-title", item.title || item.name || "");
    const sub = el("div", "card-sub", item.subtitle || item.artist || item.author || item.subscribers || "");

    card.append(artWrap, title, sub);
    card.addEventListener("click", () => handlers.onOpenItem(item));
    return card;
  }

  function renderHome(host, data, handlers) {
    host.replaceChildren();
    const header = el("div", "page-header");
    header.append(el("h1", "", "Trang chủ"));
    host.append(header);

    if (data.chips?.length) {
      const strip = el("div", "chip-strip");
      const allChip = el("button", data.chips.every((c) => !c.selected) ? "chip is-active" : "chip", "Tất cả");
      allChip.type = "button";
      allChip.addEventListener("click", () => handlers.onSelectHomeMood(null));
      strip.append(allChip);
      for (const c of data.chips) {
        const chip = el("button", c.selected ? "chip is-active" : "chip", c.label);
        chip.type = "button";
        chip.addEventListener("click", () => handlers.onSelectHomeMood(c));
        strip.append(chip);
      }
      host.append(strip);
    }

    const shelves = data.shelves || [];
    if (!shelves.length) {
      host.append(el("p", "muted-text", "Không tải được danh sách đề xuất. Hãy thử tìm kiếm hoặc làm mới."));
      return;
    }

    shelves.forEach((shelf, sIdx) => {
      const sec = el("section", "shelf");
      const head = el("div", "shelf-head");
      head.append(el("h2", "", shelf.title));
      sec.append(head);

      const allSongs = shelf.items.every((i) => i.type === "song" || i.type === "video");
      if (sIdx === 0 && allSongs && shelf.items.length >= 4) {
        const grid = el("div", "quick-grid");
        const songTracks = shelf.items.map(VelunaState.normalizeTrack);
        shelf.items.slice(0, 12).forEach((item, idx) => {
          const card = el("button", "quick-card");
          card.type = "button";
          const img = el("img");
          img.src = item.artworkUrl || item.thumbnail || "icon.png";
          img.alt = "";
          img.loading = "lazy";
          img.referrerPolicy = "no-referrer";
          const meta = el("div", "quick-meta");
          meta.append(el("div", "quick-title", item.title), el("div", "quick-sub", item.artist || item.subtitle));
          card.append(img, meta, playIconSvg());
          card.addEventListener("click", () => handlers.onPlayTrack(songTracks[idx], songTracks, idx));
          grid.append(card);
        });
        sec.append(grid);
      } else {
        const carousel = el("div", "card-carousel");
        for (const item of shelf.items) {
          carousel.append(buildMediaCard(item, handlers));
        }
        sec.append(carousel);
      }
      host.append(sec);
    });
  }

  function renderExplore(host, data, handlers) {
    host.replaceChildren();
    const header = el("div", "page-header");
    header.append(el("h1", "", "Khám phá & Bảng xếp hạng"));
    host.append(header);

    if (data.moods?.length) {
      const strip = el("div", "chip-strip");
      for (const m of data.moods.slice(0, 24)) {
        const chip = el("button", "chip", m.label);
        chip.type = "button";
        chip.addEventListener("click", () => handlers.onOpenMood(m));
        strip.append(chip);
      }
      host.append(strip);
    }

    if (data.top_songs?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Bảng xếp hạng bài hát"));
      sec.append(buildTrackTable(data.top_songs.slice(0, 15), handlers));
      host.append(sec);
    }

    if (data.new_albums?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Album & Đĩa đơn mới"));
      const row = el("div", "card-carousel");
      for (const alb of data.new_albums) {
        row.append(
          buildMediaCard(
            { ...alb, type: "album", subtitle: alb.artists?.map((a) => a.name).join(", ") || alb.year || "Album" },
            handlers
          )
        );
      }
      sec.append(row);
      host.append(sec);
    }

    for (const shelf of data.shelves || []) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", shelf.title));
      const row = el("div", "card-carousel");
      for (const item of shelf.items) row.append(buildMediaCard(item, handlers));
      sec.append(row);
      host.append(sec);
    }
  }

  function renderSearch(host, query, filter, res, handlers) {
    host.replaceChildren();
    const header = el("div", "page-header");
    header.append(el("h1", "", query ? `Kết quả cho “${query}”` : "Tìm kiếm YouTube Music"));
    host.append(header);

    const tabs = [
      ["all", "Tất cả"],
      ["songs", "Bài hát"],
      ["videos", "Video"],
      ["albums", "Album"],
      ["playlists", "Playlist"],
      ["artists", "Nghệ sĩ"],
    ];
    const strip = el("div", "chip-strip");
    for (const [key, label] of tabs) {
      const btn = el("button", filter === key ? "chip is-active" : "chip", label);
      btn.type = "button";
      btn.addEventListener("click", () => handlers.onChangeSearchFilter(key));
      strip.append(btn);
    }
    host.append(strip);

    if (!query) {
      host.append(el("p", "muted-text", "Nhập từ khóa vào thanh tìm kiếm phía trên (Ctrl+K hoặc /) để khám phá bài hát, album, nghệ sĩ và playlist."));
      return;
    }
    if (!res) {
      host.append(renderSkeleton(8));
      return;
    }

    const emptyAll =
      !res.tracks?.length &&
      !res.videos?.length &&
      !res.albums?.length &&
      !res.playlists?.length &&
      !res.artists?.length;
    if (emptyAll) {
      host.append(el("p", "muted-text", "Không tìm thấy kết quả phù hợp."));
      return;
    }

    if (res.tracks?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Bài hát"));
      sec.append(buildTrackTable(res.tracks, handlers));
      host.append(sec);
    }
    if (res.albums?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Album"));
      const grid = el("div", "card-carousel");
      for (const alb of res.albums) {
        grid.append(
          buildMediaCard(
            { ...alb, type: "album", subtitle: alb.artists?.map((a) => a.name).join(", ") || alb.year || "Album" },
            handlers
          )
        );
      }
      sec.append(grid);
      host.append(sec);
    }
    if (res.artists?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Nghệ sĩ"));
      const grid = el("div", "card-carousel");
      for (const art of res.artists) {
        grid.append(buildMediaCard({ ...art, type: "artist", title: art.name, subtitle: art.subscribers || "Nghệ sĩ" }, handlers));
      }
      sec.append(grid);
      host.append(sec);
    }
    if (res.playlists?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Playlist"));
      const grid = el("div", "card-carousel");
      for (const pl of res.playlists) {
        grid.append(buildMediaCard({ ...pl, type: "playlist", subtitle: pl.author || pl.track_count_text || "Playlist" }, handlers));
      }
      sec.append(grid);
      host.append(sec);
    }
    if (res.videos?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Video âm nhạc"));
      sec.append(buildTrackTable(res.videos, handlers));
      host.append(sec);
    }
  }

  function renderCollectionDetail(host, kindLabel, detail, handlers) {
    host.replaceChildren();
    const tracks = (detail.tracks || []).map(VelunaState.normalizeTrack);
    const hero = el("section", "detail-hero");
    const cover = el("img", "detail-cover");
    cover.src = detail.thumbnail || detail.thumbnails?.[0] || "icon.png";
    cover.alt = "";
    cover.referrerPolicy = "no-referrer";

    const info = el("div", "detail-info");
    info.append(el("span", "detail-eyebrow", kindLabel));
    info.append(el("h1", "", detail.title || "Bộ sưu tập"));
    const metaParts = [];
    if (detail.artists?.length) metaParts.push(detail.artists.map((a) => a.name).join(", "));
    else if (detail.author) metaParts.push(detail.author);
    if (detail.year) metaParts.push(detail.year);
    metaParts.push(`${tracks.length} bài hát`);
    if (detail.duration_text) metaParts.push(detail.duration_text);
    info.append(el("div", "detail-meta", metaParts.join(" · ")));

    const actions = el("div", "detail-actions");
    const playAll = el("button", "primary-btn", "▶ Phát tất cả");
    playAll.type = "button";
    playAll.disabled = !tracks.length;
    playAll.addEventListener("click", () => {
      if (tracks.length) handlers.onPlayTrack(tracks[0], tracks, 0);
    });

    const shuffleBtn = el("button", "ghost-btn", "Trộn bài");
    shuffleBtn.type = "button";
    shuffleBtn.disabled = !tracks.length;
    shuffleBtn.addEventListener("click", () => {
      if (!tracks.length) return;
      const idx = Math.floor(Math.random() * tracks.length);
      handlers.onPlayTrack(tracks[idx], tracks, idx, true);
    });

    const radioBtn = el("button", "ghost-btn", "Phát Radio");
    radioBtn.type = "button";
    radioBtn.addEventListener("click", () => {
      handlers.onStartRadio(tracks[0]?.videoId || null, detail.mix_playlist_id || detail.playlist_id || null);
    });

    actions.append(playAll, shuffleBtn, radioBtn);
    info.append(actions);
    hero.append(cover, info);
    host.append(hero);

    if (tracks.length) {
      host.append(buildTrackTable(tracks, handlers));
    } else {
      host.append(el("p", "muted-text", "Danh sách này chưa có bài hát nào."));
    }
  }

  function renderArtistDetail(host, artist, handlers) {
    host.replaceChildren();
    const hero = el("section", "detail-hero");
    const cover = el("img", "detail-cover is-round");
    cover.src = artist.thumbnails?.[0] || "icon.png";
    cover.alt = "";
    cover.referrerPolicy = "no-referrer";

    const info = el("div", "detail-info");
    info.append(el("span", "detail-eyebrow", "Nghệ sĩ"));
    info.append(el("h1", "", artist.name));
    const meta = [artist.subscribers, artist.views].filter(Boolean).join(" · ");
    if (meta) info.append(el("div", "detail-meta", meta));

    const actions = el("div", "detail-actions");
    const topTracks = (artist.top_songs || []).map(VelunaState.normalizeTrack);
    const playTop = el("button", "primary-btn", "▶ Phát bài nổi bật");
    playTop.type = "button";
    playTop.disabled = !topTracks.length;
    playTop.addEventListener("click", () => {
      if (topTracks.length) handlers.onPlayTrack(topTracks[0], topTracks, 0);
    });
    const radioBtn = el("button", "ghost-btn", "Radio nghệ sĩ");
    radioBtn.type = "button";
    radioBtn.addEventListener("click", () => {
      handlers.onStartRadio(topTracks[0]?.videoId || null, artist.mix_playlist_id || artist.top_playlist_id || null);
    });
    actions.append(playTop, radioBtn);
    info.append(actions);
    hero.append(cover, info);
    host.append(hero);

    if (topTracks.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Bài hát phổ biến"));
      sec.append(buildTrackTable(topTracks, handlers));
      host.append(sec);
    }

    if (artist.albums?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Album"));
      const row = el("div", "card-carousel");
      for (const alb of artist.albums) row.append(buildMediaCard({ ...alb, type: "album", subtitle: alb.year || "Album" }, handlers));
      sec.append(row);
      host.append(sec);
    }

    if (artist.singles?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Đĩa đơn & EP"));
      const row = el("div", "card-carousel");
      for (const s of artist.singles) row.append(buildMediaCard({ ...s, type: "album", subtitle: s.year || "Đĩa đơn" }, handlers));
      sec.append(row);
      host.append(sec);
    }

    if (artist.related_artists?.length) {
      const sec = el("section", "shelf");
      sec.append(el("h2", "", "Nghệ sĩ tương tự"));
      const row = el("div", "card-carousel");
      for (const rel of artist.related_artists) {
        row.append(buildMediaCard({ ...rel, type: "artist", title: rel.name, subtitle: rel.subscribers || "Nghệ sĩ" }, handlers));
      }
      sec.append(row);
      host.append(sec);
    }
  }

  function renderSimpleTrackPage(host, title, emptyMsg, tracks, handlers, extraAction = null) {
    host.replaceChildren();
    const header = el("div", "page-header");
    header.append(el("h1", "", title));
    if (extraAction) header.append(extraAction);
    host.append(header);

    if (!tracks.length) {
      host.append(el("p", "muted-text", emptyMsg));
      return;
    }
    host.append(buildTrackTable(tracks, handlers));
  }

  function renderSavedGridPage(host, title, emptyMsg, items, kind, handlers) {
    host.replaceChildren();
    const header = el("div", "page-header");
    header.append(el("h1", "", title));
    host.append(header);

    if (!items.length) {
      host.append(el("p", "muted-text", emptyMsg));
      return;
    }
    const grid = el("div", "card-grid");
    for (const item of items) {
      grid.append(buildMediaCard({ ...item, type: kind }, handlers));
    }
    host.append(grid);
  }

  return {
    renderSkeleton,
    buildTrackTable,
    renderHome,
    renderExplore,
    renderSearch,
    renderCollectionDetail,
    renderArtistDetail,
    renderSimpleTrackPage,
    renderSavedGridPage,
  };
})();

window.VelunaViews = VelunaViews;
