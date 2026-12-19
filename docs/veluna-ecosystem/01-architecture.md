# 01 — Kiến trúc hệ sinh thái Veluna Ecosystem

Tài liệu này là **nguồn sự thật duy nhất (Single Source of Truth)** cho ranh giới thư mục, định danh gói và trách nhiệm của 4 trụ cột thuộc **Veluna Ecosystem**.

## Bản đồ 4 trụ cột

| Trụ cột | Nền tảng & Stack | Định danh / Tiến trình | Vị trí trên máy phát triển (`<ECOSYSTEM_ROOT> = C:\Users\truon\OneDrive\Desktop`) | Trạng thái |
| :--- | :--- | :--- | :--- | :--- |
| **VelunaMusic PC** | Windows 11 · Rust (`eframe` / `egui` / `rodio` / `wgpu` / `souvlaki`) v2.0.0 | `VelunaMusic.exe` · AUMID `VelunaMusic` | `C:\Users\truon\Downloads\VelunaMusic` *(active)*<br>`C:\Users\truon\OneDrive\Desktop\VelunaMusic` *(reference/legacy chứa `site/`, `supabase/`, `android/` v1.1.0)* | Giữ nguyên, **không ghi đè** |
| **HaloIsland PC** | Windows 11 · Windhawk Tool Mod (C++20 / D3D11 / D2D1.1 / DirectComposition / WGC) | `halo-island` (`windhawk.exe`) | `C:\Users\truon\OneDrive\Desktop\HaloIsland\HaloIsland.wh.cpp` | Giữ nguyên, **không ghi đè** |
| **VelunaMusic Mobile** | Android (chính) & iOS (CI) · Tauri v2 Mobile (Rust/React + Kotlin/Media3) | Android: `xyz.siloneedsleep.velunamusic` | `C:\Users\truon\OneDrive\Desktop\VelunaMusic-Mobile\` | Scaffold ở **Part 3** |
| **HaloIsland Android** | Android 11–15+ · Native Kotlin + Jetpack Compose + WindowManager Overlay | Android: `xyz.siloneedsleep.haloisland` | `C:\Users\truon\OneDrive\Desktop\HaloIsland-Android\` | Scaffold ở **Part 2** |

## Các thư mục dùng chung

- `C:\Users\truon\OneDrive\Desktop\docs\veluna-ecosystem\` — 4 tài liệu đặc tả và hợp đồng AIDL chuẩn (`aidl/xyz/siloneedsleep/veluna/ipc/`).
- `C:\Users\truon\OneDrive\Desktop\shared-signing\` — Keystore ký dev dùng chung (`veluna-dev.keystore`) để hai APK Android cùng thỏa mãn quyền `protectionLevel="signature"`.
- **Web Showcase & Marketing:** `https://veluna.siloneedsleep.xyz/` (nguồn tại `C:\Users\truon\OneDrive\Desktop\VelunaMusic\site\`, deploy qua Vercel `equinoxnetwork/velunamusic`).

## Sơ đồ luồng giao tiếp

```mermaid
flowchart LR
    subgraph PC["Windows 11 Desktop"]
        VMP["VelunaMusic PC (Rust/egui)"]
        HIP["HaloIsland PC (Windhawk DComp)"]
        VMP <-->|"Named Pipe \\.\pipe\veluna_halo_v1 (NDJSON)"| HIP
        VMP -.->|"Fallback: Windows SMTC"| HIP
    end

    subgraph Mobile["Android (Cùng chữ ký keystore)"]
        VMM["VelunaMusic Mobile (Tauri v2 + Media3)"]
        HIA["HaloIsland Android (Kotlin/Compose Overlay)"]
        VMM <-->|"Bound Service + AIDL (xyz.siloneedsleep.veluna.ipc)"| HIA
        VMM -->|"FileProvider URI (FLAG_GRANT_READ_URI_PERMISSION)"| HIA
        VMM -.->|"Fallback: MediaSession / NotificationListener"| HIA
    end

    VMP -.->|"Tương lai: Supabase Realtime / Handoff"| VMM
```

## Quy tắc ranh giới mã nguồn

1. **Không trộn code PC và Mobile:** `HaloIsland.wh.cpp`, `C:\Users\truon\Downloads\VelunaMusic`, `C:\Users\truon\OneDrive\Desktop\VelunaMusic` và `C:\Users\truon\OneDrive\Desktop\windhawk-mods-pr` tuyệt đối không bị sửa bởi Part 2 hoặc Part 3.
2. **Độc lập triển khai, đồng nhất hợp đồng:** `HaloIsland-Android` và `VelunaMusic-Mobile` cùng sao chép nguyên bản 2 file `.aidl` từ `docs\veluna-ecosystem\aidl\xyz\siloneedsleep\veluna\ipc\` (không tự ý đổi chữ ký hàm hay package).
3. **Tương thích ngược khi cài đơn lẻ:**
   - Nếu chỉ cài `HaloIsland Android` (chưa cài `VelunaMusic Mobile`), đảo vẫn hoạt động qua `NotificationListenerService` + `MediaSessionManager` của Android.
   - Nếu chỉ cài `VelunaMusic Mobile`, ứng dụng vẫn phát nhạc đầy đủ qua Media3 `MediaSessionService` mà không cần `HaloIsland Android`.
4. **Hợp đồng tối giản trên Mobile:** Khác với PC Named Pipe (có thêm deep control), cầu nối AIDL Mobile chỉ phục vụ hiển thị đảo gọn nhẹ (phát/tạm dừng, chuyển bài, tua, đồng bộ lời bài hát, màu accent, ảnh bìa/avatar và mở app). Không bao giờ đưa Like, Shuffle, Repeat hay Up Next vào AIDL.
5. **Khóa ký dùng chung bắt buộc:** Trên Android, nếu hai APK ký bằng hai keystore khác nhau, `xyz.siloneedsleep.veluna.permission.HALO_IPC` sẽ từ chối kết nối `bindService`. Mọi build dev cục bộ phải dùng `shared-signing\veluna-dev.keystore`.
