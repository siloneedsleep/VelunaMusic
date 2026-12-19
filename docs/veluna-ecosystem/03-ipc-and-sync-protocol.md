# 03 — Giao thức IPC & Đồng bộ (AIDL Mobile + Supabase Tương lai)

Tài liệu định nghĩa hợp đồng IPC chuẩn giữa **VelunaMusic Android** (`xyz.siloneedsleep.velunamusic`) và **HaloIsland Android** (`xyz.siloneedsleep.haloisland`), cùng lược đồ đồng bộ đám mây tùy chọn để mở rộng PC ↔ Mobile.

## 1. Kiến trúc Android Bound Service + AIDL

Không sử dụng polling định kỳ, không mở localhost socket hay HTTP server nội bộ.

- **Package AIDL chuẩn:** `xyz.siloneedsleep.veluna.ipc`
- **File gốc duy nhất:**
  - `aidl/xyz/siloneedsleep/veluna/ipc/IVelunaHaloBridge.aidl`
  - `aidl/xyz/siloneedsleep/veluna/ipc/IVelunaHaloCallback.aidl`
- **Chủ sở hữu Service (Host):** `VelunaMusic Android` export Service với action `xyz.siloneedsleep.veluna.ACTION_BIND_HALO_BRIDGE` và bảo vệ bằng permission:
  - `xyz.siloneedsleep.veluna.permission.HALO_IPC` (`android:protectionLevel="signature"`).
- **Quyền bắt buộc trên Manifest của `HaloIsland Android`:**
  - `<uses-permission android:name="xyz.siloneedsleep.veluna.permission.HALO_IPC" />`
  - `<queries><package android:name="xyz.siloneedsleep.velunamusic" /></queries>`
- **Wake Broadcast:** Khi Service của VelunaMusic khởi động sẵn sàng, gửi broadcast giới hạn package (`setPackage("xyz.siloneedsleep.haloisland")`, bảo vệ bằng `HALO_IPC`) với action `xyz.siloneedsleep.veluna.ACTION_BRIDGE_READY` để HaloIsland bind lười (lazy bind).

## 2. Hợp đồng AIDL tối giản (KHÔNG có deep controls)

> **Ràng buộc nghiêm ngặt:** Hợp đồng Mobile tuyệt đối **không** chứa `like`, `shuffle`, `repeat`, hay `queue / Up Next`. (Các điều khiển sâu chỉ tồn tại trên Named Pipe `\\.\pipe\veluna_halo_v1` của Windows PC.)

### `IVelunaHaloCallback.aidl` (`oneway` — VelunaMusic → HaloIsland)
Dùng `oneway` để luồng âm thanh / Media3 của VelunaMusic không bao giờ bị chặn bởi giao diện HaloIsland:

```aidl
package xyz.siloneedsleep.veluna.ipc;

oneway interface IVelunaHaloCallback {
    void onHello(String appVersion, String accentHex, String avatarUri);
    void onTrackState(String id, String title, String artist, String artworkUri, long durationMs, long positionMs, long anchorElapsedRealtimeMs, boolean playing, float playbackRate, String accentHex);
    void onLyricLine(String currentLine, long lineStartMs, long lineEndMs, boolean synced);
    void onAppVisibilityChanged(boolean inBackground);
}
```

### `IVelunaHaloBridge.aidl` (HaloIsland → VelunaMusic)

```aidl
package xyz.siloneedsleep.veluna.ipc;

import xyz.siloneedsleep.veluna.ipc.IVelunaHaloCallback;

interface IVelunaHaloBridge {
    void registerCallback(IVelunaHaloCallback callback);
    void unregisterCallback(IVelunaHaloCallback callback);
    void requestSnapshot();
    void playPause();
    void next();
    void previous();
    void seekTo(long positionMs);
    void focusApp();
}
```

## 3. Toán nội suy tiến trình 120Hz (Zero-Poll)

VelunaMusic **chỉ gọi `onTrackState`** khi có thay đổi rời rạc: đổi bài, `play`/`pause`, tua (`seek`), đổi tốc độ phát (`playbackRate`), hoặc khi HaloIsland gọi `requestSnapshot()`.

- Phía **VelunaMusic** gắn mốc đơn điệu không phụ thuộc đồng hồ tường:
  `anchorElapsedRealtimeMs = SystemClock.elapsedRealtime()`
- Phía **HaloIsland** tự nội suy tại nhịp VSync (chỉ khi `playing == true` VÀ `PowerManager.isInteractive == true`):
  ```kotlin
  val deltaMs = (SystemClock.elapsedRealtime() - state.anchorElapsedRealtimeMs).coerceAtLeast(0L)
  val livePosMs = (state.positionMs + (deltaMs * state.playbackRate).toLong())
      .coerceIn(0L, state.durationMs.coerceAtLeast(0L))
  ```
