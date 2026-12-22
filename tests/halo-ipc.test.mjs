import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const uiDir = path.resolve("ui");
const readUi = name => fs.readFileSync(path.join(uiDir, name), "utf8");

function makeNode(tag = "div", attrs = {}) {
  const listeners = new Map();
  const classes = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
  const attrMap = new Map(Object.entries(attrs));
  const props = new Map();
  const node = {
    tagName: tag.toUpperCase(),
    id: attrs.id || "",
    dataset: { ...(attrs.dataset || {}) },
    hidden: false,
    disabled: false,
    open: false,
    checked: false,
    value: attrs.value || "",
    textContent: "",
    src: "",
    paused: true,
    currentTime: 0,
    duration: 210,
    volume: 1,
    muted: false,
    children: [],
    get childNodes() { return this.children; },
    scrollTop: 0,
    clientHeight: 200,
    offsetTop: 0,
    offsetHeight: 24,
    style: {
      setProperty(k, v) { props.set(k, String(v)); },
      getPropertyValue(k) { return props.get(k) || ""; },
      removeProperty(k) { props.delete(k); }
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
    setAttribute(k, v) { attrMap.set(k, String(v)); },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    removeAttribute(k) { attrMap.delete(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      const e = typeof ev === "string" ? { type: ev } : ev;
      for (const fn of listeners.get(e.type) || []) fn(e);
      return true;
    },
    append(...kids) { this.children.push(...kids); },
    replaceChildren(...kids) { this.children = [...kids]; },
    closest(sel) { return sel === "details" ? makeNode("details") : null; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    load() {},
    async play() { this.paused = false; this.onplay?.(); },
    pause() { this.paused = true; this.onpause?.(); },
    click() { this.onclick?.({}); }
  };
  return node;
}

test("HaloIsland IPC bridge syncs track, queue, background lyrics, and executes inbound commands", async () => {
  const invokes = [];
  const nodes = new Map();
  const winListeners = new Map();
  const store = new Map();

  const el = id => {
    if (!nodes.has(id)) nodes.set(id, makeNode("div", { id }));
    return nodes.get(id);
  };
  el("repeat-mode").value = "off";
  el("color").value = "#38bdf8";

  const body = makeNode("body");
  const document = {
    body,
    hidden: false,
    activeElement: null,
    getElementById: el,
    createElement: tag => makeNode(tag),
    createDocumentFragment: () => makeNode("fragment"),
    querySelectorAll: () => [],
    addEventListener() {}
  };

  let favClicked = 0;
  el("now-favorite").onclick = () => { favClicked++; };

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    Date,
    Math,
    JSON,
    Promise,
    URL,
    performance: { now: () => Date.now() },
    Event: class { constructor(t) { this.type = t; } },
    document,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    },
    navigator: { userAgent: "Windows" },
    matchMedia: () => ({ matches: false }),
    __TAURI__: {
      core: {
        convertFileSrc: p => "asset://localhost/" + p,
        invoke: async (cmd, args) => {
          invokes.push({ cmd, args });
          return [];
        }
      }
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      const e = typeof ev === "string" ? { type: ev } : ev;
      for (const fn of winListeners.get(e.type) || []) fn(e);
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  for (const file of ["utils.js", "lrc.js", "player.js", "listening.js"]) {
    vm.runInContext(readUi(file), sandbox, { filename: file });
  }

  await vm.runInContext(`(async () => {
    tracks = [
      { id: "C:/music/a.mp3", title: "Midnight Horizon", artist: "Veluna" },
      { id: "C:/music/b.mp3", title: "Glass Resonance", artist: "Silo" },
      { id: "C:/music/c.mp3", title: "Nocturne Rain", artist: "Hanoi" }
    ];
    localStorage.setItem("lyrics/C:/music/a.mp3", "[00:01.00]Line A\\n[00:05.00]Line B");
    await loadTrack("C:/music/a.mp3", true, 0);
  })()`, sandbox);

  const trackCalls = invokes.filter(x => x.cmd === "halo_sync_track");
  assert.ok(trackCalls.length >= 1, "halo_sync_track should fire on playback");
  assert.equal(trackCalls.at(-1).args.payload.title, "Midnight Horizon");
  assert.equal(trackCalls.at(-1).args.payload.accentHex, "#38bdf8");

  const queueCalls = invokes.filter(x => x.cmd === "halo_sync_queue");
  assert.ok(queueCalls.length >= 1, "halo_sync_queue should fire");
  assert.deepEqual(
    Array.from(queueCalls.at(-1).args.items, i => [i.index, i.title]),
    [[1, "Glass Resonance"], [2, "Nocturne Rain"]]
  );

  // Even when the main window is minimized/hidden, lyrics continue syncing to HaloIsland.
  document.hidden = true;
  sandbox.velunaListening.progress(2.0, true);
  const lyricCalls = invokes.filter(x => x.cmd === "halo_sync_lyric" && x.args.payload.current === "Line A");
  assert.ok(lyricCalls.length >= 1, "background lyric_line should sync to HaloIsland");
  assert.equal(lyricCalls.at(-1).args.payload.next, "Line B");
  assert.equal(lyricCalls.at(-1).args.payload.synced, true);

  // Inbound HaloIsland commands
  sandbox.onVelunaHaloCommand({ cmd: "toggle_like" });
  assert.equal(favClicked, 1);

  sandbox.onVelunaHaloCommand({ cmd: "cycle_repeat" });
  assert.equal(el("repeat-mode").value, "all");

  sandbox.onVelunaHaloCommand({ cmd: "toggle_shuffle" });
  assert.equal(sandbox.velunaListening.isShuffled(), true);

  sandbox.onVelunaHaloCommand({ cmd: "seek_ms", position_ms: 45000 });
  assert.equal(el("audio").currentTime, 45);

  sandbox.onVelunaHaloCommand({ cmd: "play_queue_item", index: 1 });
  const switched = invokes.filter(x => x.cmd === "halo_sync_track").at(-1).args.payload;
  assert.notEqual(switched.id, "C:/music/a.mp3");
});
