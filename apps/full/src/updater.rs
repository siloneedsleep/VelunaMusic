//! Automatic GitHub Releases & main-branch update checker + silent Windows self-updater.

use std::path::PathBuf;
use std::time::Duration;

use serde::Serialize;

const REPO: &str = "siloneedsleep/VelunaMusic";
const LATEST_RELEASE_API: &str = "https://api.github.com/repos/siloneedsleep/VelunaMusic/releases/latest";
const MAIN_COMMIT_API: &str = "https://api.github.com/repos/siloneedsleep/VelunaMusic/commits/main";

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub download_url: Option<String>,
    pub sha256_url: Option<String>,
    pub asset_name: Option<String>,
    pub asset_size: u64,
    pub asset_updated_at: Option<String>,
    pub notes: String,
    pub latest_commit_sha: Option<String>,
    pub latest_commit_msg: Option<String>,
    pub has_newer_commit: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressPayload {
    pub status: String, // "checking" | "downloading" | "verifying" | "installing" | "ready" | "error"
    pub percent: u8,
    pub version: String,
    pub message: String,
}

pub async fn check_github_updates(
    installed_tag: Option<&str>,
    installed_asset_updated_at: Option<&str>,
    known_commit_sha: Option<&str>,
) -> Result<UpdateCheckResult, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent(format!("VelunaMusic/{current}"))
        .build()
        .map_err(|e| e.to_string())?;

    let (rel_res, com_res) = tokio::join!(
        client.get(LATEST_RELEASE_API).send(),
        client.get(MAIN_COMMIT_API).send(),
    );

    let rel_json: serde_json::Value = rel_res
        .map_err(|e| format!("Không thể kết nối GitHub Releases: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let tag = rel_json
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("v2.0.0")
        .to_string();
    let release_url = rel_json
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/siloneedsleep/VelunaMusic/releases/latest")
        .to_string();
    let notes = rel_json
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let assets = rel_json
        .get("assets")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let full_exe = assets.iter().find(|a| {
        let name = a.get("name").and_then(|n| n.as_str()).unwrap_or("");
        let lower = name.to_ascii_lowercase();
        lower.ends_with(".exe") && !lower.contains("lite")
    });

    let download_url = full_exe
        .and_then(|a| a.get("browser_download_url"))
        .and_then(|u| u.as_str())
        .filter(|u| u.starts_with(&format!("https://github.com/{REPO}/releases/download/")))
        .map(str::to_string);
    let asset_name = full_exe
        .and_then(|a| a.get("name"))
        .and_then(|n| n.as_str())
        .map(str::to_string);
    let asset_size = full_exe
        .and_then(|a| a.get("size"))
        .and_then(|s| s.as_u64())
        .unwrap_or(0);
    let asset_updated_at = full_exe
        .and_then(|a| a.get("updated_at"))
        .and_then(|u| u.as_str())
        .map(str::to_string);

    let sha256_url = assets
        .iter()
        .find(|a| {
            a.get("name")
                .and_then(|n| n.as_str())
                .is_some_and(|n| n.to_ascii_lowercase().contains("sha256"))
        })
        .and_then(|a| a.get("browser_download_url"))
        .and_then(|u| u.as_str())
        .filter(|u| u.starts_with(&format!("https://github.com/{REPO}/releases/download/")))
        .map(str::to_string);

    // Check commit head on main so user is notified when new code lands on the repo
    let (latest_commit_sha, latest_commit_msg) = match com_res {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(v) = resp.json::<serde_json::Value>().await {
                let sha = v
                    .get("sha")
                    .and_then(|s| s.as_str())
                    .map(|s| s.chars().take(7).collect::<String>());
                let msg = v
                    .get("commit")
                    .and_then(|c| c.get("message"))
                    .and_then(|m| m.as_str())
                    .and_then(|m| m.lines().next())
                    .map(str::to_string);
                (sha, msg)
            } else {
                (None, None)
            }
        }
        _ => (None, None),
    };

    let semver_newer = veluna_core::newer_release(&current, &tag);
    let tag_changed = installed_tag.is_some_and(|t| !t.is_empty() && t != tag);
    let asset_rebuilt = match (installed_asset_updated_at, asset_updated_at.as_deref()) {
        (Some(old), Some(new)) if !old.is_empty() && !new.is_empty() => new > old,
        _ => false,
    };
    let has_update = download_url.is_some() && (semver_newer || tag_changed || asset_rebuilt);
    let has_newer_commit = match (known_commit_sha, latest_commit_sha.as_deref()) {
        (Some(old), Some(new)) if !old.is_empty() => old != new,
        _ => false,
    };

    Ok(UpdateCheckResult {
        current_version: current,
        latest_version: tag,
        has_update,
        release_url,
        download_url,
        sha256_url,
        asset_name,
        asset_size,
        asset_updated_at,
        notes,
        latest_commit_sha,
        latest_commit_msg,
        has_newer_commit,
    })
}

