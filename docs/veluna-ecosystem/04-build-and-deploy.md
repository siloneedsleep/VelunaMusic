# 04 — Hướng dẫn Build, Ký APK & Triển khai (Android & iOS)

## 1. Trạng thái Toolchain trên máy phát triển (đã tự động kiểm tra ngày 2026-12-19)

| Công cụ | Trạng thái | Đường dẫn / Phiên bản |
| :--- | :--- | :--- |
| `rustc` / `cargo` | Sẵn sàng | `1.99.1` (`C:\Users\truon\.cargo\bin\`) |
| Rust Android Targets | Sẵn sàng | `aarch64-linux-android`, `armv7-linux-androideabi`, `x86_64-linux-android` |
| `node` / `npm` | Sẵn sàng | Node `v24.22.3`, npm `11.19.1` (`C:\Users\truon\.local\nodejs\`) |
| `pnpm` | Chưa cài | Cài qua `npm install -g pnpm` (hoặc dùng `npm`) |
| `adb` | Sẵn sàng | `1.0.41` (WinGet Google Platform Tools) |
| `java` / `keytool` | Java 8 (JRE) | `1.8.0_511` (`C:\Program Files\Java\jre1.8.0_511\bin\keytool.exe`) |
| **JDK 17+** | **Thiếu (`JAVA_HOME` trống)** | Cần cho Android Gradle Plugin 8.x & Kotlin 2.x (khuyến nghị Eclipse Temurin JDK 17) |
| **Android SDK / NDK** | **Thiếu (`ANDROID_HOME` / `ANDROID_NDK_HOME` trống)** | Cần Android Studio hoặc `cmdline-tools` (Platform 35, Build-Tools 35.0.0, NDK `27.2.12479018`) |
| `gradle` | Chưa cài toàn cục | Dùng Gradle Wrapper (`./gradlew`) trong từng dự án ở Part 2 / Part 3 |

Lệnh cài nhanh phần còn thiếu trên Windows (PowerShell):

```powershell
winget install EclipseAdoptium.Temurin.17.JDK
winget install Google.AndroidStudio
```

Sau khi cài xong, thiết lập biến môi trường người dùng:

```powershell
[Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Eclipse Adoptium\jdk-17.x.x-hotspot", "User")
[Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
[Environment]::SetEnvironmentVariable("ANDROID_NDK_HOME", "$env:LOCALAPPDATA\Android\Sdk\ndk\27.2.12479018", "User")
```

*(Nếu dùng JDK đi kèm Android Studio, trỏ `JAVA_HOME` vào `C:\Program Files\Android\Android Studio\jbr`.)*

## 2. Shared Signing Keystore (Dev cục bộ)

Để `HaloIsland Android` và `VelunaMusic Android` vượt qua kiểm tra `protectionLevel="signature"` của quyền `xyz.siloneedsleep.veluna.permission.HALO_IPC`, **cả hai APK bắt buộc dùng chung keystore**:

- **Đường dẫn:** `C:\Users\truon\OneDrive\Desktop\shared-signing\veluna-dev.keystore`
- **Loại:** PKCS12 (RSA 2048-bit, hiệu lực 10.000 ngày)
- **Alias:** `veluna`
- **Store Password / Key Password (chỉ dành cho dev cục bộ):** `veluna-dev-2026`
- **Bảo mật Git:** `shared-signing\.gitignore` đã chặn `*.keystore` và `*.jks`. **Không bao giờ commit keystore hoặc password lên Git công khai**; khi phát hành chính thức, tạo keystore release riêng và lưu trong GitHub Secrets (`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`).

Cấu hình gợi ý trong `signingConfigs` (Part 2 & Part 3):

```kotlin
signingConfigs {
    create("velunaDev") {
        storeFile = file("../../shared-signing/veluna-dev.keystore")
        storePassword = System.getenv("VELUNA_KEYSTORE_PASSWORD") ?: "veluna-dev-2026"
        keyAlias = System.getenv("VELUNA_KEY_ALIAS") ?: "veluna"
        keyPassword = System.getenv("VELUNA_KEY_PASSWORD") ?: "veluna-dev-2026"
    }
}
```

## 3. Build & cài APK qua `adb`

```powershell
# HaloIsland Android (Part 2)
Set-Location "C:\Users\truon\OneDrive\Desktop\HaloIsland-Android"
.\gradlew.bat assembleDebug
adb install -r "app\build\outputs\apk\debug\app-debug.apk"

# VelunaMusic Mobile (Part 3 — Tauri v2 Android)
Set-Location "C:\Users\truon\OneDrive\Desktop\VelunaMusic-Mobile"
npm run tauri android build -- --apk --target aarch64
adb install -r "src-tauri\gen\android\app\build\outputs\apk\universal\debug\app-universal-debug.apk"
```

Kiểm tra hai gói đã nhận cùng chữ ký:

```powershell
adb shell dumpsys package xyz.siloneedsleep.velunamusic | Select-String "signatures|HALO_IPC"
adb shell dumpsys package xyz.siloneedsleep.haloisland | Select-String "signatures|HALO_IPC"
```

## 4. Quyền hệ thống Android 14 / 15+ cần cấp

### `HaloIsland Android` (`xyz.siloneedsleep.haloisland`)
- **Hiển thị trên ứng dụng khác (`SYSTEM_ALERT_WINDOW`):** Cài đặt → Ứng dụng → Truy cập đặc biệt → *Hiển thị trên ứng dụng khác*.
- **Truy cập thông báo (`BIND_NOTIFICATION_LISTENER_SERVICE`):** Dùng làm fallback khi VelunaMusic đóng hoặc cho các trình phát nhạc khác.
- **Thông báo (`POST_NOTIFICATIONS`):** Bắt buộc trên Android 13+ để giữ Foreground Service hiển thị trạng thái.
- **Foreground Service (`FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_SPECIAL_USE` hoặc `MEDIA_PLAYBACK`):** Khai báo rõ `property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"` trong Manifest (bắt buộc Android 14+).
- **Tắt tối ưu pin (khuyến nghị):** Cho phép chạy nền *Không hạn chế* trên Samsung One UI / HyperOS để không bị ngắt lớp phủ.
- **Quyền IPC:** `xyz.siloneedsleep.veluna.permission.HALO_IPC` + `<queries><package android:name="xyz.siloneedsleep.velunamusic" /></queries>`.

### `VelunaMusic Mobile` (`xyz.siloneedsleep.velunamusic`)
- **Internet & Mạng (`INTERNET`, `ACCESS_NETWORK_STATE`).**
- **Phát nhạc nền (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK`).**
- **Thông báo điều khiển nhạc (`POST_NOTIFICATIONS`).**
- **Chọn ảnh đại diện:** Dùng Android Photo Picker (`PickVisualMedia`) — không cần quyền đọc toàn bộ bộ nhớ (`READ_EXTERNAL_STORAGE` / `READ_MEDIA_IMAGES`).
- **Xác nhận nguồn phát:** Export `FileProvider` (`xyz.siloneedsleep.velunamusic.haloprovider`) và Service AIDL với permission `HALO_IPC`.

## 5. Hướng dẫn build & sideload iOS (GitHub Actions)

Do máy phát triển chạy Windows (không có Xcode / macOS cục bộ), bản iOS của **VelunaMusic Mobile** (Tauri v2 Mobile) được biên dịch trên GitHub Actions `macos-latest` và sideload dạng `.ipa` chưa ký (unsigned) / ký lại tại máy:

1. **Workflow CI (`.github/workflows/ios-build.yml`):**
   - Runner: `macos-latest` (Xcode 16+).
   - Cài Rust targets: `aarch64-apple-ios` (+ `aarch64-apple-ios-sim` nếu kiểm thử).
   - Cài Node 22+, dependencies frontend, chạy `npx tauri ios build --debug` với cờ bỏ qua code-signing (`CODE_SIGNING_ALLOWED=NO` / `CODE_SIGNING_REQUIRED=NO`).
   - Đóng gói `Payload/VelunaMusic.app` → `VelunaMusic-unsigned.ipa` và xuất lên GitHub Actions Artifacts.
2. **Sideload lên iPhone:**
   - Tải artifact `VelunaMusic-unsigned.ipa`.
   - Ký & cài đặt qua **SideStore**, **AltStore**, hoặc **Sideloadly** bằng Apple ID cá nhân (miễn phí gia hạn 7 ngày) hoặc chứng chỉ nhà phát triển.
3. **Lưu ý nền tảng iOS:** Apple không cho phép ứng dụng bên thứ ba tạo Dynamic Island overlay toàn hệ thống như Android `SYSTEM_ALERT_WINDOW`, nên `HaloIsland` chỉ triển khai trên Android; trên iOS, VelunaMusic tích hợp native Now Playing (`MPNowPlayingInfoCenter`) để hiển thị trực tiếp lên Dynamic Island / Lock Screen hệ thống.
