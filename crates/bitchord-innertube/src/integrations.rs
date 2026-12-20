use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tracing::{debug, warn};
use url::Url;

pub const DISCORD_APP_ID: &str = "1543679166967193620";

// ── Spotify WebPlayer + Pathfinder GraphQL ─────────────────────────────────

const SPOTIFY_TOKEN_URL: &str =
    "https://open.spotify.com/get_access_token?reason=transport&productType=web_player";
const SPOTIFY_GQL_URL: &str = "https://api-partner.spotify.com/pathfinder/v2/query";
const SPOTIFY_LIBRARY_HASH: &str =
    "973e511ca44261fda7eebac8b653155e7caee3675abb4fb110cc1b8c78b091c3";
const SPOTIFY_PLAYLIST_HASH: &str =
    "346811f856fb0b7e4f6c59f8ebea78dd081c6e2fb01b77c954b26259d5fc6763";
const SPOTIFY_LIKED_HASH: &str =
    "087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240";
const SPOTIFY_LIKED_COVER: &str = "https://misc.scdn.co/liked-songs/liked-songs-640.png";
const SPOTIFY_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyPlaylist {
    pub id: String,
    pub name: String,
    pub owner: Option<String>,
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_ms: u64,
    pub image_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpotifyAccessResp {
    access_token: Option<String>,
    is_anonymous: Option<bool>,
}

pub async fn fetch_spotify_access_token(
    client: &Client,
    sp_dc_cookie: Option<&str>,
) -> Result<(String, bool), String> {
    let mut req = client
        .get(SPOTIFY_TOKEN_URL)
        .timeout(Duration::from_secs(10))
        .header("User-Agent", SPOTIFY_UA)
        .header("Accept", "application/json")
        .header("App-platform", "WebPlayer");
    if let Some(cookie) = sp_dc_cookie.filter(|s| !s.trim().is_empty()) {
        let header_val = if cookie.contains("sp_dc=") {
            cookie.to_string()
        } else {
            format!("sp_dc={}", cookie.trim())
        };
        req = req.header("Cookie", header_val);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Spotify token request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Spotify token HTTP {}", resp.status().as_u16()));
    }
    let parsed: SpotifyAccessResp = resp
        .json()
        .await
        .map_err(|e| format!("Spotify token JSON error: {e}"))?;
    let token = parsed
        .access_token
        .filter(|t| !t.trim().is_empty())
        .ok_or_else(|| "Spotify access token missing".to_string())?;
    let is_anon = parsed.is_anonymous.unwrap_or(sp_dc_cookie.is_none());
    Ok((token, is_anon))
}

async fn spotify_gql_query(
    client: &Client,
    bearer: &str,
    operation_name: &str,
    sha256_hash: &str,
    variables: Value,
) -> Result<Value, String> {
    let body = json!({
        "operationName": operation_name,
        "variables": variables,
        "extensions": {
            "persistedQuery": {
                "version": 1,
                "sha256Hash": sha256_hash
            }
        }
    });

    let resp = client
        .post(SPOTIFY_GQL_URL)
        .timeout(Duration::from_secs(12))
        .header("Authorization", format!("Bearer {bearer}"))
        .header("App-platform", "WebPlayer")
        .header("Accept", "application/json")
        .header("User-Agent", SPOTIFY_UA)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Spotify GraphQL request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Spotify GraphQL HTTP {}", resp.status().as_u16()));
    }
    resp.json::<Value>()
        .await
        .map_err(|e| format!("Spotify GraphQL JSON parse failed: {e}"))
}

fn pick_largest_cover(images: Option<&Value>) -> Option<String> {
    let sources = images?
        .get("items")?
        .as_array()?
        .first()?
        .get("sources")?
        .as_array()?;
    sources
        .iter()
        .filter_map(|s| {
            let url = s.get("url")?.as_str()?.to_string();
            let width = s.get("width").and_then(|w| w.as_u64()).unwrap_or(0);
            Some((url, width))
        })
        .max_by_key(|(_, w)| *w)
        .map(|(u, _)| u)
}