/// Download the updated Windows binary to `data_dir/updates/VelunaMusic-next.exe`,
/// verify PE header (and SHA-256 if published), and return its path.
pub async fn download_update_binary<F>(
    data_dir: &PathBuf,
    info: &UpdateCheckResult,
    on_progress: F,
) -> Result<PathBuf, String>
where
    F: Fn(UpdateProgressPayload) + Send + Sync,
{
    let Some(ref dl_url) = info.download_url else {
        return Err("Bản phát hành chưa có tệp VelunaMusic-Windows-x64.exe".to_string());
    };

    let updates_dir = data_dir.join("updates");
    let _ = tokio::fs::create_dir_all(&updates_dir).await;
    let staged = updates_dir.join("VelunaMusic-next.exe");

    on_progress(UpdateProgressPayload {
        status: "downloading".to_string(),
        percent: 5,
        version: info.latest_version.clone(),
        message: format!("Đang tải VelunaMusic {}...", info.latest_version),
    });

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(180))
        .user_agent(format!("VelunaMusic/{}", info.current_version))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(dl_url)
        .send()
        .await
        .map_err(|e| format!("Lỗi tải bản cập nhật: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("GitHub trả về mã lỗi HTTP {}", resp.status()));
    }

    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() < 1024 * 1024 || &bytes[..2] != b"MZ" {
        return Err("Tệp tải về không phải tệp thực thi Windows hợp lệ".to_string());
    }

    on_progress(UpdateProgressPayload {
        status: "verifying".to_string(),
        percent: 85,
        version: info.latest_version.clone(),
        message: "Đang xác minh toàn vẹn tệp tải xuống...".to_string(),
    });

    // Optional SHA-256 verification when SHA256SUMS.txt is attached
    if let (Some(sha_url), Some(asset_name)) = (&info.sha256_url, &info.asset_name) {
        if let Ok(r) = client.get(sha_url).send().await {
            if let Ok(text) = r.text().await {
                if let Some(expected) = parse_sha256_for(&text, asset_name) {
                    let actual = veluna_desktop_core::sha256_hex(&bytes);
                    if !actual.eq_ignore_ascii_case(&expected) {
                        return Err("Mã kiểm tra SHA-256 không khớp — hủy cập nhật để đảm bảo an toàn".to_string());
                    }
                }
            }
        }
    }

    tokio::fs::write(&staged, &bytes)
        .await
        .map_err(|e| format!("Không thể ghi tệp cập nhật: {e}"))?;

    on_progress(UpdateProgressPayload {
        status: "installing".to_string(),
        percent: 98,
        version: info.latest_version.clone(),
        message: "Đang thay thế tệp thực thi và khởi động lại...".to_string(),
    });

    Ok(staged)
}

fn parse_sha256_for(sums_txt: &str, asset_name: &str) -> Option<String> {
    for line in sums_txt.lines() {
        let mut parts = line.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next().map(|n| n.trim_start_matches('*'))?;
        if hash.len() == 64 && name.eq_ignore_ascii_case(asset_name) {
            return Some(hash.to_string());
        }
    }
    None
}

/// Spawn a detached Windows swapper script that waits for the current PID to exit,
/// replaces the running exe atomically with `staged_exe`, and relaunches it.
#[cfg(target_os = "windows")]
pub fn spawn_self_replace_and_relaunch(staged_exe: &std::path::Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let pid = std::process::id();

    let script = format!(
        "$p={pid}; while (Get-Process -Id $p -ErrorAction SilentlyContinue) {{ Start-Sleep -Milliseconds 200 }}; \
         Start-Sleep -Milliseconds 300; \
         Move-Item -LiteralPath '{}' -Destination '{}' -Force; \
         Start-Process -FilePath '{}'",
        staged_exe.to_string_lossy().replace('\'', "''"),
        current_exe.to_string_lossy().replace('\'', "''"),
        current_exe.to_string_lossy().replace('\'', "''"),
    );

    std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Không thể khởi chạy tiến trình cập nhật: {e}"))?;

    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn spawn_self_replace_and_relaunch(_staged_exe: &std::path::Path) -> Result<(), String> {
    Err("Tự cập nhật tại chỗ chỉ hỗ trợ trên Windows".to_string())
}
