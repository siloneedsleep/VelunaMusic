"use strict";
const el = id => document.getElementById(id);
const native = window.VelunaAndroid;
const desktop = window.__TAURI__?.core;
if (native && document.body?.classList) document.body.classList.add("platform-android");
let audio = el("audio");
let albumQueue = [];
function playOrder() {
  return albumQueue.length ? albumQueue : tracks.map(t=>t.id);
}
let tracks = [], selected = "", pendingUpdate = "", newSeek = null;
const msg = text => { el("message").textContent = text; };
const fmt = s => window.velunaUtils ? window.velunaUtils.formatTime(s) : (Number.isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "0:00");
const saved = () => { try {return JSON.parse(localStorage.getItem("session")) || {};} catch {return {};} };
function drawList() {
  const fragment = document.createDocumentFragment();
  const query = el("query").value.toLocaleLowerCase();
  for (const track of (window.velunaLibrary?.rows(query) ?? tracks.filter(t => t.title.toLocaleLowerCase().includes(query)))) {
    const row = document.createElement("button");
    row.className="row"; row.setAttribute("aria-current", String(track.id === selected));
    row.textContent=track.title; row.setAttribute("aria-label",track.title);
    if(track.subtitle){const detail=document.createElement("small");detail.textContent=track.subtitle;row.append(detail);}
    row.dataset.trackId=track.id;
    if(native) {
      const handle=document.createElement("span");
      handle.className="track-drag";handle.title="Giữ và kéo sang PC";handle.textContent="⠿";
      row.append(handle);
    }
    if(window.velunaLibrary?.queue()){
      const item=document.createElement("div"); item.className="queue-item"; item.append(row);
      const order=playOrder(), index=track.queueIndex;
      for(const [step,text] of [[-1,"↑"],[1,"↓"]]){
        const target=index+step, button=document.createElement("button");
        button.type="button";button.textContent=text;button.disabled=target<0 || target>=order.length;
        button.setAttribute("aria-label",(step<0?"Đưa lên: ":"Đưa xuống: ")+track.title);
        button.dataset.queueIndex=index;button.dataset.queueTarget=target;
        item.append(button);
      }
      fragment.append(item);
    } else if (String(track.id).startsWith("ytmusic://")) {
      const wrap=document.createElement("div"); wrap.className="row-offline-wrap"; wrap.append(row);
      const cached=Boolean(track.offline || window.velunaYtm?.isOffline?.(track.id));
      const dlBtn=document.createElement("button");
      dlBtn.type="button";
      dlBtn.className=cached?"row-offline-btn search-row-action is-offline-remove":"row-offline-btn search-row-action";
      dlBtn.textContent=cached?"Xóa tải về":"Tải về";
      dlBtn.setAttribute("aria-label",(cached?"Xóa bản tải về: ":"Tải xuống ngoại tuyến: ")+track.title);
      dlBtn.dataset.offlineToggle=track.id;
      wrap.append(dlBtn);
      fragment.append(wrap);
    } else fragment.append(row);
  }
  if (!fragment.childNodes.length) {
    const p=document.createElement("p"); p.textContent = tracks.length ? (window.velunaLibrary?.empty() || "Không tìm thấy bài phù hợp.") : "Thêm file nhạc từ thiết bị để bắt đầu nghe."; fragment.append(p);
  }
  el("list").replaceChildren(fragment);
  window.velunaLibrary?.renderUpNext?.();
  syncHaloQueue();
}
el("list").addEventListener("click",e=>{
  const offBtn=e.target.closest("button[data-offline-toggle]");
  if(offBtn){
    const targetId=offBtn.dataset.offlineToggle;
    offBtn.disabled=true;
    const action=window.velunaYtm?.isOffline?.(targetId)
      ? window.velunaYtm.deleteOffline(targetId)
      : window.velunaYtm?.downloadTrack?.(targetId);
    Promise.resolve(action).catch(err=>msg(err?.message || String(err))).finally(()=>{offBtn.disabled=false;drawList();});
    return;
  }
  const move=e.target.closest("button[data-queue-index]");
  if(move){
    const from=Number(move.dataset.queueIndex),to=Number(move.dataset.queueTarget),next=playOrder().slice();
    if(move.disabled || !next[from] || !next[to])return;
    const id=next[from];[next[from],next[to]]=[next[to],next[from]];
    albumQueue=next;if(native)native.reorderQueue(JSON.stringify(next));else savePosition();
    window.velunaDJ?.stopFade();window.velunaDJ?.prepare();drawList();
    Array.from(el("list").querySelectorAll(".row")).find(row=>row.dataset.trackId===id)?.focus();return;
  }
  const row=e.target.closest("[data-track-id]");if(row)loadTrack(row.dataset.trackId,true);
});
const coverPaletteCache = new Map();
function toHex(r, g, b) {
  return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
function clearCoverPalette() {
  document.body?.style?.removeProperty("--cover-bg-1");
  document.body?.style?.removeProperty("--cover-bg-2");
  document.body?.style?.removeProperty("--cover-accent");
}
function applyCoverPalette(imgEl) {
  if (document.hidden || !window.velunaTheme?.isDynamicCoverEnabled?.() || !imgEl?.src || imgEl.src.endsWith("/icon.png") || !imgEl.complete || !imgEl.naturalWidth) {
    clearCoverPalette();
    return;
  }
  let palette = coverPaletteCache.get(imgEl.src);
  if (!palette) {
    try {
      const c = document.createElement("canvas");
      c.width = 16; c.height = 16;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(imgEl, 0, 0, 16, 16);
      const data = g.getImageData(0, 0, 16, 16).data;
      let rSum = 0, gSum = 0, bSum = 0, weightSum = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const r = data[i], gr = data[i + 1], b = data[i + 2];
        const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
        const lum = (max + min) / 510;
        const sat = max === min ? 0 : (max - min) / (max + min);
        const w = 0.35 + sat * 1.6 + (lum > 0.12 && lum < 0.88 ? 0.5 : 0);
        rSum += r * w; gSum += gr * w; bSum += b * w; weightSum += w;
      }
      if (!weightSum) { clearCoverPalette(); return; }
      const avgR = rSum / weightSum, avgG = gSum / weightSum, avgB = bSum / weightSum;
      palette = {
        bg1: toHex(avgR * 0.58 + 14, avgG * 0.58 + 20, avgB * 0.58 + 34),
        bg2: toHex(avgR * 0.32 + 8, avgG * 0.32 + 16, avgB * 0.32 + 30),
        accent: toHex(avgR * 0.85 + 38, avgG * 0.85 + 38, avgB * 0.85 + 42)
      };
      if (coverPaletteCache.size > 40) coverPaletteCache.delete(coverPaletteCache.keys().next().value);
      coverPaletteCache.set(imgEl.src, palette);
    } catch {
      clearCoverPalette();
      return;
    }
  }
  document.body?.style?.setProperty("--cover-bg-1", palette.bg1);
  document.body?.style?.setProperty("--cover-bg-2", palette.bg2);
  document.body?.style?.setProperty("--cover-accent", palette.accent);
}
function canAnimateMotion() {
  return !document.hidden
    && document.body?.dataset?.motion !== "off"
    && !["reduced", "economy"].includes(document.body?.dataset?.intensity)
    && (typeof matchMedia !== "function" || !matchMedia("(prefers-reduced-motion: reduce)").matches);
}
function transitionCover(fromEl, toEl, updateFn, focusTarget) {
  for (const node of [el("cover"), el("mini-cover"), ...document.querySelectorAll("[data-vt-hero]")]) {
    if (node) { node.style.viewTransitionName = ""; node.removeAttribute("data-vt-hero"); }
  }
  if (!document.startViewTransition || !canAnimateMotion() || !fromEl || !toEl || fromEl === toEl) {
    updateFn?.();
    focusTarget?.focus?.({ preventScroll: true });
    return Promise.resolve();
  }
  fromEl.style.viewTransitionName = "cover-hero";
  fromEl.setAttribute("data-vt-hero", "1");
  const vt = document.startViewTransition(() => {
    fromEl.style.viewTransitionName = "";
    fromEl.removeAttribute("data-vt-hero");
    updateFn?.();
    toEl.style.viewTransitionName = "cover-hero";
    toEl.setAttribute("data-vt-hero", "1");
  });
  return vt.finished.finally(() => {
    fromEl.style.viewTransitionName = "";
    toEl.style.viewTransitionName = "";
    fromEl.removeAttribute("data-vt-hero");
    toEl.removeAttribute("data-vt-hero");
    focusTarget?.focus?.({ preventScroll: true });
  });
}
function onTrackTransition(nextId, startTimeSec = 0) {
  if (canAnimateMotion()) {
    for (const imgEl of [el("cover"), el("mini-cover")]) {
      if (!imgEl) continue;
      imgEl.classList.remove("cover-dissolve");
      void imgEl.offsetWidth;
      imgEl.classList.add("cover-dissolve");
    }
  }
  window.velunaListening?.resetForTrack?.(nextId, startTimeSec);
  window.velunaEQ?.updateTrackLoudness?.(nextId);
}
window.velunaMotion = { canAnimate: canAnimateMotion, transitionCover, applyCoverPalette, clearCoverPalette, onTrackTransition };