pub async fn fetch_spotify_playlists(
    client: &Client,
    sp_dc_cookie: &str,
) -> Result<Vec<SpotifyPlaylist>, String> {
    let (token, is_anon) = fetch_spotify_access_token(client, Some(sp_dc_cookie)).await?;
    if is_anon {
        return Err("Spotify session expired or not signed in".to_string());
    }

    let mut out = vec![SpotifyPlaylist {
        id: "liked".to_string(),
        name: "Liked Songs".to_string(),
        owner: None,
        image_url: Some(SPOTIFY_LIKED_COVER.to_string()),
    }];

    let mut offset = 0usize;
    loop {
        let root = spotify_gql_query(
            client,
            &token,
            "libraryV3",
            SPOTIFY_LIBRARY_HASH,
            json!({
                "filters": ["Playlists"],
                "order": Value::Null,
                "textFilter": "",
                "features": ["LIKED_SONGS", "YOUR_EPISODES_V2", "PRERELEASES", "EVENTS"],
                "limit": 50,
                "offset": offset,
                "flatten": false,
                "expandedFolders": [],
                "folderUri": Value::Null,
                "includeFoldersWhenFlattening": true
            }),
        )
        .await?;

        let library = root
            .pointer("/data/me/libraryV3")
            .ok_or_else(|| "Spotify library response missing libraryV3".to_string())?;
        let raw_items = library
            .get("items")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        for el in &raw_items {
            let Some(wrapper) = el.get("item") else { continue };
            let type_name = wrapper
                .get("__typename")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if !type_name.to_ascii_lowercase().contains("playlist") {
                continue;
            }
            let Some(data) = wrapper.get("data") else { continue };
            if data.get("__typename").and_then(|v| v.as_str()) != Some("Playlist") {
                continue;
            }
            let Some(uri) = wrapper.get("_uri").and_then(|v| v.as_str()) else { continue };
            let name = data
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if name.is_empty() {
                continue;
            }
            let id = uri.rsplit(':').next().unwrap_or(uri).to_string();
            let owner = data
                .pointer("/ownerV2/data/name")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            let image_url = pick_largest_cover(data.get("images"));
            out.push(SpotifyPlaylist {
                id,
                name: name.to_string(),
                owner,
                image_url,
            });
        }

        let total = library
            .get("totalCount")
            .and_then(|v| v.as_u64())
            .unwrap_or(raw_items.len() as u64) as usize;
        offset += raw_items.len();
        if raw_items.is_empty() || offset >= total {
            break;
        }
    }

    Ok(out)
}

pub fn extract_spotify_playlist_id(raw_or_url: &str) -> String {
    let trimmed = raw_or_url.trim();
    if trimmed.eq_ignore_ascii_case("liked") {
        return "liked".to_string();
    }
    if let Some(rest) = trimmed.strip_prefix("spotify:playlist:") {
        return rest.split(':').next().unwrap_or(rest).to_string();
    }
    if let Ok(url) = Url::parse(trimmed) {
        if let Some(mut segs) = url.path_segments() {
            while let Some(seg) = segs.next() {
                if seg == "playlist" {
                    if let Some(id) = segs.next() {
                        return id.to_string();
                    }
                }
            }
        }
    }
    trimmed.to_string()
}

