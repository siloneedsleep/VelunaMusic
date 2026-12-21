import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const uiDir = path.resolve("ui");
const readUi = name => fs.readFileSync(path.join(uiDir, name), "utf8");

function makeNode(tag, attrs = {}) {
  const listeners = new Map();
  const classes = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
  const attrMap = new Map(Object.entries(attrs));
  const node = {
    tagName: tag.toUpperCase(),
    id: attrs.id || "",
    dataset: { ...(attrs.dataset || {}) },
    hidden: Boolean(attrs.hidden),
    disabled: Boolean(attrs.disabled),
    open: false,
    checked: false,
    value: "",
    textContent: "",
    src: "",
    children: [],
    get childNodes() { return this.children; },
    parentNode: null,
    style: {
      props: new Map(),
      setProperty(k, v) { this.props.set(k, v); },
      removeProperty(k) { this.props.delete(k); }
    },
    classList: {
      add(...xs) { xs.forEach(x => classes.add(x)); },
      remove(...xs) { xs.forEach(x => classes.delete(x)); },
      contains(x) { return classes.has(x); },
      toggle(x, force) {
        if (force === undefined) {
          if (classes.has(x)) { classes.delete(x); return false; }
          classes.add(x); return true;
        }
        if (force) classes.add(x); else classes.delete(x);
        return Boolean(force);
      }
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k === "open") this.open = true;
    },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    removeAttribute(k) {
      attrMap.delete(k);
      if (k === "open") this.open = false;
    },
    hasAttribute(k) { return attrMap.has(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(event) {
      const ev = typeof event === "string" ? { type: event } : event;
      ev.target ||= node;
      ev.stopPropagation ||= () => { ev._stopped = true; };
      for (const fn of listeners.get(ev.type) || []) fn(ev);
      return true;
    },
    showModal() {
      if (this.open) throw new Error("InvalidStateError");
      this.open = true;
      this.hidden = false;
    },
    close() {
      this.open = false;
      this.dispatchEvent({ type: "close" });
    },
    getAnimations() { return []; },
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === node) return true;
        cur = cur.parentNode;
      }
      return false;
    },
    closest(selector) {
      let cur = node;
      while (cur) {
        if (selector === "[data-action]" && cur.dataset?.action) return cur;
        if (selector === "[data-mobile-tab]" && cur.dataset?.mobileTab) return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    append(...kids) {
      for (const k of kids) {
        if (k && typeof k === "object") {
          k.parentNode = node;
          this.children.push(k);
        }
      }
    },
    replaceChildren(...kids) {
      this.children = [];
      this.append(...kids);
    },
    focus() {},
    scrollIntoView() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 40, height: 40, right: 40, bottom: 40 }; },
    click(doc) {
      const ev = { type: "click", target: node, stopPropagation() { this._stopped = true; } };
      this.onclick?.(ev);
      if (!ev._stopped) {
        let cur = node;
        while (cur) {
          cur.dispatchEvent(ev);
          if (ev._stopped) break;
          cur = cur.parentNode;
        }
        if (!ev._stopped && doc) doc.dispatchEvent(ev);
      }
    }
  };
  return node;
}

