import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function readUi(name) {
  return readFile(new URL(`../ui/${name}`, import.meta.url), "utf8");
}

function makeFakeElement(tag, id = "") {
  const listeners = new Map();
  const classes = new Set();
  const el = {
    tagName: tag.toUpperCase(),
    id,
    type: "",
    textContent: "",
    hidden: false,
    className: "",
    dataset: {},
    children: [],
    style: {
      props: new Map(),
      setProperty(k, v) { this.props.set(k, String(v)); },
      getPropertyValue(k) { return this.props.get(k) || ""; }
    },
    classList: {
      add(...xs) { xs.forEach(x => classes.add(x)); },
      remove(...xs) { xs.forEach(x => classes.delete(x)); },
      toggle(x, force) {
        const next = force === undefined ? !classes.has(x) : Boolean(force);
        if (next) classes.add(x); else classes.delete(x);
        return next;
      },
      contains(x) { return classes.has(x); }
    },
    append(...nodes) {
      for (const n of nodes) {
        if (n && n.tagName === "FRAGMENT") this.children.push(...n.children);
        else this.children.push(n);
      }
    },
    replaceChildren(...nodes) {
      this.children = [];
      this.append(...nodes);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      for (const fn of listeners.get("click") || []) fn({ target: this });
    },
    scrollIntoView() {}
  };
  return el;
}

test("Clean-slate desktop UI modules parse cleanly with zero syntax errors", async () => {
  for (const file of ["api.js", "state.js", "lyrics.js", "views.js", "modals.js", "app.js"]) {
    const code = await readUi(file);
    assert.doesNotThrow(() => new vm.Script(code, { filename: file }), `${file} should parse cleanly`);
  }
});

test("VelunaState persists favorites, history, and 10-band EQ presets cleanly", async () => {
  const store = new Map();
  const ctx = {
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(await readUi("state.js"), ctx);

  const { VelunaState } = ctx;
  assert.equal(VelunaState.EQ_PRESETS["Bass boost"].length, 10);
  assert.equal(VelunaState.state.prefs.glass, "frost");

  const track = { id: "dQw4w9WgXcQ", title: "Never Gonna Give You Up", artist: "Rick Astley" };
  assert.equal(VelunaState.isFavorite(track.id), false);
  assert.equal(VelunaState.toggleFavorite(track), true);
  assert.equal(VelunaState.isFavorite(track.id), true);
  assert.equal(VelunaState.toggleFavorite(track), false);
  assert.equal(VelunaState.isFavorite(track.id), false);
});

test("VelunaLyrics renders karaoke word-level timing, highlights active word, and seeks on click", async () => {
  const elements = new Map();
  const host = makeFakeElement("div", "theater-lyrics");
  const provider = makeFakeElement("span", "theater-provider");
  const theater = makeFakeElement("section", "lyrics-theater");
  theater.hidden = false;
  elements.set("theater-lyrics", host);
  elements.set("theater-provider", provider);
  elements.set("lyrics-theater", theater);

  const invoked = [];
  const ctx = {
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: {
      getElementById: id => elements.get(id) || null,
      createElement: tag => makeFakeElement(tag),
      createDocumentFragment: () => makeFakeElement("fragment")
    },
    __TAURI__: {
      core: {
        invoke: async (cmd, args) => {
          invoked.push({ cmd, args });
          return null;
        }
      },
      event: { listen: async () => () => {} }
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(await readUi("api.js"), ctx);
  vm.runInContext(await readUi("state.js"), ctx);
  vm.runInContext(await readUi("lyrics.js"), ctx);

  ctx.VelunaLyrics.render({
    source_provider: "better_lyrics",
    lines: [
      {
        start_ms: 1000,
        end_ms: 4000,
        text: "Hello world",
        romanization: "He-lo world",
        words: [
          { start_ms: 1000, end_ms: 2000, text: "Hello " },
          { start_ms: 2000, end_ms: 4000, text: "world" }
        ]
      },
      {
        start_ms: 5000,
        end_ms: 8000,
        text: "Second line",
        words: []
      }
    ]
  });

  assert.equal(provider.textContent, "LYRICS · BETTER_LYRICS");
  assert.equal(host.children.length, 2);

  ctx.VelunaLyrics.updateProgress(2500);
  assert.equal(host.children[0].classList.contains("is-active"), true);
  assert.equal(host.children[1].classList.contains("is-active"), false);

  host.children[1].click();
  assert.equal(invoked.length, 1);
  assert.equal(invoked[0].cmd, "audio_seek");
  assert.equal(invoked[0].args.positionMs, 5000);
});