pub async fn fetch_spotify_playlist_tracks(
    client: &Client,
    sp_dc_cookie: Option<&str>,
    playlist_id_or_url: &str,
) -> Result<Vec<SpotifyTrack>, String> {
    let playlist_id = extract_spotify_playlist_id(playlist_id_or_url);
    let (token, _) = fetch_spotify_access_token(client, sp_dc_cookie).await?;
    let mut out = Vec::new();
    let mut offset = 0usize;

    loop {
        if playlist_id == "liked" {
            let root = spotify_gql_query(
                client,
                &token,
                "fetchLibraryTracks",
                SPOTIFY_LIKED_HASH,
                json!({
                    "limit": 50,
                    "offset": offset
                }),
            )
            .await?;

            let tracks_obj = root
                .pointer("/data/me/library/tracks")
                .ok_or_else(|| "Spotify Liked Songs response was empty".to_string())?;
            let raw_items = tracks_obj
                .get("items")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();

            for el in &raw_items {
                let Some(wrapper) = el.get("track") else { continue };
                let Some(data) = wrapper.get("data") else { continue };
                let title = data
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if title.is_empty() {
                    continue;
                }
                let uri = wrapper
                    .get("_uri")
                    .or_else(|| data.get("uri"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let artist = data
                    .pointer("/artists/items")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|a| a.pointer("/profile/name").and_then(|n| n.as_str()))
                            .collect::<Vec<_>>()
                            .join(", ")
                    })
                    .unwrap_or_default();
                let album = data
                    .pointer("/albumOfTrack/name")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let duration_ms = data
                    .pointer("/trackDuration/totalMilliseconds")
                    .or_else(|| data.pointer("/duration/totalMilliseconds"))
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                let image_url = data
                    .pointer("/albumOfTrack/coverArt/sources")
                    .and_then(|v| v.as_array())
                    .and_then(|arr| arr.last())
                    .and_then(|s| s.get("url"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string);

                out.push(SpotifyTrack {
                    id: uri.rsplit(':').next().unwrap_or(uri).to_string(),
                    title: title.to_string(),
                    artist,
                    album,
                    duration_ms,
                    image_url,
                });
            }

            let total = tracks_obj
                .get("totalCount")
                .and_then(|v| v.as_u64())
                .unwrap_or(raw_items.len() as u64) as usize;
            offset += raw_items.len();
            if raw_items.is_empty() || offset >= total {
                break;
            }
        } else {
            let root = spotify_gql_query(
                client,
                &token,
                "fetchPlaylist",
                SPOTIFY_PLAYLIST_HASH,
                json!({
                    "uri": format!("spotify:playlist:{playlist_id}"),
                    "offset": offset,
                    "limit": 50,
                    "enableWatchFeedEntrypoint": false
                }),
            )
            .await?;

            let content = root
                .pointer("/data/playlistV2/content")
                .ok_or_else(|| "Spotify playlist response was empty".to_string())?;
            let raw_items = content
                .get("items")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();

            for el in &raw_items {
                let Some(data) = el.pointer("/itemV2/data") else { continue };
                let title = data
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if title.is_empty() {
                    continue;
                }
                let uri = data
                    .get("uri")
                    .or_else(|| data.get("_uri"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let artist = data
                    .pointer("/artists/items")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|a| a.pointer("/profile/name").and_then(|n| n.as_str()))
                            .collect::<Vec<_>>()
                            .join(", ")
                    })
                    .unwrap_or_default();
                let album = data
                    .pointer("/albumOfTrack/name")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let duration_ms = data
                    .pointer("/duration/totalMilliseconds")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                let image_url = data
                    .pointer("/albumOfTrack/coverArt/sources")
                    .and_then(|v| v.as_array())
                    .and_then(|arr| arr.last())
                    .and_then(|s| s.get("url"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string);

                out.push(SpotifyTrack {
                    id: uri.rsplit(':').next().unwrap_or(uri).to_string(),
                    title: title.to_string(),
                    artist,
                    album,
                    duration_ms,
                    image_url,
                });
            }

            let total = content
                .get("totalCount")
                .and_then(|v| v.as_u64())
                .unwrap_or(raw_items.len() as u64) as usize;
            offset += raw_items.len();
            if raw_items.is_empty() || offset >= total {
                break;
            }
        }
    }

    Ok(out)
}

// ── Discord Desktop Local IPC Named Pipe RPC (Windows) ─────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub connected: bool,
    pub mode: String,
    pub message: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordPresenceUpdate {
    pub title: String,
    pub artist: String,
    pub artwork_url: Option<String>,
    pub video_id: Option<String>,
    pub position_ms: u64,
    pub duration_ms: Option<u64>,
    pub quality_label: Option<String>,
    pub is_playing: bool,
    pub show_buttons: bool,
}

