import { Check, Upload } from "lucide-react";
import { useRef, type ChangeEvent } from "react";
import type { AvatarMode } from "../types/veluna";

interface AvatarPickerProps {
  mode: AvatarMode;
  customAvatarDataUrl: string | null;
  onSelectVeluna: () => void;
  onUploadSquarePng: (base64Png: string, dataUrl: string) => void;
}

async function cropSquare256Png(file: File): Promise<{ base64: string; dataUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = Math.floor((bitmap.width - side) / 2);
  const sy = Math.floor((bitmap.height - side) / 2);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Không khởi tạo được bộ xử lý ảnh.");
  }
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, 256, 256);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/png");
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  return { base64, dataUrl };
}

export function AvatarPicker({
  mode,
  customAvatarDataUrl,
  onSelectVeluna,
  onUploadSquarePng
}: AvatarPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const result = await cropSquare256Png(file);
      onUploadSquarePng(result.base64, result.dataUrl);
    } finally {
      event.target.value = "";
    }
  };

  return (
    <div className="grid grid-cols-2 gap-3">
      <button
        type="button"
        onClick={onSelectVeluna}
        className={`relative flex flex-col items-center gap-2.5 rounded-[20px] p-4 border transition ${
          mode === "veluna"
            ? "bg-sky-500/12 border-sky-400/50"
            : "bg-white/[0.04] border-white/[0.10]"
        }`}
      >
        {mode === "veluna" && (
          <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-sky-400 text-[#08090D]">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
        <img
          src="/veluna-icon.png"
          alt="Veluna"
          className="h-14 w-14 rounded-[16px] border border-white/15 object-cover"
        />
        <span className="text-[13px] font-semibold text-white">Veluna</span>
      </button>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={`relative flex flex-col items-center gap-2.5 rounded-[20px] p-4 border transition ${
          mode === "custom"
            ? "bg-sky-500/12 border-sky-400/50"
            : "bg-white/[0.04] border-white/[0.10]"
        }`}
      >
        {mode === "custom" && (
          <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-sky-400 text-[#08090D]">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
        {customAvatarDataUrl ? (
          <img
            src={customAvatarDataUrl}
            alt="Tải ảnh lên"
            className="h-14 w-14 rounded-[16px] border border-white/15 object-cover"
          />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-[16px] border border-dashed border-white/25 bg-white/[0.05] text-sky-400">
            <Upload size={22} />
          </div>
        )}
        <span className="text-[13px] font-semibold text-white">Tải ảnh lên</span>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