function buildInteractiveHarness() {
  const nodes = new Map();
  const docListeners = new Map();
  const winListeners = new Map();
  const reg = (id, tag = "button", attrs = {}) => {
    const n = makeNode(tag, { id, ...attrs });
    nodes.set(id, n);
    return n;
  };

  const body = makeNode("body");
  body.classList.add("platform-android");

  const connectOpen = reg("connect-open", "button", { dataset: { action: "open-connect" } });
  const mobileMore = reg("mobile-more", "button", { dataset: { action: "toggle-mobile-more" } });
  const toolsMenu = reg("header-tools-menu", "div");
  const topbarEq = reg("topbar-eq", "button", { dataset: { action: "open-eq" } });
  const djBtn = reg("dj", "button", { dataset: { action: "open-dj" } });
  const settingsBtn = reg("settings", "button", { dataset: { action: "open-settings" } });
  const nowPanelToggle = reg("now-panel-toggle", "button", { dataset: { action: "toggle-right-panel" } });
  const accountBtn = reg("account", "button", { dataset: { action: "open-account" } });
  toolsMenu.append(topbarEq, djBtn, settingsBtn, nowPanelToggle, accountBtn);

  const homeAvatar = reg("home-avatar", "button", { dataset: { action: "open-account" } });
  const nowPanelClose = reg("now-panel-close", "button", { dataset: { action: "close-right-panel" } });
  const nowSheetClose = reg("now-sheet-close", "button", { dataset: { action: "close-now-sheet" } });
  const nowDevicePill = reg("now-device-pill", "button", { dataset: { action: "open-connect" } });
  const eqOpen = reg("eq-open", "button", { dataset: { action: "open-eq" } });
  const prefsOpenEq = reg("prefs-open-eq", "button", { dataset: { action: "open-eq" } });
  const miniBar = reg("mini-bar", "section");
  const miniExpand = reg("mini-expand", "button", { dataset: { action: "expand-now-sheet" } });
  const miniConnect = reg("mini-connect", "button", { dataset: { action: "open-connect" } });
  const nearbyBtn = reg("nearby", "button", { dataset: { action: "open-nearby" } });

  const prefsDlg = reg("prefs", "dialog");
  const accountDlg = reg("account-dialog", "dialog");
  const connectDlg = reg("connect-dialog", "dialog");
  const eqDlg = reg("eq-dialog", "dialog");
  const djDlg = reg("dj-dialog", "dialog");
  const nearbyDlg = reg("nearby-dialog", "dialog");
  const upgradeDlg = reg("upgrade", "dialog");
  connectDlg.append(nearbyBtn);

  const railHome = makeNode("button", { dataset: { view: "home" } });
  const railAll = makeNode("button", { dataset: { view: "all" } });
  const railButtons = [railHome, railAll];

  const mobileNav = reg("mobile-bottom-nav", "nav");
  const tabHome = makeNode("button", { dataset: { mobileTab: "home" } });
  const tabSearch = makeNode("button", { dataset: { mobileTab: "search" } });
  const tabLibrary = makeNode("button", { dataset: { mobileTab: "library" } });
  const mobileTabs = [tabHome, tabSearch, tabLibrary];
  mobileNav.append(tabHome, tabSearch, tabLibrary);

  const extraIds = [
    "done", "check", "color", "background", "reset", "prefs-offline-summary", "prefs-offline-clear",
    "cover", "mini-cover", "mini-play", "mini-next", "mini-title", "mini-meta", "mini-progress-fill",
    "title", "now-artist", "now-playing", "now-queue-btn", "now-desktop-queue", "collapse-mini",
    "now-favorite", "now-shuffle", "now-repeat", "now-offline", "now-offline-remove",
    "now-source-badge", "now-quality-badge", "now-source-header", "now-device-label",
    "seek", "elapsed", "duration", "play", "prev", "next", "audio", "list", "message",
    "query", "query-clear", "library-heading", "home-shelves", "home-ytm", "home-local",
    "home-quick-grid", "home-moods", "home-detail", "unified-search", "unified-detail",
    "unified-local-list", "unified-local-count", "unified-ytm-list", "unified-ytm-count",
    "unified-ytm-filters", "library-filter-bar", "library-filter-chips", "library-layout-toggle",
    "now-up-next", "now-up-next-list", "now-up-next-all", "nav-back", "nav-forward",
    "add", "close-account", "cloud-actions", "credentials", "signed-in", "account-email",
    "account-devices", "account-status", "account-avatar-label", "connect-close", "connect-active",
    "connect-cloud-list", "connect-lan-list", "connect-listen-toggle", "connect-refresh",
    "connect-status", "connect-remote-strip", "connect-remote-name", "connect-remote-play",
    "connect-remote-prev", "connect-remote-next", "connect-remote-shuffle", "connect-remote-repeat",
    "connect-remote-volume", "remote-listen", "remote-device", "remote-controls", "remote-status",
    "remote-seek", "remote-volume", "remote-queue", "remote-conflict", "remote-reselect",
    "remote-discard", "login-form", "email", "password", "signup", "logout", "refresh-devices",
    "transfer", "transfer-title", "transfer-track", "accept-transfer", "decline-transfer",
    "push-theme", "pull-theme", "spotify-profile", "spotify-link", "spotify-open", "spotify-unlink",
    "spotify-status", "spotify-return-url", "spotify-paste", "spotify-permissions",
    "eq-close", "eq-enabled", "eq-normalize", "eq-norm-gain", "eq-reset", "eq-presets", "eq-bands", "eq-status",
    "dj-album", "dj-play-album", "dj-folder", "dj-enabled", "dj-style", "mix-seconds",
    "dj-provider", "dj-model", "dj-key", "dj-limit", "dj-ai", "dj-forget", "dj-save", "dj-close", "dj-status",
    "nearby-pc", "nearby-phone", "nearby-ip", "nearby-start", "nearby-stop", "nearby-invitation",
    "nearby-qr", "nearby-copy", "nearby-confirm", "nearby-phone-name", "nearby-accept", "nearby-deny",
    "nearby-scan", "nearby-code", "nearby-pair", "nearby-target", "nearby-action", "nearby-tracks",
    "nearby-send", "nearby-cancel", "nearby-status", "nearby-progress", "nearby-forget", "nearby-close", "nearby-drop",
    "update-banner", "update-banner-text", "update-download-link", "update-dismiss", "update-status",
    "install", "later", "version", "discord-rpc-row", "discord-rpc-enabled", "dynamic-cover-bg",
    "mini-player", "tray-player", "window-tools", "open-lyrics", "lyrics-expand"
  ];
  for (const id of extraIds) {
    if (!nodes.has(id)) reg(id, "div");
  }

  const document = {
    body,
    hidden: false,
    activeElement: null,
    getElementById(id) {
      if (!nodes.has(id)) reg(id, "div");
      return nodes.get(id);
    },
    createElement(tag) { return makeNode(tag); },
    createDocumentFragment() { return makeNode("fragment"); },
    querySelector(sel) {
      if (sel === ".collection") return makeNode("section");
      return null;
    },
    querySelectorAll(sel) {
      if (sel === ".library-rail button" || sel === "[data-view]") return railButtons;
      if (sel === "[data-mobile-tab]") return mobileTabs;
      if (sel === "dialog[open]") return [...nodes.values()].filter(n => n.tagName === "DIALOG" && n.open);
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      for (const fn of docListeners.get(ev.type) || []) fn(ev);
    }
  };

  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); }
  };

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    JSON,
    Promise,
    URL,
    Event: class { constructor(t) { this.type = t; } },
    Option: class { constructor(text, value) { this.textContent = text; this.value = value; } },
    document,
    localStorage,
    navigator: { onLine: true, userAgent: "Android", clipboard: { writeText: async () => {} } },
    matchMedia: () => ({ matches: true }),
    __TAURI__: { core: { invoke: async () => [] }, event: { listen: async () => {} } },
    velunaCloud: { url: "", publishableKey: "" },
    velunaVault: { read: async () => "", write: async () => {} },
    accountHandoff: () => ({ open() {}, close() {}, announce() {}, publish() {}, wake() {} }),
    spotifySettings: () => ({ show: async () => {}, reset() {} }),
    playlistLibrary: () => ({ reset() {}, sync: async () => {} }),
    playerRemote: () => ({ update() {}, activeDevice() { return null; }, peers() { return []; }, state() { return {}; }, reset() {}, send() {}, selectDevice() {} }),
    crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000001" },
    velunaYtm: { offlineItems: () => [], home: async () => ({ chips: [], shelves: [] }), isOffline: () => false },
    velunaTheme: { isDynamicCoverEnabled: () => false },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      for (const fn of winListeners.get(ev.type) || []) fn(ev);
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  for (const script of ["utils.js", "player.js", "dj.js", "nearby.js", "eq.js", "library.js", "account.js"]) {
    vm.runInContext(readUi(script), sandbox, { filename: script });
  }

  return {
    sandbox,
    document,
    body,
    el: id => nodes.get(id),
    click: node => node.click(document),
    dialogs: { prefsDlg, accountDlg, connectDlg, eqDlg, djDlg, nearbyDlg },
    mobileTabs: { tabHome, tabSearch, tabLibrary },
    buttons: {
      connectOpen, mobileMore, toolsMenu, topbarEq, djBtn, settingsBtn,
      nowPanelToggle, nowPanelClose, accountBtn, homeAvatar, nowDevicePill,
      eqOpen, prefsOpenEq, miniBar, miniExpand, miniConnect, nowSheetClose, nearbyBtn
    }
  };
}