#[cfg(target_os = "windows")]
mod discord_ipc {
    use super::*;
    use std::fs::{File, OpenOptions};
    use std::io::{Read, Write};

    fn write_frame(pipe: &mut File, opcode: u32, payload: &Value) -> Result<(), String> {
        let bytes = serde_json::to_vec(payload).map_err(|e| e.to_string())?;
        let mut frame = Vec::with_capacity(8 + bytes.len());
        frame.extend_from_slice(&opcode.to_le_bytes());
        frame.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
        frame.extend_from_slice(&bytes);
        pipe.write_all(&frame).map_err(|e| format!("IPC write error: {e}"))?;
        let _ = pipe.flush();
        Ok(())
    }

    fn read_frame(pipe: &mut File) -> Result<(u32, Value), String> {
        let mut hdr = [0u8; 8];
        pipe.read_exact(&mut hdr)
            .map_err(|e| format!("IPC read header error: {e}"))?;
        let op = u32::from_le_bytes(hdr[0..4].try_into().unwrap());
        let len = u32::from_le_bytes(hdr[4..8].try_into().unwrap()) as usize;
        if len > 256 * 1024 {
            return Err("Discord IPC payload too large".to_string());
        }
        let mut buf = vec![0u8; len];
        pipe.read_exact(&mut buf)
            .map_err(|e| format!("IPC read body error: {e}"))?;
        let val = serde_json::from_slice(&buf).unwrap_or(Value::Null);
        Ok((op, val))
    }

    pub fn open_and_handshake() -> Result<File, String> {
        for idx in 0..10 {
            let pipe_path = format!(r"\\.\pipe\discord-ipc-{idx}");
            if let Ok(mut file) = OpenOptions::new().read(true).write(true).open(&pipe_path) {
                let handshake = json!({
                    "v": 1,
                    "client_id": DISCORD_APP_ID
                });
                write_frame(&mut file, 0, &handshake)?;
                let _ = read_frame(&mut file)?;
                return Ok(file);
            }
        }
        Err("Discord Desktop is not running locally".to_string())
    }

    pub fn send_activity(pipe: &mut File, req: Option<&DiscordPresenceUpdate>) -> Result<(), String> {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(1)
            .to_string();
        let pid = std::process::id();

        let activity = match req {
            Some(r) if r.is_playing && !r.title.trim().is_empty() => {
                let now_sec = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                let start_sec = now_sec.saturating_sub(r.position_ms / 1000);
                let end_sec = r
                    .duration_ms
                    .filter(|&d| d > r.position_ms)
                    .map(|d| now_sec + (d - r.position_ms) / 1000);

                let mut timestamps = json!({ "start": start_sec });
                if let Some(end) = end_sec {
                    timestamps["end"] = json!(end);
                }

                let mut act = json!({
                    "type": 2,
                    "details": r.title,
                    "state": if r.artist.trim().is_empty() { "Unknown Artist" } else { r.artist.trim() },
                    "timestamps": timestamps,
                    "assets": {
                        "large_image": r.artwork_url.as_deref().filter(|u| u.starts_with("http")).unwrap_or("fungchord"),
                        "large_text": r.quality_label.as_deref().unwrap_or("FungChord")
                    }
                });

                if r.show_buttons {
                    let yt_url = r
                        .video_id
                        .as_deref()
                        .filter(|id| !id.trim().is_empty())
                        .map(|id| format!("https://music.youtube.com/watch?v={id}"))
                        .unwrap_or_else(|| "https://music.youtube.com".to_string());
                    act["buttons"] = json!([
                        { "label": "Listen on YouTube Music", "url": yt_url },
                        { "label": "FungChord Desktop", "url": "https://github.com/dapaaa07/FungChord" }
                    ]);
                }
                act
            }
            _ => Value::Null,
        };

        let payload = json!({
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": pid,
                "activity": activity
            },
            "nonce": nonce
        });
        write_frame(pipe, 1, &payload)?;
        let _ = read_frame(pipe);
        Ok(())
    }
}

