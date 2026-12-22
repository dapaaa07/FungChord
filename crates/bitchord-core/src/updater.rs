use serde::{Deserialize, Serialize};
use std::time::Duration;

pub const DEFAULT_GITHUB_REPO: &str = "dapaaa07/FungChord";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_title: String,
    pub release_notes: String,
    pub release_url: String,
    pub published_at: Option<String>,
    pub download_url: Option<String>,
    pub asset_name: Option<String>,
    pub asset_size_bytes: Option<u64>,
    pub asset_sha256: Option<String>,
    pub check_error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct GitHubReleaseAsset {
    name: String,
    browser_download_url: String,
    size: Option<u64>,
    digest: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct GitHubReleasePayload {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    html_url: String,
    published_at: Option<String>,
    draft: Option<bool>,
    prerelease: Option<bool>,
    #[serde(default)]
    assets: Vec<GitHubReleaseAsset>,
}

pub fn parse_semver_tuple(raw: &str) -> (u64, u64, u64) {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed.split(['-', '+']).next().unwrap_or("");
    let mut nums = core.split('.').map(|s| s.parse::<u64>().unwrap_or(0));
    let major = nums.next().unwrap_or(0);
    let minor = nums.next().unwrap_or(0);
    let patch = nums.next().unwrap_or(0);
    (major, minor, patch)
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    parse_semver_tuple(candidate) > parse_semver_tuple(current)
}

fn select_platform_installer(
    assets: &[GitHubReleaseAsset],
    android: bool,
) -> Option<&GitHubReleaseAsset> {
    if android {
        return assets
            .iter()
            .find(|a| {
                let l = a.name.to_ascii_lowercase();
                l.ends_with(".apk") && l.contains("arm64")
            })
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with(".apk"))
            });
    }
    assets
        .iter()
        .find(|a| {
            let l = a.name.to_ascii_lowercase();
            l.ends_with(".exe") && (l.contains("setup") || l.contains("x64"))
        })
        .or_else(|| {
            assets
                .iter()
                .find(|a| a.name.to_ascii_lowercase().ends_with(".exe"))
        })
        .or_else(|| {
            assets
                .iter()
                .find(|a| a.name.to_ascii_lowercase().ends_with(".msi"))
        })
}

#[cfg(test)]
fn select_windows_installer(assets: &[GitHubReleaseAsset]) -> Option<&GitHubReleaseAsset> {
    select_platform_installer(assets, false)
}

fn build_update_info(current_version: &str, rel: GitHubReleasePayload) -> AppUpdateInfo {
    let latest_clean = rel
        .tag_name
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let update_available = is_newer_version(current_version, &rel.tag_name);
    let chosen = select_platform_installer(&rel.assets, cfg!(target_os = "android"));
    AppUpdateInfo {
        current_version: current_version.to_string(),
        latest_version: if latest_clean.is_empty() {
            rel.tag_name.clone()
        } else {
            latest_clean
        },
        update_available,
        release_title: rel
            .name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| rel.tag_name.clone()),
        release_notes: rel.body.unwrap_or_default(),
        release_url: rel.html_url,
        published_at: rel.published_at,
        download_url: chosen.map(|a| a.browser_download_url.clone()),
        asset_name: chosen.map(|a| a.name.clone()),
        asset_size_bytes: chosen.and_then(|a| a.size),
        asset_sha256: chosen.and_then(|a| a.digest.clone()).and_then(|d| d.strip_prefix("sha256:").map(str::to_string)).filter(|d| d.len()==64),
        check_error: None,
    }
}

