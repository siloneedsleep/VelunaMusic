const REPO = "siloneedsleep/VelunaMusic";
const RELEASES_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const MOBILE_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/tags/mobile-latest`;
const COMMITS_URL = `https://api.github.com/repos/${REPO}/commits?per_page=5`;

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function formatDate(iso, lang) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "vi-VN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

let cachedRelease = null;
let cachedMobile = null;
let cachedCommits = null;
let loadError = false;

function renderRelease() {
  const lang = document.documentElement.lang === "en" ? "en" : "vi";
  const statusEl = document.getElementById("release-status-line");
  const heroTag = document.getElementById("hero-version-tag");
  const heroDate = document.getElementById("hero-release-date");
  const heroMeta = document.getElementById("hero-download-meta");
  const latestTag = document.getElementById("latest-tag");
  const latestDate = document.getElementById("latest-date");
  const winMeta = document.getElementById("asset-win-meta");
  const winLiteMeta = document.getElementById("asset-win-lite-meta");
  const shaLink = document.getElementById("asset-sha-link");
  const mobileTag = document.getElementById("mobile-tag");
  const mobileDate = document.getElementById("mobile-date");
  const androidVelunaMeta = document.getElementById("asset-android-veluna-meta");
  const androidHaloMeta = document.getElementById("asset-android-halo-meta");

  if (cachedRelease) {
    const tag = cachedRelease.tag_name || "v2.1.0";
    const pub = formatDate(cachedRelease.published_at, lang);
    const assets = Array.isArray(cachedRelease.assets) ? cachedRelease.assets : [];
    const winAsset =
      assets.find((a) => !/lite/i.test(a.name) && /windows.*\.exe$/i.test(a.name) && a.size > 0) ||
      assets.find((a) => !/lite/i.test(a.name) && /\.exe$/i.test(a.name) && a.size > 0);
    const winLiteAsset = assets.find((a) => /lite.*\.exe$/i.test(a.name) && a.size > 0);
    const shaAsset = assets.find((a) => /sha256/i.test(a.name));

    if (heroTag) heroTag.textContent = `${tag} · Windows x64`;
    if (heroDate) heroDate.textContent = pub;
    if (latestTag) latestTag.textContent = tag;
    if (latestDate) latestDate.textContent = pub;

    if (winAsset) {
      const sizeStr = formatBytes(winAsset.size);
      if (heroMeta) heroMeta.textContent = sizeStr || "EXE";
      if (winMeta) winMeta.textContent = `Windows 11 x64 · ${sizeStr}`;
    }

    if (winLiteAsset && winLiteMeta) {
      const liteSize = formatBytes(winLiteAsset.size);
      winLiteMeta.textContent = `Windows 11 x64 · ${liteSize} · Native Rust`;
    }

    if (
      shaAsset &&
      shaLink &&
      typeof shaAsset.browser_download_url === "string" &&
      shaAsset.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`)
    ) {
      shaLink.href = shaAsset.browser_download_url;
    }

    if (statusEl) {
      statusEl.textContent =
        lang === "en"
          ? `Synced with ${tag} (PC) and mobile-latest (Android), updated ${pub}.`
          : `Đồng bộ trực tiếp với bản ${tag} (PC) và mobile-latest (Android), cập nhật ${pub}.`;
    }
  } else if (loadError && statusEl) {
    statusEl.textContent =
      lang === "en"
        ? "Could not reach GitHub API right now. All direct /downloads/ links remain active."
        : "Tạm thời chưa gọi được GitHub API. Mọi liên kết tải trực tiếp /downloads/ vẫn hoạt động bình thường.";
  }

  if (cachedMobile) {
    const mPub = formatDate(cachedMobile.published_at, lang);
    const mAssets = Array.isArray(cachedMobile.assets) ? cachedMobile.assets : [];
    const velunaApk = mAssets.find((a) => /veluna.*\.apk$/i.test(a.name));
    const haloApk = mAssets.find((a) => /halo.*\.apk$/i.test(a.name));

    if (mobileTag) mobileTag.textContent = cachedMobile.tag_name || "mobile-latest";
    if (mobileDate) mobileDate.textContent = mPub;
    if (velunaApk && androidVelunaMeta) {
      androidVelunaMeta.textContent = `Android 9+ · ${formatBytes(velunaApk.size)} · HALO_IPC`;
    }
    if (haloApk && androidHaloMeta) {
      androidHaloMeta.textContent = `Android 9+ · ${formatBytes(haloApk.size)} · Liquid Glass`;
    }
  }

  if (cachedCommits && cachedCommits.length > 0) {
    const list = document.getElementById("commit-list");
    if (list) {
      list.replaceChildren();
      for (const item of cachedCommits.slice(0, 5)) {
        const li = document.createElement("li");
        li.className = "commit-item";

        const sha = document.createElement("a");
        sha.className = "commit-sha mono";
        sha.href = item.html_url;
        sha.target = "_blank";
        sha.rel = "noopener";
        sha.textContent = (item.sha || "").slice(0, 7);

        const body = document.createElement("div");
        body.className = "commit-body";

        const title = document.createElement("strong");
        title.textContent = (item.commit?.message || "").split("\n")[0];

        const meta = document.createElement("span");
        meta.className = "mono";
        meta.textContent = formatDate(item.commit?.author?.date, lang);

        body.append(title, meta);
        li.append(sha, body);
        list.append(li);
      }
    }
  }
}

document.addEventListener("veluna-language", renderRelease);

async function hydrateGitHub() {
  const [relRes, mobRes, comRes] = await Promise.allSettled([
    fetch(RELEASES_URL, { signal: AbortSignal.timeout(8000) }),
    fetch(MOBILE_RELEASE_URL, { signal: AbortSignal.timeout(8000) }),
    fetch(COMMITS_URL, { signal: AbortSignal.timeout(8000) }),
  ]);

  if (relRes.status === "fulfilled" && relRes.value.ok) {
    try {
      cachedRelease = await relRes.value.json();
    } catch {
      loadError = true;
    }
  } else {
    loadError = true;
  }

  if (mobRes.status === "fulfilled" && mobRes.value.ok) {
    try {
      cachedMobile = await mobRes.value.json();
    } catch {
      cachedMobile = null;
    }
  }

  if (comRes.status === "fulfilled" && comRes.value.ok) {
    try {
      const data = await comRes.value.json();
      if (Array.isArray(data)) cachedCommits = data;
    } catch {
      cachedCommits = null;
    }
  }

  renderRelease();
}

const __velunaReleaseReady = hydrateGitHub();
