import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();

function readUtf8(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add(...names) {
      for (const name of names) set.add(name);
    },
    remove(...names) {
      for (const name of names) set.delete(name);
    },
    toggle(name, force) {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
    contains(name) {
      return set.has(name);
    },
    values() {
      return [...set];
    },
  };
}

function makeElement(tag = "div", attrs = {}) {
  const listeners = new Map();
  const classNames = attrs.class ? attrs.class.split(/\s+/).filter(Boolean) : [];
  const dataset = { ...(attrs.dataset || {}) };
  const attrMap = new Map(Object.entries(attrs.raw || {}));
  const styleProps = new Map();
  return {
    tagName: tag.toUpperCase(),
    id: attrs.id || "",
    href: attrs.href || "",
    textContent: attrs.textContent || "",
    innerHTML: "",
    hidden: Boolean(attrs.hidden),
    dataset,
    classList: makeClassList(classNames),
    children: [],
    style: {
      width: "",
      setProperty(k, v) {
        styleProps.set(k, v);
      },
      getPropertyValue(k) {
        return styleProps.get(k) || "";
      },
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k === "href") this.href = String(v);
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = String(v);
      }
    },
    getAttribute(k) {
      if (attrMap.has(k)) return attrMap.get(k);
      if (k === "href") return this.href;
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        if (camel in this.dataset) return this.dataset[camel];
      }
      return null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(event) {
      const ev = typeof event === "string" ? { type: event } : event;
      for (const fn of listeners.get(ev.type) || []) fn(ev);
    },
    querySelectorAll() {
      return [];
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 100, height: 10 };
    },
  };
}

