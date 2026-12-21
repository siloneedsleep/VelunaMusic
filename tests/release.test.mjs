import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../site/release.js", import.meta.url), "utf8");
const ORIGIN = "https://github.com";
const REPO = "siloneedsleep/VelunaMusic";
const base = `${ORIGIN}/${REPO}/releases/download/v1.1.0/`;

async function render({ latest, mobile, commits, lang = "vi" }) {
  const elements = new Map();
  function makeEl(id = "") {
    return {
      id,
      href: "",
      textContent: "",
      className: "",
      target: "",
      rel: "",
      children: [],
      replaceChildren(...nodes) {
        this.children = [...nodes];
      },
      append(...nodes) {
        this.children.push(...nodes);
      },
    };
  }
  function getEl(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  }
  const listeners = new Map();
  const doc = {
    documentElement: { lang },
    getElementById: getEl,
    createElement: (tag) => makeEl(tag),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
  };
  const fetchImpl = async (url) => {
    const pick = url.includes("/releases/tags/mobile-latest")
      ? mobile
      : url.includes("/commits")
        ? commits
        : latest;
    const status = pick?.status ?? 404;
    return {
      status,
      ok: status >= 200 && status < 300,
      json: async () => pick?.data ?? null,
    };
  };

  await vm.runInNewContext(
    "(async () => {\n" + source + "\nawait __velunaReleaseReady;\n})()",
    { document: doc, AbortSignal, fetch: fetchImpl, Intl, Date, Promise, Array }
  );

  return { getEl, doc, listeners };
}

test("hydrates PC latest release, mobile-latest APKs, commits, and language switch", async () => {
  const { getEl, doc, listeners } = await render({
    latest: {
      status: 200,
      data: {
        tag_name: "v1.1.0",
        published_at: "2026-12-19T08:00:00Z",
        assets: [
          {
            name: "VelunaMusic-Windows-x64.exe",
            size: 12 * 1024 * 1024,
            browser_download_url: base + "VelunaMusic-Windows-x64.exe",
          },
          {
            name: "SHA256SUMS.txt",
            size: 256,
            browser_download_url: base + "SHA256SUMS.txt",
          },
        ],
      },
    },
    mobile: {
      status: 200,
      data: {
        tag_name: "mobile-latest",
        published_at: "2026-12-19T09:00:00Z",
        assets: [
          { name: "VelunaMusic-debug.apk", size: 15 * 1024 * 1024 },
          { name: "HaloIsland-debug.apk", size: 8 * 1024 * 1024 },
        ],
      },
    },
    commits: {
      status: 200,
      data: [
        {
          sha: "abcdef1234567890",
          html_url: `${ORIGIN}/${REPO}/commit/abcdef1`,
          commit: {
            message: "feat: sync release hub\nextra body",
            author: { date: "2026-12-19T08:30:00Z" },
          },
        },
      ],
    },
  });

  assert.equal(getEl("hero-version-tag").textContent, "v1.1.0 · Windows x64");
  assert.equal(getEl("latest-tag").textContent, "v1.1.0");
  assert.equal(getEl("hero-download-meta").textContent, "12.0 MB");
  assert.equal(getEl("asset-win-meta").textContent, "Windows 11 x64 · 12.0 MB");
  assert.equal(getEl("asset-sha-link").href, base + "SHA256SUMS.txt");
  assert.equal(getEl("mobile-tag").textContent, "mobile-latest");
  assert.equal(getEl("asset-android-veluna-meta").textContent, "Android 9+ · 15.0 MB · HALO_IPC");
  assert.equal(getEl("asset-android-halo-meta").textContent, "Android 9+ · 8.0 MB · Liquid Glass");
  assert.equal(getEl("commit-list").children.length, 1);
  assert.equal(getEl("commit-list").children[0].children[0].textContent, "abcdef1");
  assert.match(getEl("release-status-line").textContent, /v1\.1\.0/);

  doc.documentElement.lang = "en";
  for (const fn of listeners.get("veluna-language") || []) fn();
  assert.match(getEl("release-status-line").textContent, /Synced with v1\.1\.0/);
});

test("rejects foreign SHA256SUMS URLs and shows fallback status on GitHub API failure", async () => {
  const foreign = await render({
    latest: {
      status: 200,
      data: {
        tag_name: "v1.1.0",
        published_at: "2026-12-19T08:00:00Z",
        assets: [
          {
            name: "SHA256SUMS.txt",
            size: 128,
            browser_download_url: "https://evil.example/SHA256SUMS.txt",
          },
        ],
      },
    },
    mobile: { status: 404, data: null },
    commits: { status: 404, data: null },
  });
  assert.equal(foreign.getEl("asset-sha-link").href, "");

  const failed = await render({
    latest: { status: 404, data: null },
    mobile: { status: 404, data: null },
    commits: { status: 404, data: null },
  });
  assert.match(failed.getEl("release-status-line").textContent, /\/downloads\//);
});
