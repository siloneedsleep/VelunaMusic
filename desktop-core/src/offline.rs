//! Desktop offline storage bridge re-exporting platform-agnostic `veluna_core::offline`
//! plus desktop cache/download path helpers.

pub use veluna_core::offline::*;

use std::path::{Path, PathBuf};

/// Resolve the default offline downloads directory for desktop editions.
pub fn default_downloads_dir(data_dir: &Path) -> PathBuf {
    directories::UserDirs::new()
        .and_then(|d| d.audio_dir().map(|p| p.join("VelunaMusic")))
        .unwrap_or_else(|| data_dir.join("downloads"))
}

/// Inspect total bytes stored in the desktop offline/audio cache directories.
pub fn offline_footprint_bytes(data_dir: &Path) -> u64 {
    crate::fs_cache::dir_size(&crate::audio_cache::dir(data_dir))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_footprint_empty_dir_is_zero() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(offline_footprint_bytes(dir.path()), 0);
    }
}