pub fn probe_discord_ipc() -> DiscordRpcStatus {
    #[cfg(target_os = "windows")]
    {
        match discord_ipc::open_and_handshake() {
            Ok(_) => DiscordRpcStatus {
                connected: true,
                mode: "ipc".to_string(),
                message: "Connected to Discord Desktop (Local IPC)".to_string(),
            },
            Err(e) => DiscordRpcStatus {
                connected: false,
                mode: "ipc".to_string(),
                message: e,
            },
        }
    }
    #[cfg(not(target_os = "windows"))]
    DiscordRpcStatus {
        connected: false,
        mode: "ipc".to_string(),
        message: "Discord IPC only available on Windows".to_string(),
    }
}

pub fn update_discord_presence_sync(req: Option<DiscordPresenceUpdate>) -> DiscordRpcStatus {
    #[cfg(target_os = "windows")]
    {
        match discord_ipc::open_and_handshake() {
            Ok(mut pipe) => match discord_ipc::send_activity(&mut pipe, req.as_ref()) {
                Ok(_) => DiscordRpcStatus {
                    connected: true,
                    mode: "ipc".to_string(),
                    message: if req.as_ref().is_some_and(|r| r.is_playing) {
                        "Rich Presence active on Discord".to_string()
                    } else {
                        "Presence cleared".to_string()
                    },
                },
                Err(e) => DiscordRpcStatus {
                    connected: false,
                    mode: "ipc".to_string(),
                    message: e,
                },
            },
            Err(e) => DiscordRpcStatus {
                connected: false,
                mode: "ipc".to_string(),
                message: e,
            },
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = req;
        DiscordRpcStatus {
            connected: false,
            mode: "ipc".to_string(),
            message: "Discord IPC only available on Windows".to_string(),
        }
    }
}

// ── Scrobbling: ListenBrainz, Resonance (Custom Server), Last.fm ──────────

const LISTENBRAINZ_SUBMIT_URL: &str = "https://api.listenbrainz.org/1/submit-listens";
const LISTENBRAINZ_VALIDATE_URL: &str = "https://api.listenbrainz.org/1/validate-token";
const LASTFM_API_URL: &str = "https://ws.audioscrobbler.com/2.0/";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrobbleValidateResult {
    pub ok: bool,
    pub username: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LastFmSessionResult {
    pub ok: bool,
    pub username: String,
    pub session_key: String,
    pub message: String,
}

pub async fn validate_listenbrainz_token(client: &Client, token: &str) -> ScrobbleValidateResult {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return ScrobbleValidateResult {
            ok: false,
            username: None,
            message: "Token is empty".to_string(),
        };
    }
    let resp = match client
        .get(LISTENBRAINZ_VALIDATE_URL)
        .timeout(Duration::from_secs(8))
        .header("Authorization", format!("Token {trimmed}"))
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return ScrobbleValidateResult {
                ok: false,
                username: None,
                message: format!("Network error: {e}"),
            };
        }
    };
    let status = resp.status();
    let v: Value = resp.json().await.unwrap_or(Value::Null);
    let valid = v.get("valid").and_then(|b| b.as_bool()).unwrap_or(false);
    let username = v
        .get("user_name")
        .and_then(|u| u.as_str())
        .map(str::to_string);
    if status.is_success() && valid {
        ScrobbleValidateResult {
            ok: true,
            username: username.clone(),
            message: format!(
                "Valid ListenBrainz token{}",
                username.map(|u| format!(" ({u})")).unwrap_or_default()
            ),
        }
    } else {
        ScrobbleValidateResult {
            ok: false,
            username: None,
            message: v
                .get("message")
                .and_then(|m| m.as_str())
                .unwrap_or("Invalid ListenBrainz token")
                .to_string(),
        }
    }
}

