import React, { useEffect, useState } from "react";
import {
  Check,
  HardDrive,
  Link2,
  Palette,
  RefreshCw,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
} from "lucide-react";
import { api, formatBytes } from "../api";
import type {
  AppSettings,
  AudioDeviceItem,
  GlassPreset,
  StorageStats,
  UpdateCheckResult,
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
}

export const SettingsModal: React.FC<Props> = ({
  open,
  initialTab,
  onClose,
  settings,
  onSaveSettings,
  account,
  onAccountChanged,
}) => {
  const isEn = settings.language === "en";
  const [tab, setTab] = useState(initialTab || "appearance");
  const [devices, setDevices] = useState<AudioDeviceItem[]>([]);
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [cookieInput, setCookieInput] = useState("");
  const [cookieErr, setCookieErr] = useState<string | null>(null);
  const [cookieBusy, setCookieBusy] = useState(false);
  const [updateRes, setUpdateRes] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab || "appearance");
      api.listAudioDevices().then(setDevices).catch(() => {});
      api.getStorageStats().then(setStorage).catch(() => {});
    }
  }, [open, initialTab]);

  if (!open) return null;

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

  const handleSaveCookies = async () => {
    if (!cookieInput.trim()) return;
    setCookieBusy(true);
    setCookieErr(null);
    try {
      const status = await api.ytmSetCookies(cookieInput.trim());
      onAccountChanged(status);
      setCookieInput("");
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
    { key: "appearance", label: isEn ? "Appearance" : "Giao diện", icon: <Palette className="h-4 w-4" /> },
    { key: "audio", label: isEn ? "Audio" : "Âm thanh", icon: <Volume2 className="h-4 w-4" /> },
    { key: "account", label: "YouTube Music", icon: <User className="h-4 w-4" /> },
    { key: "integrations", label: isEn ? "Integrations" : "Tích hợp", icon: <Link2 className="h-4 w-4" /> },
    { key: "offline", label: isEn ? "Offline & Updates" : "Ngoại tuyến & Cập nhật", icon: <HardDrive className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="glass-modal relative z-10 flex h-[600px] w-full max-w-[820px] overflow-hidden rounded-3xl">
        {/* Left Nav */}
        <div className="flex w-[220px] shrink-0 flex-col border-r border-white/[0.08] bg-black/25 p-3">
          <div className="px-3 py-2 text-[15px] font-bold text-white">
            {isEn ? "Settings" : "Cài đặt"}
          </div>
          <div className="mt-2 flex flex-1 flex-col gap-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition ${
                  tab === t.key
                    ? "bg-[rgba(var(--accent-rgb),0.16)] text-white"
                    : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
                }`}
              >
                <span className={tab === t.key ? "text-[var(--accent)]" : "text-zinc-500"}>
                  {t.icon}
                </span>
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>
          <div className="font-mono-num px-3 py-2 text-[11px] text-zinc-500">
            VelunaMusic Full v2.0.0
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
                          boxShadow:
                            settings.accentColor === hex ? `0 0 14px ${hex}` : "none",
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
                        <div className="text-[11px] text-zinc-400">
                          {isEn ? "Auto square-crop" : "Tự cắt vuông 256×256"}
                        </div>
                      </div>
                      <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                    </label>
                  </div>
                </SettingGroup>

                <ToggleRow
                  title={isEn ? "Dynamic Cover Ambient Canvas" : "Nền ánh sáng hòa theo ảnh bìa"}
                  desc={isEn ? "Automatically pauses when window is hidden" : "Tự động tạm dừng khi ẩn cửa sổ để tiết kiệm GPU/pin"}
                  checked={settings.ambientEnabled}
                  onChange={(v) => patch({ ambientEnabled: v })}
                />
                <ToggleRow
                  title={isEn ? "Reduce Motion" : "Giảm hiệu ứng chuyển động"}
                  desc={isEn ? "Disables ambient floating animations" : "Tắt các chuyển động nền liên tục"}
                  checked={settings.reduceMotion}
                  onChange={(v) => patch({ reduceMotion: v })}
                />

                <SettingGroup title={isEn ? "Language" : "Ngôn ngữ"}>
                  <div className="flex gap-2">
                    {[
                      { k: "vi", l: "Tiếng Việt" },
                      { k: "en", l: "English" },
                    ].map((langOpt) => (
                      <button
                        key={langOpt.k}
                        type="button"
                        onClick={() => patch({ language: langOpt.k })}
                        className={`rounded-xl border px-4 py-2 text-[12.5px] font-medium transition ${
                          settings.language === langOpt.k
                            ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                            : "border-white/10 bg-white/[0.04] text-zinc-300"
                        }`}
                      >
                        {langOpt.l}
                      </button>
                    ))}
                  </div>
                </SettingGroup>
              </>
            )}

            {tab === "audio" && (
              <>
                <SettingGroup title={isEn ? "Output Device" : "Thiết bị phát âm thanh"}>
                  <select
                    value={settings.outputDevice || ""}
                    onChange={(e) => patch({ outputDevice: e.target.value || null })}
                    className="w-full rounded-xl border border-white/12 bg-[#0d1017] px-3.5 py-2.5 text-[13px] text-white outline-none focus:border-[var(--accent)]"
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
                      { k: "normal", l: "-14 LUFS (Chuẩn)" },
                      { k: "quiet", l: "-19 LUFS (Êm)" },
                      { k: "off", l: isEn ? "Off" : "Tắt" },
                    ].map((m) => (
                      <button
                        key={m.k}
                        type="button"
                        onClick={() => patch({ normalize: m.k })}
                        className={`rounded-xl border px-3 py-2 text-[12.5px] font-medium transition ${
                          settings.normalize === m.k
                            ? "border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.18)] text-white"
                            : "border-white/10 bg-white/[0.04] text-zinc-300"
                        }`}
                      >
                        {m.l}
                      </button>
                    ))}
                  </div>
                </SettingGroup>

                <ToggleRow
                  title={isEn ? "Autoplay Radio" : "Tự động phát nhạc tương tự (Autoplay)"}
                  desc={isEn ? "Continue playing related tracks after queue finishes" : "Tự nạp thêm bài gợi ý khi hết danh sách chờ"}
                  checked={settings.autoplay}
                  onChange={(v) => patch({ autoplay: v })}
                />
              </>
            )}

            {tab === "account" && (
              <div className="space-y-4">
                <div className="glass-card flex items-center justify-between rounded-2xl p-4">
                  <div className="flex items-center gap-3">
                    {account?.avatar_url ? (
                      <img src={account.avatar_url} alt="" className="h-11 w-11 rounded-full" />
                    ) : (
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.08] text-zinc-300">
                        <User className="h-5 w-5" />
                      </span>
                    )}
                    <div>
                      <div className="text-[14px] font-semibold text-white">
                        {account?.signed_in
                          ? account.account_name || "YouTube Music"
                          : isEn
                          ? "Not signed in (Guest mode)"
                          : "Chưa đăng nhập (Chế độ khách)"}
                      </div>
                      <div className="text-[12px] text-zinc-400">
                        {account?.signed_in
                          ? account.account_handle || "Windows Credential Manager"
                          : isEn
                          ? "Paste music.youtube.com cookies to sync likes & personalized Home"
                          : "Dán cookie từ music.youtube.com để đồng bộ lượt thích & Trang chủ cá nhân"}
                      </div>
                    </div>
                  </div>
                  {account?.signed_in && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.ytmSignOut();
                        onAccountChanged({ signed_in: false });
                      }}
                      className="rounded-xl border border-red-400/30 bg-red-500/15 px-3.5 py-1.5 text-[12px] font-medium text-red-200 hover:bg-red-500/25"
                    >
                      {isEn ? "Sign out" : "Đăng xuất"}
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-[12px] font-medium text-zinc-300">
                    {isEn ? "YouTube Music Cookie Header" : "Chuỗi Cookie YouTube Music"}
                  </label>
                  <textarea
                    rows={4}
                    value={cookieInput}
                    onChange={(e) => setCookieInput(e.target.value)}
                    placeholder="SAPISID=...; __Secure-3PAPISID=...;"
                    className="font-mono-num w-full rounded-2xl border border-white/12 bg-black/35 p-3 text-[12px] text-zinc-200 placeholder-zinc-600 outline-none focus:border-[var(--accent)]"
                  />
                  {cookieErr && <p className="text-[12px] text-red-300">{cookieErr}</p>}
                  <button
                    type="button"
                    disabled={cookieBusy || !cookieInput.trim()}
                    onClick={handleSaveCookies}
                    className="rounded-full bg-[var(--accent)] px-4 py-2 text-[12.5px] font-semibold text-zinc-950 disabled:opacity-40"
                  >
                    {cookieBusy
                      ? isEn
                        ? "Connecting..."
                        : "Đang kết nối..."
                      : isEn
                      ? "Save securely to Windows Vault"
                      : "Lưu an toàn vào Windows Vault"}
                  </button>
                </div>
              </div>
            )}

            {tab === "integrations" && (
              <div className="space-y-3">
                <ToggleRow
                  title={isEn ? "Smart System Tray (~20 MB Background RAM)" : "Thu gọn xuống khay hệ thống (~20 MB RAM nền)"}
                  desc={
                    isEn
                      ? "Closing the window destroys WebView2 while Rust audio, HaloIsland IPC, SMTC & Discord keep running"
                      : "Khi đóng cửa sổ, WebView2 được giải phóng hoàn toàn trong khi lõi Rust vẫn phát nhạc & đồng bộ HaloIsland ở ~20 MB RAM"
                  }
                  checked={settings.minimizeToTray}
                  onChange={(v) => patch({ minimizeToTray: v })}
                />
                <ToggleRow
                  title="HaloIsland Named Pipe IPC (veluna_halo_v1)"
                  desc={isEn ? "Live track state, synced lyrics, queue, and instant quick-controls" : "Đồng bộ tức thì trạng thái phát, lời bài hát, hàng chờ và 4 nút thao tác nhanh"}
                  checked={settings.haloIpcEnabled}
                  onChange={(v) => patch({ haloIpcEnabled: v })}
                />
                <ToggleRow
                  title="Windows SMTC"
                  desc={isEn ? "Windows 11 volume flyout, lock screen, and hardware media keys" : "Hiển thị điều khiển nhạc Windows 11 và hỗ trợ phím media trên bàn phím/tai nghe"}
                  checked={settings.smtcEnabled}
                  onChange={(v) => patch({ smtcEnabled: v })}
                />
                <ToggleRow
                  title="Discord Rich Presence"
                  desc={isEn ? "Show what you are listening to on your Discord profile" : "Hiển thị bài hát đang nghe trên hồ sơ Discord"}
                  checked={settings.discordRpcEnabled}
                  onChange={(v) => patch({ discordRpcEnabled: v })}
                />
              </div>
            )}

            {tab === "offline" && (
              <div className="space-y-4">
                <div className="glass-card space-y-3 rounded-2xl p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13.5px] font-semibold text-white">
                        {isEn ? "Offline Downloads & Cache" : "Lưu trữ ngoại tuyến & Bộ đệm"}
                      </div>
                      <div className="font-mono-num mt-0.5 text-[11.5px] text-zinc-400">
                        {storage
                          ? `${storage.offlineCount} ${isEn ? "offline tracks" : "bài ngoại tuyến"} · ${formatBytes(storage.downloadsBytes)} · Cache ${formatBytes(storage.cacheBytes)}`
                          : "—"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const s = await api.clearAudioCache();
                        setStorage(s);
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-1.5 text-[12px] text-zinc-200 hover:bg-white/12"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{isEn ? "Clear cache" : "Dọn bộ đệm"}</span>
                    </button>
                  </div>
                  {storage?.downloadsDir && (
                    <div className="font-mono-num truncate rounded-xl bg-black/30 px-3 py-1.5 text-[11px] text-zinc-400">
                      {storage.downloadsDir}
                    </div>
                  )}
                </div>

                <div className="glass-card space-y-3 rounded-2xl p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13.5px] font-semibold text-white">
                        {isEn ? "GitHub Releases Updates" : "Cập nhật từ GitHub Releases"}
                      </div>
                      <div className="font-mono-num mt-0.5 text-[11.5px] text-zinc-400">
                        siloneedsleep/VelunaMusic · v2.0.0
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={checkingUpdate}
                      onClick={handleCheckUpdate}
                      className="flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-1.5 text-[12px] font-semibold text-zinc-950 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
                      <span>{isEn ? "Check updates" : "Kiểm tra bản mới"}</span>
                    </button>
                  </div>
                  {updateRes && (
                    <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-[12.5px] text-zinc-200">
                      {updateRes.hasUpdate ? (
                        <div className="flex items-center justify-between">
                          <span>
                            {isEn ? "New version available:" : "Có phiên bản mới:"}{" "}
                            <strong className="text-[var(--accent)]">{updateRes.latestVersion}</strong>
                          </span>
                          <a
                            href={updateRes.releaseUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="underline text-[var(--accent)]"
                          >
                            GitHub ↗
                          </a>
                        </div>
                      ) : (
                        <span className="text-emerald-400">
                          {isEn
                            ? `You are up to date (${updateRes.latestVersion}).`
                            : `Bạn đang dùng phiên bản mới nhất (${updateRes.latestVersion}).`}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const SettingGroup: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="space-y-2.5">
    <div className="text-[12.5px] font-semibold text-zinc-200">{title}</div>
    {children}
  </div>
);

const ToggleRow: React.FC<{
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ title, desc, checked, onChange }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="glass-card flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left"
  >
    <div>
      <div className="text-[13.5px] font-semibold text-white">{title}</div>
      <div className="mt-0.5 text-[12px] text-zinc-400">{desc}</div>
    </div>
    <span
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
        checked ? "bg-[var(--accent)]" : "bg-white/15"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </span>
  </button>
);
