# 02 — Hệ thống thiết kế Veluna Liquid Glass (Mobile & Cross-Platform)

Tài liệu thống nhất ngôn ngữ thiết kế **Liquid Glass + Fluent 2** giữa **HaloIsland PC**, **VelunaMusic PC** (`veluna-liquid-glass.json`), **HaloIsland Android** và **VelunaMusic Mobile**.

## 1. Bảng màu chuẩn

| Token | Giá trị | Vai trò |
| :--- | :--- | :--- |
| `canvas.obsidian` | `#08090D` | Nền gốc toàn màn hình (đồng bộ `background.solid` của Veluna PC) |
| `surface.glass` | `rgba(16, 18, 26, 0.72)` | Bề mặt kính tối cho pill, dock nổi, sheet và card |
| `surface.glass.elevated` | `rgba(22, 26, 36, 0.80)` | Popover, thẻ đang active, island khi mở rộng |
| `rim.specular` | `rgba(255, 255, 255, 0.10)` | Viền Fresnel 1px/1dp trạng thái nghỉ |
| `rim.specular.hover` | `rgba(255, 255, 255, 0.18)` | Viền sáng khi nhấn/focus |
| `accent.veluna` | `#38BDF8` *(sáng)* / `#2563EB` *(sâu)* | Tông xanh dương chữ ký Veluna (cấm dùng gradient tím–hồng neon) |
| `accent.dynamic` | `accent_hex` từ ảnh bìa | Hòa trộn tinh tế vào Ambient Wash và thanh Comet |
| `text.primary` | `#FFFFFF` | Tiêu đề, tên bài hát, dòng lời đang hát |
| `text.secondary` | `#9CA3AF` | Nghệ sĩ, metadata, thời lượng |
| `text.muted` | `rgba(255, 255, 255, 0.42)` | Lời chưa tới / đã qua |

## 2. Hình học G2 Continuous Corners

Cả hai nền tảng mô phỏng đường cong siêu elip liên tục G2 (`kContinuousCornerMid = 0.80`, kế thừa trực tiếp từ `CreateG2RoundedRectGeometry` trong `HaloIsland.wh.cpp`):

- **Constants G2:** `kMid = 0.80`, `kIn = 2 * kMid - 1 = 0.60`, `kOut = 4 * kMid - 3 = 0.20`.
- **Biên độ bo góc Mobile:**
  - Compact Pill (HaloIsland): `radius = height / 2` (capsule mềm G2)
  - Expanded Card (HaloIsland): `24dp` – `28dp`
  - Player Dock / Bottom Sheet (VelunaMusic): `20dp` – `24dp`
  - Media Card / Album Art: `16dp`
  - Button / Search Bar / Chip: `12dp` – `999dp`
- **Ambient Wash & Breathing Glow:**
  - Nền kính lấy ảnh bìa làm mờ sâu (Android 12+: `RenderEffect.createBlurEffect`; WebView/iOS: `backdrop-filter: blur(24px) saturate(150%)`).
  - Chu kỳ thở hình sin: `4.8s`, biên độ opacity `±0.035`, crossfade khi đổi bài `0.9s` (khớp `background.layer.pulse_secs = 4.8`, `pulse = 0.035`, `crossfade_secs = 0.9` từ `veluna-liquid-glass.json`).

## 3. Vật lý chuyển động 120Hz

### Spring Morphing
- **Jetpack Compose (`HaloIsland Android`):** `spring(dampingRatio = Spring.DampingRatioLowBouncy, stiffness = Spring.StiffnessMediumLow)` kết hợp biến dạng co giãn nhẹ theo vận tốc (`scaleX` / `scaleY`) khi chuyển giữa Compact Pill ↔ Expanded Card.
- **React / Framer Motion (`VelunaMusic Mobile`):** `{ type: "spring", stiffness: 320, damping: 28, mass: 0.9 }`.
- **Tiết kiệm pin:** Chỉ giữ frame callback 120Hz khi đang tương tác, đang morph, đang phát nhạc (`playing == true` + màn hình sáng) hoặc đang trượt chữ. Nghỉ ở trạng thái tĩnh = 0 vòng lặp tick.