pub async fn submit_listenbrainz(
    client: &Client,
    token: &str,
    artist: &str,
    title: &str,
    album: Option<&str>,
    duration_ms: Option<u64>,
    playing_now: bool,
    listened_at_sec: u64,
) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Missing ListenBrainz token".to_string());
    }
    let mut info = json!({
        "submission_client": "FungChord"
    });
    if let Some(dur) = duration_ms.filter(|&d| d > 0) {
        info["duration_ms"] = json!(dur);
    }
    let mut meta = json!({
        "artist_name": artist,
        "track_name": title,
        "additional_info": info
    });
    if let Some(alb) = album.filter(|a| !a.trim().is_empty()) {
        meta["release_name"] = json!(alb.trim());
    }
    let body = if playing_now {
        json!({
            "listen_type": "playing_now",
            "payload": [{ "track_metadata": meta }]
        })
    } else {
        json!({
            "listen_type": "single",
            "payload": [{ "listened_at": listened_at_sec, "track_metadata": meta }]
        })
    };

    let resp = client
        .post(LISTENBRAINZ_SUBMIT_URL)
        .timeout(Duration::from_secs(10))
        .header("Authorization", format!("Token {trimmed}"))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("ListenBrainz failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("ListenBrainz HTTP {}", resp.status().as_u16()));
    }
    debug!("ListenBrainz submitted playing_now={playing_now} {title}");
    Ok(())
}

pub fn normalize_resonance_server(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() || trimmed.contains(' ') {
        return None;
    }
    let with_scheme = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    let parsed = Url::parse(&with_scheme).ok()?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return None;
    }
    let host = parsed.host_str()?;
    Some(match parsed.port() {
        Some(p) => format!("{}://{host}:{p}", parsed.scheme()),
        None => format!("{}://{host}", parsed.scheme()),
    })
}

pub async fn validate_resonance_server(
    client: &Client,
    server: &str,
    username: &str,
    api_key: &str,
) -> ScrobbleValidateResult {
    let Some(base) = normalize_resonance_server(server) else {
        return ScrobbleValidateResult {
            ok: false,
            username: None,
            message: "Invalid server address".to_string(),
        };
    };
    let user = username.trim();
    if user.is_empty() || api_key.trim().is_empty() {
        return ScrobbleValidateResult {
            ok: false,
            username: None,
            message: "Username and API key are required".to_string(),
        };
    }
    let mut url = match Url::parse(&base) {
        Ok(u) => u,
        Err(e) => {
            return ScrobbleValidateResult {
                ok: false,
                username: None,
                message: e.to_string(),
            };
        }
    };
    {
        let Ok(mut segs) = url.path_segments_mut() else {
            return ScrobbleValidateResult {
                ok: false,
                username: None,
                message: "Invalid URL".to_string(),
            };
        };
        segs.extend(["api", "v1", "users", user, "profile"]);
    }
    match client
        .get(url)
        .timeout(Duration::from_secs(8))
        .header("Authorization", format!("Bearer {}", api_key.trim()))
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => ScrobbleValidateResult {
            ok: true,
            username: Some(user.to_string()),
            message: format!("Connected to {base} as {user}"),
        },
        Ok(r) => ScrobbleValidateResult {
            ok: false,
            username: None,
            message: format!("Server answered HTTP {}", r.status().as_u16()),
        },
        Err(e) => ScrobbleValidateResult {
            ok: false,
            username: None,
            message: format!("Connection failed: {e}"),
        },
    }
}

pub async fn submit_resonance(
    client: &Client,
    server: &str,
    username: &str,
    api_key: &str,
    artist: &str,
    title: &str,
    album: Option<&str>,
    duration_ms: Option<u64>,
    playing_now: bool,
) -> Result<(), String> {
    let base = normalize_resonance_server(server).ok_or("Invalid custom server URL")?;
    let user = username.trim();
    if user.is_empty() || api_key.trim().is_empty() {
        return Err("Custom server username or API key missing".to_string());
    }
    let endpoint = if playing_now { "nowplaying" } else { "listens" };
    let mut url = Url::parse(&base).map_err(|e| e.to_string())?;
    {
        let mut segs = url.path_segments_mut().map_err(|_| "Invalid server URL")?;
        segs.extend(["api", "v1", "users", user, endpoint]);
    }
    let mut body = json!({
        "artist": artist,
        "track": title
    });
    if let Some(alb) = album.filter(|a| !a.trim().is_empty()) {
        body["album"] = json!(alb.trim());
    }
    if playing_now {
        let exp = duration_ms.map(|d| (d / 1000).clamp(1, 86400)).unwrap_or(60);
        body["expires_in"] = json!(exp);
    } else if let Some(dur) = duration_ms.filter(|&d| d > 0) {
        body["duration_ms"] = json!(dur);
    }
    let resp = client
        .post(url)
        .timeout(Duration::from_secs(10))
        .header("Authorization", format!("Bearer {}", api_key.trim()))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Resonance submit failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Custom server HTTP {}", resp.status().as_u16()));
    }
    Ok(())
}

