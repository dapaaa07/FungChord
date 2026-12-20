use base64::{engine::general_purpose::STANDARD as B64_STD, Engine};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;
use thiserror::Error;
use tracing::debug;
use url::Url;

const LRCLIB_BASE: &str = "https://lrclib.net/api";
const USER_AGENT: &str = "FungChord/0.1.0 (https://github.com/dapaaa07/FungChord)";

#[derive(Debug, Error)]
pub enum LyricsError {
    #[error("HTTP request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("failed to parse lyrics JSON: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub time_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsResult {
    pub found: bool,
    pub source: String,
    pub track_name: String,
    pub artist_name: String,
    pub instrumental: bool,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub lines: Vec<LyricLine>,
    #[serde(default)]
    pub word_synced: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsProviderConfig {
    pub id: String,
    pub name: String,
    pub kind: String, // "builtin" | "custom"
    pub enabled: bool,
    #[serde(default)]
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsProviderTestResult {
    pub ok: bool,
    pub line_count: usize,
    pub synced: bool,
    pub message: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrcLibApiRecord {
    #[serde(default)]
    track_name: Option<String>,
    #[serde(default)]
    artist_name: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: Option<bool>,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
}

pub fn default_lyrics_provider_ids() -> &'static [&'static str] {
    &[
        "lrc_red",
        "bini_lyrics",
        "better_lyrics",
        "better_lyrics_portato",
        "lyrics_plus",
        "unison",
        "kugou",
        "lrclib",
    ]
}

pub fn clean_track_title(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    for bracket in [('(', ')'), ('[', ']')] {
        let mut out = String::with_capacity(s.len());
        let mut depth = 0usize;
        let mut current = String::new();
        for ch in s.chars() {
            if ch == bracket.0 {
                if depth == 0 {
                    current.clear();
                }
                depth += 1;
                current.push(ch);
            } else if ch == bracket.1 && depth > 0 {
                current.push(ch);
                depth -= 1;
                if depth == 0 {
                    let lower = current.to_ascii_lowercase();
                    let is_noise = [
                        "official",
                        "video",
                        "audio",
                        "lyric",
                        "lyrics",
                        "mv",
                        "hd",
                        "4k",
                        "visualizer",
                        "explicit",
                        "feat.",
                        "ft.",
                        "feat ",
                        "ft ",
                        "remaster",
                        "live",
                    ]
                    .iter()
                    .any(|kw| lower.contains(kw));
                    if !is_noise {
                        out.push_str(&current);
                    }
                    current.clear();
                }
            } else if depth > 0 {
                current.push(ch);
            } else {
                out.push(ch);
            }
        }
        if depth > 0 {
            out.push_str(&current);
        }
        s = out;
    }

    let lower = s.to_ascii_lowercase();
    for marker in [" feat. ", " ft. ", " feat ", " ft "] {
        if let Some(idx) = lower.find(marker) {
            s.truncate(idx);
            break;
        }
    }

    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn clean_artist_name(raw: &str) -> String {
    let trimmed = raw.trim();
    let without_topic = trimmed
        .strip_suffix(" - Topic")
        .or_else(|| trimmed.strip_suffix(" - topic"))
        .unwrap_or(trimmed);
    let primary = without_topic
        .split(['•', ',', ';'])
        .next()
        .unwrap_or(without_topic);
    primary.trim().to_string()
}

fn unescape_xml_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&quot;", "\"")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&#x27;", "'")
}

fn strip_inline_enhanced_tags(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let bytes = raw.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'<' {
            if let Some(end_rel) = raw[i..].find('>') {
                let inner = &raw[i + 1..i + end_rel];
                if parse_lrc_timestamp(inner).is_some() {
                    i += end_rel + 1;
                    continue;
                }
            }
        }
        let ch = raw[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

pub fn parse_lrc(lrc: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    for raw_line in lrc.lines() {
        let mut rest = raw_line.trim();
        let mut timestamps = Vec::new();
        while rest.starts_with('[') {
            if let Some(close) = rest.find(']') {
                let tag = &rest[1..close];
                if let Some(ms) = parse_lrc_timestamp(tag) {
                    timestamps.push(ms);
                    rest = rest[close + 1..].trim_start();
                } else {
                    if timestamps.is_empty() {
                        rest = "";
                    }
                    break;
                }
            } else {
                break;
            }
        }
        if timestamps.is_empty() {
            continue;
        }
        let text = strip_inline_enhanced_tags(rest)
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        for time_ms in timestamps {
            lines.push(LyricLine {
                time_ms,
                text: text.clone(),
            });
        }
    }
    lines.sort_by_key(|l| l.time_ms);
    lines
}

fn parse_lrc_timestamp(tag: &str) -> Option<u64> {
    let (min_str, sec_part) = tag.split_once(':')?;
    if min_str.is_empty() || !min_str.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let minutes: u64 = min_str.parse().ok()?;
    let (sec_str, frac_str) = match sec_part.split_once('.') {
        Some((s, f)) => (s, f),
        None => (sec_part, "0"),
    };
    if sec_str.is_empty() || !sec_str.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let seconds: u64 = sec_str.parse().ok()?;
    let frac_ms = match frac_str.len() {
        0 => 0,
        1 => frac_str.parse::<u64>().ok()? * 100,
        2 => frac_str.parse::<u64>().ok()? * 10,
        _ => frac_str[..3].parse::<u64>().ok()?,
    };
    Some(minutes * 60_000 + seconds * 1_000 + frac_ms)
}

/// Parses TTML clock timestamps (`27.395`, `1:05.20`, `1:02:03.4`, `1500ms`, `27s`) to ms.
pub fn parse_ttml_time(raw: &str) -> Option<u64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(ms_str) = trimmed.strip_suffix("ms") {
        return ms_str.trim().parse::<f64>().ok().map(|v| v.max(0.0) as u64);
    }
    let s = trimmed.strip_suffix('s').unwrap_or(trimmed);
    let parts: Vec<&str> = s.split(':').collect();
    let secs = match parts.len() {
        1 => parts[0].parse::<f64>().ok()?,
        2 => {
            let m = parts[0].parse::<f64>().ok()?;
            let sec = parts[1].parse::<f64>().ok()?;
            m * 60.0 + sec
        }
        3 => {
            let h = parts[0].parse::<f64>().ok()?;
            let m = parts[1].parse::<f64>().ok()?;
            let sec = parts[2].parse::<f64>().ok()?;
            h * 3600.0 + m * 60.0 + sec
        }
        _ => return None,
    };
    Some((secs * 1000.0).max(0.0) as u64)
}

fn extract_xml_attr(attrs: &str, name: &str) -> Option<String> {
    for quote in ['"', '\''] {
        let needle = format!("{name}={quote}");
        if let Some(pos) = attrs.find(&needle) {
            let rest = &attrs[pos + needle.len()..];
            if let Some(end) = rest.find(quote) {
                return Some(rest[..end].to_string());
            }
        }
    }
    None
}

fn strip_html_xml_tags(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut in_tag = false;
    for ch in raw.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    unescape_xml_entities(&out)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Parses Apple Music / BetterLyrics / BiniLyrics / LyricsPlus TTML `<p begin="...">...</p>` documents.
pub fn parse_ttml(ttml: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    let lower = ttml.to_ascii_lowercase();
    let mut cursor = 0usize;
    while let Some(rel) = lower[cursor..].find("<p") {
        let p_start = cursor + rel;
        let after_tag = p_start + 2;
        if let Some(next_ch) = ttml.as_bytes().get(after_tag).copied() {
            if !next_ch.is_ascii_whitespace() && next_ch != b'>' {
                cursor = after_tag;
                continue;
            }
        }
        let Some(gt_rel) = ttml[p_start..].find('>') else {
            break;
        };
        let attrs = &ttml[p_start + 2..p_start + gt_rel];
        let inner_start = p_start + gt_rel + 1;
        let Some(close_rel) = lower[inner_start..].find("</p>") else {
            break;
        };
        let inner = &ttml[inner_start..inner_start + close_rel];
        cursor = inner_start + close_rel + 4;

        let Some(begin_str) = extract_xml_attr(attrs, "begin") else {
            continue;
        };
        let Some(time_ms) = parse_ttml_time(&begin_str) else {
            continue;
        };
        let text = strip_html_xml_tags(inner);
        if !text.is_empty() {
            lines.push(LyricLine { time_ms, text });
        }
    }
    lines.sort_by_key(|l| l.time_ms);
    lines
}

fn is_ttml_document(body: &str) -> bool {
    let head: String = body.chars().take(400).collect();
    let lower = head.to_ascii_lowercase();
    lower.contains("<tt") || lower.contains("<p begin=")
}

fn parse_any_lyrics_payload(
    body: &str,
    source_id: &str,
    title: &str,
    artist: &str,
    word_synced_hint: bool,
) -> Option<LyricsResult> {
    let trimmed = body.trim();
    if trimmed.is_empty() {
        return None;
    }

    if is_ttml_document(trimmed) {
        let lines = parse_ttml(trimmed);
        if !lines.is_empty() {
            return Some(LyricsResult {
                found: true,
                source: source_id.to_string(),
                track_name: title.to_string(),
                artist_name: artist.to_string(),
                instrumental: false,
                synced_lyrics: Some(trimmed.to_string()),
                plain_lyrics: None,
                lines,
                word_synced: word_synced_hint || trimmed.contains("<span "),
            });
        }
    }

    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        if let Ok(v) = serde_json::from_str::<Value>(trimmed) {
            if v.get("instrumental").and_then(|b| b.as_bool()) == Some(true) {
                return Some(LyricsResult {
                    found: true,
                    source: source_id.to_string(),
                    track_name: title.to_string(),
                    artist_name: artist.to_string(),
                    instrumental: true,
                    synced_lyrics: None,
                    plain_lyrics: None,
                    lines: Vec::new(),
                    word_synced: false,
                });
            }

            // BetterLyrics / BiniLyrics / LyricsPlus TTML inside JSON string
            for key in ["ttml", "syncedLyrics", "richSyncLyrics", "lrc", "lyrics"] {
                let candidate = v
                    .get(key)
                    .or_else(|| v.pointer(&format!("/data/{key}")))
                    .and_then(|s| s.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty());
                if let Some(doc) = candidate {
                    let unescaped = unescape_xml_entities(doc);
                    if is_ttml_document(&unescaped) {
                        let lines = parse_ttml(&unescaped);
                        if !lines.is_empty() {
                            return Some(LyricsResult {
                                found: true,
                                source: source_id.to_string(),
                                track_name: title.to_string(),
                                artist_name: artist.to_string(),
                                instrumental: false,
                                synced_lyrics: Some(unescaped),
                                plain_lyrics: None,
                                lines,
                                word_synced: true,
                            });
                        }
                    }
                    let lrc_lines = parse_lrc(&unescaped);
                    if !lrc_lines.is_empty() {
                        return Some(LyricsResult {
                            found: true,
                            source: source_id.to_string(),
                            track_name: title.to_string(),
                            artist_name: artist.to_string(),
                            instrumental: false,
                            synced_lyrics: Some(unescaped),
                            plain_lyrics: None,
                            lines: lrc_lines,
                            word_synced: doc.contains('<'),
                        });
                    }
                }
            }

            // LyricsPlus v2 JSON `{ lyrics: [ { time, duration, text, syllabus } ] }`
            if let Some(arr) = v.get("lyrics").and_then(|l| l.as_array()) {
                let mut lp_lines = Vec::new();
                for item in arr {
                    let Some(t) = item.get("time").and_then(|n| n.as_u64()) else {
                        continue;
                    };
                    let txt = item
                        .get("text")
                        .and_then(|s| s.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_string)
                        .or_else(|| {
                            item.get("syllabus").and_then(|s| s.as_array()).map(|syls| {
                                syls.iter()
                                    .filter_map(|sy| sy.get("text").and_then(|t| t.as_str()))
                                    .collect::<String>()
                                    .trim()
                                    .to_string()
                            })
                        });
                    if let Some(line_txt) = txt.filter(|s| !s.is_empty()) {
                        lp_lines.push(LyricLine {
                            time_ms: t,
                            text: line_txt,
                        });
                    }
                }
                if !lp_lines.is_empty() {
                    lp_lines.sort_by_key(|l| l.time_ms);
                    return Some(LyricsResult {
                        found: true,
                        source: source_id.to_string(),
                        track_name: title.to_string(),
                        artist_name: artist.to_string(),
                        instrumental: false,
                        synced_lyrics: None,
                        plain_lyrics: None,
                        lines: lp_lines,
                        word_synced: true,
                    });
                }
            }

            // Plain text fallback inside JSON
            for pkey in ["plainLyrics", "lyrics"] {
                if let Some(plain) = v
                    .get(pkey)
                    .or_else(|| v.pointer(&format!("/data/{pkey}")))
                    .and_then(|s| s.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    return Some(LyricsResult {
                        found: true,
                        source: source_id.to_string(),
                        track_name: title.to_string(),
                        artist_name: artist.to_string(),
                        instrumental: false,
                        synced_lyrics: None,
                        plain_lyrics: Some(plain.to_string()),
                        lines: Vec::new(),
                        word_synced: false,
                    });
                }
            }
        }
    }

    let lrc_lines = parse_lrc(trimmed);
    if !lrc_lines.is_empty() {
        return Some(LyricsResult {
            found: true,
            source: source_id.to_string(),
            track_name: title.to_string(),
            artist_name: artist.to_string(),
            instrumental: false,
            synced_lyrics: Some(trimmed.to_string()),
            plain_lyrics: None,
            lines: lrc_lines,
            word_synced: false,
        });
    }

    // Only accept raw non-HTML plain text when it has multiple lines of lyrics
    if !trimmed.starts_with('<') && trimmed.lines().count() >= 3 {
        return Some(LyricsResult {
            found: true,
            source: source_id.to_string(),
            track_name: title.to_string(),
            artist_name: artist.to_string(),
            instrumental: false,
            synced_lyrics: None,
            plain_lyrics: Some(trimmed.to_string()),
            lines: Vec::new(),
            word_synced: false,
        });
    }

    None
}

async fn lyrics_http_get(http: &Client, url: &str) -> Option<String> {
    let resp = http
        .get(url)
        .timeout(Duration::from_secs(7))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.text().await.ok().filter(|t| !t.trim().is_empty())
}

// ── BitChord Built-in Lyrics Providers ─────────────────────────────────────

async fn fetch_lrc_red(
    http: &Client,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Option<LyricsResult> {
    let mut url = Url::parse("https://lrc.red/search.json").ok()?;
    url.query_pairs_mut()
        .append_pair("q", &format!("{title} {artist}").trim());
    let body = lyrics_http_get(http, url.as_str()).await?;
    let val: Value = serde_json::from_str(&body).ok()?;
    let hits = val.get("hits")?.as_array()?;
    let wanted_secs = duration_ms.map(|d| d as f64 / 1000.0);

    let title_lower = title.to_ascii_lowercase();
    let best_isrc = hits
        .iter()
        .filter_map(|h| {
            let isrc = h.get("isrc")?.as_str()?.trim();
            let h_title = h.get("title")?.as_str()?.to_ascii_lowercase();
            let h_artist = h.get("artist").and_then(|a| a.as_str()).unwrap_or("").to_ascii_lowercase();
            if !h_title.contains(&title_lower) && !title_lower.contains(&h_title) {
                return None;
            }
            if !artist.is_empty() && !h_artist.contains(&artist.to_ascii_lowercase()) && !artist.to_ascii_lowercase().contains(&h_artist) {
                return None;
            }
            let dist = match (wanted_secs, h.get("duration").and_then(|d| d.as_f64())) {
                (Some(w), Some(actual)) => {
                    let d = (w - actual).abs();
                    if d > 4.0 {
                        return None;
                    }
                    d
                }
                _ => 0.0,
            };
            Some((dist, isrc.to_string()))
        })
        .min_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal))
        .map(|(_, isrc)| isrc)?;

    let ttml_url = format!("https://lrc.red/s/{}.ttml", best_isrc.to_ascii_uppercase());
    let ttml = lyrics_http_get(http, &ttml_url).await?;
    parse_any_lyrics_payload(&ttml, "lrc.red", title, artist, true)
}

async fn fetch_bini_lyrics(
    http: &Client,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Option<LyricsResult> {
    let mut url = Url::parse("https://lyrics-api.binimum.org/").ok()?;
    {
        let mut qp = url.query_pairs_mut();
        qp.append_pair("s", title).append_pair("a", artist);
        if let Some(d) = duration_ms.map(|ms| ms / 1000).filter(|&s| s > 0) {
            qp.append_pair("d", &d.to_string());
        }
    }
    let body = lyrics_http_get(http, url.as_str()).await?;
    let v: Value = serde_json::from_str(&body).ok()?;
    if let Some(lyrics_url) = v
        .get("lyricsUrl")
        .or_else(|| v.get("url"))
        .and_then(|s| s.as_str())
    {
        if let Some(doc) = lyrics_http_get(http, lyrics_url).await {
            if let Some(res) = parse_any_lyrics_payload(&doc, "BiniLyrics", title, artist, true) {
                return Some(res);
            }
        }
    }
    parse_any_lyrics_payload(&body, "BiniLyrics", title, artist, true)
}

async fn fetch_better_lyrics(
    http: &Client,
    endpoint: &str,
    label: &str,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Option<LyricsResult> {
    let mut url = Url::parse(endpoint).ok()?;
    {
        let mut qp = url.query_pairs_mut();
        qp.append_pair("s", title).append_pair("a", artist);
        if let Some(d) = duration_ms.map(|ms| ms / 1000).filter(|&s| s > 0) {
            qp.append_pair("d", &d.to_string());
        }
    }
    let body = lyrics_http_get(http, url.as_str()).await?;
    parse_any_lyrics_payload(&body, label, title, artist, true)
}

async fn fetch_lyrics_plus(
    http: &Client,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Option<LyricsResult> {
    const MIRRORS: &[&str] = &[
        "https://lyricsplus.prjktla.my.id",
        "https://lyricsplus.atomix.one",
        "https://lyricsplus.binimum.org",
        "https://lyrics-plus-backend.vercel.app",
    ];
    for host in MIRRORS {
        let Ok(mut url) = Url::parse(&format!("{host}/v2/lyrics/get")) else {
            continue;
        };
        {
            let mut qp = url.query_pairs_mut();
            qp.append_pair("title", title).append_pair("artist", artist);
            if let Some(d) = duration_ms.map(|ms| ms / 1000).filter(|&s| s > 0) {
                qp.append_pair("duration", &d.to_string());
            }
        }
        if let Some(body) = lyrics_http_get(http, url.as_str()).await {
            if let Some(res) = parse_any_lyrics_payload(&body, "LyricsPlus", title, artist, true) {
                return Some(res);
            }
        }
    }
    None
}

async fn fetch_unison(
    http: &Client,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Option<LyricsResult> {
    let mut url = Url::parse("https://unison.boidu.dev/lyrics").ok()?;
    {
        let mut qp = url.query_pairs_mut();
        qp.append_pair("song", title).append_pair("artist", artist);
        if let Some(d) = duration_ms.map(|ms| ms / 1000).filter(|&s| s > 0) {
            qp.append_pair("duration", &d.to_string());
        }
    }
    let body = lyrics_http_get(http, url.as_str()).await?;
    let v: Value = serde_json::from_str(&body).ok()?;
    if v.get("success").and_then(|b| b.as_bool()) != Some(true) {
        return None;
    }
    parse_any_lyrics_payload(&body, "Unison", title, artist, true)
}

async fn fetch_kugou(
    http: &Client,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Option<LyricsResult> {
    let kw = format!("{title} - {artist}").trim().to_string();
    let secs = duration_ms.map(|d| (d / 1000) as i64).unwrap_or(-1);

    let mut search_url = Url::parse("https://lyrics.kugou.com/search").ok()?;
    {
        let mut qp = search_url.query_pairs_mut();
        qp.append_pair("ver", "1")
            .append_pair("man", "yes")
            .append_pair("client", "pc")
            .append_pair("keyword", &kw);
        if secs > 0 {
            qp.append_pair("duration", &(secs * 1000).to_string());
        }
    }
    let s_body = lyrics_http_get(http, search_url.as_str()).await?;
    let s_val: Value = serde_json::from_str(&s_body).ok()?;
    let cand = s_val.get("candidates")?.as_array()?.first()?;
    let id = cand.get("id")?.as_str()?;
    let access_key = cand.get("accesskey")?.as_str()?;

    let mut dl_url = Url::parse("https://lyrics.kugou.com/download").ok()?;
    dl_url
        .query_pairs_mut()
        .append_pair("fmt", "lrc")
        .append_pair("charset", "utf8")
        .append_pair("client", "pc")
        .append_pair("ver", "1")
        .append_pair("id", id)
        .append_pair("accesskey", access_key);

    let dl_body = lyrics_http_get(http, dl_url.as_str()).await?;
    let dl_val: Value = serde_json::from_str(&dl_body).ok()?;
    let b64_content = dl_val.get("content")?.as_str()?;
    let raw_bytes = B64_STD.decode(b64_content.as_bytes()).ok()?;
    let lrc_text = String::from_utf8(raw_bytes).ok()?;
    parse_any_lyrics_payload(&lrc_text, "KuGou", title, artist, false)
}

async fn fetch_custom_lyrics_provider(
    http: &Client,
    name: &str,
    raw_template: &str,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Option<LyricsResult> {
    let trimmed = raw_template.trim();
    if trimmed.is_empty() {
        return None;
    }
    let dur_sec = duration_ms.map(|d| d / 1000).unwrap_or(0);
    let url = if trimmed.contains("{title}") || trimmed.contains("{artist}") {
        let filled = trimmed
            .replace("{title}", &url_encode_component(title))
            .replace("{artist}", &url_encode_component(artist))
            .replace("{duration}", &dur_sec.to_string());
        Url::parse(&filled).ok()?
    } else {
        let mut u = Url::parse(trimmed).ok()?;
        {
            let mut qp = u.query_pairs_mut();
            qp.append_pair("title", title).append_pair("artist", artist);
            if dur_sec > 0 {
                qp.append_pair("duration", &dur_sec.to_string());
            }
        }
        u
    };

    let body = lyrics_http_get(http, url.as_str()).await?;
    parse_any_lyrics_payload(&body, name, title, artist, false)
}

fn url_encode_component(raw: &str) -> String {
    url::form_urlencoded::byte_serialize(raw.as_bytes()).collect()
}

pub async fn fetch_lyrics_with_providers(
    http: &Client,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
    providers: Option<Vec<LyricsProviderConfig>>,
) -> Result<LyricsResult, LyricsError> {
    let cleaned_title = clean_track_title(title);
    let cleaned_artist = clean_artist_name(artist);
    let query_title = if cleaned_title.is_empty() {
        title.trim().to_string()
    } else {
        cleaned_title
    };
    let query_artist = if cleaned_artist.is_empty() {
        artist.trim().to_string()
    } else {
        cleaned_artist
    };

    let active_list: Vec<LyricsProviderConfig> = match providers {
        Some(list) if !list.is_empty() => list.into_iter().filter(|p| p.enabled).collect(),
        _ => default_lyrics_provider_ids()
            .iter()
            .map(|id| LyricsProviderConfig {
                id: (*id).to_string(),
                name: (*id).to_string(),
                kind: "builtin".to_string(),
                enabled: true,
                url: None,
            })
            .collect(),
    };

    let mut plain_fallback: Option<LyricsResult> = None;

    for prov in active_list {
        let res = if prov.kind == "custom" {
            if let Some(ref custom_url) = prov.url {
                fetch_custom_lyrics_provider(
                    http,
                    &prov.name,
                    custom_url,
                    &query_title,
                    &query_artist,
                    duration_ms,
                )
                .await
            } else {
                None
            }
        } else {
            match prov.id.as_str() {
                "lrc_red" => fetch_lrc_red(http, &query_title, &query_artist, duration_ms).await,
                "bini_lyrics" => {
                    fetch_bini_lyrics(http, &query_title, &query_artist, duration_ms).await
                }
                "better_lyrics" => {
                    fetch_better_lyrics(
                        http,
                        "https://lyrics-api.boidu.dev/getLyrics",
                        "BetterLyrics",
                        &query_title,
                        &query_artist,
                        duration_ms,
                    )
                    .await
                }
                "better_lyrics_portato" => {
                    fetch_better_lyrics(
                        http,
                        "https://lyrics-api.boidu.dev/qq/getLyrics",
                        "BetterLyrics Portato",
                        &query_title,
                        &query_artist,
                        duration_ms,
                    )
                    .await
                }
                "lyrics_plus" => {
                    fetch_lyrics_plus(http, &query_title, &query_artist, duration_ms).await
                }
                "unison" => fetch_unison(http, &query_title, &query_artist, duration_ms).await,
                "kugou" => fetch_kugou(http, &query_title, &query_artist, duration_ms).await,
                "lrclib" => fetch_lrclib_lyrics(http, title, artist, duration_ms)
                    .await
                    .ok()
                    .filter(|r| r.found),
                _ => None,
            }
        };

        if let Some(found) = res {
            if !found.lines.is_empty() || found.instrumental {
                debug!("Lyrics resolved via provider={}", found.source);
                return Ok(found);
            }
            if plain_fallback.is_none() && found.plain_lyrics.is_some() {
                plain_fallback = Some(found);
            }
        }
    }

    if let Some(plain) = plain_fallback {
        return Ok(plain);
    }

    Ok(LyricsResult {
        found: false,
        source: "none".to_string(),
        track_name: query_title,
        artist_name: query_artist,
        instrumental: false,
        synced_lyrics: None,
        plain_lyrics: None,
        lines: Vec::new(),
        word_synced: false,
    })
}

pub async fn test_custom_lyrics_provider(
    http: &Client,
    name: &str,
    url: &str,
) -> LyricsProviderTestResult {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return LyricsProviderTestResult {
            ok: false,
            line_count: 0,
            synced: false,
            message: "Endpoint URL is empty".to_string(),
        };
    }
    if let Err(e) = Url::parse(trimmed) {
        if !trimmed.contains("{title}") {
            return LyricsProviderTestResult {
                ok: false,
                line_count: 0,
                synced: false,
                message: format!("Invalid URL: {e}"),
            };
        }
    }

    match fetch_custom_lyrics_provider(
        http,
        name,
        trimmed,
        "Shape of You",
        "Ed Sheeran",
        Some(233_000),
    )
    .await
    {
        Some(res) if res.found => {
            let line_count = if !res.lines.is_empty() {
                res.lines.len()
            } else {
                res.plain_lyrics.as_deref().map(|p| p.lines().count()).unwrap_or(0)
            };
            let synced = !res.lines.is_empty();
            LyricsProviderTestResult {
                ok: true,
                line_count,
                synced,
                message: format!(
                    "Connected to {name} · parsed {line_count} {} lines",
                    if synced { "synced" } else { "plain" }
                ),
            }
        }
        _ => LyricsProviderTestResult {
            ok: false,
            line_count: 0,
            synced: false,
            message: "Provider responded with no parseable TTML/LRC/JSON lyrics for test query"
                .to_string(),
        },
    }
}

fn pick_best_match(records: Vec<LrcLibApiRecord>, duration_secs: Option<f64>) -> Option<LrcLibApiRecord> {
    records.into_iter().max_by_key(|rec| {
        let mut score: i64 = 0;
        let has_synced = rec
            .synced_lyrics
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty());
        let has_plain = rec
            .plain_lyrics
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty());
        if has_synced {
            score += 1000;
        } else if has_plain {
            score += 200;
        }
        if rec.instrumental.unwrap_or(false) && !has_synced && !has_plain {
            score += 50;
        }
        if let (Some(target), Some(actual)) = (duration_secs, rec.duration) {
            let diff = (target - actual).abs();
            if diff <= 3.0 {
                score += 500;
            } else if diff <= 10.0 {
                score += 250;
            } else if diff <= 20.0 {
                score += 50;
            } else {
                score -= (diff as i64).min(500);
            }
        }
        score
    })
}

fn record_to_result(rec: LrcLibApiRecord, fallback_title: &str, fallback_artist: &str) -> LyricsResult {
    let synced = rec.synced_lyrics.filter(|s| !s.trim().is_empty());
    let plain = rec.plain_lyrics.filter(|s| !s.trim().is_empty());
    let lines = synced.as_deref().map(parse_lrc).unwrap_or_default();
    let instrumental = rec.instrumental.unwrap_or(false);
    let found = !lines.is_empty() || plain.is_some() || instrumental;
    LyricsResult {
        found,
        source: "LRCLIB".to_string(),
        track_name: rec.track_name.unwrap_or_else(|| fallback_title.to_string()),
        artist_name: rec.artist_name.unwrap_or_else(|| fallback_artist.to_string()),
        instrumental,
        synced_lyrics: synced,
        plain_lyrics: plain,
        lines,
        word_synced: false,
    }
}

pub async fn fetch_lrclib_lyrics(
    http: &reqwest::Client,
    title: &str,
    artist: &str,
    duration_ms: Option<u64>,
) -> Result<LyricsResult, LyricsError> {
    let cleaned_title = clean_track_title(title);
    let cleaned_artist = clean_artist_name(artist);
    let query_title = if cleaned_title.is_empty() {
        title.trim().to_string()
    } else {
        cleaned_title
    };
    let query_artist = if cleaned_artist.is_empty() {
        artist.trim().to_string()
    } else {
        cleaned_artist
    };
    let duration_secs = duration_ms.filter(|&d| d > 0).map(|d| (d as f64) / 1000.0);

    let mut get_params = vec![
        ("track_name", query_title.clone()),
        ("artist_name", query_artist.clone()),
    ];
    if let Some(secs) = duration_secs {
        get_params.push(("duration", format!("{}", secs.round() as u64)));
    }
    let resp = http
        .get(format!("{LRCLIB_BASE}/get"))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .timeout(Duration::from_secs(7))
        .query(&get_params)
        .send()
        .await?;

    if resp.status().is_success() {
        if let Ok(rec) = resp.json::<LrcLibApiRecord>().await {
            let result = record_to_result(rec, &query_title, &query_artist);
            if !result.lines.is_empty() || result.instrumental {
                return Ok(result);
            }
            let plain_fallback = result;
            if let Some(better) = search_lrclib(http, &query_title, &query_artist, duration_secs).await? {
                if !better.lines.is_empty() {
                    return Ok(better);
                }
            }
            return Ok(plain_fallback);
        }
    }

    if let Some(hit) = search_lrclib(http, &query_title, &query_artist, duration_secs).await? {
        return Ok(hit);
    }

    let broad_q = format!("{query_title} {query_artist}").trim().to_string();
    if !broad_q.is_empty() {
        let broad_resp = http
            .get(format!("{LRCLIB_BASE}/search"))
            .header(reqwest::header::USER_AGENT, USER_AGENT)
            .timeout(Duration::from_secs(7))
            .query(&[("q", broad_q.as_str())])
            .send()
            .await?;
        if broad_resp.status().is_success() {
            let records: Vec<LrcLibApiRecord> = broad_resp.json().await.unwrap_or_default();
            if let Some(best) = pick_best_match(records, duration_secs) {
                let res = record_to_result(best, &query_title, &query_artist);
                if res.found {
                    return Ok(res);
                }
            }
        }
    }

    Ok(LyricsResult {
        found: false,
        source: "LRCLIB".to_string(),
        track_name: query_title,
        artist_name: query_artist,
        instrumental: false,
        synced_lyrics: None,
        plain_lyrics: None,
        lines: Vec::new(),
        word_synced: false,
    })
}

async fn search_lrclib(
    http: &reqwest::Client,
    track_name: &str,
    artist_name: &str,
    duration_secs: Option<f64>,
) -> Result<Option<LyricsResult>, LyricsError> {
    let mut params = vec![("track_name", track_name)];
    if !artist_name.is_empty() {
        params.push(("artist_name", artist_name));
    }
    let resp = http
        .get(format!("{LRCLIB_BASE}/search"))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .timeout(Duration::from_secs(7))
        .query(&params)
        .send()
        .await?;
    if !resp.status().is_success() {
        return Ok(None);
    }
    let records: Vec<LrcLibApiRecord> = resp.json().await.unwrap_or_default();
    Ok(pick_best_match(records, duration_secs)
        .map(|best| record_to_result(best, track_name, artist_name))
        .filter(|r| r.found))
}

/// On-demand batch translation of lyric lines into `target_lang` (e.g. `"en"`, `"id"`)
/// via the public `translate.googleapis.com` gtx endpoint, preserving line order.
pub async fn translate_lyric_lines(
    http: &reqwest::Client,
    lines: Vec<String>,
    target_lang: &str,
) -> Result<Vec<String>, LyricsError> {
    if lines.is_empty() {
        return Ok(Vec::new());
    }
    let tl = match target_lang.trim().to_ascii_lowercase().as_str() {
        "id" | "indonesian" | "bahasa indonesia" => "id",
        "ja" | "japanese" => "ja",
        "ko" | "korean" => "ko",
        _ => "en",
    };

    let joined = lines.join("\n");
    let resp = http
        .get("https://translate.googleapis.com/translate_a/single")
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .query(&[
            ("client", "gtx"),
            ("sl", "auto"),
            ("tl", tl),
            ("dt", "t"),
            ("q", joined.as_str()),
        ])
        .timeout(Duration::from_secs(10))
        .send()
        .await?;
    if !resp.status().is_success() {
        return Ok(lines);
    }

    let body: Value = resp.json().await.unwrap_or(Value::Null);
    let mut combined = String::new();
    if let Some(arr) = body.get(0).and_then(|v| v.as_array()) {
        for seg in arr {
            if let Some(piece) = seg.get(0).and_then(|v| v.as_str()) {
                combined.push_str(piece);
            }
        }
    }
    if combined.trim().is_empty() {
        return Ok(lines);
    }
    let mut translated: Vec<String> = combined.split('\n').map(|s| s.trim().to_string()).collect();
    while translated.len() < lines.len() {
        translated.push(String::new());
    }
    translated.truncate(lines.len());
    Ok(translated)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_title_and_artist_noise() {
        assert_eq!(
            clean_track_title("Sambutlah (Official Music Video) [Lyrics]"),
            "Sambutlah"
        );
        assert_eq!(
            clean_track_title("Starboy (Remix) feat. Daft Punk"),
            "Starboy (Remix)"
        );
        assert_eq!(clean_artist_name("Uprealband - Topic"), "Uprealband");
        assert_eq!(clean_artist_name("Niki, Rich Brian"), "Niki");
    }

    #[test]
    fn parses_synced_lrc_timestamps_and_skips_metadata() {
        let sample = "\
[ar:The Jeblogs]
[ti:Sambutlah]
[00:05.12] First line
[00:10.50][00:40.000] Repeated chorus
[01:02.5] Half second
[01:10.00] <01:10.10> Word <01:10.50> synced
";
        let lines = parse_lrc(sample);
        assert_eq!(lines.len(), 5);
        assert_eq!(lines[0].time_ms, 5_120);
        assert_eq!(lines[0].text, "First line");
        assert_eq!(lines[1].time_ms, 10_500);
        assert_eq!(lines[1].text, "Repeated chorus");
        assert_eq!(lines[2].time_ms, 40_000);
        assert_eq!(lines[3].time_ms, 62_500);
        assert_eq!(lines[3].text, "Half second");
        assert_eq!(lines[4].text, "Word synced");
    }

    #[test]
    fn parses_apple_ttml_paragraphs() {
        let xml = r#"
<tt xmlns="http://www.w3.org/ns/ttml">
  <body><div>
    <p begin="12.345" end="15.000"><span>Hello</span> <span>world &amp; friends</span></p>
    <p begin="1:05.20" end="1:09.00">Second verse</p>
  </div></body>
</tt>
"#;
        let lines = parse_ttml(xml);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].time_ms, 12_345);
        assert_eq!(lines[0].text, "Hello world & friends");
        assert_eq!(lines[1].time_ms, 65_200);
        assert_eq!(lines[1].text, "Second verse");
    }
}
