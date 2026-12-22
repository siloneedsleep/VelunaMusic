//! UI-agnostic filesystem cache utilities shared by audio, lyrics, and desktop storage.

use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime};

/// Folders in the data folder that are only a cache.
const DIRS: &[&str] = &[
    "thumbs",
    "translations",
    "lyrics_cache",
    "webview-lyrics",
    "updates",
    "rustypipe_reports",
    crate::audio_cache::DIR,
];

const UPDATES: &str = "updates";

pub fn size(data_dir: &Path) -> u64 {
    DIRS.iter().map(|d| dir_size(&data_dir.join(d))).sum()
}

pub fn clear(data_dir: &Path, keep_updates: bool) -> u64 {
    crate::audio_cache::bump_epoch(data_dir);
    DIRS.iter()
        .filter(|d| !(keep_updates && **d == UPDATES))
        .map(|d| clear_dir(&data_dir.join(d)))
        .sum()
}

pub fn dir_size(dir: &Path) -> u64 {
    let Ok(rd) = std::fs::read_dir(dir) else { return 0 };
    rd.flatten()
        .map(|e| match e.file_type() {
            Ok(t) if t.is_dir() => dir_size(&e.path()),
            Ok(t) if t.is_file() => e.metadata().map_or(0, |m| m.len()),
            _ => 0,
        })
        .sum()
}

fn clear_dir(dir: &Path) -> u64 {
    let Ok(rd) = std::fs::read_dir(dir) else { return 0 };
    let mut freed = 0;
    for e in rd.flatten() {
        let path = e.path();
        match e.file_type() {
            Ok(t) if t.is_dir() => {
                freed += clear_dir(&path);
                let _ = std::fs::remove_dir(&path);
            }
            Ok(_) => {
                let len = e.metadata().map_or(0, |m| m.len());
                if std::fs::remove_file(&path).is_ok() {
                    freed += len;
                }
            }
            Err(_) => {}
        }
    }
    freed
}

const STALE_TMP_AGE: Duration = Duration::from_secs(5 * 60);

pub fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    static WRITES: AtomicU64 = AtomicU64::new(0);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension(format!(
        "{}.{}.tmp",
        std::process::id(),
        WRITES.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::write(&tmp, bytes)
        .and_then(|()| std::fs::rename(&tmp, path))
        .inspect_err(|_| {
            let _ = std::fs::remove_file(&tmp);
        })
}

pub fn touch(path: &Path) {
    if let Ok(f) = std::fs::File::options().write(true).open(path) {
        let _ = f.set_modified(SystemTime::now());
    }
}

pub fn trim(
    dir: &Path,
    ext: &str,
    cap: u64,
    stale: impl Fn(&Path, &std::fs::Metadata) -> bool,
) -> (usize, u64) {
    let Ok(rd) = std::fs::read_dir(dir) else { return (0, 0) };
    let mut kept = Vec::new();
    for e in rd.flatten() {
        let path = e.path();
        let Ok(meta) = e.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let name = e.file_name();
        let name = name.to_string_lossy();
        if !name.ends_with(ext) {
            let old = meta
                .modified()
                .ok()
                .and_then(|m| m.elapsed().ok())
                .is_some_and(|age| age > STALE_TMP_AGE);
            if name.ends_with(".tmp") && old {
                let _ = std::fs::remove_file(&path);
            }
            continue;
        }
        if stale(&path, &meta) {
            let _ = std::fs::remove_file(&path);
            continue;
        }
        kept.push((
            meta.modified().unwrap_or(SystemTime::UNIX_EPOCH),
            meta.len(),
            path,
        ));
    }
    let mut total: u64 = kept.iter().map(|k| k.1).sum();
    let mut evicted = 0;
    if total > cap {
        kept.sort_by_key(|k| k.0);
        for (_, len, path) in kept {
            if total <= cap {
                break;
            }
            if std::fs::remove_file(&path).is_ok() {
                total -= len;
                evicted += 1;
            }
        }
    }
    (evicted, total)
}
