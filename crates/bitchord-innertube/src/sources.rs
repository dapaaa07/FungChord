use base64::engine::general_purpose::{STANDARD as B64_STD, URL_SAFE, URL_SAFE_NO_PAD};
use base64::Engine;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::time::Duration;
use tracing::{debug, warn};
use url::Url;

/// Streaming audio quality ceiling and source routing tier (matching BitChord's ladder).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum AudioQuality {
    Low,
    Medium,
    High,
    #[default]
    Lossless,
}

impl AudioQuality {
    pub fn addon_tier(self) -> &'static str {
        match self {
            Self::Low => "LOW",
            Self::Medium | Self::High => "HIGH",
            Self::Lossless => "LOSSLESS",
        }
    }

    pub fn allows_addons(self) -> bool {
        matches!(self, Self::Lossless)
    }

    pub fn allows_jiosaavn(self) -> bool {
        matches!(self, Self::High | Self::Lossless)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AddonQualityOption {
    pub value: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonSourceConfig {
    pub id: String,
    pub name: String,
    pub url: String,
    pub enabled: bool,
    #[serde(default)]
    pub picked_quality: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonTestResult {
    pub ok: bool,
    pub normalized_url: String,
    pub id: String,
    pub name: String,
    pub version: String,
    pub resources: Vec<String>,
    pub track_count_probe: Option<usize>,
    pub supports_lossless: bool,
    pub quality_options: Vec<AddonQualityOption>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedExternalStream {
    pub url: String,
    pub headers: HashMap<String, String>,
    pub content_type: Option<String>,
    pub source_kind: String,
    pub source_name: String,
    pub codec: String,
    pub kbps: Option<u32>,
    pub bit_depth: Option<u32>,
    pub sample_rate_hz: Option<u32>,
    pub is_lossless: bool,
    pub quality_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceResolutionMeta {
    pub source_kind: String,
    pub source_name: String,
    pub codec: String,
    pub kbps: Option<u32>,
    pub bit_depth: Option<u32>,
    pub sample_rate_hz: Option<u32>,
    pub is_lossless: bool,
    pub quality_label: String,
    pub fallback_reason: Option<String>,
}

const LOSSLESS_CODECS: &[&str] = &["flac", "alac", "wav", "aiff", "ape", "wv", "dsf", "dff"];
const LOSSY_CODECS: &[&str] = &["mp3", "aac", "mp4a", "opus", "ogg", "vorbis", "m4a", "webm"];

pub fn is_lossless_codec(codec: &str) -> bool {
    let lower = codec.trim().to_ascii_lowercase();
    LOSSLESS_CODECS.iter().any(|c| lower == *c || lower.contains(c))
}

fn is_explicit_lossy_codec(codec: &str) -> bool {
    let lower = codec.trim().to_ascii_lowercase();
    !is_lossless_codec(&lower) && LOSSY_CODECS.iter().any(|c| lower.contains(c))
}

/// Decodes a shared addon blob (JSON `{"url":...}` or base64) or normalizes a direct URL,
/// stripping trailing slashes and `.json` manifest filenames.
pub fn normalize_addon_base_url(raw: &str) -> Result<String, String> {
    let mut input = raw.trim().to_string();
    if input.is_empty() {
        return Err("Addon URL is empty".to_string());
    }

    // Handle JSON blob pasted directly (`{"url": "https://..."}`)
    if input.starts_with('{') {
        if let Ok(v) = serde_json::from_str::<Value>(&input) {
            if let Some(u) = v.get("url").and_then(|u| u.as_str()) {
                input = u.trim().to_string();
            }
        }
    } else if !input.contains("://") {
        // Attempt URL-safe or standard base64 decode of JSON `{"url":...}` or raw URL
        let decoded = URL_SAFE_NO_PAD
            .decode(input.as_bytes())
            .or_else(|_| URL_SAFE.decode(input.as_bytes()))
            .or_else(|_| B64_STD.decode(input.as_bytes()));
        if let Ok(bytes) = decoded {
            if let Ok(s) = String::from_utf8(bytes) {
                let s = s.trim();
                if s.starts_with('{') {
                    if let Ok(v) = serde_json::from_str::<Value>(s) {
                        if let Some(u) = v.get("url").and_then(|u| u.as_str()) {
                            input = u.trim().to_string();
                        }
                    }
                } else if s.contains("://") {
                    input = s.to_string();
                }
            }
        }
    }

    if !input.contains("://") {
        input = format!("https://{input}");
    }

    let parsed = Url::parse(&input).map_err(|e| format!("Invalid addon URL: {e}"))?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Addon URL must use http:// or https://".to_string());
    }

    let mut clean = parsed.as_str().trim_end_matches('/').to_string();
    if let Some(last) = clean.rsplit('/').next() {
        if last.to_ascii_lowercase().ends_with(".json") && clean.contains("://") {
            let cut = clean.len() - last.len();
            clean = clean[..cut].trim_end_matches('/').to_string();
        }
    }
    Ok(clean)
}

#[derive(Debug, Deserialize)]
struct RawAddonManifest {
    #[serde(default)]
    id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    version: String,
    #[serde(default)]
    resources: Vec<String>,
    #[serde(default)]
    settings: Vec<RawAddonSetting>,
}

#[derive(Debug, Deserialize)]
struct RawAddonSetting {
    #[serde(default)]
    key: String,
    #[serde(default)]
    default: Option<Value>,
    #[serde(default)]
    options: Vec<RawAddonSettingOption>,
}

#[derive(Debug, Deserialize)]
struct RawAddonSettingOption {
    #[serde(default)]
    value: Option<Value>,
    #[serde(default)]
    label: Option<Value>,
}

#[derive(Debug, Deserialize)]
struct RawAddonSearchResponse {
    #[serde(default)]
    tracks: Vec<RawAddonTrack>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawAddonTrack {
    #[serde(default)]
    id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    artist: String,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    format: String,
    #[serde(default)]
    audio_quality: String,
    #[serde(default)]
    audio_mode: Option<String>,
    #[serde(default)]
    audio_modes: Vec<String>,
    #[serde(default)]
    atmos: Option<bool>,
    #[serde(default, rename = "streamURL")]
    stream_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawAddonStream {
    #[serde(default)]
    url: String,
    #[serde(default)]
    format: String,
    #[serde(default)]
    quality: String,
    #[serde(default)]
    stream_quality: String,
    #[serde(default)]
    audio_quality: String,
    #[serde(default)]
    codec: Option<String>,
    #[serde(default)]
    file_codec: Option<String>,
    #[serde(default)]
    container: Option<String>,
    #[serde(default)]
    container_format: Option<String>,
    #[serde(default)]
    manifest: Option<String>,
    #[serde(default)]
    media_type: Option<String>,
    #[serde(default)]
    mime_type: Option<String>,
    #[serde(default)]
    encrypted: Option<Value>,
    #[serde(default)]
    sample_rate: Option<f64>,
    #[serde(default)]
    bit_depth: Option<f64>,
    #[serde(default)]
    bitrate: Option<f64>,
    #[serde(default)]
    error: Option<String>,
}

fn json_scalar_str(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => (!s.trim().is_empty()).then(|| s.trim().to_string()),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

fn extract_quality_options(settings: &[RawAddonSetting]) -> Vec<AddonQualityOption> {
    let Some(q_setting) = settings.iter().find(|s| s.key == "quality") else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for opt in &q_setting.options {
        let Some(val) = opt.value.as_ref().and_then(json_scalar_str) else {
            continue;
        };
        if out.iter().any(|existing: &AddonQualityOption| existing.value == val) {
            continue;
        }
        let label = opt
            .label
            .as_ref()
            .and_then(json_scalar_str)
            .unwrap_or_else(|| val.clone());
        out.push(AddonQualityOption { value: val, label });
    }
    out
}

fn choose_addon_quality_param(
    manifest: Option<&RawAddonManifest>,
    tier: &str,
    picked_quality: Option<&str>,
) -> String {
    let Some(m) = manifest else {
        return picked_quality
            .filter(|_| tier == "LOSSLESS")
            .unwrap_or(tier)
            .to_string();
    };
    let options = extract_quality_options(&m.settings);
    if options.is_empty() {
        return picked_quality
            .filter(|_| tier == "LOSSLESS")
            .unwrap_or(tier)
            .to_string();
    }
    if tier == "LOSSLESS" {
        if let Some(pick) = picked_quality {
            if options.iter().any(|o| o.value == pick) {
                return pick.to_string();
            }
        }
        return options[0].value.clone();
    }
    let words: &[&str] = if tier.eq_ignore_ascii_case("LOW") {
        &["low", "96", "128", "min"]
    } else {
        &["high", "320", "normal", "standard"]
    };
    if let Some(exact) = options.iter().find(|o| o.value.eq_ignore_ascii_case(tier)) {
        return exact.value.clone();
    }
    if let Some(matched) = options.iter().find(|o| {
        let lower = o.value.to_ascii_lowercase();
        words.iter().any(|w| lower.contains(w))
    }) {
        return matched.value.clone();
    }
    options[0].value.clone()
}

fn build_addon_params(
    manifest: Option<&RawAddonManifest>,
    tier: &str,
    picked_quality: Option<&str>,
    spatial_enabled: bool,
) -> Vec<(String, String)> {
    let mut map: HashMap<String, String> = HashMap::new();
    if let Some(m) = manifest {
        for s in &m.settings {
            if !s.key.trim().is_empty() {
                if let Some(def) = s.default.as_ref().and_then(json_scalar_str) {
                    map.insert(s.key.clone(), def);
                }
            }
        }
    }
    map.insert(
        "quality".to_string(),
        choose_addon_quality_param(manifest, tier, picked_quality),
    );
    if spatial_enabled && !map.contains_key("atmos") {
        map.insert("atmos".to_string(), "auto".to_string());
    }
    map.into_iter().collect()
}

/// Tests an HTTP addon server by fetching `/manifest.json` and probing `/search?q=music`.
pub async fn test_addon_server(client: &Client, raw_url: &str) -> AddonTestResult {
    let normalized = match normalize_addon_base_url(raw_url) {
        Ok(u) => u,
        Err(msg) => {
            return AddonTestResult {
                ok: false,
                normalized_url: raw_url.trim().to_string(),
                id: String::new(),
                name: String::new(),
                version: String::new(),
                resources: Vec::new(),
                track_count_probe: None,
                supports_lossless: false,
                quality_options: Vec::new(),
                message: msg,
            };
        }
    };

    let manifest_url = format!("{normalized}/manifest.json");
    let manifest_res = client
        .get(&manifest_url)
        .timeout(Duration::from_secs(10))
        .header("Accept", "application/json")
        .header("User-Agent", "FungChord/0.1.0")
        .send()
        .await;

    let mut manifest: Option<RawAddonManifest> = None;
    let mut manifest_err: Option<String> = None;

    match manifest_res {
        Ok(resp) if resp.status().is_success() => match resp.json::<RawAddonManifest>().await {
            Ok(m) => manifest = Some(m),
            Err(e) => manifest_err = Some(format!("Manifest JSON invalid: {e}")),
        },
        Ok(resp) => {
            manifest_err = Some(format!("Manifest HTTP {}", resp.status().as_u16()));
        }
        Err(e) => {
            manifest_err = Some(format!("Connection failed: {e}"));
        }
    }

    let search_url = format!("{normalized}/search?q=music");
    let probe_res = client
        .get(&search_url)
        .timeout(Duration::from_secs(10))
        .header("Accept", "application/json")
        .header("User-Agent", "FungChord/0.1.0")
        .send()
        .await;

    let track_count_probe = match probe_res {
        Ok(resp) if resp.status().is_success() => resp
            .json::<RawAddonSearchResponse>()
            .await
            .ok()
            .map(|r| r.tracks.len()),
        _ => None,
    };

    if let Some(m) = manifest {
        let quality_options = extract_quality_options(&m.settings);
        let playable = m.resources.is_empty()
            || m.resources
                .iter()
                .any(|r| r.eq_ignore_ascii_case("search"));
        if !playable {
            return AddonTestResult {
                ok: false,
                normalized_url: normalized,
                id: m.id,
                name: m.name,
                version: m.version,
                resources: m.resources,
                track_count_probe,
                supports_lossless: false,
                quality_options,
                message: "Manifest does not declare a 'search' resource".to_string(),
            };
        }
        let supports_lossless = quality_options.is_empty()
            || quality_options.iter().any(|o| {
                let txt = format!("{} {}", o.value, o.label).to_ascii_lowercase();
                txt.contains("lossless")
                    || txt.contains("flac")
                    || txt.contains("hi_res")
                    || txt.contains("hires")
                    || txt.contains("hi-res")
                    || txt.contains("24")
            });
        let display_name = if m.name.trim().is_empty() {
            if m.id.trim().is_empty() {
                "Addon Server".to_string()
            } else {
                m.id.clone()
            }
        } else {
            m.name.clone()
        };
        let probe_suffix = track_count_probe
            .map(|n| format!(" · {n} probe tracks"))
            .unwrap_or_default();
        return AddonTestResult {
            ok: true,
            normalized_url: normalized,
            id: if m.id.trim().is_empty() {
                display_name.clone()
            } else {
                m.id
            },
            name: display_name.clone(),
            version: m.version.clone(),
            resources: m.resources,
            track_count_probe,
            supports_lossless,
            quality_options,
            message: format!(
                "Connected to {display_name}{}{probe_suffix}",
                if m.version.is_empty() {
                    String::new()
                } else {
                    format!(" v{}", m.version)
                }
            ),
        };
    }

    if let Some(count) = track_count_probe {
        let host_label = Url::parse(&normalized)
            .ok()
            .and_then(|u| u.host_str().map(str::to_string))
            .unwrap_or_else(|| "Addon Server".to_string());
        return AddonTestResult {
            ok: true,
            normalized_url: normalized,
            id: format!("addon-{host_label}"),
            name: host_label,
            version: String::new(),
            resources: vec!["search".to_string(), "stream".to_string()],
            track_count_probe: Some(count),
            supports_lossless: true,
            quality_options: Vec::new(),
            message: format!("Search endpoint answered ({count} probe tracks, no manifest)"),
        };
    }

    AddonTestResult {
        ok: false,
        normalized_url: normalized,
        id: String::new(),
        name: String::new(),
        version: String::new(),
        resources: Vec::new(),
        track_count_probe: None,
        supports_lossless: false,
        quality_options: Vec::new(),
        message: manifest_err.unwrap_or_else(|| "Addon did not respond with manifest or search".to_string()),
    }
}

fn normalize_match_text(s: &str) -> String {
    let mut cleaned = String::with_capacity(s.len());
    let mut in_paren = 0u32;
    for ch in s.chars() {
        match ch {
            '(' | '[' => {
                in_paren += 1;
                cleaned.push(' ');
            }
            ')' | ']' => {
                in_paren = in_paren.saturating_sub(1);
                cleaned.push(' ');
            }
            _ if in_paren > 0 => {}
            _ if ch.is_alphanumeric() => {
                for lc in ch.to_lowercase() {
                    cleaned.push(lc);
                }
            }
            _ => cleaned.push(' '),
        }
    }
    cleaned
        .split_whitespace()
        .filter(|w| !matches!(*w, "feat" | "ft" | "official" | "audio" | "video" | "lyrics"))
        .collect::<Vec<_>>()
        .join(" ")
}

fn token_overlap_score(expected: &str, candidate: &str) -> f64 {
    let exp_norm = normalize_match_text(expected);
    let cand_norm = normalize_match_text(candidate);
    if exp_norm.is_empty() || cand_norm.is_empty() {
        return 0.0;
    }
    if exp_norm == cand_norm {
        return 1.0;
    }
    let exp_tokens: Vec<&str> = exp_norm.split_whitespace().collect();
    let cand_tokens: Vec<&str> = cand_norm.split_whitespace().collect();
    let hits = exp_tokens
        .iter()
        .filter(|t| cand_tokens.iter().any(|ct| ct == *t))
        .count();
    let union = exp_tokens.len().max(cand_tokens.len()).max(1);
    hits as f64 / union as f64
}

fn score_track_candidate(
    target_title: &str,
    target_artist: &str,
    target_duration_sec: Option<u32>,
    cand_title: &str,
    cand_artist: &str,
    cand_duration_sec: Option<u32>,
) -> f64 {
    let title_score = token_overlap_score(target_title, cand_title);
    if title_score < 0.45 {
        return -1.0;
    }

    // Reject karaoke/cover/slowed/sped-up edits unless explicitly asked for in target_title.
    let target_lower = target_title.to_ascii_lowercase();
    let cand_lower = cand_title.to_ascii_lowercase();
    for penalty_word in ["karaoke", "tribute", "sped up", "slowed", "nightcore", "8d audio"] {
        if cand_lower.contains(penalty_word) && !target_lower.contains(penalty_word) {
            return -1.0;
        }
    }

    let artist_score = if target_artist.trim().is_empty() {
        0.5
    } else {
        token_overlap_score(target_artist, cand_artist)
    };
    if !target_artist.trim().is_empty() && artist_score < 0.2 && title_score < 0.9 {
        return -1.0;
    }

    let duration_score = match (target_duration_sec, cand_duration_sec) {
        (Some(t), Some(c)) if t > 0 && c > 0 => {
            let diff = t.abs_diff(c);
            if diff > 6 {
                return -1.0;
            }
            if diff <= 2 {
                1.0
            } else {
                0.75
            }
        }
        _ => 0.4,
    };

    title_score * 0.55 + artist_score * 0.30 + duration_score * 0.15
}

fn addon_stream_is_encrypted(stream: &RawAddonStream) -> bool {
    match &stream.encrypted {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::String(s)) => {
            let trimmed = s.trim();
            !trimmed.is_empty()
                && !trimmed.eq_ignore_ascii_case("false")
                && !trimmed.eq_ignore_ascii_case("none")
        }
        _ => true,
    }
}

fn addon_stream_is_manifest_transport(stream: &RawAddonStream) -> bool {
    let stated = stream
        .manifest
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| stream.media_type.as_deref().filter(|s| !s.trim().is_empty()))
        .or_else(|| {
            let f = stream.format.trim();
            (!f.is_empty()).then_some(f)
        });
    let Some(s) = stated else {
        return false;
    };
    matches!(
        s.trim().to_ascii_lowercase().as_str(),
        "hls"
            | "m3u8"
            | "application/x-mpegurl"
            | "application/vnd.apple.mpegurl"
            | "dash"
            | "mpd"
            | "application/dash+xml"
    )
}

fn parse_kbps_from_addon(stream: &RawAddonStream) -> Option<u32> {
    if let Some(br) = stream.bitrate {
        if br > 0.0 {
            return Some(if br > 3000.0 {
                (br / 1000.0) as u32
            } else {
                br as u32
            });
        }
    }
    let text = format!(
        "{} {} {} {}",
        stream.quality, stream.stream_quality, stream.audio_quality, stream.format
    );
    let lower = text.to_ascii_lowercase();
    if let Some(idx) = lower.find("kbps") {
        let prefix = lower[..idx].trim_end();
        let digits: String = prefix
            .chars()
            .rev()
            .take_while(|c| c.is_ascii_digit())
            .collect::<String>()
            .chars()
            .rev()
            .collect();
        if let Ok(n) = digits.parse::<u32>() {
            return Some(n);
        }
    }
    None
}

fn infer_addon_codec(stream: &RawAddonStream, track_format: &str) -> String {
    if let Some(c) = stream
        .codec
        .as_deref()
        .or(stream.file_codec.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return c.to_ascii_lowercase();
    }
    if let Some(c) = stream
        .container
        .as_deref()
        .or(stream.container_format.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return c.to_ascii_lowercase();
    }
    if let Some(m) = stream.mime_type.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if m.contains("flac") {
            return "flac".to_string();
        }
        if m.contains("alac") {
            return "alac".to_string();
        }
        if m.contains("wav") {
            return "wav".to_string();
        }
        if m.contains("mpeg") || m.contains("mp3") {
            return "mp3".to_string();
        }
        if m.contains("mp4") || m.contains("aac") {
            return "aac".to_string();
        }
    }
    let quality_blob = format!(
        "{} {} {} {} {} {}",
        stream.format, stream.quality, stream.stream_quality, stream.audio_quality, track_format, stream.url
    )
    .to_ascii_lowercase();
    for known in ["flac", "alac", "wav", "aiff", "mp3", "opus", "aac", "m4a"] {
        if quality_blob.contains(known) {
            return known.to_string();
        }
    }
    if quality_blob.contains("lossless") || quality_blob.contains("hi-res") || quality_blob.contains("hires") {
        return "flac".to_string();
    }
    "unknown".to_string()
}

pub async fn resolve_from_addon(
    client: &Client,
    addon: &AddonSourceConfig,
    title: &str,
    artist: &str,
    duration_sec: Option<u32>,
    quality: AudioQuality,
    spatial_enabled: bool,
) -> Option<ResolvedExternalStream> {
    let base = normalize_addon_base_url(&addon.url).ok()?;
    let manifest_url = format!("{base}/manifest.json");
    let manifest = match client
        .get(&manifest_url)
        .timeout(Duration::from_secs(6))
        .header("Accept", "application/json")
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r.json::<RawAddonManifest>().await.ok(),
        _ => None,
    };

    let mut params = build_addon_params(
        manifest.as_ref(),
        quality.addon_tier(),
        addon.picked_quality.as_deref(),
        spatial_enabled,
    );
    let query_str = if artist.trim().is_empty() {
        title.trim().to_string()
    } else {
        format!("{} {}", title.trim(), artist.trim())
    };
    params.push(("q".to_string(), query_str));
    if !title.trim().is_empty() {
        params.push(("title".to_string(), title.trim().to_string()));
    }
    if !artist.trim().is_empty() {
        params.push(("artist".to_string(), artist.trim().to_string()));
    }

    let mut search_url = Url::parse(&format!("{base}/search")).ok()?;
    {
        let mut qp = search_url.query_pairs_mut();
        for (k, v) in &params {
            qp.append_pair(k, v);
        }
    }

    let search_resp = client
        .get(search_url)
        .timeout(Duration::from_secs(10))
        .header("Accept", "application/json")
        .header("User-Agent", "FungChord/0.1.0")
        .send()
        .await
        .ok()?;
    if !search_resp.status().is_success() {
        return None;
    }
    let search_data = search_resp.json::<RawAddonSearchResponse>().await.ok()?;
    if search_data.tracks.is_empty() {
        return None;
    }

    let mut scored: Vec<(f64, &RawAddonTrack)> = search_data
        .tracks
        .iter()
        .filter_map(|t| {
            let cand_dur = t.duration.and_then(|d| if d > 0.0 { Some(d as u32) } else { None });
            let mut s = score_track_candidate(title, artist, duration_sec, &t.title, &t.artist, cand_dur);
            if s < 0.0 {
                return None;
            }
            if quality == AudioQuality::Lossless {
                let blob = format!("{} {} {}", t.format, t.audio_quality, if t.atmos == Some(true) { "atmos" } else { "" }).to_ascii_lowercase();
                if blob.contains("hi_res") || blob.contains("hires") || blob.contains("lossless") || blob.contains("flac") {
                    s += 0.15;
                }
                if !spatial_enabled && (t.atmos == Some(true) || t.audio_mode.as_deref() == Some("DOLBY_ATMOS") || t.audio_modes.iter().any(|m| m.contains("ATMOS"))) {
                    s -= 0.1;
                }
            }
            Some((s, t))
        })
        .collect();
    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

    for (_, track) in scored.into_iter().take(3) {
        let stream: RawAddonStream = if let Some(direct) = track.stream_url.as_deref().filter(|u| !u.trim().is_empty()) {
            RawAddonStream {
                url: direct.to_string(),
                format: track.format.clone(),
                quality: track.audio_quality.clone(),
                stream_quality: String::new(),
                audio_quality: track.audio_quality.clone(),
                codec: None,
                file_codec: None,
                container: None,
                container_format: None,
                manifest: None,
                media_type: None,
                mime_type: None,
                encrypted: None,
                sample_rate: None,
                bit_depth: None,
                bitrate: None,
                error: None,
            }
        } else {
            let mut stream_url = Url::parse(&base).ok()?;
            {
                let Ok(mut segs) = stream_url.path_segments_mut() else {
                    continue;
                };
                segs.push("stream");
                segs.push(&track.id);
            }
            {
                let mut qp = stream_url.query_pairs_mut();
                for (k, v) in build_addon_params(
                    manifest.as_ref(),
                    quality.addon_tier(),
                    addon.picked_quality.as_deref(),
                    spatial_enabled,
                ) {
                    qp.append_pair(&k, &v);
                }
            }
            let Ok(resp) = client
                .get(stream_url)
                .timeout(Duration::from_secs(20))
                .header("Accept", "application/json")
                .header("User-Agent", "FungChord/0.1.0")
                .send()
                .await
            else {
                continue;
            };
            if !resp.status().is_success() {
                continue;
            }
            let Ok(parsed) = resp.json::<RawAddonStream>().await else {
                continue;
            };
            parsed
        };

        if let Some(err) = stream.error.as_deref().filter(|e| !e.trim().is_empty()) {
            debug!("Addon {} returned error for track {}: {}", addon.name, track.id, err);
            continue;
        }
        if stream.url.trim().is_empty()
            || addon_stream_is_encrypted(&stream)
            || addon_stream_is_manifest_transport(&stream)
        {
            continue;
        }

        let codec = infer_addon_codec(&stream, &track.format);
        let lossless = is_lossless_codec(&codec);
        let kbps = parse_kbps_from_addon(&stream);

        // Enforce Lossless tier contract: if user selected Lossless and this addon explicitly
        // states a lossy codec (e.g. MP3/AAC), skip so another addon / fallback can win.
        if quality == AudioQuality::Lossless && !lossless && is_explicit_lossy_codec(&codec) {
            debug!(
                "Skipping lossy addon stream ({} {:?} kbps) while AudioQuality=Lossless",
                codec, kbps
            );
            continue;
        }

        let sample_rate_hz = stream.sample_rate.and_then(|sr| {
            if sr <= 0.0 {
                None
            } else if sr < 1000.0 {
                Some((sr * 1000.0) as u32)
            } else {
                Some(sr as u32)
            }
        });
        let bit_depth = stream
            .bit_depth
            .and_then(|bd| if (8.0..=32.0).contains(&bd) { Some(bd as u32) } else { None });

        let content_type = stream
            .mime_type
            .clone()
            .filter(|m| !m.trim().is_empty())
            .or_else(|| match codec.as_str() {
                "flac" => Some("audio/flac".to_string()),
                "wav" => Some("audio/wav".to_string()),
                "mp3" => Some("audio/mpeg".to_string()),
                "aac" | "m4a" | "alac" => Some("audio/mp4".to_string()),
                _ => None,
            });

        let quality_label = if lossless {
            match (bit_depth, sample_rate_hz) {
                (Some(bd), Some(sr)) => format!("{} · {}-bit/{:.1} kHz", codec.to_ascii_uppercase(), bd, sr as f32 / 1000.0),
                _ => format!("{} Lossless", codec.to_ascii_uppercase()),
            }
        } else if let Some(k) = kbps {
            format!("{} · {} kbps", codec.to_ascii_uppercase(), k)
        } else {
            codec.to_ascii_uppercase()
        };

        let mut headers = HashMap::new();
        headers.insert("User-Agent".to_string(), "FungChord/0.1.0".to_string());

        return Some(ResolvedExternalStream {
            url: stream.url,
            headers,
            content_type,
            source_kind: "addon".to_string(),
            source_name: addon.name.clone(),
            codec,
            kbps,
            bit_depth,
            sample_rate_hz,
            is_lossless: lossless,
            quality_label,
        });
    }

    None
}

// ── JioSaavn built-in source (up to 320 kbps AAC) ──────────────────────────

const JIOSAAVN_API: &str = "https://www.jiosaavn.com/api.php";
const JIOSAAVN_DES_KEY: &[u8; 8] = b"38346591";

#[derive(Debug, Deserialize)]
struct SaavnSearchResponse {
    #[serde(default)]
    results: Vec<SaavnSongItem>,
}

#[derive(Debug, Deserialize)]
struct SaavnSongItem {
    #[serde(default)]
    title: String,
    #[serde(default)]
    explicit_content: String,
    #[serde(default)]
    more_info: SaavnMoreInfo,
}

#[derive(Debug, Deserialize, Default)]
struct SaavnMoreInfo {
    #[serde(default)]
    encrypted_media_url: String,
    #[serde(default)]
    duration: String,
    #[serde(default, rename = "320kbps")]
    has_320: String,
    #[serde(default, rename = "artistMap")]
    artist_map: SaavnArtistMap,
}

#[derive(Debug, Deserialize, Default)]
struct SaavnArtistMap {
    #[serde(default)]
    primary_artists: Vec<SaavnArtist>,
}

#[derive(Debug, Deserialize)]
struct SaavnArtist {
    #[serde(default)]
    name: String,
}

pub fn select_best_saavn_stream(decrypted_url: &str, supports_320: bool) -> Option<(String, Option<u32>)> {
    let trimmed = decrypted_url.trim();
    if trimmed.is_empty() {
        return None;
    }
    for rate in ["320", "160", "96", "48"] {
        for ext in [".mp4", ".aac", ".mp3"] {
            let needle = format!("_{rate}{ext}");
            if let Some(pos) = trimmed.find(&needle) {
                let after = pos + needle.len();
                let next_ok = after == trimmed.len()
                    || matches!(trimmed.as_bytes()[after], b'?' | b'#');
                if next_ok {
                    let offered = rate.parse::<u32>().ok();
                    if supports_320 && rate != "320" {
                        let upgraded = format!("{}_320{ext}{}", &trimmed[..pos], &trimmed[after..]);
                        return Some((upgraded, Some(320)));
                    }
                    return Some((trimmed.to_string(), offered));
                }
            }
        }
    }
    Some((trimmed.to_string(), None))
}

pub fn decrypt_jiosaavn_url(encrypted_b64: &str) -> Result<String, String> {
    let raw = encrypted_b64.trim();
    if raw.is_empty() {
        return Err("Empty JioSaavn encrypted_media_url".to_string());
    }
    let ciphertext = B64_STD
        .decode(raw.as_bytes())
        .map_err(|e| format!("JioSaavn Base64 decode failed: {e}"))?;
    let plain = des_ecb_pkcs5_decrypt(&ciphertext, JIOSAAVN_DES_KEY)?;
    String::from_utf8(plain)
        .map(|s| s.trim().to_string())
        .map_err(|e| format!("JioSaavn decrypted URL UTF-8 error: {e}"))
}

pub async fn resolve_from_jiosaavn(
    client: &Client,
    title: &str,
    artist: &str,
    duration_sec: Option<u32>,
) -> Option<ResolvedExternalStream> {
    let query = if artist.trim().is_empty() {
        title.trim().to_string()
    } else {
        format!("{} {}", title.trim(), artist.trim())
    };
    if query.is_empty() {
        return None;
    }

    let resp = client
        .get(JIOSAAVN_API)
        .timeout(Duration::from_secs(8))
        .query(&[
            ("__call", "search.getResults"),
            ("_format", "json"),
            ("_marker", "0"),
            ("api_version", "4"),
            ("ctx", "android"),
            ("q", query.as_str()),
            ("p", "1"),
            ("n", "10"),
        ])
        .header("Accept", "application/json")
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36")
        .header("X-Forwarded-For", "49.36.0.1")
        .header("X-Real-IP", "49.36.0.1")
        .header("Accept-Language", "en-IN,en;q=0.9")
        .header("Cookie", "explicit_content=1")
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        warn!("JioSaavn search failed: HTTP {}", resp.status().as_u16());
        return None;
    }

    let parsed: SaavnSearchResponse = resp.json().await.ok()?;
    let mut scored: Vec<(f64, bool, &SaavnSongItem)> = parsed
        .results
        .iter()
        .filter_map(|item| {
            let cand_artist = item
                .more_info
                .artist_map
                .primary_artists
                .iter()
                .map(|a| a.name.as_str())
                .collect::<Vec<_>>()
                .join(", ");
            let cand_dur = item.more_info.duration.trim().parse::<u32>().ok();
            let s = score_track_candidate(
                title,
                artist,
                duration_sec,
                &item.title,
                &cand_artist,
                cand_dur,
            );
            if s < 0.0 {
                return None;
            }
            let explicit = item.explicit_content == "1"
                || item.explicit_content.eq_ignore_ascii_case("true");
            Some((s, explicit, item))
        })
        .collect();

    scored.sort_by(|a, b| {
        b.0.partial_cmp(&a.0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.1.cmp(&a.1))
    });

    for (_, _, song) in scored.into_iter().take(3) {
        let Ok(decrypted) = decrypt_jiosaavn_url(&song.more_info.encrypted_media_url) else {
            continue;
        };
        let supports_320 = song.more_info.has_320.eq_ignore_ascii_case("true");
        let Some((stream_url, kbps)) = select_best_saavn_stream(&decrypted, supports_320) else {
            continue;
        };
        // Only swap over YouTube when JioSaavn genuinely serves 320 kbps
        if kbps.unwrap_or(0) < 256 {
            continue;
        }
        let mut headers = HashMap::new();
        headers.insert(
            "User-Agent".to_string(),
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36".to_string(),
        );
        return Some(ResolvedExternalStream {
            url: stream_url,
            headers,
            content_type: Some("audio/mp4".to_string()),
            source_kind: "jiosaavn".to_string(),
            source_name: "JioSaavn".to_string(),
            codec: "aac".to_string(),
            kbps,
            bit_depth: None,
            sample_rate_hz: Some(44100),
            is_lossless: false,
            quality_label: format!("AAC · {} kbps (JioSaavn)", kbps.unwrap_or(320)),
        });
    }

    None
}

// ── Compact FIPS-46 DES-ECB-PKCS5 Implementation (for JioSaavn URLs) ──────

const DES_PC1: [u8; 56] = [
    57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2, 59, 51, 43, 35, 27, 19, 11, 3,
    60, 52, 44, 36, 63, 55, 47, 39, 31, 23, 15, 7, 62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37,
    29, 21, 13, 5, 28, 20, 12, 4,
];
const DES_PC2: [u8; 48] = [
    14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4, 26, 8, 16, 7, 27, 20, 13, 2,
    41, 52, 31, 37, 47, 55, 30, 40, 51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32,
];
const DES_SHIFTS: [u32; 16] = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
const DES_IP: [u8; 64] = [
    58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4, 62, 54, 46, 38, 30, 22, 14, 6,
    64, 56, 48, 40, 32, 24, 16, 8, 57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
    61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7,
];
const DES_FP: [u8; 64] = [
    40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31, 38, 6, 46, 14, 54, 22, 62, 30,
    37, 5, 45, 13, 53, 21, 61, 29, 36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
    34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25,
];
const DES_E: [u8; 48] = [
    32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11, 12, 13, 12, 13, 14, 15, 16, 17,
    16, 17, 18, 19, 20, 21, 20, 21, 22, 23, 24, 25, 24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1,
];
const DES_P: [u8; 32] = [
    16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10, 2, 8, 24, 14, 32, 27, 3, 9,
    19, 13, 30, 6, 22, 11, 4, 25,
];
const DES_S: [[[u8; 16]; 4]; 8] = [
    [
        [14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7],
        [0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12, 11, 9, 5, 3, 8],
        [4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0],
        [15, 12, 8, 2, 4, 9, 1, 7, 5, 11, 3, 14, 10, 0, 6, 13],
    ],
    [
        [15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10],
        [3, 13, 4, 7, 15, 2, 8, 14, 12, 0, 1, 10, 6, 9, 11, 5],
        [0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15],
        [13, 8, 10, 1, 3, 15, 4, 2, 11, 6, 7, 12, 0, 5, 14, 9],
    ],
    [
        [10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8],
        [13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5, 14, 12, 11, 15, 1],
        [13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7],
        [1, 10, 13, 0, 6, 9, 8, 7, 4, 15, 14, 3, 11, 5, 2, 12],
    ],
    [
        [7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15],
        [13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2, 12, 1, 10, 14, 9],
        [10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4],
        [3, 15, 0, 6, 10, 1, 13, 8, 9, 4, 5, 11, 12, 7, 2, 14],
    ],
    [
        [2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9],
        [14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15, 10, 3, 9, 8, 6],
        [4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14],
        [11, 8, 12, 7, 1, 14, 2, 13, 6, 15, 0, 9, 10, 4, 5, 3],
    ],
    [
        [12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11],
        [10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13, 14, 0, 11, 3, 8],
        [9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6],
        [4, 3, 2, 12, 9, 5, 15, 10, 11, 14, 1, 7, 6, 0, 8, 13],
    ],
    [
        [4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1],
        [13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5, 12, 2, 15, 8, 6],
        [1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2],
        [6, 11, 13, 8, 1, 4, 10, 7, 9, 5, 0, 15, 14, 2, 3, 12],
    ],
    [
        [13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7],
        [1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6, 11, 0, 14, 9, 2],
        [7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8],
        [2, 1, 14, 7, 4, 10, 8, 13, 15, 12, 9, 0, 3, 5, 6, 11],
    ],
];

#[inline]
fn permute(val: u64, table: &[u8], in_bits: usize) -> u64 {
    let mut out = 0u64;
    for &pos in table {
        let shift = in_bits - (pos as usize);
        out = (out << 1) | ((val >> shift) & 1);
    }
    out
}

fn des_subkeys(key: &[u8; 8]) -> [u64; 16] {
    let k64 = u64::from_be_bytes(*key);
    let pc1 = permute(k64, &DES_PC1, 64);
    let mut c = ((pc1 >> 28) & 0x0FFF_FFFF) as u32;
    let mut d = (pc1 & 0x0FFF_FFFF) as u32;
    let mut subkeys = [0u64; 16];
    for i in 0..16 {
        let sh = DES_SHIFTS[i];
        c = ((c << sh) | (c >> (28 - sh))) & 0x0FFF_FFFF;
        d = ((d << sh) | (d >> (28 - sh))) & 0x0FFF_FFFF;
        let combined = ((c as u64) << 28) | (d as u64);
        subkeys[i] = permute(combined, &DES_PC2, 56);
    }
    subkeys
}

fn des_feistel(r: u32, subkey: u64) -> u32 {
    let expanded = permute(r as u64, &DES_E, 32) ^ subkey;
    let mut s_out = 0u32;
    for box_idx in 0..8 {
        let chunk = ((expanded >> (42 - box_idx * 6)) & 0x3F) as u8;
        let row = (((chunk & 0x20) >> 4) | (chunk & 0x01)) as usize;
        let col = ((chunk >> 1) & 0x0F) as usize;
        s_out = (s_out << 4) | (DES_S[box_idx][row][col] as u32);
    }
    permute(s_out as u64, &DES_P, 32) as u32
}

fn des_block(block: [u8; 8], subkeys: &[u64; 16], encrypt: bool) -> [u8; 8] {
    let ip = permute(u64::from_be_bytes(block), &DES_IP, 64);
    let mut l = ((ip >> 32) & 0xFFFF_FFFF) as u32;
    let mut r = (ip & 0xFFFF_FFFF) as u32;
    for i in 0..16 {
        let k = if encrypt { subkeys[i] } else { subkeys[15 - i] };
        let next_r = l ^ des_feistel(r, k);
        l = r;
        r = next_r;
    }
    let swapped = ((r as u64) << 32) | (l as u64);
    permute(swapped, &DES_FP, 64).to_be_bytes()
}

pub fn des_ecb_pkcs5_decrypt(data: &[u8], key: &[u8; 8]) -> Result<Vec<u8>, String> {
    if data.is_empty() || data.len() % 8 != 0 {
        return Err("Invalid DES ciphertext block length".to_string());
    }
    let subkeys = des_subkeys(key);
    let mut out = Vec::with_capacity(data.len());
    for chunk in data.chunks_exact(8) {
        let block: [u8; 8] = chunk.try_into().map_err(|_| "DES chunk error")?;
        out.extend_from_slice(&des_block(block, &subkeys, false));
    }
    let pad = *out.last().unwrap_or(&0) as usize;
    if pad == 0 || pad > 8 || pad > out.len() {
        return Err("Invalid PKCS5 padding".to_string());
    }
    if out[out.len() - pad..].iter().any(|&b| b as usize != pad) {
        return Err("Corrupt PKCS5 padding bytes".to_string());
    }
    out.truncate(out.len() - pad);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn des_matches_fips_test_vector_and_pkcs5_roundtrip() {
        let key: [u8; 8] = [0x13, 0x34, 0x57, 0x79, 0x9B, 0xBC, 0xDF, 0xF1];
        let pt: [u8; 8] = [0x01, 0x23, 0x45, 0x67, 0x89, 0xAB, 0xCD, 0xEF];
        let expected_ct: [u8; 8] = [0x85, 0xE8, 0x13, 0x54, 0x0F, 0x0A, 0xB4, 0x05];
        let subkeys = des_subkeys(&key);
        assert_eq!(des_block(pt, &subkeys, true), expected_ct);
        assert_eq!(des_block(expected_ct, &subkeys, false), pt);

        // Encrypt + decrypt PKCS5 string under JioSaavn's key
        let msg = b"https://aac.saavncdn.com/test_96.mp4";
        let pad = 8 - (msg.len() % 8);
        let mut padded = msg.to_vec();
        padded.extend(std::iter::repeat_n(pad as u8, pad));
        let saavn_keys = des_subkeys(JIOSAAVN_DES_KEY);
        let mut cipher = Vec::new();
        for c in padded.chunks_exact(8) {
            cipher.extend_from_slice(&des_block(c.try_into().unwrap(), &saavn_keys, true));
        }
        let b64 = B64_STD.encode(cipher);
        let decrypted = decrypt_jiosaavn_url(&b64).unwrap();
        assert_eq!(decrypted, "https://aac.saavncdn.com/test_96.mp4");
    }

    #[test]
    fn jiosaavn_320kbps_upgrade_preserves_query_params() {
        let url = "https://aac.saavncdn.com/123/abc_96.mp4?token=xyz";
        let (up, kbps) = select_best_saavn_stream(url, true).unwrap();
        assert_eq!(up, "https://aac.saavncdn.com/123/abc_320.mp4?token=xyz");
        assert_eq!(kbps, Some(320));

        let (kept, kbps2) = select_best_saavn_stream(url, false).unwrap();
        assert_eq!(kept, url);
        assert_eq!(kbps2, Some(96));
    }

    #[test]
    fn normalizes_addon_urls_and_share_blobs() {
        assert_eq!(
            normalize_addon_base_url("https://music.example.com/tok/manifest.json/").unwrap(),
            "https://music.example.com/tok"
        );
        assert_eq!(
            normalize_addon_base_url(r#"{"url":"https://cdn.example.com/addon.json"}"#).unwrap(),
            "https://cdn.example.com"
        );
        let encoded = URL_SAFE_NO_PAD.encode(br#"{"url":"https://hires.example.org/"}"#);
        assert_eq!(
            normalize_addon_base_url(&encoded).unwrap(),
            "https://hires.example.org"
        );
    }

    #[test]
    fn quality_tier_permissions_match_bitchord_contract() {
        assert!(!AudioQuality::Low.allows_addons());
        assert!(!AudioQuality::Low.allows_jiosaavn());
        assert!(!AudioQuality::Medium.allows_addons());
        assert!(!AudioQuality::Medium.allows_jiosaavn());
        assert!(!AudioQuality::High.allows_addons());
        assert!(AudioQuality::High.allows_jiosaavn());
        assert!(AudioQuality::Lossless.allows_addons());
        assert!(AudioQuality::Lossless.allows_jiosaavn());
    }
}