function sourceBadge(track) {
  return track ? (window.velunaYtm?.sourceBadge(track) || "Thiết bị") : "";
}
function fmtQuality(track) { return window.velunaYtm?.formatQuality(track) || ""; }
function updateNowBadges(track, meta) {
  const merged = { ...(meta || {}), ...(track || {}) };
  const sBadge = el("now-source-badge");
  const qBadge = el("now-quality-badge");
    const sLabel = selected ? sourceBadge(merged) : "";
  const qLabel = selected ? fmtQuality(merged) : "";
  if (sBadge) { sBadge.hidden = !sLabel; sBadge.textContent = sLabel; }
  if (qBadge) { qBadge.hidden = !qLabel; qBadge.textContent = qLabel; }
  const srcHeader = el("now-source-header");
  if (srcHeader) srcHeader.textContent = sLabel || "Thư viện";
  const miniBar = el("mini-bar");
  const miniTitle = el("mini-title");
  const miniMeta = el("mini-meta");
  const miniCover = el("mini-cover");
  if (miniBar) miniBar.hidden = !selected;
  if (miniTitle) miniTitle.textContent = merged.title || "Chọn một bài hát";
  if (miniMeta) miniMeta.textContent = [merged.artist || merged.artist_text, sLabel, qLabel].filter(Boolean).join(" · ");
  if (miniCover && el("cover")?.src && miniCover.src !== el("cover").src) { miniCover.referrerPolicy = "no-referrer"; miniCover.src = el("cover").src; }
  const dockTitle = el("dock-title");
  const dockArtist = el("dock-artist");
  const dockCover = el("dock-cover");
  if (dockTitle) dockTitle.textContent = merged.title || el("title")?.textContent || "Chọn một bài hát";
  if (dockArtist) {
    const subText = [merged.artist || merged.artist_text, merged.album?.name || merged.album, sLabel].filter(Boolean).join(" · ");
    dockArtist.textContent = selected ? (subText || el("now-artist")?.textContent || "Đang phát") : "Thư viện cá nhân & YouTube Music";
  }
  if (dockCover && el("cover")?.src && dockCover.src !== el("cover").src) { dockCover.referrerPolicy = "no-referrer"; dockCover.src = el("cover").src; }
  const offBtn = el("now-offline");
  const offRemBtn = el("now-offline-remove");
  const isYtmSelected = Boolean(selected && String(selected).startsWith("ytmusic://"));
  const isCached = isYtmSelected && Boolean(window.velunaYtm?.isOffline?.(selected));
  if (offBtn) {
    offBtn.hidden = !isYtmSelected;
    offBtn.setAttribute("aria-pressed", String(isCached));
    offBtn.classList?.toggle("is-active", isCached);
    const labelSpan = offBtn.querySelector?.("span");
    if (labelSpan) labelSpan.textContent = isCached ? "Đã tải về" : "Tải về";
    offBtn.setAttribute("aria-label", (isCached ? "Đã tải về: " : "Tải về nghe ngoại tuyến: ") + (merged.title || ""));
  }
  if (offRemBtn) {
    offRemBtn.hidden = !isCached;
    offRemBtn.setAttribute("aria-label", "Xóa bản tải về: " + (merged.title || ""));
  }
}
function draw() {
  const current = tracks.find(t => t.id === selected);
  el("title").textContent = current?.title || "Chọn một bài hát";
  if (String(selected || "").startsWith("ytmusic://")) window.velunaYtm?.ensureLyrics?.(selected);
  window.velunaLibrary?.refresh(); drawList();
  updateNowBadges(current);
  window.velunaEQ?.updateTrackLoudness?.(selected);
  window.dispatchEvent(new Event("veluna-library"));
}
function position(time, duration, playing) {
  window.velunaDJ?.nearingEnd(time,duration,playing);
  window.velunaListening?.progress(time,playing);
  const playback=String(!!playing);
  if(document.body.dataset.playing!==playback){document.body.dataset.playing=playback;window.dispatchEvent(new Event("veluna-playback"));}
  const seekMax = Number.isFinite(duration) ? duration : 0;
  el("seek").max = seekMax;
  if (document.activeElement !== el("seek")) el("seek").value = time || 0;
  const seekRatio = Number.isFinite(duration) && duration > 0 ? Math.max(0, Math.min(1, (Number(time) || 0) / duration)) : 0;
  const seekPct = (seekRatio * 100).toFixed(2) + "%";
  el("seek")?.style?.setProperty?.("--range-pct", seekPct);
  const elapsedTxt = fmt(time), durationTxt = fmt(duration);
  el("elapsed").textContent = elapsedTxt; el("duration").textContent = durationTxt;
  const dockSeek = el("dock-seek");
  if (dockSeek) {
    dockSeek.max = seekMax;
    if (document.activeElement !== dockSeek) dockSeek.value = time || 0;
    dockSeek.style?.setProperty?.("--range-pct", seekPct);
  }
  if (el("dock-elapsed")) el("dock-elapsed").textContent = elapsedTxt;
  if (el("dock-duration")) el("dock-duration").textContent = durationTxt;
  const miniFill = el("mini-progress-fill");
  if (miniFill) {
    miniFill.style.transform = "scaleX(" + seekRatio.toFixed(4) + ")";
  }
  el("play").setAttribute("aria-label", playing ? "Tạm dừng" : "Phát");
  if (el("dock-play")) el("dock-play").setAttribute?.("aria-label", playing ? "Tạm dừng" : "Phát");
  if (el("mini-play")) el("mini-play").setAttribute("aria-label", playing ? "Tạm dừng" : "Phát");
  if(playing && !native)window.velunaLibrary?.record(selected);
  syncDesktopIntegrations(!!playing, Number(time) || 0, Number.isFinite(duration) ? duration : 0, false);
}
let lastDesktopKey = "", lastDesktopPos = -10, lastDesktopAt = 0, lastHaloQueueKey = "";
function currentDesktopMeta() {
  const track = tracks.find(t => t.id === selected) || null;
  const cached = selected && String(selected).startsWith("ytmusic://") ? (window.velunaYtm?.metaForId?.(selected) || {}) : {};
  const title = (track?.title || cached.title || "").trim();
  const artistText = (track?.artist || track?.artist_text || cached.artist || el("now-artist")?.textContent?.split(" · ")?.[0] || "").trim();
  const albumText = (typeof track?.album === "object" && track?.album ? track.album.name : (track?.album || cached.album || "")).trim();
  const coverSrc = el("cover")?.src || "";
  const fallbackThumb = window.velunaUtils?.resolveArtworkUrl?.(cached) || window.velunaUtils?.resolveArtworkUrl?.(track) || null;
  const artwork = coverSrc && !coverSrc.endsWith("/icon.png") ? coverSrc : fallbackThumb;
  const artworkUrl = artwork && artwork.startsWith("https://") ? artwork : (fallbackThumb && fallbackThumb.startsWith("https://") ? fallbackThumb : null);
  return { title, artist: artistText, album: albumText, artwork, artworkUrl };
}
function currentAccentHex() {
  const fromCover = document.body?.style?.getPropertyValue?.("--cover-accent")?.trim();
  if (fromCover && /^#[0-9a-f]{3,8}$/i.test(fromCover)) return fromCover;
  const fromAccent = document.body?.style?.getPropertyValue?.("--accent")?.trim() || el("color")?.value?.trim() || "";
  return /^#[0-9a-f]{3,8}$/i.test(fromAccent) ? fromAccent : "#38bdf8";
}
function syncHaloQueue(force = false) {
  if (!desktop || native) return;
  const order = playOrder();
  const byId = new Map(tracks.map(t => [t.id, t]));
  const repeatMode = el("repeat-mode")?.value || "off";
  const currentIdx = selected ? order.indexOf(selected) : -1;
  const upcoming = [];
  if (order.length) {
    const pushIndex = i => {
      if (upcoming.length >= 5) return;
      const id = order[i];
      const track = byId.get(id);
      if (!track || window.velunaUtils?.isDummyTrack?.(track)) return;
      const cached = String(id).startsWith("ytmusic://") ? (window.velunaYtm?.metaForId?.(id) || {}) : {};
      upcoming.push({
        index: i,
        id,
        title: String(track.title || cached.title || "").trim(),
        artist: String(track.artist || track.artist_text || cached.artist || "").trim()
      });
    };
    if (currentIdx >= 0) {
      for (let i = currentIdx + 1; i < order.length && upcoming.length < 5; i++) pushIndex(i);
      if (repeatMode === "all" && order.length > 1) {
        for (let i = 0; i < currentIdx && upcoming.length < 5; i++) pushIndex(i);
      }
    } else {
      for (let i = 0; i < order.length && upcoming.length < 5; i++) pushIndex(i);
    }
  }
  const key = JSON.stringify(upcoming);
  if (!force && key === lastHaloQueueKey) return;
  lastHaloQueueKey = key;
  desktop.invoke("halo_sync_queue", { items: upcoming }).catch(() => {});
}
function syncDesktopIntegrations(playing, timeSec, durationSec, force = false) {
  if (!desktop || native) return;
  const meta = currentDesktopMeta();
  const liked = Boolean(selected && window.velunaFavorites?.ids?.().has(selected));
  const shuffle = Boolean(window.velunaListening?.isShuffled?.());
  const repeat = el("repeat-mode")?.value || "off";
  const accentHex = currentAccentHex();
  const key = JSON.stringify([selected, meta.title, meta.artist, meta.album, meta.artwork || "", playing, liked, shuffle, repeat, accentHex, Math.round(durationSec)]);
  const now = Date.now();
  const expectedPos = lastDesktopPos + (playing ? (now - lastDesktopAt) / 1000 : 0);
  const jumped = playing && lastDesktopAt > 0 && Math.abs(timeSec - expectedPos) > 2.5;
  if (!force && key === lastDesktopKey && !jumped) return;
  lastDesktopKey = key;
  lastDesktopPos = timeSec;
  lastDesktopAt = now;
  desktop.invoke("smtc_update", {
    payload: {
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      artwork: meta.artwork,
      playing
    }
  }).catch(() => {});
  desktop.invoke("halo_sync_track", {
    payload: {
      id: selected || "",
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      repeat,
      accentHex,
      artwork: meta.artwork,
      durationMs: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec * 1000) : 0,
      positionMs: Number.isFinite(timeSec) && timeSec > 0 ? Math.round(timeSec * 1000) : 0,
      playing,
      liked,
      shuffle
    }
  }).catch(() => {});
  if (localStorage.getItem("discord-rpc") === "1") {
    desktop.invoke("discord_rpc_update", {
      payload: {
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        artworkUrl: meta.artworkUrl,
        playing,
        positionSec: timeSec,
        durationSec
      }
    }).catch(() => {});
  }
}
window.onVelunaHaloCommand = payload => {
  const cmd = typeof payload === "string" ? payload : payload?.cmd;
  if (!cmd) return;
  if (cmd === "toggle_shuffle") {
    window.velunaListening?.toggleShuffle?.();
  } else if (cmd === "cycle_repeat") {
    window.velunaListening?.cycleRepeat?.();
  } else if (cmd === "toggle_like" || cmd === "toggle_favorite") {
    el("now-favorite")?.click?.();
  } else if (cmd === "seek_ms") {
    const posMs = Number(payload?.position_ms ?? payload?.positionMs);
    if (Number.isFinite(posMs) && posMs >= 0) seekTo(posMs / 1000);
  } else if (cmd === "play_queue_item") {
    const order = playOrder();
    const idx = Number(payload?.index);
    const targetId = (Number.isInteger(idx) && order[idx]) || (typeof payload?.id === "string" && order.includes(payload.id) ? payload.id : "");
    if (targetId) loadTrack(targetId, true);
  } else if (cmd === "play_pause" || cmd === "toggle_play") {
    el("play")?.click?.();
  } else if (cmd === "play" || cmd === "pause" || cmd === "stop" || cmd === "next" || cmd === "previous") {
    window.onVelunaSmtcCommand?.(cmd);
  } else if (cmd === "next_track") {
    skip(1);
  } else if (cmd === "prev" || cmd === "prev_track") {
    skip(-1);
  }
};
window.addEventListener?.("veluna-playback", () => {
  syncDesktopIntegrations(document.body?.dataset?.playing === "true", Number(audio?.currentTime) || 0, Number.isFinite(audio?.duration) ? audio.duration : 0, true);
  syncHaloQueue(true);
});
window.addEventListener?.("veluna-playlists-change", () => {
  syncDesktopIntegrations(document.body?.dataset?.playing === "true", Number(audio?.currentTime) || 0, Number.isFinite(audio?.duration) ? audio.duration : 0, true);
});
window.onVelunaSmtcCommand = action => {
  if (action === "play") {
    if (!selected) { if (tracks[0]) loadTrack(tracks[0].id, true); return; }
    if (native) native.toggle();
    else if (audio.paused) audio.play().catch(e => msg(e.message));
  } else if (action === "pause") {
    if (native) { if (document.body.dataset.playing === "true") native.toggle(); }
    else { playbackIntent = false; audio.pause(); }
  } else if (action === "stop") {
    if (native) { if (document.body.dataset.playing === "true") native.toggle(); native.seek(0); }
    else { playbackIntent = false; audio.pause(); if (audio.src) audio.currentTime = 0; }
  } else if (action === "next") {
    skip(1);
  } else if (action === "previous") {
    skip(-1);
  }
};
function savePosition() { if (!native && (selected || albumQueue.length)) localStorage.setItem("session", JSON.stringify({id:selected,time:audio.currentTime || 0,queue:albumQueue})); }
let selectionGeneration=0, streamRetry=0, playbackIntent=false;
async function loadTrack(id, play, time=0, officialFallback=true) {
  if (!tracks.some(t=>t.id===id)) return;
  const turn=++selectionGeneration;streamRetry=0;playbackIntent=play;
  window.velunaDJ?.stopFade();
  if (albumQueue.length && !albumQueue.includes(id)) albumQueue=[];
  if(play)window.velunaLibrary?.newPlay();
  selected=id; draw(); onTrackTransition(id, time); window.velunaDJ?.prepare();
  if (String(id).startsWith("ytmusic://")) window.velunaYtm?.ensureLyrics?.(id);
  if (native) {native.select(id,play,Math.floor(time*1000)); return;}
  if (String(id).startsWith("ytmusic://") && window.velunaYtm?.stream) {
    audio.pause();
    try {
      const info = await window.velunaYtm.stream(id, false);
      if (turn!==selectionGeneration) return;
      newSeek = time; audio.volume = mutedState ? 0 : savedVolume; audio.muted = mutedState; audio.src = info.url; audio.load();
      if (play) audio.play().catch(e=>msg(e.message));
    } catch (e) {
      if(turn!==selectionGeneration)return;
      msg(e.message || String(e));
      if(play && officialFallback)await desktop.invoke("open_youtube",{id:window.velunaYtm.videoId(id)}).catch(err=>msg(String(err)));
      if(!officialFallback)throw e;
    }
    return;
  }
  if (!desktop) return;
  newSeek=time; audio.volume = mutedState ? 0 : savedVolume; audio.muted = mutedState; audio.src=desktop.convertFileSrc(id); audio.load();
  if (play) audio.play().catch(e=>msg(e.message));
}
function playTrackQueue(ids) {
  if (!ids.length) return;
  if(native && ids.length>1000){msg("Hàng chờ Android hỗ trợ tối đa 1.000 bài.");return;}
  window.velunaDJ?.stopFade?.();
  albumQueue=ids.slice();
  if(native)native.playQueue(JSON.stringify(ids));else loadTrack(ids[0],true);
}
function skip(step, ended=false) {
  if (!ended) window.velunaDJ?.stopFade?.();
  const order=playOrder(), repeat=el("repeat-mode").value;
  if(ended && repeat==="one" && selected){loadTrack(selected,true);return;}
  if(ended && step===1 && window.velunaDJ?.handoffGapless?.()) return;
  let i=order.indexOf(selected)+step;
  if(repeat==="all" && order.length)i=(i+order.length)%order.length;
  if(order[i]){
    if(desktop && !native)desktop.invoke("halo_crossfade_trigger",{direction:step<0?-1:1}).catch(()=>{});
    loadTrack(order[i],true);
  }
}
window.onVelunaTrackTransition = (id) => {
  if (!id) return;
  const changed = selected !== id;
  selected = id;
  if (changed) draw();
  onTrackTransition(id, 0);
  window.velunaDJ?.prepare?.();
};
window.onVelunaState = state => {
  tracks=state.tracks || []; if(Array.isArray(state.queue))albumQueue=state.queue;
  selected=state.id || ""; draw(); position(state.time,state.duration,state.playing);
  window.velunaDJ?.prepare();
  window.dispatchEvent(new CustomEvent("veluna-player",{detail:state}));
};
window.onVelunaProgress = state => position(state.time, state.duration, state.playing);
window.onVelunaUpdate = (version,error) => {
  el("install").disabled=false;
  if(error) { msg(error); return; }
  if(!version) return;
  pendingUpdate=version; el("version").textContent="VelunaMusic " + version;
  if(!el("upgrade").open) el("upgrade").showModal();
};
window.onVelunaMessage=msg;
async function check(manual=false) {
  try {
    if(native){native.checkUpdate(manual);return;}
    const v=await desktop.invoke("check_update"); if(v) window.onVelunaUpdate(v); else if(manual) msg("Đang dùng bản mới nhất hiện có.");
  } catch(e) {if(manual) msg("Chưa kiểm tra được cập nhật. "+e);}
}
el("install").onclick=async()=>{
  el("install").disabled=true;
  try {if(native) native.installUpdate(pendingUpdate); else await desktop.invoke("install_update",{version:pendingUpdate});}
  catch(e){msg(String(e));el("install").disabled=false;}
};
el("later").onclick=()=>el("upgrade").close();
el("add").onclick=async()=>{if(native){native.pick();return;}el("add").disabled=true;try{tracks=await desktop.invoke("add_music");draw();}catch(e){msg(String(e));}finally{el("add").disabled=false;}};
el("query").oninput=()=>window.velunaLibrary?.onSearchInput ? window.velunaLibrary.onSearchInput(false) : drawList();
el("prev").onclick=()=>skip(-1);el("next").onclick=()=>skip(1);
el("play").onclick=()=>{if(!selected) {if(tracks[0]) loadTrack(tracks[0].id,true);return;}if(native) native.toggle();else if(audio.paused) audio.play().catch(e=>msg(e.message));else {playbackIntent=false;audio.pause();}};
function seekTo(time) {
  window.velunaDJ?.stopFade();
  if(native)native.seek(Math.round(time*1000));else if(audio.src)audio.currentTime=time;
}
el("seek").oninput=e=>{
  const max=Number(el("seek")?.max)||0, val=Number(e?.target?.value)||0;
  const pct=max>0?Math.max(0,Math.min(100,(val/max)*100)):0;
  el("seek")?.style?.setProperty?.("--range-pct",pct.toFixed(2)+"%");
  el("dock-seek")?.style?.setProperty?.("--range-pct",pct.toFixed(2)+"%");
};
el("seek").onchange=e=>seekTo(Number(e.target.value));
if(el("dock-seek")){
  el("dock-seek").oninput=e=>{
    const max=Number(el("dock-seek")?.max)||0, val=Number(e?.target?.value)||0;
    const pct=max>0?Math.max(0,Math.min(100,(val/max)*100)):0;
    el("dock-seek")?.style?.setProperty?.("--range-pct",pct.toFixed(2)+"%");
    el("seek")?.style?.setProperty?.("--range-pct",pct.toFixed(2)+"%");
    if(el("dock-elapsed"))el("dock-elapsed").textContent=fmt(val);
  };
  el("dock-seek").onchange=e=>seekTo(Number(e.target.value));
}
if(el("dock-play"))el("dock-play").onclick=()=>el("play")?.click?.();
if(el("dock-prev"))el("dock-prev").onclick=()=>skip(-1);
if(el("dock-next"))el("dock-next").onclick=()=>skip(1);
if(el("dock-queue"))el("dock-queue").onclick=()=>window.velunaLibrary?.openView?.("queue");
if(el("dock-cover-btn"))el("dock-cover-btn").onclick=()=>{
  if(document.body?.dataset?.rightCollapsed==="true")setRightPanelCollapsed(false);
  else setRightPanelCollapsed(true);
};
function bindAudio(player) {
  window.velunaEQ?.attach?.(player);
  player.onloadedmetadata=()=>{if(newSeek!==null && Number.isFinite(player.duration))player.currentTime=Math.min(newSeek,player.duration);newSeek=null;};
  player.ontimeupdate=()=>{if(!document.hidden)position(player.currentTime,player.duration,!player.paused);
    else window.velunaDJ?.nearingEnd(player.currentTime,player.duration,!player.paused);window.velunaDJ?.tick();};
  player.onplay=()=>{playbackIntent=true;window.velunaSound?.wake();savePosition();position(player.currentTime,player.duration,true);window.velunaDJ?.prepare();};
  player.onpause=()=>{if(!player.ended)window.velunaDJ?.stopFade();window.velunaSound?.sleep();savePosition();position(player.currentTime,player.duration,false);};
  player.onended=()=>{if(!window.velunaDJ?.finish())skip(1,true);};
  player.onerror=async()=>{
    if(!native && String(selected).startsWith("ytmusic://") && window.velunaYtm?.refreshStream){
      const retrying=selected,turn=selectionGeneration,time=player.currentTime, resume=playbackIntent;
      if(streamRetry++>=1 || player!==audio){msg("Nguồn phát chưa sẵn sàng.");return;}
      try{
        const info=await window.velunaYtm.refreshStream(retrying);
        if(turn===selectionGeneration && player===audio && info?.url){newSeek=time;player.src=info.url;player.load();if(resume)player.play().catch(e=>msg(e.message));return;}
      }catch{}
    }
    msg("Không đọc được file này. Kiểm tra định dạng và vị trí file.");
  };
}
bindAudio(audio);
document.addEventListener("visibilitychange",()=>{if(document.hidden)savePosition();else if(native)native.refresh();else position(audio.currentTime,audio.duration,!audio.paused);});
window.addEventListener("pagehide",savePosition);
function refreshPrefsOfflineSummary(){
  const summary=el("prefs-offline-summary");
  const clearBtn=el("prefs-offline-clear");
  const items=window.velunaYtm?.offlineItems?.() || [];
  if(summary) summary.textContent=items.length ? "Đã lưu " + items.length + " bài hát nghe ngoại tuyến." : "Chưa có bài hát ngoại tuyến.";
  if(clearBtn) clearBtn.disabled=items.length===0;
}
function openSettingsDialog(){
  refreshPrefsOfflineSummary();
  const dlg=el("prefs");
  if(window.velunaUtils?.openDialog) window.velunaUtils.openDialog(dlg);
  else if(dlg && !dlg.open) dlg.showModal();
}
window.velunaUtils?.registerAction?.("open-settings", openSettingsDialog);
if(el("settings")) el("settings").onclick=e=>{if(window.velunaUtils?.dispatchAction)window.velunaUtils.dispatchAction("open-settings",el("settings"),e);else openSettingsDialog();};
if(el("done")) el("done").onclick=()=>window.velunaUtils?.closeDialog ? window.velunaUtils.closeDialog(el("prefs")) : el("prefs")?.close();
if(el("prefs-close-x")) el("prefs-close-x").onclick=()=>el("done")?.click?.();
const prefsTabsWrap = el("prefs-tabs");
if (prefsTabsWrap && typeof prefsTabsWrap.querySelectorAll === "function") {
  const switchPrefsTab = cat => {
    for (const tab of prefsTabsWrap.querySelectorAll("[data-prefs-tab]")) {
      tab.setAttribute?.("aria-selected", String(tab.dataset?.prefsTab === cat));
    }
    const dlg = el("prefs");
    for (const sec of dlg?.querySelectorAll?.("[data-prefs-cat]") || []) {
      sec.classList?.toggle?.("is-tab-hidden", sec.dataset?.prefsCat !== cat);
    }
  };
  for (const tab of prefsTabsWrap.querySelectorAll("[data-prefs-tab]")) {
    tab.onclick = () => switchPrefsTab(tab.dataset?.prefsTab || "glass");
  }
}
if(el("prefs-offline-clear")) el("prefs-offline-clear").onclick=async()=>{
  const items=window.velunaYtm?.offlineItems?.() || [];
  for(const item of items){
    try{await window.velunaYtm?.deleteOffline?.(item.video_id || item.id);}catch{}
  }
  refreshPrefsOfflineSummary();
  msg(items.length ? "Đã xóa toàn bộ nhạc ngoại tuyến." : "Không có bản tải về nào để xóa.");
};
el("check").onclick=()=>{el("prefs").close();check(true);};
const applyColor=c=>{document.body.style.setProperty("--accent",c);el("color").value=c;};
applyColor(localStorage.getItem("color") || "#38bdf8");
el("color").oninput=e=>{applyColor(e.target.value);localStorage.setItem("color",e.target.value);};
function applyBackground(data){document.body.style.backgroundImage=data?'linear-gradient(rgb(6 21 41 / var(--back-shade,60%)),rgb(6 21 41 / var(--back-shade,60%))),url("'+data+'")':"";}
applyBackground(localStorage.getItem("background"));
el("background").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{const bitmap=await createImageBitmap(file);const canvas=document.createElement("canvas");const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const data=canvas.toDataURL("image/jpeg",.78);localStorage.setItem("background",data);applyBackground(data);}catch{msg("Không lưu được ảnh nền.");}
};
el("reset").onclick=()=>{localStorage.removeItem("background");applyBackground("");};
if(el("mini-play"))el("mini-play").onclick=()=>el("play").click();
if(el("mini-next"))el("mini-next").onclick=()=>skip(1);
function isMobileLayout(){
  return document.body?.classList?.contains("platform-android")
    || (typeof matchMedia==="function" && matchMedia("(max-width: 768px)").matches);
}
function openNowSheet(){
  transitionCover(el("mini-cover"),el("cover"),()=>{
    delete document.body.dataset.mini;
    if(isMobileLayout()) document.body.dataset.nowOpen="true";
    el("collapse-mini")?.setAttribute("aria-pressed","false");
    if(!isMobileLayout()) el("now-playing")?.scrollIntoView?.({behavior:canAnimateMotion()?"smooth":"auto",block:"nearest"});
  },el("title"));
}
function closeNowSheet(){
  if(document.body.dataset.nowOpen!=="true")return;
  transitionCover(el("cover"),el("mini-cover"),()=>{
    delete document.body.dataset.nowOpen;
  },el("mini-expand"));
}
let suppressMiniTapUntil=0;
const handleExpandNowSheet=()=>{
  if(Date.now()<suppressMiniTapUntil)return;
  openNowSheet();
};
window.velunaUtils?.registerAction?.("expand-now-sheet", handleExpandNowSheet);
window.velunaUtils?.registerAction?.("close-now-sheet", closeNowSheet);
if(el("mini-expand"))el("mini-expand").onclick=e=>{if(window.velunaUtils?.dispatchAction)window.velunaUtils.dispatchAction("expand-now-sheet",el("mini-expand"),e);else handleExpandNowSheet();};
if(el("now-sheet-close"))el("now-sheet-close").onclick=e=>{if(window.velunaUtils?.dispatchAction)window.velunaUtils.dispatchAction("close-now-sheet",el("now-sheet-close"),e);else closeNowSheet();};
if(el("now-queue-btn"))el("now-queue-btn").onclick=()=>{
  delete document.body.dataset.nowOpen;
  window.velunaLibrary?.openView?.("queue");
};
if(el("now-desktop-queue"))el("now-desktop-queue").onclick=()=>{
  window.velunaLibrary?.openView?.("queue");
};
function setRightPanelCollapsed(collapsed){
  if(collapsed) document.body.dataset.rightCollapsed="true";
  else delete document.body.dataset.rightCollapsed;
  el("now-panel-toggle")?.setAttribute("aria-pressed",String(!collapsed));
  el("dock-panel-toggle")?.setAttribute?.("aria-pressed",String(!collapsed));
  try{localStorage.setItem("veluna-right-collapsed",collapsed?"1":"0");}catch{}
}
if(localStorage.getItem("veluna-right-collapsed")==="1") setRightPanelCollapsed(true);
function setInspectorTab(tabName){
  const valid=["lyrics","queue","options"].includes(tabName)?tabName:"lyrics";
  const panel=el("now-playing");
  if(panel?.dataset)panel.dataset.inspectorView=valid;
  const tabBar=el("now-context-tabs");
  for(const btn of tabBar?.querySelectorAll?.("[data-inspector-tab]") || []){
    btn.setAttribute?.("aria-selected",String(btn.dataset?.inspectorTab===valid));
  }
  if(valid==="lyrics" && el("lyrics-panel"))el("lyrics-panel").open=true;
  if(valid==="options"){
    const opt=panel?.querySelector?.(".listening-options");
    if(opt)opt.open=true;
  }
}
if(el("now-context-tabs")){
  setInspectorTab("lyrics");
  for(const btn of el("now-context-tabs").querySelectorAll?.("[data-inspector-tab]") || []){
    btn.onclick=()=>setInspectorTab(btn.dataset?.inspectorTab || "lyrics");
  }
}
window.velunaInspector={setTab:setInspectorTab};
const toggleRightPanel=()=>setRightPanelCollapsed(document.body.dataset.rightCollapsed!=="true");
const closeRightPanel=()=>setRightPanelCollapsed(true);
window.velunaUtils?.registerAction?.("toggle-right-panel", toggleRightPanel);
window.velunaUtils?.registerAction?.("close-right-panel", closeRightPanel);
if(el("now-panel-toggle"))el("now-panel-toggle").onclick=e=>{if(window.velunaUtils?.dispatchAction)window.velunaUtils.dispatchAction("toggle-right-panel",el("now-panel-toggle"),e);else toggleRightPanel();};
if(el("now-panel-close"))el("now-panel-close").onclick=e=>{if(window.velunaUtils?.dispatchAction)window.velunaUtils.dispatchAction("close-right-panel",el("now-panel-close"),e);else closeRightPanel();};
if(el("collapse-mini"))el("collapse-mini").onclick=()=>{
  if(isMobileLayout()){closeNowSheet();return;}
  const activeMini=document.body.dataset.mini==="true";
  if(activeMini){
    transitionCover(el("mini-cover"),el("cover"),()=>{
      delete document.body.dataset.mini;
      el("collapse-mini").setAttribute("aria-pressed","false");
    },el("title"));
  }else{
    transitionCover(el("cover"),el("mini-cover"),()=>{
      document.body.dataset.mini="true";
      el("collapse-mini").setAttribute("aria-pressed","true");
    },el("mini-expand"));
  }
};
if(el("mini-bar")){
  const bar=el("mini-bar");
  let swipeX=0, swipeY=0, trackingSwipe=false;
  const trackTouch=e=>{
    const r=bar.getBoundingClientRect();
    if(r.width>0 && r.height>0){
      bar.style.setProperty("--touch-x",Math.max(0,Math.min(100,((e.clientX-r.left)/r.width)*100))+"%");
      bar.style.setProperty("--touch-y",Math.max(0,Math.min(100,((e.clientY-r.top)/r.height)*100))+"%");
    }
  };
  const finishPointer=e=>{
    bar.classList.remove("is-pressed");
    if(!trackingSwipe || !e)return;
    trackingSwipe=false;
    const dx=e.clientX-swipeX, dy=e.clientY-swipeY;
    if(Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)*1.35){
      suppressMiniTapUntil=Date.now()+280;
      skip(dx<0?1:-1);
    }
  };
  bar.addEventListener("pointerdown",e=>{
    bar.classList.add("is-pressed");trackTouch(e);
    if(!e.target.closest(".mini-actions")){swipeX=e.clientX;swipeY=e.clientY;trackingSwipe=true;}
  },{passive:true});
  bar.addEventListener("pointermove",trackTouch,{passive:true});
  bar.addEventListener("pointerup",finishPointer,{passive:true});
  bar.addEventListener("pointercancel",()=>{bar.classList.remove("is-pressed");trackingSwipe=false;},{passive:true});
  bar.addEventListener("pointerleave",()=>{bar.classList.remove("is-pressed");},{passive:true});
}
if(el("now-playing")){
  const sheet=el("now-playing");
  let downY=0, downX=0, pulling=false;
  sheet.addEventListener("pointerdown",e=>{
    if(document.body.dataset.nowOpen!=="true" || sheet.scrollTop>2)return;
    if(e.target.closest("input,select,button,#lyrics-lines"))return;
    downY=e.clientY;downX=e.clientX;pulling=true;
  },{passive:true});
  sheet.addEventListener("pointerup",e=>{
    if(!pulling)return;
    pulling=false;
    const dy=e.clientY-downY, dx=e.clientX-downX;
    if(dy>68 && dy>Math.abs(dx)*1.3)closeNowSheet();
  },{passive:true});
  sheet.addEventListener("pointercancel",()=>{pulling=false;},{passive:true});
}
if(el("mobile-more") && el("header-tools-menu")){
  const moreBtn=el("mobile-more"), menu=el("header-tools-menu");
  const setMenuOpen=open=>{
    menu.classList.toggle("is-open",open);
    moreBtn.setAttribute("aria-expanded",String(open));
  };
  const toggleMenu=e=>{e?.stopPropagation?.();setMenuOpen(!menu.classList.contains("is-open"));};
  window.velunaUtils?.registerAction?.("toggle-mobile-more", toggleMenu);
  moreBtn.onclick=e=>{if(window.velunaUtils?.dispatchAction)window.velunaUtils.dispatchAction("toggle-mobile-more",moreBtn,e);else toggleMenu(e);};
  menu.addEventListener("click",()=>{if(menu.classList.contains("is-open"))setMenuOpen(false);});
  document.addEventListener("click",e=>{if(menu.classList.contains("is-open") && !menu.contains(e.target) && !moreBtn.contains(e.target))setMenuOpen(false);});
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"){
      if(menu.classList.contains("is-open"))setMenuOpen(false);
      else if(document.body.dataset.nowOpen==="true")closeNowSheet();
    }
  });
}
el("cover")?.addEventListener("load",()=>{
  if(el("mini-cover") && el("cover").src){el("mini-cover").referrerPolicy="no-referrer";el("mini-cover").src=el("cover").src;}
  if(el("dock-cover") && el("cover").src){el("dock-cover").referrerPolicy="no-referrer";el("dock-cover").src=el("cover").src;}
  if(el("lyrics-theater-cover") && el("cover").src){el("lyrics-theater-cover").referrerPolicy="no-referrer";el("lyrics-theater-cover").src=el("cover").src;}
  applyCoverPalette(el("cover"));
  syncDesktopIntegrations(document.body.dataset.playing==="true", audio?.currentTime || 0, Number.isFinite(audio?.duration) ? audio.duration : 0, true);
});
if(desktop && el("discord-rpc-row") && el("discord-rpc-enabled")){
  el("discord-rpc-row").hidden=false;
  const enabled=localStorage.getItem("discord-rpc")==="1";
  el("discord-rpc-enabled").checked=enabled;
  desktop.invoke("discord_rpc_set_enabled",{enabled}).catch(()=>{});
  el("discord-rpc-enabled").onchange=e=>{
    const next=!!e.target.checked;
    try{localStorage.setItem("discord-rpc",next?"1":"0");}catch{}
    desktop.invoke("discord_rpc_set_enabled",{enabled:next}).catch(()=>{});
    if(next) syncDesktopIntegrations(document.body.dataset.playing==="true", audio?.currentTime || 0, Number.isFinite(audio?.duration) ? audio.duration : 0, true);
  };
}
el("dynamic-cover-bg")?.addEventListener("change",()=>applyCoverPalette(el("cover")));
if (el("now-offline")) {
  el("now-offline").onclick = async () => {
    if (!selected || !String(selected).startsWith("ytmusic://")) return;
    if (window.velunaYtm?.isOffline?.(selected)) {
      msg("Bài hát này đã có sẵn trong bộ nhớ ngoại tuyến.");
      return;
    }
    el("now-offline").disabled = true;
    try { await window.velunaYtm?.downloadTrack?.(selected); }
    catch (err) { msg(err?.message || String(err)); }
    finally { el("now-offline").disabled = false; }
  };
}
if (el("now-offline-remove")) {
  el("now-offline-remove").onclick = async () => {
    if (!selected || !window.velunaYtm?.isOffline?.(selected)) return;
    el("now-offline-remove").disabled = true;
    try { await window.velunaYtm.deleteOffline(selected); }
    catch (err) { msg(err?.message || String(err)); }
    finally { el("now-offline-remove").disabled = false; }
  };
}

