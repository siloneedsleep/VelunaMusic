<div align="center">

<img src="assets/branding/velunamusic-icon-master.png" alt="VelunaMusic" width="112" />

# VelunaMusic

Native Rust YouTube Music desktop client with a Liquid Glass interface, synced lyrics, offline library, and seamless Windows SMTC integration.

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/English-2563EB?style=for-the-badge&logo=googletranslate&logoColor=white" alt="English" /></a>
  <a href="README.vi.md"><img src="https://img.shields.io/badge/Ti%E1%BA%BFng%20Vi%E1%BB%87t-1E293B?style=for-the-badge&logo=googletranslate&logoColor=white" alt="Tiếng Việt" /></a>
  &nbsp;
  <a href="https://veluna.siloneedsleep.xyz"><img src="https://img.shields.io/badge/Website-0B1120?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website" /></a>
  <a href="https://github.com/siloneedsleep/VelunaMusic/releases"><img src="https://img.shields.io/badge/Releases-1D4ED8?style=for-the-badge&logo=github&logoColor=white" alt="Releases" /></a>
</p>

<p>
  <a href="#build"><img src="https://img.shields.io/badge/Core-Rust%20%2B%20egui-2563EB?style=flat-square&labelColor=0B1120&logo=rust&logoColor=white" alt="Rust" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-1E293B?style=flat-square&labelColor=0B1120&logo=gnu&logoColor=white" alt="GPL-3.0" /></a>
</p>

</div>

---

## Highlights

- **Native Rust Performance**: Zero Electron/WebView overhead — fast startup, low memory footprint, hardware-accelerated `wgpu`/`glow` rendering.
- **Veluna Liquid Glass UI**: Deep obsidian translucent theme with Windows 11 DWM dark/rounded backdrop, Fresnel glass rims, squircle geometry, and dynamic album-art ambient glow.
- **100% Vietnamese & Multilingual Support**: Built-in Vietnamese (`vi-VN`) default localization alongside English and other languages.
- **Seamless Windows SMTC Integration**: Pushes title, artist, album, 1:1 square high-res artwork, playback state, and live timeline/seek synchronization.
- **Rich Playback Engine**: Gapless playback, equalizer, synced lyrics (LRCLIB / YouTube Music), offline downloads, Discord Rich Presence, system tray, and `velunamusic://` deep links.

## Build

```bash
cargo build --release
```

The compiled executable is generated at `target/release/VelunaMusic.exe`.

## License

Licensed under [GPL-3.0](LICENSE).