test("site CNAME, HTML structure, CSP compliance, downloads, and legal disclosures", () => {
  const cname = readUtf8("site/CNAME").trim();
  assert.equal(cname, "veluna.siloneedsleep.xyz");

  const html = readUtf8("site/index.html");
  assert.match(html, /id="release-status-line"/);
  assert.match(html, /href="\/downloads\/VelunaMusic-PC\.exe"/);
  assert.match(html, /href="\/downloads\/VelunaMusic-Lite-PC\.exe"/);
  assert.match(html, /href="\/downloads\/VelunaMusic-Android\.apk"/);
  assert.match(html, /href="\/downloads\/HaloIsland-Android\.apk"/);
  assert.match(html, /href="\/downloads\/HaloIsland\.wh\.cpp"/);
  assert.match(html, /<script src="\/release\.js" type="module"><\/script>/);
  assert.match(html, /<script src="\/app\.js" defer><\/script>/);
  assert.match(html, /\/artwork\.webp/);
  assert.match(html, /@siloneedsleep/);
  assert.match(html, /Tauri v2/);
  assert.equal(/\begui\b/i.test(html), false);

  for (const page of ["site/index.html", "site/privacy.html", "site/terms.html", "site/callback.html", "site/watch.html"]) {
    const docHtml = readUtf8(page);
    assert.equal(/\sstyle="/i.test(docHtml), false, `${page} must not have inline style attributes`);
    const scripts = [...docHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (const [, attrs, body] of scripts) {
      assert.match(attrs, /\bsrc="/i);
      assert.equal(body.trim(), "");
    }
  }

  for (const page of ["site/index.html", "site/privacy.html", "site/terms.html"]) {
    const docHtml = readUtf8(page);
    assert.match(docHtml, /href="\/privacy"/);
    assert.match(docHtml, /href="\/terms"/);
    assert.match(docHtml, /SignPath\.io/);
    assert.match(docHtml, /SignPath Foundation/);
  }

  for (const doc of ["README.md", "README.vi.md"]) {
    const content = readUtf8(doc);
    assert.match(content, /SignPath\.io/i);
    assert.match(content, /SignPath Foundation/i);
    assert.match(content, /\/privacy/);
    assert.match(content, /\/terms/);
  }

  const privacyHtml = readUtf8("site/privacy.html");
  assert.match(privacyHtml, /Windows Credential Manager/);
  assert.match(privacyHtml, /Android Keystore/);
  assert.match(privacyHtml, /SHA-256/);
  assert.match(privacyHtml, /spotify-link/);
  assert.match(privacyHtml, /truongthinhdo61@gmail\.com/);

  const termsHtml = readUtf8("site/terms.html");
  assert.match(termsHtml, /GNU General Public License v3\.0/);
  assert.match(termsHtml, /github\.com\/siloneedsleep\/VelunaMusic/);
  assert.match(termsHtml, /Google, YouTube/);

  const css = readUtf8("site/style.css");
  assert.match(css, /\.return-page\b/);
  assert.match(css, /\.video-page\b/);
  assert.match(css, /\.return-page \.cta\b/);
  assert.match(css, /backdrop-filter:/);
  assert.match(css, /\.vol-bar \.vol-fill\b/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/);

  const hubCss = readUtf8("site/hub.css");
  assert.match(hubCss, /\.hub-grid\b/);

  const vercel = JSON.parse(readUtf8("site/vercel.json"));
  assert.equal(vercel.cleanUrls, true);
  assert.ok(vercel.rewrites.some((r) => r.source === "/privacy" && r.destination === "/privacy.html"));
  assert.ok(vercel.rewrites.some((r) => r.source === "/terms" && r.destination === "/terms.html"));
  assert.equal(
    vercel.rewrites.some((r) => String(r.destination).includes("raw.githubusercontent.com")),
    false
  );
  assert.ok(vercel.redirects.some((r) => r.source === "/downloads/VelunaMusic-PC.exe"));
  assert.ok(vercel.redirects.some((r) => r.source === "/downloads/VelunaMusic-Lite-PC.exe"));
  assert.ok(vercel.redirects.some((r) => r.source === "/downloads/VelunaMusic-Android.apk"));
  assert.ok(vercel.redirects.some((r) => r.source === "/downloads/HaloIsland-Android.apk"));
  assert.ok(vercel.headers.some((h) => h.source === "/(.*)" && h.headers.some((x) => x.key === "Content-Security-Policy")));

  assert.equal(fs.existsSync(path.join(ROOT, "site/downloads/HaloIsland.wh.cpp")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "site/downloads/halo-island-en.wh.cpp")), true);
});

test("site/app.js handles vi/en i18n, HaloIsland pill expand, track switching, and reduced-motion reveal", () => {
  const code = readUtf8("site/app.js");

  const ids = new Map([
    ["lang-toggle", makeElement("button", { id: "lang-toggle", textContent: "EN" })],
    ["nav-menu-btn", makeElement("button", { id: "nav-menu-btn" })],
    ["mobile-drawer", makeElement("div", { id: "mobile-drawer", hidden: true })],
    ["halo-pill", makeElement("button", { id: "halo-pill" })],
    ["halo-pill-expand", makeElement("div", { id: "halo-pill-expand" })],
    ["halo-vinyl", makeElement("div", { id: "halo-vinyl" })],
    ["halo-eq", makeElement("div", { id: "halo-eq" })],
    ["halo-track-title", makeElement("span", { id: "halo-track-title" })],
    ["halo-track-lyric", makeElement("span", { id: "halo-track-lyric" })],
    ["halo-comet-fill", makeElement("div", { id: "halo-comet-fill" })],
    ["dock-title", makeElement("strong", { id: "dock-title" })],
    ["dock-artist", makeElement("span", { id: "dock-artist" })],
    ["dock-time", makeElement("span", { id: "dock-time" })],
    ["dock-scrubber", makeElement("div", { id: "dock-scrubber" })],
    ["dock-scrubber-fill", makeElement("div", { id: "dock-scrubber-fill" })],
    ["dock-play", makeElement("button", { id: "dock-play" })],
    ["dock-play-icon", makeElement("svg", { id: "dock-play-icon" })],
    ["dock-prev", makeElement("button", { id: "dock-prev" })],
    ["dock-next", makeElement("button", { id: "dock-next" })],
    ["dock-like", makeElement("button", { id: "dock-like", class: "is-liked" })],
  ]);

  const trackCards = [0, 1, 2].map((idx) =>
    makeElement("button", {
      class: idx === 0 ? "track-card is-active" : "track-card",
      raw: { "data-track-idx": String(idx) },
    })
  );

  const i18nElements = [
    makeElement("span", { raw: { "data-i18n": "cta_download_win" } }),
    makeElement("h3", { raw: { "data-i18n": "f1_title" } }),
  ];

  const revealElements = [makeElement("div", { raw: { "data-reveal": "" } })];

  const docElement = makeElement("html");
  docElement.lang = "vi";

  const dispatchedEvents = [];
  const doc = {
    documentElement: docElement,
    hidden: false,
    getElementById(id) {
      return ids.get(id) || null;
    },
    querySelectorAll(sel) {
      if (sel === "[data-i18n]") return i18nElements;
      if (sel === ".track-card") return trackCards;
      if (sel === ".sheen-interactive") return [];
      if (sel === "[data-reveal]") return revealElements;
      return [];
    },
    dispatchEvent(ev) {
      dispatchedEvents.push(ev);
    },
  };

  class CustomEventPolyfill {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  const sandbox = {
    window: null,
    document: doc,
    CustomEvent: CustomEventPolyfill,
    matchMedia() {
      return { matches: true };
    },
    setInterval() {
      throw new Error("setInterval should not run under prefers-reduced-motion");
    },
    Math,
    Number,
    String,
  };
  sandbox.window = sandbox;

  vm.runInNewContext(code, sandbox);

  assert.equal(revealElements[0].classList.contains("is-visible"), true);
  assert.equal(ids.get("dock-title").textContent, "Midnight Horizon");

  ids.get("halo-pill").dispatchEvent("click");
  assert.equal(ids.get("halo-pill").classList.contains("is-expanded"), true);
  assert.equal(ids.get("halo-pill").getAttribute("aria-expanded"), "true");

  ids.get("dock-next").dispatchEvent("click");
  assert.equal(ids.get("dock-title").textContent, "Glass Resonance");
  assert.equal(trackCards[1].classList.contains("is-active"), true);

  ids.get("dock-play").dispatchEvent("click");
  assert.equal(ids.get("halo-vinyl").classList.contains("is-paused"), true);

  ids.get("lang-toggle").dispatchEvent("click");
  assert.equal(docElement.lang, "en");
  assert.equal(ids.get("lang-toggle").textContent, "VI");
  assert.equal(i18nElements[0].textContent, "Download for Windows x64");
  assert.equal(i18nElements[1].textContent, "Shared Rust core, Tauri v2 desktop");
  assert.equal(dispatchedEvents.at(-1)?.type, "veluna-language");
});
