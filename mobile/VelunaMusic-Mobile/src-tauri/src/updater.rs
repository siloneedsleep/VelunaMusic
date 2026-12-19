use std::path::Path;

use serde::Deserialize;

use crate::models::UpdateInfo;

const RELEASES_URL: &str = "https://api.github.com/repos/siloneedsleep/VelunaMusic/releases/latest";

#[derive(Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Deserialize)]
struct GithubRelease {
    tag_name: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

pub async fn check_latest(http: &reqwest::Client, current_version: &str) -> Result<UpdateInfo, String> {
    let resp = http
        .get(RELEASES_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| "Khong the kiem tra phien ban moi tren GitHub.".to_string())?;
    if !resp.status().is_success() {
        return Err("May chu GitHub chua phan hoi ban phat hanh.".to_string());
    }
    let release: GithubRelease = resp
        .json()
        .await
        .map_err(|_| "Du lieu phat hanh khong hop le.".to_string())?;
    let latest = release.tag_name.trim_start_matches('v').to_string();
    let current = current_version.trim_start_matches('v');
    let has_update = is_newer_semver(&latest, current);
    let apk = release
        .assets
        .into_iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(".apk"));

    Ok(UpdateInfo {
        current_version: current.to_string(),
        latest_version: latest,
        has_update,
        release_notes: release.body,
        apk_download_url: apk.as_ref().map(|a| a.browser_download_url.clone()),
        apk_name: apk.map(|a| a.name),
    })
}

pub async fn download_apk(
    http: &reqwest::Client,
    url: &str,
    dest_dir: &Path,
    filename: &str,
) -> Result<String, String> {
    if !url.starts_with("https://") {
        return Err("URL cap nhat khong hop le.".to_string());
    }
    let safe_name = filename
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
        .collect::<String>();
    let target_name = if safe_name.ends_with(".apk") {
        safe_name
    } else {
        "veluna-update.apk".to_string()
    };
    tokio::fs::create_dir_all(dest_dir)
        .await
        .map_err(|e| format!("Khong tao duoc thu muc tai: {e}"))?;
    let path = dest_dir.join(target_name);
    let resp = http
        .get(url)
        .send()
        .await
        .map_err(|_| "Khong the tai file APK.".to_string())?;
    if !resp.status().is_success() {
        return Err("Tai file APK that bai.".to_string());
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|_| "Khong doc duoc noi dung APK.".to_string())?;
    tokio::fs::write(&path, &bytes)
        .await
        .map_err(|e| format!("Khong ghi duoc APK: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

fn is_newer_semver(latest: &str, current: &str) -> bool {
    let parse = |s: &str| -> (u64, u64, u64) {
        let core = s.split(['-', '+']).next().unwrap_or(s);
        let mut iter = core.split('.');
        let maj = iter.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        let min = iter.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        let pat = iter.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        (maj, min, pat)
    };
    parse(latest) > parse(current)
}