test("Top Bar, modals, right sidebar toggle, mobile tabs, and mini player all respond to clicks", () => {
  const h = buildInteractiveHarness();
  const { dialogs, buttons, mobileTabs, body } = h;

  h.click(buttons.settingsBtn);
  assert.equal(dialogs.prefsDlg.open, true);
  assert.equal(dialogs.prefsDlg.hidden, false);
  h.click(h.el("done"));
  assert.equal(dialogs.prefsDlg.open, false);

  h.click(buttons.accountBtn);
  assert.equal(dialogs.accountDlg.open, true);
  assert.equal(dialogs.accountDlg.hidden, false);
  h.click(h.el("close-account"));
  assert.equal(dialogs.accountDlg.open, false);

  h.click(buttons.homeAvatar);
  assert.equal(dialogs.accountDlg.open, true);
  h.click(h.el("close-account"));

  h.click(buttons.connectOpen);
  assert.equal(dialogs.connectDlg.open, true);
  assert.equal(dialogs.connectDlg.hidden, false);
  h.click(buttons.nearbyBtn);
  assert.equal(dialogs.connectDlg.open, false);
  assert.equal(dialogs.nearbyDlg.open, true);
  h.click(h.el("nearby-close"));
  assert.equal(dialogs.nearbyDlg.open, false);

  h.click(buttons.topbarEq);
  assert.equal(dialogs.eqDlg.open, true);
  assert.equal(dialogs.eqDlg.hidden, false);
  h.click(h.el("eq-close"));
  assert.equal(dialogs.eqDlg.open, false);

  h.click(buttons.djBtn);
  assert.equal(dialogs.djDlg.open, true);
  assert.equal(dialogs.djDlg.hidden, false);
  h.click(h.el("dj-close"));
  assert.equal(dialogs.djDlg.open, false);

  h.click(buttons.nowPanelClose);
  assert.equal(body.dataset.rightCollapsed, "true");
  assert.equal(buttons.nowPanelToggle.getAttribute("aria-pressed"), "false");
  h.click(buttons.nowPanelToggle);
  assert.equal(body.dataset.rightCollapsed, undefined);
  assert.equal(buttons.nowPanelToggle.getAttribute("aria-pressed"), "true");

  h.click(buttons.mobileMore);
  assert.equal(buttons.toolsMenu.classList.contains("is-open"), true);
  assert.equal(buttons.mobileMore.getAttribute("aria-expanded"), "true");
  h.click(buttons.mobileMore);
  assert.equal(buttons.toolsMenu.classList.contains("is-open"), false);

  h.click(mobileTabs.tabHome);
  assert.equal(mobileTabs.tabHome.getAttribute("aria-pressed"), "true");
  h.click(mobileTabs.tabSearch);
  assert.equal(body.dataset.mobileSearch, "true");
  assert.equal(mobileTabs.tabSearch.getAttribute("aria-pressed"), "true");
  h.click(mobileTabs.tabLibrary);
  assert.equal(body.dataset.mobileSearch, undefined);
  assert.equal(mobileTabs.tabLibrary.getAttribute("aria-pressed"), "true");

  h.click(buttons.miniExpand);
  assert.equal(body.dataset.nowOpen, "true");
  h.click(buttons.nowSheetClose);
  assert.equal(body.dataset.nowOpen, undefined);
});