let savedVolume = Number(localStorage.getItem("veluna-volume"));
if (!Number.isFinite(savedVolume) || savedVolume < 0 || savedVolume > 1) savedVolume = 1;
let lastAudibleVolume = savedVolume > 0 ? savedVolume : 1;
let mutedState = localStorage.getItem("veluna-muted") === "1";
if (audio && !native) {
  audio.volume = mutedState ? 0 : savedVolume;
  audio.muted = mutedState;
}

function syncVolumeControls() {
  const effective = mutedState ? 0 : savedVolume;
  const pct = Math.round(Math.max(0, Math.min(100, effective * 100)));
  for (const volInput of [el("now-volume"), el("dock-volume")]) {
    if (!volInput) continue;
    if (document.activeElement !== volInput) volInput.value = String(pct);
    volInput.style?.setProperty?.("--range-pct", pct + "%");
  }
  const volLabel = el("now-volume-label");
  if (volLabel) volLabel.textContent = pct + "%";
  const isMuted = mutedState || pct === 0;
  for (const muteBtn of [el("now-mute"), el("dock-mute")]) {
    if (!muteBtn) continue;
    muteBtn.setAttribute?.("aria-pressed", String(isMuted));
    if (muteBtn.dataset) muteBtn.dataset.muted = isMuted ? "true" : "false";
  }
}