// ── Last.fm API + RFC-1321 MD5 signing ─────────────────────────────────────

pub fn build_lastfm_api_sig(params: &BTreeMap<String, String>, secret: &str) -> String {
    let mut raw = String::new();
    for (k, v) in params {
        if k != "format" {
            raw.push_str(k);
            raw.push_str(v);
        }
    }
    raw.push_str(secret);
    md5_hex(raw.as_bytes())
}

pub async fn lastfm_get_mobile_session(
    client: &Client,
    api_key: &str,
    secret: &str,
    username: &str,
    password: &str,
) -> LastFmSessionResult {
    let mut params = BTreeMap::new();
    params.insert("method".to_string(), "auth.getMobileSession".to_string());
    params.insert("username".to_string(), username.trim().to_string());
    params.insert("password".to_string(), password.to_string());
    params.insert("api_key".to_string(), api_key.trim().to_string());
    let sig = build_lastfm_api_sig(&params, secret.trim());
    params.insert("api_sig".to_string(), sig);
    params.insert("format".to_string(), "json".to_string());

    let resp = match client
        .post(LASTFM_API_URL)
        .timeout(Duration::from_secs(10))
        .form(&params)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return LastFmSessionResult {
                ok: false,
                username: String::new(),
                session_key: String::new(),
                message: format!("Network error: {e}"),
            };
        }
    };
    let val: Value = resp.json().await.unwrap_or(Value::Null);
    if let Some(key) = val.pointer("/session/key").and_then(|k| k.as_str()) {
        let name = val
            .pointer("/session/name")
            .and_then(|n| n.as_str())
            .unwrap_or(username.trim())
            .to_string();
        return LastFmSessionResult {
            ok: true,
            username: name.clone(),
            session_key: key.to_string(),
            message: format!("Connected to Last.fm as {name}"),
        };
    }
    LastFmSessionResult {
        ok: false,
        username: String::new(),
        session_key: String::new(),
        message: val
            .get("message")
            .and_then(|m| m.as_str())
            .unwrap_or("Last.fm authentication failed")
            .to_string(),
    }
}

