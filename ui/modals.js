"use strict";

const VelunaModals = (() => {
  const FREQ_LABELS = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];
  let toastTimer = 0;

  function showToast(msg) {
    const host = document.getElementById("toast-host");
    if (!host) return;
    host.replaceChildren();
    const node = document.createElement("div");
    node.className = "toast";
    node.textContent = msg;
    host.append(node);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => host.replaceChildren(), 3200);
  }

  function applyThemePrefs() {
    const p = VelunaState.state.prefs;
    document.body.dataset.glass = p.glass || "frost";
    document.body.dataset.coverBg = p.coverBg ? "on" : "off";
    document.body.dataset.motion = p.reducedMotion ? "off" : "on";
    document.documentElement.style.setProperty("--accent", p.accent || "#38bdf8");
    VelunaApi.setAccent(p.accent || "#38bdf8").catch(() => {});

    document.querySelectorAll("#glass-preset-group button").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.glassVal === p.glass);
    });
    document.querySelectorAll(".accent-swatches .swatch").forEach((s) => {
      s.classList.toggle("is-active", s.dataset.accent?.toLowerCase() === (p.accent || "").toLowerCase());
    });
    const picker = document.getElementById("accent-picker");
    if (picker) picker.value = p.accent || "#38bdf8";
    const coverBg = document.getElementById("setting-cover-bg");
    if (coverBg) coverBg.checked = Boolean(p.coverBg);
    const motion = document.getElementById("setting-reduced-motion");
    if (motion) motion.checked = Boolean(p.reducedMotion);
    const rpc = document.getElementById("setting-discord-rpc");
    if (rpc) rpc.checked = Boolean(p.discordRpc);
  }

  function pushEqToEngine() {
    const eq = VelunaState.state.eq;
    VelunaState.saveEq();
    VelunaApi.setEq({
      enabled: Boolean(eq.enabled),
      gains: eq.gains.map((v) => Number(v) || 0),
      preampDb: Number(eq.preampDb) || 0,
      noClip: Boolean(eq.noClip),
      normalize: Boolean(eq.normalize),
      limiter: Boolean(eq.limiter),
    }).catch(() => {});
  }

  function initEqModal() {
    const rack = document.getElementById("eq-rack");
    if (!rack) return;
    const eq = VelunaState.state.eq;
    rack.replaceChildren();

    const bandInputs = [];
    const bandLabels = [];

    FREQ_LABELS.forEach((label, idx) => {
      const col = document.createElement("div");
      col.className = "eq-band";

      const dbEl = document.createElement("span");
      dbEl.className = "eq-band-db time-num";
      const val = Number(eq.gains[idx] || 0);
      dbEl.textContent = `${val > 0 ? "+" : ""}${val.toFixed(1)}`;

      const input = document.createElement("input");
      input.type = "range";
      input.className = "eq-band-slider";
      input.min = "-12";
      input.max = "12";
      input.step = "0.5";
      input.value = String(val);
      input.ariaLabel = `${label} Hz`;

      input.addEventListener("input", () => {
        const v = Number(input.value);
        eq.gains[idx] = v;
        eq.preset = "Custom";
        dbEl.textContent = `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
        const presetSel = document.getElementById("eq-preset");
        if (presetSel) presetSel.value = "Custom";
        pushEqToEngine();
      });

      const freqEl = document.createElement("span");
      freqEl.className = "eq-band-freq";
      freqEl.textContent = label;

      col.append(dbEl, input, freqEl);
      rack.append(col);
      bandInputs.push(input);
      bandLabels.push(dbEl);
    });

    function syncUiFromEq() {
      const enabledEl = document.getElementById("eq-enabled");
      if (enabledEl) enabledEl.checked = Boolean(eq.enabled);
      const presetSel = document.getElementById("eq-preset");
      if (presetSel) presetSel.value = eq.preset || "Flat";
      const preamp = document.getElementById("eq-preamp");
      const preampVal = document.getElementById("eq-preamp-val");
      if (preamp) preamp.value = String(eq.preampDb || 0);
      if (preampVal) preampVal.textContent = `${Number(eq.preampDb || 0).toFixed(1)} dB`;
      const noclip = document.getElementById("eq-noclip");
      if (noclip) noclip.checked = Boolean(eq.noClip);
      const norm = document.getElementById("eq-normalize");
      if (norm) norm.checked = Boolean(eq.normalize);
      const lim = document.getElementById("eq-limiter");
      if (lim) lim.checked = Boolean(eq.limiter);

      const sNorm = document.getElementById("setting-normalize");
      if (sNorm) sNorm.checked = Boolean(eq.normalize);
      const sLim = document.getElementById("setting-limiter");
      if (sLim) sLim.checked = Boolean(eq.limiter);

      eq.gains.forEach((g, idx) => {
        const v = Number(g || 0);
        if (bandInputs[idx]) bandInputs[idx].value = String(v);
        if (bandLabels[idx]) bandLabels[idx].textContent = `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
      });
    }

    document.getElementById("eq-enabled")?.addEventListener("change", (e) => {
      eq.enabled = e.target.checked;
      pushEqToEngine();
    });

    document.getElementById("eq-preset")?.addEventListener("change", (e) => {
      const name = e.target.value;
      const preset = VelunaState.EQ_PRESETS[name];
      if (preset) {
        eq.preset = name;
        eq.gains = [...preset];
        eq.enabled = name !== "Flat" ? true : eq.enabled;
        syncUiFromEq();
        pushEqToEngine();
      }
    });

    document.getElementById("eq-reset")?.addEventListener("click", () => {
      eq.preset = "Flat";
      eq.gains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      eq.preampDb = 0;
      syncUiFromEq();
      pushEqToEngine();
    });

    document.getElementById("eq-preamp")?.addEventListener("input", (e) => {
      eq.preampDb = Number(e.target.value);
      const out = document.getElementById("eq-preamp-val");
      if (out) out.textContent = `${eq.preampDb.toFixed(1)} dB`;
      pushEqToEngine();
    });

    document.getElementById("eq-noclip")?.addEventListener("change", (e) => {
      eq.noClip = e.target.checked;
      pushEqToEngine();
    });

    const syncNormalize = (checked) => {
      eq.normalize = checked;
      syncUiFromEq();
      pushEqToEngine();
    };
    const syncLimiter = (checked) => {
      eq.limiter = checked;
      syncUiFromEq();
      pushEqToEngine();
    };

    document.getElementById("eq-normalize")?.addEventListener("change", (e) => syncNormalize(e.target.checked));
    document.getElementById("setting-normalize")?.addEventListener("change", (e) => syncNormalize(e.target.checked));
    document.getElementById("eq-limiter")?.addEventListener("change", (e) => syncLimiter(e.target.checked));
    document.getElementById("setting-limiter")?.addEventListener("change", (e) => syncLimiter(e.target.checked));

    syncUiFromEq();
    pushEqToEngine();
  }

  function updateAccountUi(status) {
    VelunaState.state.account = status || { signed_in: false };
    const avatar = document.getElementById("account-avatar");
    const label = document.getElementById("account-label");
    const authTitle = document.getElementById("ytm-auth-title");
    const authBadge = document.getElementById("ytm-auth-badge");

    if (status?.signed_in) {
      const name = status.account_name || "YouTube Music";
      if (label) label.textContent = name;
      if (avatar) {
        if (status.avatar_url) {
          avatar.innerHTML = "";
          const img = document.createElement("img");
          img.src = status.avatar_url;
          img.alt = "";
          img.referrerPolicy = "no-referrer";
          avatar.append(img);
        } else {
          avatar.textContent = name.charAt(0).toUpperCase();
        }
      }
      if (authTitle) authTitle.textContent = `Đã kết nối: ${name}`;
      if (authBadge) {
        authBadge.textContent = "Đã đăng nhập";
        authBadge.classList.add("is-ok");
      }
    } else {
      if (label) label.textContent = "Khách";
      if (avatar) avatar.textContent = "V";
      if (authTitle) authTitle.textContent = "Chế độ Khách (Không cần đăng nhập)";
      if (authBadge) {
        authBadge.textContent = "Ẩn danh";
        authBadge.classList.remove("is-ok");
      }
    }
  }

  function initSettingsModal(onNavigateOffline) {
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.closeModal)?.close();
      });
    });

    document.querySelectorAll(".glass-modal").forEach((dlg) => {
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    });

    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.settingsTab;
        document.querySelectorAll("[data-settings-tab]").forEach((t) => {
          const active = t.dataset.settingsTab === target;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll("[data-pane]").forEach((pane) => {
          pane.hidden = pane.dataset.pane !== target;
        });
      });
    });

    document.querySelectorAll("#glass-preset-group button").forEach((btn) => {
      btn.addEventListener("click", () => {
        VelunaState.state.prefs.glass = btn.dataset.glassVal;
        VelunaState.savePrefs();
        applyThemePrefs();
      });
    });

    document.querySelectorAll(".accent-swatches .swatch").forEach((sw) => {
      sw.addEventListener("click", () => {
        VelunaState.state.prefs.accent = sw.dataset.accent;
        VelunaState.savePrefs();
        applyThemePrefs();
      });
    });

    document.getElementById("accent-picker")?.addEventListener("input", (e) => {
      VelunaState.state.prefs.accent = e.target.value;
      VelunaState.savePrefs();
      applyThemePrefs();
    });

    document.getElementById("setting-cover-bg")?.addEventListener("change", (e) => {
      VelunaState.state.prefs.coverBg = e.target.checked;
      VelunaState.savePrefs();
      applyThemePrefs();
    });

    document.getElementById("setting-reduced-motion")?.addEventListener("change", (e) => {
      VelunaState.state.prefs.reducedMotion = e.target.checked;
      VelunaState.savePrefs();
      applyThemePrefs();
    });

    document.getElementById("setting-autoplay")?.addEventListener("change", (e) => {
      VelunaApi.setAutoplay(e.target.checked).catch(() => {});
      const qToggle = document.getElementById("autoplay-toggle");
      if (qToggle) qToggle.checked = e.target.checked;
    });

    document.getElementById("setting-discord-rpc")?.addEventListener("change", (e) => {
      VelunaState.state.prefs.discordRpc = e.target.checked;
      VelunaState.savePrefs();
      VelunaApi.setDiscordRpcEnabled(e.target.checked).catch(() => {});
    });

    document.getElementById("btn-ytm-save-cookie")?.addEventListener("click", async () => {
      const raw = document.getElementById("ytm-cookie-input")?.value?.trim() || "";
      if (!raw) {
        showToast("Vui lòng dán chuỗi Cookie từ music.youtube.com");
        return;
      }
      try {
        const status = await VelunaApi.setYtmCookies(raw);
        updateAccountUi(status);
        showToast(status.signed_in ? "Đã kết nối tài khoản YouTube Music" : "Cookie không chứa SAPISID hợp lệ");
      } catch (err) {
        showToast(`Lỗi lưu Cookie: ${err}`);
      }
    });

    document.getElementById("btn-ytm-clear-cookie")?.addEventListener("click", async () => {
      const status = await VelunaApi.clearYtmCookies().catch(() => ({ signed_in: false }));
      const inp = document.getElementById("ytm-cookie-input");
      if (inp) inp.value = "";
      updateAccountUi(status);
      showToast("Đã chuyển sang chế độ Khách");
    });

    document.getElementById("btn-go-offline")?.addEventListener("click", () => {
      document.getElementById("settings-modal")?.close();
      onNavigateOffline();
    });

    document.getElementById("btn-check-update")?.addEventListener("click", async () => {
      const st = document.getElementById("update-check-status");
      if (st) st.textContent = "Đang kiểm tra bản phát hành mới…";
      try {
        const ver = await VelunaApi.checkUpdate();
        if (ver) {
          VelunaState.state.availableUpdate = ver;
          if (st) st.textContent = `Đã có bản mới ${ver}!`;
          const banner = document.getElementById("update-banner");
          const bText = document.getElementById("update-banner-text");
          if (bText) bText.textContent = `VelunaMusic ${ver} đã sẵn sàng để cập nhật.`;
          if (banner) banner.hidden = false;
        } else if (st) {
          st.textContent = "Bạn đang sử dụng phiên bản mới nhất.";
        }
      } catch {
        if (st) st.textContent = "Không thể kiểm tra cập nhật lúc này.";
      }
    });

    applyThemePrefs();
    VelunaApi.setDiscordRpcEnabled(Boolean(VelunaState.state.prefs.discordRpc)).catch(() => {});
  }

  function openSettings(tab = "appearance") {
    const dlg = document.getElementById("settings-modal");
    if (!dlg) return;
    document.querySelector(`[data-settings-tab="${tab}"]`)?.click();
    if (!dlg.open) dlg.showModal();
  }

  function openEq() {
    const dlg = document.getElementById("eq-modal");
    if (dlg && !dlg.open) dlg.showModal();
  }

  return {
    showToast,
    applyThemePrefs,
    initEqModal,
    initSettingsModal,
    updateAccountUi,
    openSettings,
    openEq,
  };
})();

window.VelunaModals = VelunaModals;
