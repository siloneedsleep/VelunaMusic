import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";

const themeJs = await readFile(new URL("../ui/theme.js", import.meta.url), "utf8");

test("Liquid Glass supports 4 presets, reduced motion toggle, dynamic cover toggle, and power/hidden states", async () => {
  const nodes = new Map(), saved = new Map(), listeners = {};
  const presetBtns = ["clear", "frost", "dark", "solid"].map(name => ({
    dataset: { glassPreset: name },
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; }
  }));
  const el = id => {
    if (!nodes.has(id)) {
      nodes.set(id, {
        value: id === "glass-scope" ? "app" : "",
        checked: true,
        disabled: false,
        textContent: "",
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; }
      });
    }
    return nodes.get(id);
  };
  let batteryObj = { charging: true, listeners: {}, addEventListener(n, fn) { this.listeners[n] = fn; } };
  const bodyProps = new Map();
  const body = {
    dataset: {},
    style: {
      setProperty(k, v) { bodyProps.set(k, v); },
      removeProperty(k) { bodyProps.delete(k); }
    }
  };
  const doc = {
    hidden: false,
    body,
    head: { append() {} },
    createElement: () => ({ textContent: "" }),
    querySelectorAll: sel => sel === "[data-glass-preset]" ? presetBtns : [],
    addEventListener: (name, fn) => { listeners[name] = fn; }
  };
  const ctx = {
    el,
    document: doc,
    matchMedia: () => ({ matches: false }),
    navigator: { getBattery: async () => batteryObj },
    localStorage: { getItem: k => saved.get(k) || null, setItem: (k, v) => saved.set(k, v) }
  };
  ctx.window = ctx;
  vm.runInNewContext(themeJs, ctx);
  await new Promise(r => setImmediate(r));

  assert.deepEqual([...ctx.velunaTheme.presets()], ["clear", "frost", "dark", "solid"]);
  for (const preset of ["clear", "frost", "dark", "solid"]) {
    ctx.velunaTheme.setPreset(preset);
    assert.equal(body.dataset.preset, preset);
    const activeBtn = presetBtns.find(b => b.dataset.glassPreset === preset);
    assert.equal(activeBtn.attrs["aria-pressed"], "true");
  }

  el("motion-toggle").onclick();
  assert.equal(body.dataset.motion, "off");
  assert.equal(el("motion-toggle").attrs["aria-pressed"], "true");
  el("motion-toggle").onclick();
  assert.equal(body.dataset.motion, "on");

  batteryObj.charging = false;
  batteryObj.listeners.chargingchange();
  assert.equal(body.dataset.power, "battery");

  doc.hidden = true;
  listeners.visibilitychange();
  assert.equal(body.dataset.windowState, "hidden");
});

test("Obsidian Liquid Glass desktop layout markup and CSS tokens are present", async () => {
  const html = await readFile(new URL("../ui/index.html", import.meta.url), "utf8");
  const css = await readFile(new URL("../ui/styles.css", import.meta.url), "utf8");

  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /<header class="app-topbar"[^>]*>[\s\S]*id="search-input"[\s\S]*<\/header>/);
  assert.match(html, /<dialog id="eq-modal"[^>]*>/);
  assert.match(html, /<dialog id="settings-modal"[^>]*>/);
  assert.doesNotMatch(html, /<details\b/);
  for (const id of [
    "ambient-backdrop",
    "nav-back",
    "nav-forward",
    "search-input",
    "search-clear",
    "search-suggestions",
    "btn-open-eq",
    "btn-open-settings",
    "btn-open-account",
    "main-stage",
    "stage-content",
    "desktop-dock",
    "dock-art-btn",
    "dock-cover",
    "dock-title",
    "dock-artist",
    "dock-like",
    "btn-shuffle",
    "btn-prev",
    "btn-play",
    "btn-next",
    "btn-repeat",
    "scrub-fill",
    "time-duration",
    "btn-theater",
    "btn-dock-eq",
    "btn-queue",
    "btn-mute",
    "volume-slider",
    "queue-drawer",
    "lyrics-theater",
    "theater-lyrics"
  ]) {
    assert.ok(html.includes('id="' + id + '"'), "Missing element id=" + id + " in ui/index.html");
  }

  assert.match(css, /--bg-canvas:\s*#060608/);
  assert.match(css, /--bg-chrome:/);
  assert.match(css, /--bg-surface:/);
  assert.match(css, /--fresnel-top:/);
  assert.match(css, /data-glass="clear"/);
  assert.match(css, /data-glass="frost"/);
  assert.match(css, /data-glass="dark"/);
  assert.match(css, /data-glass="solid"/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /tabular-nums/);
  assert.match(css, /\.playback-dock\s*\{/);
  assert.match(css, /\.lyrics-theater\s*\{/);
  assert.match(css, /\.queue-drawer\s*\{/);
});
