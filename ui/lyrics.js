"use strict";

const VelunaLyrics = (() => {
  let activeLineIdx = -1;
  let lineNodes = [];

  function container() {
    return document.getElementById("theater-lyrics");
  }

  function render(lyricsResult) {
    const host = container();
    if (!host) return;
    lineNodes = [];
    activeLineIdx = -1;
    host.replaceChildren();

    const providerEl = document.getElementById("theater-provider");
    if (providerEl) {
      providerEl.textContent = lyricsResult?.source_provider
        ? `LYRICS · ${lyricsResult.source_provider.toUpperCase()}`
        : "VELUNA THEATER";
    }

    if (!lyricsResult) {
      const empty = document.createElement("div");
      empty.className = "lyrics-empty";
      empty.textContent = "Đang tìm lời bài hát đồng bộ…";
      host.append(empty);
      return;
    }

    const lines = Array.isArray(lyricsResult.lines) && lyricsResult.lines.length
      ? lyricsResult.lines
      : null;

    if (!lines) {
      if (lyricsResult.plain_lyrics?.trim()) {
        for (const text of lyricsResult.plain_lyrics.split(/\r?\n/)) {
          if (!text.trim()) continue;
          const p = document.createElement("div");
          p.className = "lyric-line is-active";
          p.textContent = text;
          host.append(p);
        }
      } else {
        const empty = document.createElement("div");
        empty.className = "lyrics-empty";
        empty.textContent = "Chưa có lời cho bài hát này.";
        host.append(empty);
      }
      return;
    }

    const frag = document.createDocumentFragment();
    lines.forEach((line, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lyric-line";
      btn.dataset.index = String(idx);
      btn.dataset.startMs = String(line.start_ms);

      const wordEls = [];
      if (Array.isArray(line.words) && line.words.length > 0) {
        const spanWrap = document.createElement("span");
        for (const w of line.words) {
          const wEl = document.createElement("span");
          wEl.className = "lyric-word";
          wEl.textContent = w.text;
          wEl.dataset.startMs = String(w.start_ms);
          wEl.dataset.endMs = String(w.end_ms);
          spanWrap.append(wEl);
          wordEls.push({ el: wEl, start: w.start_ms, end: w.end_ms });
        }
        btn.append(spanWrap);
      } else {
        const txt = document.createElement("span");
        txt.textContent = line.text;
        btn.append(txt);
      }

      if (line.romanization) {
        const rom = document.createElement("span");
        rom.className = "lyric-sub";
        rom.textContent = line.romanization;
        btn.append(rom);
      }
      if (line.translation) {
        const tr = document.createElement("span");
        tr.className = "lyric-sub";
        tr.textContent = line.translation;
        btn.append(tr);
      }

      btn.addEventListener("click", () => {
        const offset = VelunaState.state.prefs.lyricOffsetMs || 0;
        VelunaApi.seek(Math.max(0, line.start_ms - offset)).catch(() => {});
      });

      frag.append(btn);
      lineNodes.push({ el: btn, start: line.start_ms, end: line.end_ms, words: wordEls });
    });

    host.append(frag);
  }

  function updateProgress(positionMs) {
    if (!lineNodes.length) return;
    const theater = document.getElementById("lyrics-theater");
    if (theater?.hidden) return;

    const effectiveMs = Math.max(0, positionMs + (VelunaState.state.prefs.lyricOffsetMs || 0));

    let found = -1;
    let lo = 0;
    let hi = lineNodes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lineNodes[mid].start <= effectiveMs) lo = mid + 1;
      else hi = mid;
    }
    found = lo - 1;

    if (found !== activeLineIdx) {
      activeLineIdx = found;
      lineNodes.forEach((item, idx) => {
        item.el.classList.toggle("is-active", idx === found);
        item.el.classList.toggle("is-past", idx < found);
        if (idx !== found && item.words.length) {
          for (const w of item.words) {
            w.el.classList.toggle("is-sung", idx < found);
            w.el.classList.remove("is-current");
          }
        }
      });
      if (found >= 0 && lineNodes[found]?.el?.scrollIntoView) {
        lineNodes[found].el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }

    if (found >= 0 && lineNodes[found].words.length) {
      for (const w of lineNodes[found].words) {
        const sung = effectiveMs >= w.end;
        const current = !sung && effectiveMs >= w.start;
        w.el.classList.toggle("is-sung", sung);
        w.el.classList.toggle("is-current", current);
      }
    }
  }

  return { render, updateProgress };
})();

window.VelunaLyrics = VelunaLyrics;