### Comet Progress Bar
Kế thừa trực tiếp từ `PopupProgressMotion` và `PopupCometSpeedMotion` trong `HaloIsland.wh.cpp`:
- **Giảm chấn tới hạn (Critical Damping):** `omega = 42.0`, bước thời gian kẹp `dt <= 0.05s`.
  - `offset = value - target`, `c = velocity + omega * offset`, `decay = exp(-omega * dt)`
  - `next = target + (offset + c * dt) * decay`
  - `velocity = (velocity - omega * c * dt) * decay`
- **Cửa sáng theo vận tốc (Velocity-Reactive Aperture):**
  - `speed = max(0, |velocity| - 0.08) / 1.8`
  - `apertureTarget = 1.0 - 0.84 * speed / (1.0 + speed)`
  - Hằng số thời gian: `tau = 0.035s` khi co nhanh (tua mạnh), `0.120s` khi giãn về nghỉ.
- **Hiển thị:** Dải màu chuyển từ `accent.veluna` → `accent.dynamic` → lõi trắng `#FFFFFF` kèm quầng radial halo tại đầu phát (`haloR ≈ 11.5dp` nghỉ, `16dp` khi kéo tua).

### DiscMotion (Đĩa than quán tính)
Kế thừa từ `DiscMotion` trong `HaloIsland.wh.cpp`:
- **Tốc độ quay đều khi phát:** `speed = 36.0 deg/s` (1 vòng = 10 giây), gia tốc khởi động `ramp = 0.18s`.
- **Tạm dừng (`pause`):** Giảm tốc mượt theo quán tính trong `0.85s` về dừng hẳn.
- **Chuyển bài (`next` / `previous`):** Phản lực lấy đà ngược hướng (`-14°` cho chuyển bài thường, hướng `+1` khi `next`, `-1` khi `previous`) trong `0.20s` bằng dao động tắt dần (`damping = 0.72`), sau đó tăng tốc lại theo hướng phát.

## 4. Typography, Icon & Ngôn ngữ

- **Font chữ:**
  - Android Native: `Google Sans` / `Plus Jakarta Sans` (fallback `sans-serif`, `tabular-nums` cho mốc thời gian).
  - Tauri WebView: `Be Vietnam Pro` / `Inter` (hỗ trợ đầy đủ dấu tiếng Việt) + `JetBrains Mono` cho thông số kỹ thuật/phiên bản.
- **Icon:** Cấm tuyệt đối dùng emoji làm icon UI. Chỉ dùng vector nét mảnh đồng nhất: `Material Symbols Rounded` (Compose) và `Lucide` (React).
- **Ngôn ngữ mặc định:** 100% tiếng Việt tự nhiên (`Tiếng Việt`) trên cả hai ứng dụng ngay từ lần mở đầu tiên.

## 5. Quy tắc Avatar / Biểu tượng ứng dụng (VelunaMusic Mobile)

Trong phần **Cài đặt** của `VelunaMusic Mobile`, khu vực chọn biểu tượng / ảnh đại diện chỉ giữ **chính xác 2 tùy chọn**:

1. **`Veluna`** *(mặc định)*: Biểu tượng xanh dương bo góc chuẩn của VelunaMusic.
2. **`Tải ảnh lên`**: Mở bộ chọn ảnh hệ thống (`Android Photo Picker` / `GetContent` lọc ảnh) → cắt vuông trung tâm (`center-crop 1:1`) → nén PNG `256×256` lưu trong `filesDir/custom_avatar.png` → xuất bản qua `FileProvider` URI và gửi cho `HaloIsland Android` thông qua `onHello(..., avatarUri)` để đồng bộ badge/avatar trên đảo.
