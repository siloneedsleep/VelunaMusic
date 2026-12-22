(() => {
  const I18N = {
    vi: {
      nav_features: "Tính năng",
      nav_showcase: "Giao diện",
      nav_updates: "Cập nhật",
      nav_download: "Tải xuống",
      hero_badge_sub: "Rust Native · Liquid Glass",
      hero_title_1: "Âm nhạc Windows 11,",
      hero_title_2: "chạm chuẩn Liquid Glass.",
      hero_lead:
        "Trình phát YouTube Music lõi Rust siêu nhẹ được thiết kế lại theo ngôn ngữ Fluent 2 & kính mờ Windows 11 — đồng bộ tức thì với HaloIsland, hiển thị lời bài hát chuẩn từng nhịp và tự cập nhật ngầm từ GitHub.",
      cta_download_win: "Tải cho Windows x64",
      cta_download_mobile: "Tải bản Android",
      cta_github: "Mã nguồn GitHub",
      halo_pill_hint: "Đã đồng bộ SMTC & Lời",
      mock_search: "Tìm bài hát, album, nghệ sĩ...",
      mock_nav_home: "Trang chủ",
      mock_nav_explore: "Khám phá",
      mock_nav_library: "Thư viện",
      mock_playlists: "DANH SÁCH PHÁT",
      mood_all: "Tất cả",
      mood_focus: "Tập trung",
      mood_chill: "Thư giãn",
      mood_energy: "Năng lượng",
      mood_sleep: "Dễ ngủ",
      mock_quick_picks: "Gợi ý nghe ngay",
      mock_click_hint: "Bấm bài để thử đồng bộ màu & HaloIsland",
      features_kicker: "KIẾN TRÚC HIỆU NĂNG & THẨM MỸ",
      features_title: "Thiết kế riêng cho hệ sinh thái Windows 11",
      features_sub:
        "Mọi chi tiết từ lõi phát nhạc Rust, lớp kính DWM cho tới cầu nối HaloIsland đều được tối ưu để nhanh, mượt và tiết kiệm tài nguyên.",
      f1_title: "Lõi Rust dùng chung, đóng gói Tauri v2",
      f1_desc:
        "Lõi giải mã InnerTube, phân tích âm thanh và AutoMix viết bằng Rust dùng chung cho Windows (Tauri v2) và Android (Media3 + JNI), nhẹ hơn hẳn app nhúng nguyên nhân Chromium.",
      f1_compare: "App Electron thông thường",
      f2_title: "WebGL Fluid, 120fps & FFT Visualizer",
      f2_desc:
        "Nền WebGL Fluid Mesh biến màu theo bìa nhạc, sóng phổ FFT 48 dải thời gian thực từ Rust, hiệu ứng lò xo 60–120fps, kính mờ Mica và trình phát nổi Mini-Player (PiP).",
      f3_title: "Đồng bộ HaloIsland & Discord RPC",
      f3_desc:
        "Hỗ trợ song song cả Veluna Full và Lite qua Named Pipe tới HaloIsland, kèm Discord Rich Presence thời gian thực, thanh tiến trình và nút nghe ngay.",
      f4_title: "Đăng nhập Google 1 chạm & Tự cập nhật",
      f4_desc:
        "Đồng bộ Bài hát đã thích, Playlist riêng tư, Album và Nghệ sĩ trực tiếp qua cửa sổ Google an toàn, kèm scrobble ListenBrainz/Last.fm và tự cập nhật từ GitHub.",
      f5_title: "Karaoke động, EQ Bézier & Crossfade",
      f5_desc:
        "Lời bài hát chuẩn từng chữ kiểu Apple Music, EQ 10 băng tần đường cong Bézier, Crossfade Smooth/Bass Swap, chỉnh tốc độ/cao độ, hẹn giờ ngủ và Spotlight (Ctrl+K).",
      f6_title: "Cá nhân hóa biểu tượng Veluna",
      f6_desc:
        "Chọn biểu tượng Veluna bo góc xanh mặc định hoặc tải ảnh cá nhân lên để tự động cắt vuông và đồng bộ làm ảnh đại diện toàn ứng dụng.",
      f6_upload: "Tải ảnh lên",
      updates_kicker: "TRUNG TÂM TẢI XUỐNG HỆ SINH THÁI",
      updates_title: "VelunaMusic & HaloIsland — PC & Android",
      updates_checking: "Đang đồng bộ thông tin phát hành mới nhất từ github.com/siloneedsleep/VelunaMusic...",
      hub_android_title: "Android (Hệ sinh thái Mobile)",
      hub_android_desc:
        "Hai APK được ký chung một chứng chỉ bảo mật để giao tiếp trực tiếp qua AIDL HALO_IPC mà không tốn pin nền.",
      android_step_1: "Cài cả 2 file .apk (chung chữ ký cho kết nối HALO_IPC).",
      android_step_2: "Mở HaloIsland, cấp quyền Vẽ trên ứng dụng khác và Tắt tối ưu pin.",
      android_step_3: "Mở VelunaMusic phát nhạc để đảo tự động đồng bộ.",
      hub_pc_title: "Windows PC",
      release_card_desc:
        "Hai phiên bản Windows 11 x64 dùng chung lõi Rust: Full Edition (Tauri v2 Liquid Glass + Smart Tray) và Lite Edition (Native Rust ~20 MB RAM), kèm mod HaloIsland và SHA-256.",
      edition_full_title: "VelunaMusic Full",
      edition_full_desc: "WebGL Fluid 120fps, FFT Visualizer, Google 1 chạm, Discord RPC, PiP, Crossfade & Smart Tray",
      edition_lite_title: "VelunaMusic Lite",
      edition_lite_desc: "Siêu nhẹ ~20 MB RAM, không WebView2, đủ YouTube Music & HaloIsland IPC",
      pc_windhawk_note:
        "Cài HaloIsland PC: Mở Windhawk → Create a new mod → dán nội dung file HaloIsland.wh.cpp → nhấn Compile Mod.",
      asset_download: "Tải về",
      asset_sha_desc: "Kiểm tra toàn vẹn tệp tải xuống",
      commits_title: "Tiến độ mới nhất trên nhánh main",
      commits_all: "Tất cả ↗",
      footer_note: "Trình phát nhạc mã nguồn mở GPL-3.0 độc lập bởi @siloneedsleep. Chứng thư ký mã Windows miễn phí từ SignPath.io (SignPath Foundation). Không trực thuộc Google hay YouTube.",
      footer_privacy: "Quyền riêng tư",
      footer_terms: "Điều khoản",
    },
    en: {
      nav_features: "Features",
      nav_showcase: "Interface",
      nav_updates: "Updates",
      nav_download: "Download",
      hero_badge_sub: "Rust Native · Liquid Glass",
      hero_title_1: "Windows 11 music,",
      hero_title_2: "crafted in Liquid Glass.",
      hero_lead:
        "A lightweight native Rust YouTube Music desktop client redesigned in Windows 11 Fluent 2 & Liquid Glass — synced live with HaloIsland, millisecond lyrics, and silent GitHub auto-updates.",
      cta_download_win: "Download for Windows x64",
      cta_download_mobile: "Get Android APKs",
      cta_github: "GitHub Source",
      halo_pill_hint: "SMTC & Lyrics Synced",
      mock_search: "Search songs, albums, artists...",
      mock_nav_home: "Home",
      mock_nav_explore: "Explore",
      mock_nav_library: "Library",
      mock_playlists: "PLAYLISTS",
      mood_all: "All",
      mood_focus: "Focus",
      mood_chill: "Chill",
      mood_energy: "Energy",
      mood_sleep: "Sleep",
      mock_quick_picks: "Quick Picks",
      mock_click_hint: "Click a track to preview ambient sync & HaloIsland",
      features_kicker: "PERFORMANCE & VISUAL CRAFT",
      features_title: "Built natively for Windows 11",
      features_sub:
        "From the native Rust audio engine and DWM glass backdrop to the zero-overhead HaloIsland bridge, every layer is tuned for speed and clarity.",
      f1_title: "Shared Rust core, Tauri v2 desktop",
      f1_desc:
        "InnerTube resolution, audio analysis, and AutoMix run in a shared Rust core across Windows (Tauri v2) and Android (Media3 + JNI) without bundling a full Chromium browser.",
      f1_compare: "Typical Electron app",
      f2_title: "WebGL Fluid, 120fps & FFT Visualizer",
      f2_desc:
        "Cover-reactive WebGL fluid mesh canvas, 48-band real-time Rust FFT audio visualizer, 60–120fps spring physics, DWM Mica, and a floating Mini-Player (PiP).",
      f3_title: "HaloIsland Sync & Discord RPC",
      f3_desc:
        "Dual-pipe Named Pipe bridge for both Veluna Full and Lite into HaloIsland, plus live Discord Rich Presence with progress bar, cover art, and action buttons.",
      f4_title: "1-Click Google Sign-In & Auto-Updates",
      f4_desc:
        "Sync Liked Songs, private playlists, albums, and subscriptions via an embedded Google sign-in window, with ListenBrainz/Last.fm scrobbling and GitHub Releases updates.",
      f5_title: "Kinetic Karaoke, Bézier EQ & Crossfade",
      f5_desc:
        "Apple Music-style word-by-word lyrics, 10-band Bézier EQ, Smooth/Bass Swap crossfade, speed & pitch control, sleep timer, and Spotlight (Ctrl+K).",
      f6_title: "Custom Veluna Icon & Avatar",
      f6_desc:
        "Keep the signature rounded blue Veluna emblem or upload your own image to auto-crop and sync across the sidebar, header, and HaloIsland.",
      f6_upload: "Upload image",
      updates_kicker: "UNIFIED ECOSYSTEM DOWNLOAD HUB",
      updates_title: "VelunaMusic & HaloIsland — PC & Android",
      updates_checking: "Syncing latest release metadata from github.com/siloneedsleep/VelunaMusic...",
      hub_android_title: "Android (Mobile Ecosystem)",
      hub_android_desc:
        "Both APKs share the exact same signing certificate for zero-polling AIDL HALO_IPC sync.",
      android_step_1: "Install both .apk files (shared signature enables HALO_IPC).",
      android_step_2: "Open HaloIsland and grant Display over other apps + Unrestricted battery.",
      android_step_3: "Play music in VelunaMusic to sync automatically with the island.",
      hub_pc_title: "Windows PC",
      release_card_desc:
        "Two Windows 11 x64 editions powered by the same Rust core: Full Edition (Tauri v2 Liquid Glass + Smart Tray) and Lite Edition (Native Rust ~20 MB RAM), paired with HaloIsland and SHA-256 checksums.",
      edition_full_title: "VelunaMusic Full",
      edition_full_desc: "WebGL Fluid 120fps, FFT Visualizer, 1-click Google login, Discord RPC, PiP, Crossfade & Smart Tray",
      edition_lite_title: "VelunaMusic Lite",
      edition_lite_desc: "Ultra-light ~20 MB RAM, zero WebView2, full YouTube Music & HaloIsland IPC",
      pc_windhawk_note:
        "Install HaloIsland PC: Open Windhawk → Create a new mod → paste HaloIsland.wh.cpp → click Compile Mod.",
      asset_download: "Download",
      asset_sha_desc: "Verify download integrity",
      commits_title: "Recent commits on main",
      commits_all: "View all ↗",
      footer_note: "Independent GPL-3.0 open-source music client by @siloneedsleep. Free Windows code signing provided by SignPath.io (SignPath Foundation). Not affiliated with Google or YouTube.",
      footer_privacy: "Privacy",
      footer_terms: "Terms",
    },
  };

  const TRACKS = [
    {
      title: "Midnight Horizon",
      artist: "Veluna Sessions",
      duration: 216,
      accent: "#38bdf8",
      accent2: "#2563eb",
      lyricsVi: [
        "Ánh sáng lướt qua lớp kính đêm tĩnh lặng...",
        "Nhịp bass trầm hòa cùng bầu trời xanh sâu...",
        "Giữa khung cửa sổ Windows 11 mờ sương...",
      ],
      lyricsEn: [
        "City light glides across the quiet glass...",
        "Deep cobalt rhythm fades into the night...",
        "Every note synced cleanly to the beat...",
      ],
    },
    {
      title: "Glass Resonance",
      artist: "Silo Acoustic",
      duration: 194,
      accent: "#0ea5e9",
      accent2: "#0369a1",
      lyricsVi: [
        "Từng dải sóng trong trẻo vang lên nhẹ nhàng...",
        "Không gian tập trung không một chút nhiễu động...",
        "Chạm nhẹ phím phát và để dòng nhạc trôi...",
      ],
      lyricsEn: [
        "Crystal harmonics drift through calm air...",
        "Focused silence wrapped in frosted light...",
        "Press play and let the static fade away...",
      ],
    },
    {
      title: "Nocturne Rain",
      artist: "Hanoi Lo-Fi",
      duration: 242,
      accent: "#2dd4bf",
      accent2: "#0284c7",
      lyricsVi: [
        "Mưa rơi khe khẽ ngoài hiên phố muộn...",
        "Tách cà phê ấm cùng giai điệu dịu êm...",
        "Góc bàn làm việc sáng dịu ánh đèn đêm...",
      ],
      lyricsEn: [
        "Soft midnight rain along the quiet street...",
        "Warm lo-fi chords keep the desk alive...",
        "Drifting smoothly into the early hours...",
      ],
    },
  ];

  let currentLang = "vi";
  let trackIdx = 0;
  let playing = true;
  let progress = 0.36;

  function formatSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? "0" : ""}${r}`;
  }

  function applyLanguage(lang) {
    currentLang = lang;
    document.documentElement.lang = lang;
    const dict = I18N[lang] || I18N.vi;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (dict[key]) el.textContent = dict[key];
    });
    const toggle = document.getElementById("lang-toggle");
    if (toggle) {
      toggle.textContent = lang === "vi" ? "EN" : "VI";
      toggle.setAttribute("aria-pressed", String(lang === "en"));
    }
    syncTrackUi();
    document.dispatchEvent(new CustomEvent("veluna-language", { detail: { lang } }));
  }

  function syncTrackUi() {
    const t = TRACKS[trackIdx];
    const root = document.documentElement;
    root.style.setProperty("--track-accent", t.accent);
    root.style.setProperty("--track-accent-2", t.accent2);

    const dockTitle = document.getElementById("dock-title");
    const dockArtist = document.getElementById("dock-artist");
    const haloTitle = document.getElementById("halo-track-title");
    const haloLyric = document.getElementById("halo-track-lyric");
    const dockTime = document.getElementById("dock-time");
    const dockFill = document.getElementById("dock-scrubber-fill");
    const haloFill = document.getElementById("halo-comet-fill");
    const scrubber = document.getElementById("dock-scrubber");

    if (dockTitle) dockTitle.textContent = t.title;
    if (dockArtist) dockArtist.textContent = t.artist;
    if (haloTitle) haloTitle.textContent = t.title;

    const lines = currentLang === "en" ? t.lyricsEn : t.lyricsVi;
    const lineIdx = Math.min(lines.length - 1, Math.floor(progress * lines.length));
    if (haloLyric) haloLyric.textContent = lines[lineIdx];

    const pct = Math.max(0, Math.min(100, progress * 100));
    if (dockFill) dockFill.style.width = `${pct.toFixed(1)}%`;
    if (haloFill) haloFill.style.width = `${pct.toFixed(1)}%`;
    if (scrubber) scrubber.setAttribute("aria-valuenow", String(Math.round(pct)));
    if (dockTime) dockTime.textContent = `${formatSec(t.duration * progress)} / ${formatSec(t.duration)}`;

    document.querySelectorAll(".track-card").forEach((card) => {
      const idx = Number(card.getAttribute("data-track-idx"));
      card.classList.toggle("is-active", idx === trackIdx);
    });
  }

  function syncPlayState() {
    const vinyl = document.getElementById("halo-vinyl");
    const eq = document.getElementById("halo-eq");
    const icon = document.getElementById("dock-play-icon");
    if (vinyl) vinyl.classList.toggle("is-paused", !playing);
    if (eq) eq.classList.toggle("is-paused", !playing);
    if (icon) {
      icon.innerHTML = playing
        ? '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>'
        : '<path d="M8 5v14l11-7z"/>';
    }
  }

  const langBtn = document.getElementById("lang-toggle");
  if (langBtn) {
    langBtn.addEventListener("click", () => {
      applyLanguage(currentLang === "vi" ? "en" : "vi");
    });
  }

  const menuBtn = document.getElementById("nav-menu-btn");
  const drawer = document.getElementById("mobile-drawer");
  if (menuBtn && drawer) {
    menuBtn.addEventListener("click", () => {
      const open = drawer.hidden;
      drawer.hidden = !open;
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    drawer.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        drawer.hidden = true;
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  const haloPill = document.getElementById("halo-pill");
  if (haloPill) {
    haloPill.addEventListener("click", () => {
      const expanded = !haloPill.classList.contains("is-expanded");
      haloPill.classList.toggle("is-expanded", expanded);
      haloPill.setAttribute("aria-expanded", String(expanded));
      const panel = document.getElementById("halo-pill-expand");
      if (panel) panel.setAttribute("aria-hidden", String(!expanded));
    });
  }

  document.querySelectorAll(".track-card").forEach((card) => {
    card.addEventListener("click", () => {
      trackIdx = Number(card.getAttribute("data-track-idx")) || 0;
      progress = 0.14;
      playing = true;
      syncPlayState();
      syncTrackUi();
    });
  });

  const playBtn = document.getElementById("dock-play");
  if (playBtn) {
    playBtn.addEventListener("click", () => {
      playing = !playing;
      syncPlayState();
    });
  }

  const prevBtn = document.getElementById("dock-prev");
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      trackIdx = (trackIdx + TRACKS.length - 1) % TRACKS.length;
      progress = 0.12;
      playing = true;
      syncPlayState();
      syncTrackUi();
    });
  }

  const nextBtn = document.getElementById("dock-next");
  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      trackIdx = (trackIdx + 1) % TRACKS.length;
      progress = 0.12;
      playing = true;
      syncPlayState();
      syncTrackUi();
    });
  }

  const likeBtn = document.getElementById("dock-like");
  if (likeBtn) {
    likeBtn.addEventListener("click", () => {
      const liked = !likeBtn.classList.contains("is-liked");
      likeBtn.classList.toggle("is-liked", liked);
      likeBtn.setAttribute("aria-pressed", String(liked));
    });
  }

  const scrubber = document.getElementById("dock-scrubber");
  if (scrubber) {
    scrubber.addEventListener("click", (e) => {
      const rect = scrubber.getBoundingClientRect();
      progress = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      syncTrackUi();
    });
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion) {
    window.setInterval(() => {
      if (!playing || document.hidden) return;
      progress += 0.004;
      if (progress >= 1) {
        progress = 0;
        trackIdx = (trackIdx + 1) % TRACKS.length;
      }
      syncTrackUi();
    }, 1000);

    document.querySelectorAll(".sheen-interactive").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const rect = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        el.style.setProperty("--my", `${e.clientY - rect.top}px`);
      });
    });
  }

  const revealEls = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && !reducedMotion) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  syncPlayState();
  syncTrackUi();
})();