- Khi `playing == false` hoặc màn hình tắt, dừng nội suy hoàn toàn (`0% CPU`).

## 4. Truyền ảnh bìa & avatar qua `FileProvider` (Zero-OOM)

Cấm truyền `Bitmap` hoặc `ByteArray` qua Binder (giới hạn transaction ~1MB gây `TransactionTooLargeException` và tốn RAM).

1. **VelunaMusic** lưu:
   - Ảnh bìa hiện tại (tối đa `512×512` WebP/PNG) tại `cacheDir/halo_share/artwork_<id>.png` (tự dọn file cũ).
   - Ảnh đại diện tùy chỉnh (nếu người dùng chọn `Tải ảnh lên`) tại `filesDir/halo_share/custom_avatar.png`.
2. Tạo content URI bằng `FileProvider.getUriForFile(...)` với authority `xyz.siloneedsleep.velunamusic.haloprovider`.
3. Cấp quyền đọc tạm thời chỉ riêng cho HaloIsland:
   ```kotlin
   context.grantUriPermission(
       "xyz.siloneedsleep.haloisland",
       uri,
       Intent.FLAG_GRANT_READ_URI_PERMISSION
   )
   ```
4. Truyền chuỗi URI (`artworkUri`, `avatarUri`) kèm `accentHex` (`#RRGGBB`) qua AIDL.
5. **HaloIsland** giải mã ảnh bất đồng bộ trên `Dispatchers.IO` với kích thước lấy mẫu đúng theo ô hiển thị (vd. `96–256px`).

## 5. Vòng đời kết nối & `DeathRecipient` fallback

1. HaloIsland bind với `Context.BIND_AUTO_CREATE` khi nhận `ACTION_BRIDGE_READY` hoặc phát hiện package `xyz.siloneedsleep.velunamusic` qua `MediaSession`.
2. Sau `onServiceConnected`:
   - Đăng ký `binder.linkToDeath(deathRecipient, 0)`.
   - Gọi `bridge.registerCallback(callback)` và `bridge.requestSnapshot()`.
3. Nếu tiến trình VelunaMusic bị hệ thống thu hồi hoặc thoát:
   - `binderDied()` hủy tham chiếu bridge, giải phóng callback, và **tự động fallback** sang dữ liệu `NotificationListenerService` + `MediaSessionManager` sẵn có của Android (giữ trải nghiệm liên tục, không crash).
4. Khi VelunaMusic khởi động lại, `ACTION_BRIDGE_READY` kích hoạt rebind tự động.
5. Trên VelunaMusic, sử dụng `RemoteCallbackList<IVelunaHaloCallback>` để tự động dọn callback khi HaloIsland chết.

## 6. Lược đồ Supabase Realtime (Tùy chọn cho PC ↔ Mobile Hand-off tương lai)

Đối chiếu trực tiếp với các migration hiện có tại `C:\Users\truon\OneDrive\Desktop\VelunaMusic\supabase\migrations\`, hệ sinh thái có thể tái sử dụng nguyên trạng khi mở rộng đồng bộ PC ↔ Mobile sau Part 3:

| Bảng / Kênh | Vai trò | Trường chính |
| :--- | :--- | :--- |
| `public.veluna_devices` | Đăng ký thiết bị của người dùng (`platform in ('android','windows')`) | `user_id`, `device_id`, `label`, `platform`, `last_seen` |
| `public.veluna_library` | Đồng bộ thư viện có kiểm soát revision lạc quan (`veluna_save_item`) | `user_id`, `kind` (`theme`, `playlist`, `favorite`, `queue`, `history`), `item_id`, `revision`, `payload`, `deleted`, `updated_at` |
| `public.veluna_handoff` | Chuyển phiên phát giữa hai thiết bị (`veluna_offer` / `veluna_advance`) | `user_id`, `transfer_id`, `source_device`, `target_device`, `digest`, `title`, `phase` (`offered`→`ready`→`released`→`received` / `cancelled`), `position_ms`, `playing`, `expires_at` |
| `public.veluna_commands` | Điều khiển từ xa có giới hạn action | `action` (`play`, `pause`, `next`, `previous`, `seek`, `select`, `volume`, `move`, `shuffle`, `repeat`) |
| Realtime Broadcast | Kênh thời gian thực có RLS trên `realtime.messages` | Topic: `veluna-remote-<auth.uid()>` |

*Lưu ý:* Part 2 và Part 3 **chưa bắt buộc** kết nối Supabase; AIDL nội bộ hoạt động 100% offline.