function setPlayerVolume(nextVol, announce = true) {
  const clamped = Math.round(Math.max(0, Math.min(1, Number(nextVol) || 0)) * 100) / 100;
  savedVolume = clamped;
  if (clamped > 0) {
    lastAudibleVolume = clamped;
    mutedState = false;
  } else {
    mutedState = true;
  }
  if (audio && !native) {
    audio.muted = mutedState;
    audio.volume = clamped;
  }
  try {
    localStorage.setItem("veluna-volume", String(savedVolume));
    localStorage.setItem("veluna-muted", mutedState ? "1" : "0");
  } catch {}
  syncVolumeControls();
  if (announce) msg(mutedState ? "Đã tắt tiếng (0%)" : "Âm lượng: " + Math.round(clamped * 100) + "%");
  return clamped;
}

function adjustVolume(delta) {
  const current = mutedState ? 0 : (audio && !native ? audio.volume : savedVolume);
  return setPlayerVolume(current + delta, true);
}

function toggleMute() {
  if (mutedState || (audio && !native && (audio.muted || audio.volume === 0))) {
    mutedState = false;
    const restored = lastAudibleVolume > 0 ? lastAudibleVolume : 1;
    savedVolume = restored;
    if (audio && !native) {
      audio.muted = false;
      audio.volume = restored;
    }
    try {
      localStorage.setItem("veluna-volume", String(restored));
      localStorage.setItem("veluna-muted", "0");
    } catch {}
    syncVolumeControls();
    msg("Đã bật tiếng (" + Math.round(restored * 100) + "%)");
    return false;
  }
  if (audio && !native && audio.volume > 0) lastAudibleVolume = audio.volume;
  mutedState = true;
  if (audio && !native) {
    audio.muted = true;
    audio.volume = 0;
  }
  try { localStorage.setItem("veluna-muted", "1"); } catch {}
  syncVolumeControls();
  msg("Đã tắt tiếng");
  return true;
}