pub async fn submit_lastfm(
    client: &Client,
    api_key: &str,
    secret: &str,
    session_key: &str,
    artist: &str,
    title: &str,
    album: Option<&str>,
    duration_sec: Option<u64>,
    playing_now: bool,
    timestamp_sec: u64,
) -> Result<(), String> {
    if api_key.trim().is_empty() || secret.trim().is_empty() || session_key.trim().is_empty() {
        return Err("Last.fm credentials incomplete".to_string());
    }
    let mut params = BTreeMap::new();
    params.insert("api_key".to_string(), api_key.trim().to_string());
    params.insert("sk".to_string(), session_key.trim().to_string());
    if playing_now {
        params.insert("method".to_string(), "track.updateNowPlaying".to_string());
        params.insert("artist".to_string(), artist.to_string());
        params.insert("track".to_string(), title.to_string());
        if let Some(alb) = album.filter(|a| !a.trim().is_empty()) {
            params.insert("album".to_string(), alb.trim().to_string());
        }
        if let Some(dur) = duration_sec.filter(|&d| d > 0) {
            params.insert("duration".to_string(), dur.to_string());
        }
    } else {
        params.insert("method".to_string(), "track.scrobble".to_string());
        params.insert("artist[0]".to_string(), artist.to_string());
        params.insert("track[0]".to_string(), title.to_string());
        params.insert("timestamp[0]".to_string(), timestamp_sec.to_string());
        if let Some(alb) = album.filter(|a| !a.trim().is_empty()) {
            params.insert("album[0]".to_string(), alb.trim().to_string());
        }
        if let Some(dur) = duration_sec.filter(|&d| d > 0) {
            params.insert("duration[0]".to_string(), dur.to_string());
        }
    }

    let sig = build_lastfm_api_sig(&params, secret.trim());
    params.insert("api_sig".to_string(), sig);
    params.insert("format".to_string(), "json".to_string());

    let resp = client
        .post(LASTFM_API_URL)
        .timeout(Duration::from_secs(10))
        .form(&params)
        .send()
        .await
        .map_err(|e| format!("Last.fm submit failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Last.fm HTTP {}", resp.status().as_u16()));
    }
    let val: Value = resp.json().await.unwrap_or(Value::Null);
    if let Some(msg) = val.get("message").and_then(|m| m.as_str()) {
        warn!("Last.fm API notice: {msg}");
    }
    Ok(())
}

/// Pure Rust RFC-1321 MD5 digest (hex lowercase).
pub fn md5_hex(input: &[u8]) -> String {
    const S: [u32; 64] = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const K: [u32; 64] = [
        0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
        0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
        0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
        0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
        0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
        0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
        0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
        0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
    ];

    let mut msg = input.to_vec();
    let bit_len = (msg.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_le_bytes());

    let (mut a0, mut b0, mut c0, mut d0) = (0x67452301u32, 0xefcdab89u32, 0x98badcfeu32, 0x10325476u32);
    for chunk in msg.chunks_exact(64) {
        let mut m = [0u32; 16];
        for (i, w) in m.iter_mut().enumerate() {
            *w = u32::from_le_bytes(chunk[i * 4..i * 4 + 4].try_into().unwrap());
        }
        let (mut a, mut b, mut c, mut d) = (a0, b0, c0, d0);
        for i in 0..64 {
            let (f, g) = match i {
                0..=15 => ((b & c) | ((!b) & d), i),
                16..=31 => ((d & b) | ((!d) & c), (5 * i + 1) % 16),
                32..=47 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | (!d)), (7 * i) % 16),
            };
            let temp = d;
            d = c;
            c = b;
            let sum = a.wrapping_add(f).wrapping_add(K[i]).wrapping_add(m[g]);
            b = b.wrapping_add(sum.rotate_left(S[i]));
            a = temp;
        }
        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }
    let mut digest = [0u8; 16];
    digest[0..4].copy_from_slice(&a0.to_le_bytes());
    digest[4..8].copy_from_slice(&b0.to_le_bytes());
    digest[8..12].copy_from_slice(&c0.to_le_bytes());
    digest[12..16].copy_from_slice(&d0.to_le_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn md5_matches_rfc1321_vectors() {
        assert_eq!(md5_hex(b""), "d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(md5_hex(b"abc"), "900150983cd24fb0d6963f7d28e17f72");
        assert_eq!(
            md5_hex(b"message digest"),
            "f96b697d7cb7938d525a2f31aaf161d0"
        );
    }

    #[test]
    fn normalizes_resonance_servers() {
        assert_eq!(
            normalize_resonance_server("https://scrobble.example.com/"),
            Some("https://scrobble.example.com".to_string())
        );
        assert_eq!(
            normalize_resonance_server("localhost:8080"),
            Some("https://localhost:8080".to_string())
        );
        assert_eq!(normalize_resonance_server("ftp://bad.host"), None);
    }

    #[test]
    fn extracts_spotify_playlist_ids() {
        assert_eq!(
            extract_spotify_playlist_id("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=123"),
            "37i9dQZF1DXcBWIGoYBM5M"
        );
        assert_eq!(
            extract_spotify_playlist_id("spotify:playlist:12345"),
            "12345"
        );
    }
}
