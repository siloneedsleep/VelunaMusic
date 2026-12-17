<div align="center">

<img src="assets/branding/velunamusic-icon-master.png" alt="VelunaMusic" width="112" />

# VelunaMusic

Trình phát YouTube Music viết hoàn toàn bằng Rust với giao diện Liquid Glass, lời bài hát đồng bộ, thư viện ngoại tuyến và tích hợp Windows SMTC mượt mà.

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/English-1E293B?style=for-the-badge&logo=googletranslate&logoColor=white" alt="English" /></a>
  <a href="README.vi.md"><img src="https://img.shields.io/badge/Ti%E1%BA%BFng%20Vi%E1%BB%87t-2563EB?style=for-the-badge&logo=googletranslate&logoColor=white" alt="Tiếng Việt" /></a>
  &nbsp;
  <a href="https://veluna.siloneedsleep.xyz"><img src="https://img.shields.io/badge/Website-0B1120?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website" /></a>
  <a href="https://github.com/siloneedsleep/VelunaMusic/releases"><img src="https://img.shields.io/badge/Releases-1D4ED8?style=for-the-badge&logo=github&logoColor=white" alt="Releases" /></a>
</p>

<p>
  <a href="#biên-dịch"><img src="https://img.shields.io/badge/Core-Rust%20%2B%20egui-2563EB?style=flat-square&labelColor=0B1120&logo=rust&logoColor=white" alt="Rust" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-1E293B?style=flat-square&labelColor=0B1120&logo=gnu&logoColor=white" alt="GPL-3.0" /></a>
</p>

</div>

---

## Tính năng nổi bật

- **Lõi Rust thuần siêu nhẹ**: Không Electron, không WebView — khởi động nhanh, chiếm ít RAM, dựng hình tăng tốc phần cứng (`wgpu`/`glow`).
- **Giao diện Veluna Liquid Glass**: Nền kính obsidian sâu kết hợp DWM Windows 11, viền sáng Fresnel, bo góc squircle và ánh sáng biến thiên theo ảnh bìa album.
- **Việt hóa 100% (`vi-VN`)**: Hỗ trợ tiếng Việt tự nhiên làm ngôn ngữ mặc định cùng nhiều ngôn ngữ khác.
- **Đồng bộ Windows SMTC chuẩn xác**: Đẩy đầy đủ tên bài hát, nghệ sĩ, album, ảnh bìa vuông 1:1 độ phân giải cao, trạng thái phát và đồng bộ timeline/tua nhạc theo thời gian thực.
- **Đầy đủ tiện ích nghe nhạc**: Phát liền mạch, bộ cân bằng âm thanh (EQ), lời bài hát đồng bộ, tải nhạc ngoại tuyến, Discord Rich Presence, khay hệ thống và liên kết sâu `velunamusic://`.

## Biên dịch

```bash
cargo build --release
```

File thực thi sau khi build nằm tại `target/release/VelunaMusic.exe`.

## Giấy phép

Phát hành theo giấy phép [GPL-3.0](LICENSE).