syncVolumeControls();
if (el("now-volume")) {
  el("now-volume").oninput = e => setPlayerVolume((Number(e?.target?.value) || 0) / 100, false);
  el("now-volume").onchange = e => setPlayerVolume((Number(e?.target?.value) || 0) / 100, true);
}
if (el("dock-volume")) {
  el("dock-volume").oninput = e => setPlayerVolume((Number(e?.target?.value) || 0) / 100, false);
  el("dock-volume").onchange = e => setPlayerVolume((Number(e?.target?.value) || 0) / 100, true);
}
if (el("now-mute")) {
  el("now-mute").onclick = () => toggleMute();
}
if (el("dock-mute")) {
  el("dock-mute").onclick = () => toggleMute();
}

function toggleLyricsPanel() {
  const panel = el("lyrics-panel");
  if (!panel) return false;
  if (document.body?.dataset?.rightCollapsed === "true") {
    setRightPanelCollapsed(false);
    panel.open = true;
  } else {
    panel.open = !panel.open;
  }
  panel.dispatchEvent?.(new Event("toggle"));
  return panel.open;
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = String(target.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(target.isContentEditable || target.closest?.("input,textarea,select,[contenteditable='true'],[contenteditable='']"));
}

function hasBlockingDialog() {
  const openDialogs = document.querySelectorAll?.("dialog[open]") || [];
  for (const dlg of openDialogs) {
    if (dlg.id !== "lyrics-dialog") return true;
  }
  return false;
}

function handleGlobalShortcut(event) {
  if (!event || event.defaultPrevented || event.isComposing || event.keyCode === 229) return false;
  const key = String(event.key || "");
  const lower = key.toLowerCase();
  const typing = isTypingTarget(event.target);

  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "k") {
    const queryBox = el("query");
    if (!queryBox) return false;
    event.preventDefault();
    if (document.body?.dataset?.nowOpen === "true") closeNowSheet();
    queryBox.focus?.();
    queryBox.select?.();
    return true;
  }

  if (key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    const queryBox = el("query");
    if (queryBox && (event.target === queryBox || document.activeElement === queryBox)) {
      event.preventDefault();
      if (String(queryBox.value || "").length > 0) {
        queryBox.value = "";
        window.velunaLibrary?.resetUnifiedSearch?.();
      } else {
        queryBox.blur?.();
      }
      return true;
    }
    const toolsMenu = el("header-tools-menu");
    if (toolsMenu?.classList?.contains?.("is-open")) {
      event.preventDefault();
      toolsMenu.classList.remove("is-open");
      el("mobile-more")?.setAttribute?.("aria-expanded", "false");
      return true;
    }
    const lyrDlg = el("lyrics-dialog");
    if (lyrDlg?.open) {
      event.preventDefault();
      if (window.velunaListening?.closeTheater) window.velunaListening.closeTheater();
      else lyrDlg.close?.();
      return true;
    }
  }

  if (typing || hasBlockingDialog()) return false;

  if (key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    const queryBox = el("query");
    if (!queryBox) return false;
    event.preventDefault();
    if (document.body?.dataset?.nowOpen === "true") closeNowSheet();
    queryBox.focus?.();
    queryBox.select?.();
    return true;
  }

  if ((event.code === "Space" || key === " ") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    if (event.target?.closest?.("button,a[href],summary")) return false;
    event.preventDefault();
    el("play")?.click?.();
    return true;
  }

  if (event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
    if (key === "ArrowRight") { event.preventDefault(); skip(1); return true; }
    if (key === "ArrowLeft") { event.preventDefault(); skip(-1); return true; }
    if (key === "ArrowUp") { event.preventDefault(); adjustVolume(0.05); return true; }
    if (key === "ArrowDown") { event.preventDefault(); adjustVolume(-0.05); return true; }
  }

  if (event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
    if (key === "ArrowRight" || key === "ArrowLeft") {
      event.preventDefault();
      const delta = key === "ArrowRight" ? 10 : -10;
      const cur = native ? (Number(el("seek")?.value) || 0) : (Number(audio?.currentTime) || 0);
      const dur = native ? (Number(el("seek")?.max) || 0) : (Number.isFinite(audio?.duration) ? audio.duration : (Number(el("seek")?.max) || 0));
      const targetTime = dur > 0 ? Math.max(0, Math.min(dur, cur + delta)) : Math.max(0, cur + delta);
      seekTo(targetTime);
      msg((delta > 0 ? "Tua nhanh +10 giây (" : "Tua lùi 10 giây (") + fmt(targetTime) + ")");
      return true;
    }
  }

  if (lower === "m" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    toggleMute();
    return true;
  }

  if (lower === "l" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    if (window.velunaListening?.toggleTheater) window.velunaListening.toggleTheater();
    else {
      const lyrDlg = el("lyrics-dialog");
      if (lyrDlg?.open) lyrDlg.close?.();
      else el("open-lyrics")?.click?.();
    }
    return true;
  }

  if (lower === "q" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    setInspectorTab("queue");
    window.velunaLibrary?.openView?.("queue");
    return true;
  }

  if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && lower === "l") {
    event.preventDefault();
    toggleLyricsPanel();
    return true;
  }

  return false;
}

document.addEventListener("keydown", handleGlobalShortcut);
window.velunaShortcuts = {
  handleKeydown: handleGlobalShortcut,
  adjustVolume,
  setPlayerVolume,
  toggleMute,
  toggleLyricsPanel,
  getVolumeState: () => ({ volume: savedVolume, muted: mutedState, lastAudibleVolume })
};

document.addEventListener("DOMContentLoaded",async()=>{try{if(native){native.refresh();window.velunaYtm?.loadOfflineIndex?.();}else if(desktop){tracks=await desktop.invoke("library");await window.velunaYtm?.loadOfflineIndex?.();const old=saved();
  if(Array.isArray(old.queue)){const known=new Set(tracks.map(t=>t.id));albumQueue=old.queue.filter(id=>known.has(id));}
  if(old.id)loadTrack(old.id,false,old.time);draw();}if(native || desktop){check();setInterval(()=>{if(!document.hidden)check();},6*3600*1000);}}catch(e){msg(String(e));}},{once:true});
