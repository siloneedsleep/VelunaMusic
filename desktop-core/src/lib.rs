#![allow(non_snake_case)]

pub use veluna_core;

#[macro_use]
pub mod i18n;

pub mod airplay;
pub mod audio;
pub mod audio_cache;
pub mod autostart;
pub mod chromecast;
pub mod destination;
pub mod discord_rpc;
pub mod fs_cache;
pub mod halo_ipc;
pub mod hls;
pub mod innertube;
pub mod jsc;
pub mod locale;
pub mod m4a;
pub mod mp3;
pub mod mp4_box;
pub mod node;
pub mod offline;
pub mod opus;
pub mod playback;
pub mod proxy;
pub mod quality;
pub mod scrobble;
pub mod smtc;
pub mod stream;
pub mod update;
pub mod vault;
pub mod webmusic;
pub mod ytdlp;
pub mod ytmapi;

pub use discord_rpc as discord;
pub use fs_cache as cache;
pub use smtc as media;

/// Hook preview duration in seconds (shared with audio preview playback).
pub const PREVIEW_SECS: u32 = 15;

/// Unix time in milliseconds.
pub fn unix_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

/// Unix time in seconds.
pub fn unix_secs() -> u64 {
    unix_ms() / 1000
}

/// Lowercase hex SHA-256 digest of `bytes`.
pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}
