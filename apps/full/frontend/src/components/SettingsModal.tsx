import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ExternalLink,
  HardDrive,
  Link2,
  LogIn,
  Palette,
  RefreshCw,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
} from "lucide-react";
import { api, formatBytes } from "../api";
import { SPRINGS } from "../motion";
import type {
  AppSettings,
  AudioDeviceItem,
  DiscordStatus,
  GlassPreset,
  MotionLevel,
  StorageStats,
  UpdateCheckResult,
  VisualizerStyle,
  YtmAccountStatus,
} from "../types";

const ACCENT_SWATCHES = [
  "#38bdf8",
  "#2563eb",
  "#2dd4bf",
  "#34d399",
  "#f59e0b",
  "#fb7185",
  "#e2e8f0",
];

interface Props {
  open: boolean;
  initialTab: string;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  account: YtmAccountStatus | null;
  onAccountChanged: (status: YtmAccountStatus) => void;
  discordStatus: DiscordStatus;
}

export const SettingsModal: React.FC<Props> = ({
  open,
  initialTab,
  onClose,
  settings,
  onSaveSettings,
  account,
  onAccountChanged,
  discordStatus,
}) => {
  const isEn = settings.language === "en";
  const [tab, setTab] = useState(initialTab || "appearance");
  const [devices, setDevices] = useState<AudioDeviceItem[]>([]);
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [liveDiscord, setLiveDiscord] = useState<DiscordStatus>(discordStatus);
  const [cookieInput, setCookieInput] = useState("");
  const [cookieErr, setCookieErr] = useState<string | null>(null);
  const [cookieBusy, setCookieBusy] = useState(false);
  const [showManualCookie, setShowManualCookie] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [updateRes, setUpdateRes] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    setLiveDiscord(discordStatus);
  }, [discordStatus]);

  useEffect(() => {
    if (open) {
      setTab(initialTab || "appearance");
      api.listAudioDevices().then(setDevices).catch(() => {});
      api.getStorageStats().then(setStorage).catch(() => {});
      api.getDiscordStatus().then(setLiveDiscord).catch(() => {});
    }
  }, [open, initialTab]);

  const patch = (partial: Partial<AppSettings>) => {
    onSaveSettings({ ...settings, ...partial });
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const min = Math.min(img.width, img.height);
        const sx = (img.width - min) / 2;
        const sy = (img.height - min) / 2;
        ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
        const dataUrl = canvas.toDataURL("image/png");
        patch({ avatarMode: "custom", customAvatarDataUrl: dataUrl });
      };
      if (typeof reader.result === "string") img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleGoogleLogin = async () => {
    setGoogleBusy(true);
    setCookieErr(null);
    try {
      await api.loginGoogleYtm();
    } catch (err) {
      setCookieErr(String(err));
    } finally {
      window.setTimeout(() => setGoogleBusy(false), 1200);
    }
  };

  const handleSaveCookies = async () => {
    if (!cookieInput.trim()) return;
    setCookieBusy(true);
    setCookieErr(null);
    try {
      const status = await api.ytmSetCookies(cookieInput.trim());
      onAccountChanged(status);
      setCookieInput("");
      setShowManualCookie(false);
    } catch (err) {
      setCookieErr(String(err));
    } finally {
      setCookieBusy(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await api.checkForUpdates();
      setUpdateRes(res);
    } catch {
      // ignore
    } finally {
      setCheckingUpdate(false);
    }
  };

  const tabs = [
    { key: "appearance", label: isEn ? "Appearance & Motion" : "Giao diện & Chuyển động", icon: <Palette className="h-4 w-4" /> },
    { key: "audio", label: isEn ? "Audio & Playback" : "Âm thanh & Phát nhạc", icon: <Volume2 className="h-4 w-4" /> },
    { key: "account", label: "YouTube Music", icon: <User className="h-4 w-4" /> },
    { key: "integrations", label: isEn ? "Discord & System" : "Discord & Hệ thống", icon: <Link2 className="h-4 w-4" /> },
    { key: "offline", label: isEn ? "Offline & Updates" : "Ngoại tuyến & Cập nhật", icon: <HardDrive className="h-4 w-4" /> },
  ];

  const discordPill =
    liveDiscord === "connected"
      ? {
          cls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
          dot: "bg-emerald-400 shadow-[0_0_8px_#34d399]",
          text: isEn ? "Connected" : "Đã kết nối",
        }
      : liveDiscord === "waiting"
      ? {
          cls: "border-amber-400/35 bg-amber-500/15 text-amber-200",
          dot: "bg-amber-400 animate-pulse",
          text: isEn ? "Waiting for Discord" : "Đang chờ Discord",
        }
      : {
          cls: "border-white/10 bg-white/[0.05] text-zinc-400",
          dot: "bg-zinc-500",
          text: isEn ? "Disabled" : "Đang tắt",
        };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div onClick={onClose} className="absolute inset-0 bg-black/62 backdrop-blur-sm" />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRINGS.snappy}
            className="glass-modal relative z-10 flex h-[640px] w-full max-w-[860px] overflow-hidden rounded-3xl"
          >
            {/* Left Nav */}
            <div className="flex w-[236px] shrink-0 flex-col border-r border-white/[0.08] bg-black/28 p-3">
              <div className="px-3 py-2 text-[15px] font-bold text-white">
                {isEn ? "Settings" : "Cài đặt"}
              </div>
              <div className="mt-2 flex flex-1 flex-col gap-1">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={`relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition ${
                      tab === t.key ? "text-white" : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
                    }`}
                  >
                    {tab === t.key && (
                      <motion.span
                        layoutId="settings-tab-pill"
                        transition={SPRINGS.snappy}
                        className="absolute inset-0 -z-10 rounded-xl bg-[rgba(var(--accent-rgb),0.18)] ring-1 ring-[var(--accent)]/35"
                      />
                    )}
                    <span className={tab === t.key ? "text-[var(--accent)]" : "text-zinc-500"}>
                      {t.icon}
                    </span>
                    <span className="truncate">{t.label}</span>
                  </button>
                ))}
              </div>
              <div className="font-mono-num px-3 py-2 text-[11px] text-zinc-500">
                VelunaMusic Full v2.1
              </div>
            </div>

            {/* Content */}
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
                <h3 className="text-[16px] font-bold text-white">
                  {tabs.find((t) => t.key === tab)?.label}
                </h3>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-6">
                {tab === "appearance" && (
                  <>
                    <SettingGroup title={isEn ? "Obsidian Liquid Glass Preset" : "Chế độ kính Obsidian Liquid Glass"}>
                      <div className="grid grid-cols-4 gap-2">
                        {(["clear", "frost", "dark", "solid"] as GlassPreset[]).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => patch({ glassPreset: p })}
                            className={`rounded-xl border px-3 py-2.5 text-[12.5px] font-medium capitalize transition ${
                              settings.glassPreset === p
                                ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </SettingGroup>

                    <SettingGroup title={isEn ? "Motion Level (GPU 60–120fps)" : "Mức độ chuyển động (GPU 60–120fps)"}>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { k: "ultra", l: "Ultra (120fps)", lvi: "Ultra (Đầy đủ)" },
                            { k: "balanced", l: "Balanced", lvi: "Cân bằng" },
                            { k: "reduced", l: "Reduced", lvi: "Tối giản" },
                          ] as Array<{ k: MotionLevel; l: string; lvi: string }>
                        ).map((m) => (
                          <button
                            key={m.k}
                            type="button"
                            onClick={() =>
                              patch({ motionLevel: m.k, reduceMotion: m.k === "reduced" })
                            }
                            className={`rounded-xl border px-3 py-2 text-[12.5px] font-medium transition ${
                              settings.motionLevel === m.k
                                ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                            }`}
                          >
                            {isEn ? m.l : m.lvi}
                          </button>
                        ))}
                      </div>
                    </SettingGroup>

                    <SettingGroup title={isEn ? "Live Audio Visualizer Style" : "Kiểu trực quan hóa âm thanh (FFT)"}>
                      <div className="grid grid-cols-5 gap-1.5">
                        {(["aurora", "bars", "halo", "minimal", "off"] as VisualizerStyle[]).map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => patch({ visualizerStyle: v })}
                            className={`rounded-xl border px-2 py-2 text-[12px] font-medium capitalize transition ${
                              settings.visualizerStyle === v
                                ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                            }`}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    </SettingGroup>

                    <SettingGroup title={isEn ? "Accent Color" : "Màu nhấn chủ đạo"}>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {ACCENT_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => patch({ accentColor: hex })}
                            className="flex h-8 w-8 items-center justify-center rounded-full ring-2 ring-offset-2 ring-offset-[#0b0d12] transition"
                            style={{
                              backgroundColor: hex,
                              borderColor: settings.accentColor === hex ? "#fff" : "transparent",
                              boxShadow: settings.accentColor === hex ? `0 0 14px ${hex}` : "none",
                            }}
                          >
                            {settings.accentColor === hex && <Check className="h-4 w-4 text-zinc-950" />}
                          </button>
                        ))}
                      </div>
                    </SettingGroup>

                    <SettingGroup title={isEn ? "App Icon / Avatar" : "Biểu tượng & Ảnh đại diện"}>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => patch({ avatarMode: "veluna" })}
                          className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                            settings.avatarMode !== "custom"
                              ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)]"
                              : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"
                          }`}
                        >
                          <img src="/icon.png" alt="Veluna" className="h-10 w-10 rounded-xl object-cover" />
                          <div>
                            <div className="text-[13px] font-semibold text-white">Veluna</div>
                            <div className="text-[11px] text-zinc-400">
                              {isEn ? "Default blue emblem" : "Biểu tượng xanh mặc định"}
                            </div>
                          </div>
                        </button>

                        <label
                          className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition ${
                            settings.avatarMode === "custom"
                              ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)]"
                              : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"
                          }`}
                        >
                          {settings.customAvatarDataUrl ? (
                            <img
                              src={settings.customAvatarDataUrl}
                              alt="Custom"
                              className="h-10 w-10 rounded-xl object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-zinc-300">
                              <Upload className="h-4 w-4" />
                            </span>
                          )}
                          <div>
                            <div className="text-[13px] font-semibold text-white">
                              {isEn ? "Upload image" : "Tải ảnh lên"}
                            </div>
                            <div className="text-[11px] text-zinc-400">PNG / JPG / WebP</div>
                          </div>
                          <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                        </label>
                      </div>
                    </SettingGroup>

                    <div className="space-y-2.5">
                      <ToggleRow
                        label={isEn ? "WebGL Fluid Ambient Canvas" : "Nền WebGL Fluid Mesh theo màu bìa nhạc"}
                        desc={isEn ? "Audio-reactive shader pulsing softly with bass energy" : "Shader chuyển màu mượt 1.4s và rung nhẹ theo nhịp bass"}
                        checked={settings.ambientEnabled}
                        onChange={(v) => patch({ ambientEnabled: v })}
                      />
                      <ToggleRow
                        label={isEn ? "Vinyl Spin in Now Playing" : "Chế độ đĩa than xoay (Now Playing)"}
                        desc={isEn ? "Spin album artwork like a vinyl record while playing" : "Xoay tròn ảnh bìa đĩa nhạc mượt mà khi đang phát"}
                        checked={settings.vinylSpin}
                        onChange={(v) => patch({ vinylSpin: v })}
                      />
                      <div className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
                        <div>
                          <div className="text-[13px] font-medium text-white">
                            {isEn ? "Language" : "Ngôn ngữ hiển thị"}
                          </div>
                          <div className="text-[11.5px] text-zinc-400">Tiếng Việt / English</div>
                        </div>
                        <div className="flex gap-1.5">
                          {[
                            { key: "vi", label: "Tiếng Việt" },
                            { key: "en", label: "English" },
                          ].map((l) => (
                            <button
                              key={l.key}
                              type="button"
                              onClick={() => patch({ language: l.key })}
                              className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition ${
                                settings.language === l.key
                                  ? "bg-[var(--accent)] text-zinc-950"
                                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/10"
                              }`}
                            >
                              {l.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {tab === "audio" && (
                  <>
                    <SettingGroup title={isEn ? "Output Device" : "Thiết bị phát âm thanh"}>
                      <select
                        value={settings.outputDevice || ""}
                        onChange={(e) => patch({ outputDevice: e.target.value || null })}
                        className="w-full rounded-xl border border-white/12 bg-zinc-950/90 px-3.5 py-2.5 text-[13px] text-white outline-none focus:border-[var(--accent)]"
                      >
                        <option value="">{isEn ? "Windows Default" : "Mặc định Windows"}</option>
                        {devices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </SettingGroup>

                    <SettingGroup title={isEn ? "Loudness Normalization" : "Cân bằng âm lượng (LUFS)"}>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { key: "normal", label: "-14 LUFS (Chuẩn)" },
                          { key: "quiet", label: "-19 LUFS (Êm dịu)" },
                          { key: "off", label: isEn ? "Off" : "Tắt" },
                        ].map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => patch({ normalize: opt.key })}
                            className={`rounded-xl border px-3 py-2 text-[12.5px] font-medium transition ${
                              settings.normalize === opt.key
                                ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </SettingGroup>

                    <SettingGroup title={`Crossfade (${settings.crossfadeSecs === 0 ? (isEn ? "Off / Gapless" : "Tắt / Liên tục") : `${settings.crossfadeSecs}s`})`}>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        value={settings.crossfadeSecs}
                        onChange={(e) => patch({ crossfadeSecs: parseInt(e.target.value, 10) })}
                        className="veluna-slider w-full"
                      />
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {[
                          { key: "smooth", label: "Smooth (Equal-Power)" },
                          { key: "linear", label: "Linear" },
                          { key: "bass-swap", label: "Bass Swap DJ" },
                        ].map((st) => (
                          <button
                            key={st.key}
                            type="button"
                            onClick={() => patch({ crossfadeStyle: st.key })}
                            className={`rounded-xl border px-2.5 py-1.5 text-[12px] font-medium transition ${
                              settings.crossfadeStyle === st.key
                                ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                                : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </SettingGroup>

                    <ToggleRow
                      label={isEn ? "Gapless Playback" : "Phát liền mạch (Gapless)"}
                      desc={isEn ? "Eliminate silence gaps between album tracks when Crossfade is 0s" : "Loại bỏ khoảng lặng giữa các bài trong album khi tắt Crossfade"}
                      checked={settings.gapless}
                      onChange={(v) => patch({ gapless: v })}
                    />
                    <ToggleRow
                      label={isEn ? "Autoplay Radio" : "Tự động phát tiếp (Autoplay Radio)"}
                      desc={isEn ? "Fetch similar tracks automatically when queue ends" : "Tự động gợi ý bài tương tự khi hết danh sách chờ"}
                      checked={settings.autoplay}
                      onChange={(v) => patch({ autoplay: v })}
                    />
                  </>
                )}

                {tab === "account" && (
                  <div className="space-y-4">
                    {account?.signed_in ? (
                      <div className="flex items-center justify-between rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4">
                        <div className="flex items-center gap-3.5">
                          {account.avatar_url ? (
                            <img
                              src={account.avatar_url}
                              alt=""
                              className="h-13 w-13 rounded-full object-cover ring-2 ring-emerald-400/40"
                            />
                          ) : (
                            <span className="flex h-13 w-13 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                              <User className="h-6 w-6" />
                            </span>
                          )}
                          <div>
                            <div className="text-[15px] font-bold text-white">
                              {account.account_name || "YouTube Music"}
                            </div>
                            <div className="text-[12px] text-emerald-300">
                              {account.account_handle || (isEn ? "Signed in · Library synced" : "Đã kết nối · Đã đồng bộ Thư viện")}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.ytmSignOut();
                            onAccountChanged({ signed_in: false });
                          }}
                          className="rounded-xl border border-red-400/30 bg-red-500/15 px-3.5 py-2 text-[12.5px] font-medium text-red-200 hover:bg-red-500/25"
                        >
                          {isEn ? "Sign out" : "Đăng xuất"}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3 rounded-2xl border border-white/12 bg-white/[0.03] p-5">
                        <div className="text-[15px] font-bold text-white">
                          {isEn ? "Sign in with Google / YouTube Music" : "Đăng nhập Google / YouTube Music"}
                        </div>
                        <p className="text-[12.5px] leading-relaxed text-zinc-400">
                          {isEn
                            ? "Sign in with 1 click using a secure embedded browser window to sync Liked Songs, private playlists, saved albums, subscriptions, and personalized Home."
                            : "Đăng nhập 1 chạm qua cửa sổ trình duyệt tích hợp an toàn để đồng bộ Bài hát đã thích, Playlist riêng tư, Album đã lưu, Nghệ sĩ đăng ký và Trang chủ cá nhân hóa."}
                        </p>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          disabled={googleBusy}
                          onClick={handleGoogleLogin}
                          className="flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-[13px] font-bold text-zinc-950 shadow-[0_0_24px_rgba(var(--accent-rgb),0.4)] transition hover:brightness-110 disabled:opacity-50"
                        >
                          <LogIn className="h-4 w-4" />
                          <span>
                            {googleBusy
                              ? isEn
                                ? "Opening Google Sign-In..."
                                : "Đang mở cửa sổ đăng nhập Google..."
                              : isEn
                              ? "Sign in with Google (1-Click)"
                              : "Đăng nhập bằng Google (1 chạm)"}
                          </span>
                        </motion.button>
                      </div>
                    )}

                    {/* Manual Cookie Fallback */}
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
                      <button
                        type="button"
                        onClick={() => setShowManualCookie((v) => !v)}
                        className="flex w-full items-center justify-between text-left text-[12.5px] font-medium text-zinc-300 hover:text-white"
                      >
                        <span>
                          {isEn
                            ? "Advanced: Paste Cookie / SAPISID manually"
                            : "Nâng cao: Dán Cookie / SAPISID thủ công"}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {showManualCookie ? "▲" : "▼"}
                        </span>
                      </button>

                      {showManualCookie && (
                        <div className="mt-3 space-y-2.5">
                          <textarea
                            rows={4}
                            value={cookieInput}
                            onChange={(e) => setCookieInput(e.target.value)}
                            placeholder="SAPISID=...; __Secure-3PAPISID=...; SID=...;"
                            className="font-mono-num w-full rounded-xl border border-white/10 bg-black/45 p-3 text-[11.5px] text-zinc-200 placeholder-zinc-600 outline-none focus:border-[var(--accent)]"
                          />
                          {cookieErr && <div className="text-[12px] text-red-400">{cookieErr}</div>}
                          <button
                            type="button"
                            disabled={cookieBusy || !cookieInput.trim()}
                            onClick={handleSaveCookies}
                            className="rounded-full bg-white/12 px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-white/20 disabled:opacity-40"
                          >
                            {cookieBusy
                              ? isEn
                                ? "Verifying..."
                                : "Đang xác thực..."
                              : isEn
                              ? "Save Cookie"
                              : "Lưu Cookie"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {tab === "integrations" && (
                  <div className="space-y-4">
                    {/* Discord Rich Presence Card */}
                    <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[14px] font-bold text-white">Discord Rich Presence</div>
                          <div className="text-[11.5px] text-zinc-400">
                            {isEn
                              ? '"Listening to VelunaMusic" with cover art, live progress & buttons'
                              : 'Hiển thị "Listening to VelunaMusic" kèm ảnh bìa, thanh tiến trình & nút bấm'}
                          </div>
                        </div>
                        <span
                          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${discordPill.cls}`}
                        >
                          <span className={`h-2 w-2 rounded-full ${discordPill.dot}`} />
                          {discordPill.text}
                        </span>
                      </div>

                      <ToggleRow
                        label={isEn ? "Enable Discord RPC" : "Bật Discord Rich Presence"}
                        desc={isEn ? "Auto-reconnects whenever Discord desktop starts" : "Tự động kết nối lại ngay khi bạn mở Discord"}
                        checked={settings.discordRpcEnabled}
                        onChange={(v) => patch({ discordRpcEnabled: v })}
                      />
                      <ToggleRow
                        label={isEn ? "Show Action Buttons" : "Hiển thị nút hành động"}
                        desc={isEn ? '"Listen on YouTube Music" & "Get VelunaMusic"' : '"Listen on YouTube Music" & "Get VelunaMusic"'}
                        checked={settings.discordShowButtons}
                        onChange={(v) => patch({ discordShowButtons: v })}
                      />
                      <ToggleRow
                        label={isEn ? "Hide Presence When Paused" : "Ẩn trạng thái khi tạm dừng"}
                        desc={isEn ? "Otherwise displays a clean Paused badge without timer" : "Nếu tắt sẽ hiển thị huy hiệu Paused gọn gàng"}
                        checked={settings.discordHideWhenPaused}
                        onChange={(v) => patch({ discordHideWhenPaused: v })}
                      />
                      <div>
                        <div className="mb-1 text-[11.5px] font-medium text-zinc-300">
                          {isEn ? "Custom Discord Application ID (Optional)" : "Discord Application ID tùy chỉnh (Tùy chọn)"}
                        </div>
                        <input
                          type="text"
                          value={settings.discordAppId}
                          onChange={(e) => patch({ discordAppId: e.target.value })}
                          placeholder="1521756469433991299"
                          className="font-mono-num w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-[12px] text-white placeholder-zinc-600 outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>

                    {/* System & HaloIsland */}
                    <div className="space-y-2.5">
                      <ToggleRow
                        label={isEn ? "HaloIsland Liquid Glass Sync" : "Đồng bộ HaloIsland Dynamic Island"}
                        desc="Named Pipe \\.\pipe\veluna_halo_v1 · lyrics, artwork & controls"
                        checked={settings.haloIpcEnabled}
                        onChange={(v) => patch({ haloIpcEnabled: v })}
                      />
                      <ToggleRow
                        label="Windows SMTC & Media Keys"
                        desc={isEn ? "Hardware play/pause/skip keys & lock screen controls" : "Phím media bàn phím và bảng điều khiển màn hình khóa"}
                        checked={settings.smtcEnabled}
                        onChange={(v) => patch({ smtcEnabled: v })}
                      />
                      <ToggleRow
                        label={isEn ? "Start with Windows" : "Khởi động cùng Windows"}
                        desc={isEn ? "Launch VelunaMusic automatically on sign-in" : "Tự mở VelunaMusic khi đăng nhập Windows"}
                        checked={settings.autostartEnabled}
                        onChange={(v) => patch({ autostartEnabled: v })}
                      />
                      <ToggleRow
                        label={isEn ? "Minimize to Tray (~20 MB RAM)" : "Thu xuống khay hệ thống (~20 MB RAM)"}
                        desc={isEn ? "Close WebView2 on X while Rust keeps playing in background" : "Giải phóng WebView2 khi đóng cửa sổ nhưng vẫn phát nhạc nền"}
                        checked={settings.minimizeToTray}
                        onChange={(v) => patch({ minimizeToTray: v })}
                      />
                    </div>

                    {/* Optional Scrobbling */}
                    <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
                      <div className="text-[13px] font-bold text-white">
                        {isEn ? "Scrobbling (ListenBrainz & Last.fm)" : "Ghi nhận lịch sử nghe (ListenBrainz & Last.fm)"}
                      </div>
                      <div>
                        <div className="mb-1 text-[11.5px] text-zinc-400">ListenBrainz User Token</div>
                        <input
                          type="password"
                          value={settings.listenbrainzToken}
                          onChange={(e) => patch({ listenbrainzToken: e.target.value })}
                          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                          className="font-mono-num w-full rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-[12px] text-white outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={settings.lastfmApiKey}
                          onChange={(e) => patch({ lastfmApiKey: e.target.value })}
                          placeholder="Last.fm API Key"
                          className="font-mono-num rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-[11.5px] text-white outline-none focus:border-[var(--accent)]"
                        />
                        <input
                          type="password"
                          value={settings.lastfmApiSecret}
                          onChange={(e) => patch({ lastfmApiSecret: e.target.value })}
                          placeholder="API Secret"
                          className="font-mono-num rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-[11.5px] text-white outline-none focus:border-[var(--accent)]"
                        />
                        <input
                          type="password"
                          value={settings.lastfmSessionKey}
                          onChange={(e) => patch({ lastfmSessionKey: e.target.value })}
                          placeholder="Session Key"
                          className="font-mono-num rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-[11.5px] text-white outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {tab === "offline" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                        <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                          {isEn ? "Offline Tracks" : "Bài đã tải"}
                        </div>
                        <div className="font-mono-num mt-1 text-[22px] font-bold text-white">
                          {storage?.offlineCount ?? 0}
                        </div>
                      </div>
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                        <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                          {isEn ? "Downloads Size" : "Dung lượng tải"}
                        </div>
                        <div className="font-mono-num mt-1 text-[22px] font-bold text-[var(--accent)]">
                          {formatBytes(storage?.downloadsBytes ?? 0)}
                        </div>
                      </div>
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                        <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                          {isEn ? "Audio Cache" : "Bộ nhớ đệm"}
                        </div>
                        <div className="font-mono-num mt-1 text-[22px] font-bold text-zinc-200">
                          {formatBytes(storage?.cacheBytes ?? 0)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const next = await api.clearAudioCache();
                        setStorage(next);
                      }}
                      className="flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2 text-[12.5px] font-medium text-zinc-200 hover:bg-white/12"
                    >
                      <Trash2 className="h-4 w-4 text-red-300" />
                      <span>{isEn ? "Clear Audio Cache" : "Dọn dẹp bộ nhớ đệm âm thanh"}</span>
                    </button>

                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[14px] font-semibold text-white">
                            {isEn ? "Software Updates" : "Cập nhật VelunaMusic"}
                          </div>
                          <div className="text-[12px] text-zinc-400">
                            GitHub Releases · siloneedsleep/VelunaMusic
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={checkingUpdate}
                          onClick={handleCheckUpdate}
                          className="flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-1.5 text-[12.5px] font-semibold text-zinc-950 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
                          <span>{isEn ? "Check now" : "Kiểm tra ngay"}</span>
                        </button>
                      </div>
                      {updateRes && (
                        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 p-3 text-[12.5px] text-zinc-200">
                          <div>
                            {updateRes.hasUpdate ? (
                              <span className="font-semibold text-[var(--accent)]">
                                {isEn
                                  ? `New version available: ${updateRes.latestVersion}`
                                  : `Có phiên bản mới: ${updateRes.latestVersion}`}
                              </span>
                            ) : (
                              <span>
                                {isEn
                                  ? `You're up to date (${updateRes.currentVersion})`
                                  : `Bạn đang dùng phiên bản mới nhất (${updateRes.currentVersion})`}
                              </span>
                            )}
                          </div>
                          {updateRes.hasUpdate && (
                            <button
                              type="button"
                              onClick={() => api.openExternalUrl(updateRes.releaseUrl)}
                              className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-white/20"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>{isEn ? "Download" : "Tải về"}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const SettingGroup: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="space-y-2.5">
    <div className="text-[12.5px] font-semibold text-zinc-200">{title}</div>
    {children}
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, desc, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 transition hover:bg-white/[0.05]">
    <div>
      <div className="text-[13px] font-medium text-white">{label}</div>
      <div className="text-[11.5px] text-zinc-400">{desc}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${
        checked ? "bg-[var(--accent)]" : "bg-white/15"
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  </label>
);