pub async fn check_github_release_update(
    http: &reqwest::Client,
    current_version: &str,
    repo_override: Option<&str>,
) -> AppUpdateInfo {
    let repo = repo_override
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.contains('/'))
        .unwrap_or(DEFAULT_GITHUB_REPO);
    let releases_page = format!("https://github.com/{repo}/releases");

    let latest_url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let resp = http
        .get(&latest_url)
        .header(reqwest::header::USER_AGENT, "FungChord-Desktop-Updater/0.1")
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .timeout(Duration::from_secs(8))
        .send()
        .await;

    match resp {
        Ok(r) if r.status().is_success() => match r.json::<GitHubReleasePayload>().await {
            Ok(rel) => return build_update_info(current_version, rel),
            Err(err) => {
                return AppUpdateInfo {
                    current_version: current_version.to_string(),
                    latest_version: current_version.to_string(),
                    update_available: false,
                    release_title: "Release parse error".into(),
                    release_notes: String::new(),
                    release_url: releases_page,
                    published_at: None,
                    download_url: None,
                    asset_name: None,
                    asset_size_bytes: None,
            asset_sha256: None,
                    check_error: Some(err.to_string()),
                };
            }
        },
        Ok(r) if r.status().as_u16() == 404 => {
            // Fall back to /releases list in case only pre-releases or tags exist cleanly
            let list_url = format!("https://api.github.com/repos/{repo}/releases?per_page=5");
            if let Ok(list_resp) = http
                .get(&list_url)
                .header(reqwest::header::USER_AGENT, "FungChord-Desktop-Updater/0.1")
                .header(reqwest::header::ACCEPT, "application/vnd.github+json")
                .timeout(Duration::from_secs(8))
                .send()
                .await
            {
                if list_resp.status().is_success() {
                    if let Ok(items) = list_resp.json::<Vec<GitHubReleasePayload>>().await {
                        if let Some(rel) = items
                            .into_iter()
                            .find(|r| !r.draft.unwrap_or(false) && !r.prerelease.unwrap_or(false))
                        {
                            return build_update_info(current_version, rel);
                        }
                    }
                }
            }
            return AppUpdateInfo {
                current_version: current_version.to_string(),
                latest_version: current_version.to_string(),
                update_available: false,
                release_title: "No published GitHub releases yet".into(),
                release_notes: String::new(),
                release_url: releases_page,
                published_at: None,
                download_url: None,
                asset_name: None,
                asset_size_bytes: None,
            asset_sha256: None,
                check_error: None,
            };
        }
        Ok(r) => {
            return AppUpdateInfo {
                current_version: current_version.to_string(),
                latest_version: current_version.to_string(),
                update_available: false,
                release_title: format!("GitHub HTTP {}", r.status().as_u16()),
                release_notes: String::new(),
                release_url: releases_page,
                published_at: None,
                download_url: None,
                asset_name: None,
                asset_size_bytes: None,
            asset_sha256: None,
                check_error: Some(format!("GitHub API returned HTTP {}", r.status().as_u16())),
            };
        }
        Err(err) => {
            return AppUpdateInfo {
                current_version: current_version.to_string(),
                latest_version: current_version.to_string(),
                update_available: false,
                release_title: "Update check failed".into(),
                release_notes: String::new(),
                release_url: releases_page,
                published_at: None,
                download_url: None,
                asset_name: None,
                asset_size_bytes: None,
            asset_sha256: None,
                check_error: Some(err.to_string()),
            };
        }
    }
}

pub fn verify_download_bytes(expected_size: Option<u64>, expected_sha256: Option<&str>, path: &std::path::Path) -> Result<(), String> {
    use sha2::{Digest, Sha256};
    use std::io::Read;
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let len = file.metadata().map_err(|e| e.to_string())?.len();
    if let Some(size) = expected_size {
        if len != size { return Err("Downloaded update size does not match the release".into()); }
    }
    if let Some(expected) = expected_sha256.filter(|d| d.len() == 64) {
        let mut hasher = Sha256::new();
        let mut buf = [0u8; 65536];
        loop { let n = file.read(&mut buf).map_err(|e| e.to_string())?; if n == 0 { break; } hasher.update(&buf[..n]); }
        let actual: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if !actual.eq_ignore_ascii_case(expected) { return Err("Downloaded update failed its SHA-256 check".into()); }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_handles_v_prefixes_and_prereleases() {
        assert_eq!(parse_semver_tuple("v0.1.0"), (0, 1, 0));
        assert_eq!(parse_semver_tuple("V1.2.14-beta.1"), (1, 2, 14));
        assert!(is_newer_version("0.1.0", "v0.1.1"));
        assert!(is_newer_version("0.1.9", "0.2.0"));
        assert!(is_newer_version("0.9.9", "1.0.0"));
        assert!(!is_newer_version("0.1.0", "v0.1.0"));
        assert!(!is_newer_version("0.2.0", "0.1.9"));
    }

    #[test]
    fn selects_nsis_setup_exe_over_msi() {
        let assets = vec![
            GitHubReleaseAsset {
                name: "FungChord_0.2.0_x64_en-US.msi".into(),
                browser_download_url: "https://example.com/app.msi".into(),
                size: Some(6_500_000),
                digest: None,
            },
            GitHubReleaseAsset {
                name: "FungChord_0.2.0_x64-setup.exe".into(),
                browser_download_url: "https://example.com/setup.exe".into(),
                size: Some(5_300_000),
                digest: None,
            },
        ];
        let picked = select_windows_installer(&assets).expect("installer selected");
        assert_eq!(picked.name, "FungChord_0.2.0_x64-setup.exe");

        let android_assets = vec![
            GitHubReleaseAsset {
                name: "FungChord_0.2.0_x64-setup.exe".into(),
                browser_download_url: "https://example.com/setup.exe".into(),
                size: Some(5_300_000),
                digest: None,
            },
            GitHubReleaseAsset {
                name: "FungChord_0.2.0_android_arm64.apk".into(),
                browser_download_url: "https://example.com/app.apk".into(),
                size: Some(18_000_000),
                digest: Some("sha256:".to_string() + &"a".repeat(64)),
            },
        ];
        let picked_apk = select_platform_installer(&android_assets, true).expect("apk selected");
        assert_eq!(picked_apk.name, "FungChord_0.2.0_android_arm64.apk");
    }
}
