import { Cloud, Download, Link2, Link2Off, RefreshCw } from "lucide-react";
import { AvatarPicker } from "../components/AvatarPicker";
import type { AppConfig, HaloBridgeStatus, UpdateInfo } from "../types/veluna";

interface SettingsPageProps {
  config: AppConfig;
  haloStatus: HaloBridgeStatus;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  updateMessage: string | null;
  onSelectVelunaAvatar: () => void;
  onUploadAvatar: (base64Png: string, dataUrl: string) => void;
  onToggleSupabaseSync: (enabled: boolean) => void;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
  onRefreshHaloStatus: () => void;
}

export function SettingsPage({
  config,
  haloStatus,
  updateInfo,
  checkingUpdate,
  installingUpdate,
  updateMessage,
  onSelectVelunaAvatar,
  onUploadAvatar,
  onToggleSupabaseSync,
  onCheckUpdate,
  onInstallUpdate,
  onRefreshHaloStatus
}: SettingsPageProps) {
  return (
    <div className="flex flex-col gap-4 pb-48">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-white">Cài đặt</h1>
        <p className="text-[12.5px] text-[#9CA3AF]">Tùy chỉnh VelunaMusic & kết nối HaloIsland</p>
      </div>

      <section className="flex flex-col gap-3 rounded-[22px] p-4 liquid-glass">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-white">Biểu tượng & Ảnh đại diện</h2>
            <p className="text-[12px] text-[#9CA3AF]">
              Đồng bộ sang HaloIsland qua FileProvider
            </p>
          </div>
        </div>
        <AvatarPicker
          mode={config.avatarMode}
          customAvatarDataUrl={config.customAvatarDataUrl}
          onSelectVeluna={onSelectVelunaAvatar}
          onUploadSquarePng={onUploadAvatar}
        />
      </section>

      <section className="flex flex-col gap-3 rounded-[22px] p-4 liquid-glass">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-full border ${
                haloStatus.connected
                  ? "bg-emerald-400/15 border-emerald-400/35 text-emerald-300"
                  : "bg-white/[0.06] border-white/[0.12] text-[#9CA3AF]"
              }`}
            >
              {haloStatus.connected ? <Link2 size={18} /> : <Link2Off size={18} />}
            </div>
            <div>
              <h2 className="text-[14.5px] font-semibold text-white">
                HaloIsland: {haloStatus.connected ? "Đã kết nối" : "Chưa kết nối"}
              </h2>
              <p className="text-[12px] text-[#9CA3AF]">
                {haloStatus.platform === "ios"
                  ? "iOS dùng Dynamic Island hệ thống (Now Playing)"
                  : haloStatus.connected
                    ? "Đang phát sóng AIDL thời gian thực"
                    : "Cài HaloIsland Android cùng chữ ký để đồng bộ"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefreshHaloStatus}
            aria-label="Kiểm tra lại kết nối"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-white/80"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[22px] p-4 liquid-glass">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-white">Cập nhật GitHub Releases</h2>
            <p className="text-[12px] text-[#9CA3AF]">
              Phiên bản hiện tại: {updateInfo?.currentVersion ?? "1.0.0"}
            </p>
          </div>
          <button
            type="button"
            onClick={onCheckUpdate}
            disabled={checkingUpdate}
            className="flex items-center gap-1.5 rounded-full bg-white/[0.09] px-3.5 py-2 text-[12px] font-medium text-white border border-white/[0.12] disabled:opacity-50"
          >
            <RefreshCw size={13} className={checkingUpdate ? "animate-spin" : ""} />
            Kiểm tra
          </button>
        </div>

        {updateInfo?.hasUpdate && updateInfo.apkDownloadUrl && (
          <button
            type="button"
            onClick={onInstallUpdate}
            disabled={installingUpdate}
            className="flex items-center justify-center gap-2 rounded-[16px] bg-sky-500 px-4 py-2.5 text-[13px] font-semibold text-[#08090D]"
          >
            <Download size={16} />
            {installingUpdate
              ? "Đang tải APK..."
              : `Tải & cài đặt v${updateInfo.latestVersion}`}
          </button>
        )}

        {updateMessage && (
          <p className="text-[12px] text-[#9CA3AF]">{updateMessage}</p>
        )}
      </section>

      <section className="flex items-center justify-between gap-3 rounded-[22px] p-4 liquid-glass">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-500/12 border border-sky-400/25 text-sky-400">
            <Cloud size={18} />
          </div>
          <div>
            <h2 className="text-[14.5px] font-semibold text-white">Đồng bộ PC ↔ Mobile</h2>
            <p className="text-[12px] text-[#9CA3AF]">
              Supabase Realtime (tùy chọn, không chặn chế độ offline)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onToggleSupabaseSync(!config.supabaseSyncEnabled)}
          role="switch"
          aria-checked={config.supabaseSyncEnabled}
          className={`relative h-7 w-12 shrink-0 rounded-full border transition ${
            config.supabaseSyncEnabled
              ? "bg-sky-500 border-sky-400"
              : "bg-white/10 border-white/15"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5.5 w-5.5 rounded-full bg-white transition-transform ${
              config.supabaseSyncEnabled ? "translate-x-[22px]" : "translate-x-0.5"
            }`}
          />
        </button>
      </section>
    </div>
  );
}
