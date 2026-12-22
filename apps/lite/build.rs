fn main() {
    println!("cargo:rerun-if-changed=assets/icon/icon.ico");
    theme_covers();
    theme_presets();
    lastfm_key();
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,CoreAudio");
    }
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
            println!("cargo:rustc-link-arg=/EXPORT:RTSSHooksCompatibility,DATA");
        }
        winresource::WindowsResource::new()
            .set_icon("assets/icon/icon.ico")
            .set("ProductName", "VelunaMusic Lite")
            .set("FileDescription", "VelunaMusic Lite")
            .set("OriginalFilename", "velunamusic-lite.exe")
            .set("InternalName", "VelunaMusicLite")
            .set("CompanyName", "VelunaMusic")
            .set_manifest(MANIFEST)
            .compile()
            .expect("failed to embed Windows icon");
    }
}

const MANIFEST: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <heapType xmlns="http://schemas.microsoft.com/SMI/2020/WindowsSettings">SegmentHeap</heapType>
    </windowsSettings>
  </application>
</assembly>
"#;

fn lastfm_key() {
    use std::hash::{BuildHasher, RandomState};
    println!("cargo:rerun-if-env-changed=YTM_LASTFM_API_KEY");
    println!("cargo:rerun-if-env-changed=YTM_LASTFM_API_SECRET");
    let var = |name| std::env::var(name).map(|v| v.trim().to_owned()).unwrap_or_default();
    let (key, secret) = (var("YTM_LASTFM_API_KEY"), var("YTM_LASTFM_API_SECRET"));
    let out = if key.is_empty() || secret.is_empty() {
        "None".to_owned()
    } else {
        let seed = RandomState::new();
        let plain = format!("{key}\n{secret}").into_bytes();
        let pad: Vec<u8> = (0..plain.len()).map(|i| seed.hash_one(i) as u8).collect();
        let masked: Vec<u8> = plain.iter().zip(&pad).map(|(a, b)| a ^ b).collect();
        format!("Some((&{masked:?}, &{pad:?}))")
    };
    std::fs::write(
        std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("lastfm_key.rs"),
        out,
    )
    .unwrap();
}

fn theme_presets() {
    let dir = std::path::Path::new(&std::env::var("CARGO_MANIFEST_DIR").unwrap()).join("assets/themes/presets");
    println!("cargo:rerun-if-changed={}", dir.display());
    let mut entries: Vec<_> = std::fs::read_dir(&dir)
        .map(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "json")).collect())
        .unwrap_or_default();
    entries.sort();
    let mut out = String::from("&[\n");
    for p in entries {
        println!("cargo:rerun-if-changed={}", p.display());
        let id = p.file_stem().unwrap().to_string_lossy();
        out += &format!("    ({id:?}, include_str!({:?})),\n", p.display().to_string());
    }
    out += "]\n";
    std::fs::write(
        std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("theme_presets.rs"),
        out,
    )
    .unwrap();
}

fn theme_covers() {
    let dir = std::path::Path::new(&std::env::var("CARGO_MANIFEST_DIR").unwrap()).join("assets/themes/covers");
    println!("cargo:rerun-if-changed={}", dir.display());
    let mut entries: Vec<_> = std::fs::read_dir(&dir)
        .map(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "jpg")).collect())
        .unwrap_or_default();
    entries.sort();
    let mut out = String::from("&[\n");
    for p in entries {
        let id = p.file_stem().unwrap().to_string_lossy();
        out += &format!("    ({id:?}, include_bytes!({:?}).as_slice()),\n", p.display().to_string());
    }
    out += "]\n";
    std::fs::write(
        std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("theme_covers.rs"),
        out,
    )
    .unwrap();
}