test("Top Bar Tauri drag-region, overlay pointer-events, and single device button guards are intact", () => {
  const html = readUi("index.html");
  const themeCss = readUi("theme.css");
  const playerCss = readUi("player.css");

  assert.match(html, /<header class="app-topbar" data-tauri-drag-region>/);
  assert.match(html, /id="settings"[^>]*data-tauri-drag-region="false"[^>]*data-action="open-settings"/);
  assert.match(html, /id="account"[^>]*data-tauri-drag-region="false"[^>]*data-action="open-account"/);
  assert.match(html, /id="connect-open"[^>]*data-tauri-drag-region="false"[^>]*data-action="open-connect"/);
  assert.match(html, /id="prefs-offline-section"/);

  const toolsMenuMatch = html.match(/<div id="header-tools-menu"[\s\S]*?<\/div>/);
  assert.ok(toolsMenuMatch, "header-tools-menu exists");
  assert.equal(toolsMenuMatch[0].includes('id="nearby"'), false);

  assert.match(themeCss, /-webkit-app-region:no-drag/);
  assert.match(themeCss, /pointer-events:auto/);
  assert.match(themeCss, /\.header-tools-menu\{[^}]*visibility:hidden;pointer-events:none/);
  assert.match(playerCss, /dialog:not\(\[open\]\),dialog\[data-closing=true\]\{pointer-events:none;visibility:hidden\}/);
});
