use bitchord_audio::{
    list_output_devices, probe_audio_file, AudioDeviceInfo, AudioEngine, AudioPipelineState,
    DspSettings, PlayRequest, PlayTarget,
};
use bitchord_core::{
    check_github_release_update, verify_download_bytes, AppUpdateInfo, AudioOutputMode, CrossControlPlaybackSnapshot,
    CrossControlServer, CrossControlStatus, EngineStatus, JoinPartyRequest, ListenTogetherClient,
    LocalHostStatus, PartyHostServer, PartySessionView, ProxyStreamSpec, StreamProxy,
    TrackProbeResult, DEFAULT_CROSS_CONTROL_PORT,
};
use bitchord_innertube::{
    client::extract_sapisid, fetch_lyrics_with_providers, poll_device_token,
    refresh_access_token, request_device_authorization, fetch_spotify_playlist_tracks,
    fetch_spotify_playlists, lastfm_get_mobile_session, probe_discord_ipc, resolve_from_addon,
    resolve_from_jiosaavn, submit_lastfm, submit_listenbrainz, submit_resonance,
    test_addon_server, test_custom_lyrics_provider, translate_lyric_lines,
    update_discord_presence_sync, validate_listenbrainz_token, validate_resonance_server,
    AccountProfile, AddonSourceConfig, AddonTestResult, ArtistPageResult, AudioQuality,
    BotGuardBridge, DiscordPresenceUpdate, DiscordRpcStatus, HomeShelf, InnerTubeClient,
    LastFmSessionResult, LyricsProviderConfig, LyricsProviderTestResult, LyricsResult,
    MoodGenreSection, PlayerClientProfile, PlayerResolveResult, PoTokenPair,
    DeviceAuthorization, DevicePollOutcome, ScrobbleValidateResult, SearchFilter,
    SearchSuggestionsResult, SearchTrackResult, YtOAuthToken,
    SourceResolutionMeta, SpotifyPlaylist, SpotifyTrack,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::{Mutex, RwLock};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tracing::info;

const YT_SIGNIN_URL: &str = "https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=https%3A%2F%2Fmusic.youtube.com%2F";
const SPOTIFY_SIGNIN_URL: &str = "https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F";

struct AppState {
    stream_proxy: Arc<StreamProxy>,
    audio_engine: Arc<AudioEngine>,
    innertube: Arc<InnerTubeClient>,
    botguard: Arc<BotGuardBridge>,
    visitor_data: Arc<RwLock<Option<String>>>,
    youtube_cookie: Arc<RwLock<Option<String>>>,
    youtube_oauth: Arc<RwLock<Option<YtOAuthToken>>>,
    yt_device_auth: Arc<RwLock<Option<DeviceAuthorization>>>,
    spotify_cookie: Arc<RwLock<Option<String>>>,
    account_profile: Arc<RwLock<Option<AccountProfile>>>,
    botguard_lock: Arc<Mutex<()>>,
    party_client: Arc<ListenTogetherClient>,
    party_host: Arc<Mutex<Option<PartyHostServer>>>,
    cross_server: Arc<CrossControlServer>,
    minimize_to_tray: Arc<AtomicBool>,
    media_keys_enabled: Arc<AtomicBool>,
    yt_explicit_signout: Arc<AtomicBool>,
    sp_explicit_signout: Arc<AtomicBool>,
    update_cancelled: Arc<AtomicBool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersistedAuthSession {
    youtube_cookie: Option<String>,
    #[serde(default)]
    youtube_oauth: Option<YtOAuthToken>,
    account_profile: Option<AccountProfile>,
    spotify_cookie: Option<String>,
    #[serde(default)]
    yt_explicit_signout: bool,
    #[serde(default)]
    sp_explicit_signout: bool,
}

static APP_DATA_DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

fn auth_session_file_path() -> PathBuf {
    if let Some(dir) = APP_DATA_DIR.get() {
        return dir.join("auth_session.dat");
    }
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("FungChord").join("auth_session.dat")
}

#[cfg(target_os = "windows")]
fn dpapi_protect(plain: &[u8]) -> Option<Vec<u8>> {
    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }
    #[link(name = "crypt32")]
    unsafe extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut core::ffi::c_void,
            p_prompt_struct: *mut core::ffi::c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LocalFree(h_mem: *mut core::ffi::c_void) -> *mut core::ffi::c_void;
    }
    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;
    let in_blob = DataBlob {
        cb_data: plain.len() as u32,
        pb_data: plain.as_ptr() as *mut u8,
    };
    let mut out_blob = DataBlob {
        cb_data: 0,
        pb_data: std::ptr::null_mut(),
    };
    let ok = unsafe {
        CryptProtectData(
            &in_blob,
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        ) != 0
    };
    if !ok || out_blob.pb_data.is_null() {
        return None;
    }
    let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
    let out = slice.to_vec();
    unsafe {
        LocalFree(out_blob.pb_data as *mut core::ffi::c_void);
    }
    Some(out)
}

#[cfg(target_os = "windows")]
fn dpapi_unprotect(cipher: &[u8]) -> Option<Vec<u8>> {
    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }
    #[link(name = "crypt32")]
    unsafe extern "system" {
        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut core::ffi::c_void,
            p_prompt_struct: *mut core::ffi::c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LocalFree(h_mem: *mut core::ffi::c_void) -> *mut core::ffi::c_void;
    }
    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;
    let in_blob = DataBlob {
        cb_data: cipher.len() as u32,
        pb_data: cipher.as_ptr() as *mut u8,
    };
    let mut out_blob = DataBlob {
        cb_data: 0,
        pb_data: std::ptr::null_mut(),
    };
    let ok = unsafe {
        CryptUnprotectData(
            &in_blob,
            std::ptr::null_mut(),
            std::ptr::null(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        ) != 0
    };
    if !ok || out_blob.pb_data.is_null() {
        return None;
    }
    let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
    let out = slice.to_vec();
    unsafe {
        LocalFree(out_blob.pb_data as *mut core::ffi::c_void);
    }
    Some(out)
}

#[cfg(not(target_os = "windows"))]
fn dpapi_protect(plain: &[u8]) -> Option<Vec<u8>> {
    Some(plain.to_vec())
}

#[cfg(not(target_os = "windows"))]
fn dpapi_unprotect(cipher: &[u8]) -> Option<Vec<u8>> {
    Some(cipher.to_vec())
}

fn load_persisted_auth_session() -> PersistedAuthSession {
    let path = auth_session_file_path();
    let Ok(raw) = std::fs::read(&path) else {
        return PersistedAuthSession::default();
    };
    if let Some(rest) = raw.strip_prefix(b"DPAPI1:") {
        if let Some(plain) = dpapi_unprotect(rest) {
            if let Ok(parsed) = serde_json::from_slice::<PersistedAuthSession>(&plain) {
                return parsed;
            }
        }
    }
    serde_json::from_slice::<PersistedAuthSession>(&raw).unwrap_or_default()
}

fn write_persisted_auth_session_sync(session: &PersistedAuthSession) {
    let path = auth_session_file_path();
    if session.youtube_cookie.is_none()
        && session.youtube_oauth.is_none()
        && session.spotify_cookie.is_none()
        && session.account_profile.is_none()
        && !session.yt_explicit_signout
        && !session.sp_explicit_signout
    {
        let _ = std::fs::remove_file(&path);
        return;
    }
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let Ok(json) = serde_json::to_vec(session) else {
        return;
    };
    let payload = if let Some(enc) = dpapi_protect(&json) {
        let mut buf = Vec::with_capacity(7 + enc.len());
        buf.extend_from_slice(b"DPAPI1:");
        buf.extend_from_slice(&enc);
        buf
    } else {
        json
    };
    let _ = std::fs::write(&path, payload);
}

async fn save_persisted_auth_session(state: &AppState) {
    let snap = PersistedAuthSession {
        youtube_cookie: state.youtube_cookie.read().await.clone(),
        youtube_oauth: state.youtube_oauth.read().await.clone(),
        account_profile: state.account_profile.read().await.clone(),
        spotify_cookie: state.spotify_cookie.read().await.clone(),
        yt_explicit_signout: state.yt_explicit_signout.load(Ordering::Relaxed),
        sp_explicit_signout: state.sp_explicit_signout.load(Ordering::Relaxed),
    };
    write_persisted_auth_session_sync(&snap);
}

fn now_unix_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Auth material for InnerTube calls: a `Bearer …` access token when the
/// OAuth device flow session exists (refreshing it first if expired),
/// otherwise the cookie header. See `apply_auth_headers` in the innertube
/// crate for how the two forms are turned into headers.
async fn current_yt_auth(state: &AppState) -> Option<String> {
    let token = state.youtube_oauth.read().await.clone();
    if let Some(token) = token {
        if token.is_expired(now_unix_secs()) {
            match refresh_access_token(state.innertube.http_client(), &token).await {
                Ok(fresh) => {
                    let access = fresh.access_token.clone();
                    *state.youtube_oauth.write().await = Some(fresh);
                    save_persisted_auth_session(state).await;
                    return Some(format!("Bearer {access}"));
                }
                Err(_) => {
                    // Refresh token revoked/expired: drop the dead session so
                    // the UI falls back to signed-out instead of failing
                    // every request with a stale token.
                    *state.youtube_oauth.write().await = None;
                    save_persisted_auth_session(state).await;
                }
            }
        } else {
            return Some(format!("Bearer {}", token.access_token));
        }
    }
    state.youtube_cookie.read().await.clone()
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn extract_yt_cookie_from_webview(window: &tauri::WebviewWindow) -> Option<String> {
    let mut map = HashMap::<String, String>::new();
    for raw_url in ["https://music.youtube.com/", "https://www.youtube.com/"] {
        if let Ok(u) = raw_url.parse::<tauri::Url>() {
            if let Ok(cookies) = window.cookies_for_url(u) {
                for c in cookies {
                    if !c.value().is_empty() {
                        map.entry(c.name().to_string())
                            .or_insert_with(|| c.value().to_string());
                    }
                }
            }
        }
    }
    let header = map
        .into_iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("; ");
    if extract_sapisid(&header).is_some() {
        Some(header)
    } else {
        None
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn extract_spotify_sp_dc_from_webview(window: &tauri::WebviewWindow) -> Option<String> {
    for raw_url in ["https://open.spotify.com/", "https://accounts.spotify.com/"] {
        if let Ok(u) = raw_url.parse::<tauri::Url>() {
            if let Ok(cookies) = window.cookies_for_url(u) {
                if let Some(found) = cookies
                    .into_iter()
                    .find(|c| c.name() == "sp_dc" && !c.value().is_empty())
                {
                    return Some(found.value().to_string());
                }
            }
        }
    }
    None
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SpotifySessionStatus {
    connected: bool,
    sp_dc: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScrobbleDispatchRequest {
    artist: String,
    title: String,
    album: Option<String>,
    duration_ms: Option<u64>,
    playing_now: bool,
    listenbrainz_enabled: bool,
    listenbrainz_token: Option<String>,
    resonance_enabled: bool,
    resonance_server: Option<String>,
    resonance_username: Option<String>,
    resonance_api_key: Option<String>,
    lastfm_enabled: bool,
    lastfm_api_key: Option<String>,
    lastfm_secret: Option<String>,
    lastfm_session_key: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScrobbleDispatchReport {
    errors: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct YtResolvedPlayback {
    player: PlayerResolveResult,
    po_token: Option<PoTokenPair>,
    proxied_audio_url: Option<String>,
    proxied_audio_fallback_urls: Vec<String>,
    proxied_video_url: Option<String>,
    resolved_source: Option<SourceResolutionMeta>,
    cached_file_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct YtSessionStatus {
    signed_in: bool,
    has_sapisid: bool,
    account_name: Option<String>,
    avatar_url: Option<String>,
}

#[tauri::command]
fn get_engine_status(state: State<'_, AppState>) -> EngineStatus {
    EngineStatus {
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH),
        ui_stack: "Tauri v2 + SolidJS (WebView2)".to_string(),
        video_backend: "WebView2 HW <video> + Rust StreamProxy".to_string(),
        stream_proxy_url: state.stream_proxy.base_url(),
    }
}

#[tauri::command]
fn list_audio_devices() -> Result<Vec<AudioDeviceInfo>, String> {
    list_output_devices().map_err(|e| e.to_string())
}

#[tauri::command]
async fn register_video_stream(
    state: State<'_, AppState>,
    url: String,
    content_type: Option<String>,
) -> Result<String, String> {
    let ticket_url = state
        .stream_proxy
        .register(ProxyStreamSpec {
            url,
            headers: Default::default(),
            content_type,
        })
        .await;
    Ok(ticket_url)
}

#[tauri::command]
fn probe_local_audio(path: String) -> Result<TrackProbeResult, String> {
    probe_audio_file(&PathBuf::from(path)).map_err(|e| e.to_string())
}

#[tauri::command]
fn audio_play_url(
    state: State<'_, AppState>,
    url: String,
    title: Option<String>,
    artist: Option<String>,
    loudness_db: Option<f32>,
    duration_hint_ms: Option<u64>,
) {
    state.audio_engine.play(PlayRequest {
        target: PlayTarget::Url { url },
        title,
        artist,
        loudness_db,
        duration_hint_ms,
    });
}

#[tauri::command]
fn audio_play_file(
    state: State<'_, AppState>,
    path: String,
    title: Option<String>,
    artist: Option<String>,
) {
    state.audio_engine.play(PlayRequest {
        target: PlayTarget::File { path },
        title,
        artist,
        loudness_db: None,
        duration_hint_ms: None,
    });
}

#[tauri::command]
fn audio_pause(state: State<'_, AppState>) {
    state.audio_engine.pause();
}

#[tauri::command]
fn audio_resume(state: State<'_, AppState>) {
    state.audio_engine.resume();
}

#[tauri::command]
fn audio_stop(state: State<'_, AppState>) {
    state.audio_engine.stop();
}

#[tauri::command]
fn audio_seek_ms(state: State<'_, AppState>, ms: u64) {
    state.audio_engine.seek_ms(ms);
}

#[tauri::command]
fn audio_set_output_config(
    state: State<'_, AppState>,
    device_name: Option<String>,
    mode: AudioOutputMode,
) {
    state.audio_engine.set_output_config(device_name, mode);
}

#[tauri::command]
fn audio_get_dsp(state: State<'_, AppState>) -> DspSettings {
    state.audio_engine.get_dsp()
}

#[tauri::command]
fn audio_update_dsp(state: State<'_, AppState>, settings: DspSettings) {
    state.audio_engine.update_dsp(settings);
}

#[tauri::command]
fn audio_set_fade_gain(state: State<'_, AppState>, gain: f32) {
    state.audio_engine.set_fade_gain(gain);
}

#[tauri::command]
fn audio_get_state(state: State<'_, AppState>) -> AudioPipelineState {
    state.audio_engine.get_pipeline_state()
}

async fn ensure_visitor_data(state: &AppState, refresh: bool) -> Result<String, String> {
    if !refresh {
        if let Some(existing) = state.visitor_data.read().await.clone() {
            return Ok(existing);
        }
    }
    let vd = state
        .innertube
        .fetch_visitor_data()
        .await
        .map_err(|e| e.to_string())?;
    *state.visitor_data.write().await = Some(vd.clone());
    Ok(vd)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
async fn ensure_botguard_ready(app: &AppHandle, state: &AppState) -> Result<(), String> {
    if state.botguard.is_ready_and_valid().await && app.get_webview_window("botguard").is_some() {
        return Ok(());
    }

    if let Some(old) = app.get_webview_window("botguard") {
        let _ = old.close();
    }

    let ready_rx = state.botguard.prepare_wait_ready().await;
    let url = state
        .botguard
        .page_url()
        .parse()
        .map_err(|e| format!("invalid BotGuard bridge URL: {e}"))?;

    WebviewWindowBuilder::new(app, "botguard", WebviewUrl::External(url))
        .title("BitChord BotGuard")
        .visible(false)
        .skip_taskbar(true)
        .inner_size(320.0, 240.0)
        .build()
        .map_err(|e| format!("failed to create hidden BotGuard WebView2 window: {e}"))?;

    let ready_res = tokio::time::timeout(Duration::from_secs(20), ready_rx)
        .await
        .map_err(|_| "BotGuard WebView2 initialization timed out (20s)".to_string())?
        .map_err(|_| "BotGuard readiness channel closed unexpectedly".to_string())?;

    ready_res.map_err(|err| format!("BotGuard JS initialization failed: {err}"))
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
async fn mint_token_in_webview(
    app: &AppHandle,
    state: &AppState,
    identifier: &str,
) -> Result<String, String> {
    let window = app
        .get_webview_window("botguard")
        .ok_or_else(|| "BotGuard WebView2 window missing".to_string())?;

    let (req_id, rx) = state.botguard.begin_mint().await;
    let encoded_id = serde_json::to_string(identifier).map_err(|e| e.to_string())?;
    let script = format!("window.mintForRust({req_id}, {encoded_id});");

    if let Err(err) = window.eval(&script) {
        state.botguard.cancel_mint(req_id).await;
        return Err(format!("BotGuard eval failed: {err}"));
    }

    let result = tokio::time::timeout(Duration::from_secs(10), rx)
        .await
        .map_err(|_| "BotGuard PoToken mint timed out (10s)".to_string())?
        .map_err(|_| "BotGuard token channel closed".to_string())?;

    result
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
async fn mint_po_token_pair(
    app: &AppHandle,
    state: &AppState,
    video_id: &str,
) -> Result<PoTokenPair, String> {
    let _guard = state.botguard_lock.lock().await;
    let start = std::time::Instant::now();
    let visitor_data = ensure_visitor_data(state, false).await?;

    if let Err(err) = ensure_botguard_ready(app, state).await {
        state.botguard.reset().await;
        return Err(err);
    }

    let player_request_po_token = match mint_token_in_webview(app, state, &visitor_data).await {
        Ok(tok) => tok,
        Err(_) => {
            state.botguard.reset().await;
            ensure_botguard_ready(app, state).await?;
            mint_token_in_webview(app, state, &visitor_data).await?
        }
    };

    let streaming_data_po_token = mint_token_in_webview(app, state, video_id).await?;

    Ok(PoTokenPair {
        visitor_data,
        video_id: video_id.to_string(),
        player_request_po_token,
        streaming_data_po_token,
        mint_duration_ms: start.elapsed().as_millis() as u64,
    })
}

#[cfg(any(target_os = "android", target_os = "ios"))]
async fn mint_po_token_pair(
    _app: &AppHandle,
    _state: &AppState,
    _video_id: &str,
) -> Result<PoTokenPair, String> {
    Err("PoToken BotGuard minting is desktop-only; mobile uses AndroidVR/VisionOS clients.".to_string())
}

#[tauri::command]
async fn spotify_session_status(state: State<'_, AppState>) -> Result<SpotifySessionStatus, String> {
    let cookie = state.spotify_cookie.read().await;
    Ok(SpotifySessionStatus {
        connected: cookie.is_some(),
        sp_dc: None,
    })
}

#[tauri::command]
async fn spotify_set_cookie(
    state: State<'_, AppState>,
    sp_dc: String,
) -> Result<SpotifySessionStatus, String> {
    let clean = sp_dc.trim().to_string();
    if clean.is_empty() {
        *state.spotify_cookie.write().await = None;
        state.sp_explicit_signout.store(true, Ordering::Relaxed);
        save_persisted_auth_session(&state).await;
        return Ok(SpotifySessionStatus {
            connected: false,
            sp_dc: None,
        });
    }
    *state.spotify_cookie.write().await = Some(clean);
    state.sp_explicit_signout.store(false, Ordering::Relaxed);
    save_persisted_auth_session(&state).await;
    Ok(SpotifySessionStatus {
        connected: true,
        sp_dc: None,
    })
}

#[tauri::command]
async fn spotify_open_signin(app: AppHandle) -> Result<(), String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if let Some(existing) = app.get_webview_window("spotify-signin") {
            let _ = existing.show();
            let _ = existing.set_focus();
            return Ok(());
        }
        let url = SPOTIFY_SIGNIN_URL
            .parse()
            .map_err(|e| format!("invalid Spotify sign-in URL: {e}"))?;
        WebviewWindowBuilder::new(&app, "spotify-signin", WebviewUrl::External(url))
            .title("Sign in to Spotify — FungChord")
            .inner_size(520.0, 720.0)
            .center()
            .build()
            .map_err(|e| format!("failed to open Spotify sign-in window: {e}"))?;
        Ok(())
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = app;
        Err("On Android, paste your Spotify sp_dc cookie directly below.".to_string())
    }
}

#[tauri::command]
async fn spotify_complete_signin(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SpotifySessionStatus, String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let window = app
            .get_webview_window("spotify-signin")
            .ok_or_else(|| "Spotify sign-in window is not open yet.".to_string())?;
        let sp_dc = extract_spotify_sp_dc_from_webview(&window).ok_or_else(|| {
            "Spotify login cookie (sp_dc) not found yet. Finish logging in first.".to_string()
        })?;

        *state.spotify_cookie.write().await = Some(sp_dc.clone());
        state.sp_explicit_signout.store(false, Ordering::Relaxed);
        save_persisted_auth_session(&state).await;
        let _ = window.close();
        Ok(SpotifySessionStatus {
            connected: true,
            sp_dc: Some(sp_dc),
        })
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, state);
        Err("Use Spotify sp_dc cookie input on mobile.".to_string())
    }
}

#[tauri::command]
async fn spotify_signout(state: State<'_, AppState>) -> Result<SpotifySessionStatus, String> {
    *state.spotify_cookie.write().await = None;
    state.sp_explicit_signout.store(true, Ordering::Relaxed);
    save_persisted_auth_session(&state).await;
    Ok(SpotifySessionStatus {
        connected: false,
        sp_dc: None,
    })
}

#[tauri::command]
async fn spotify_get_playlists(state: State<'_, AppState>) -> Result<Vec<SpotifyPlaylist>, String> {
    let cookie = state
        .spotify_cookie
        .read()
        .await
        .clone()
        .ok_or_else(|| "Spotify is not connected".to_string())?;
    fetch_spotify_playlists(state.innertube.http_client(), &cookie).await
}

#[tauri::command]
async fn spotify_get_playlist_tracks(
    state: State<'_, AppState>,
    playlist_id_or_url: String,
) -> Result<Vec<SpotifyTrack>, String> {
    let cookie = state.spotify_cookie.read().await.clone();
    fetch_spotify_playlist_tracks(
        state.innertube.http_client(),
        cookie.as_deref(),
        &playlist_id_or_url,
    )
    .await
}

#[tauri::command]
async fn discord_probe_ipc() -> Result<DiscordRpcStatus, String> {
    tokio::task::spawn_blocking(probe_discord_ipc)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn discord_update_presence(
    update: Option<DiscordPresenceUpdate>,
) -> Result<DiscordRpcStatus, String> {
    tokio::task::spawn_blocking(move || update_discord_presence_sync(update))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn scrobble_validate_listenbrainz(
    state: State<'_, AppState>,
    token: String,
) -> Result<ScrobbleValidateResult, String> {
    Ok(validate_listenbrainz_token(state.innertube.http_client(), &token).await)
}

#[tauri::command]
async fn scrobble_validate_resonance(
    state: State<'_, AppState>,
    server: String,
    username: String,
    api_key: String,
) -> Result<ScrobbleValidateResult, String> {
    Ok(validate_resonance_server(state.innertube.http_client(), &server, &username, &api_key).await)
}

#[tauri::command]
async fn scrobble_lastfm_auth(
    state: State<'_, AppState>,
    api_key: String,
    secret: String,
    username: String,
    password: String,
) -> Result<LastFmSessionResult, String> {
    Ok(lastfm_get_mobile_session(
        state.innertube.http_client(),
        &api_key,
        &secret,
        &username,
        &password,
    )
    .await)
}

#[tauri::command]
async fn scrobble_dispatch(
    state: State<'_, AppState>,
    req: ScrobbleDispatchRequest,
) -> Result<ScrobbleDispatchReport, String> {
    let now_sec = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let client = state.innertube.http_client();
    let mut errors = Vec::new();

    if req.listenbrainz_enabled {
        if let Some(tok) = req.listenbrainz_token.as_deref().filter(|s| !s.trim().is_empty()) {
            if let Err(e) = submit_listenbrainz(
                client,
                tok,
                &req.artist,
                &req.title,
                req.album.as_deref(),
                req.duration_ms,
                req.playing_now,
                now_sec,
            )
            .await
            {
                errors.push(e);
            }
        }
    }

    if req.resonance_enabled {
        if let (Some(srv), Some(user), Some(key)) = (
            req.resonance_server.as_deref(),
            req.resonance_username.as_deref(),
            req.resonance_api_key.as_deref(),
        ) {
            if let Err(e) = submit_resonance(
                client,
                srv,
                user,
                key,
                &req.artist,
                &req.title,
                req.album.as_deref(),
                req.duration_ms,
                req.playing_now,
            )
            .await
            {
                errors.push(e);
            }
        }
    }

    if req.lastfm_enabled {
        if let (Some(ak), Some(sec), Some(sk)) = (
            req.lastfm_api_key.as_deref(),
            req.lastfm_secret.as_deref(),
            req.lastfm_session_key.as_deref(),
        ) {
            if let Err(e) = submit_lastfm(
                client,
                ak,
                sec,
                sk,
                &req.artist,
                &req.title,
                req.album.as_deref(),
                req.duration_ms.map(|d| d / 1000),
                req.playing_now,
                now_sec,
            )
            .await
            {
                errors.push(e);
            }
        }
    }

    Ok(ScrobbleDispatchReport { errors })
}

#[tauri::command]
async fn yt_session_status(state: State<'_, AppState>) -> Result<YtSessionStatus, String> {
    let cookie = state.youtube_cookie.read().await;
    let oauth = state.youtube_oauth.read().await;
    let profile = state.account_profile.read().await;
    Ok(YtSessionStatus {
        signed_in: cookie.is_some() || oauth.is_some(),
        has_sapisid: cookie.as_deref().and_then(extract_sapisid).is_some(),
        account_name: profile.as_ref().map(|p| p.name.clone()),
        avatar_url: profile.as_ref().and_then(|p| p.avatar_url.clone()),
    })
}

#[tauri::command]
async fn yt_open_signin(app: AppHandle) -> Result<(), String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if let Some(existing) = app.get_webview_window("yt-signin") {
            let _ = existing.show();
            let _ = existing.set_focus();
            return Ok(());
        }

        let url = YT_SIGNIN_URL
            .parse()
            .map_err(|e| format!("invalid YouTube sign-in URL: {e}"))?;

        WebviewWindowBuilder::new(&app, "yt-signin", WebviewUrl::External(url))
            .title("Sign in to YouTube Music — FungChord")
            .inner_size(520.0, 720.0)
            .center()
            .build()
            .map_err(|e| format!("failed to open YouTube sign-in window: {e}"))?;

        Ok(())
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = app;
        Err("On Android, paste your YouTube Music cookie header directly or use Guest mode.".to_string())
    }
}

#[tauri::command]
async fn yt_set_cookie(
    state: State<'_, AppState>,
    cookie: String,
) -> Result<YtSessionStatus, String> {
    let clean = cookie.trim().to_string();
    if clean.is_empty() {
        *state.youtube_cookie.write().await = None;
        *state.account_profile.write().await = None;
        state.yt_explicit_signout.store(true, Ordering::Relaxed);
        save_persisted_auth_session(&state).await;
        return Ok(YtSessionStatus {
            signed_in: false,
            has_sapisid: false,
            account_name: None,
            avatar_url: None,
        });
    }
    if extract_sapisid(&clean).is_none() {
        return Err("Cookie must contain SAPISID or __Secure-3PAPISID from music.youtube.com".to_string());
    }
    *state.youtube_cookie.write().await = Some(clean.clone());
    state.yt_explicit_signout.store(false, Ordering::Relaxed);
    *state.visitor_data.write().await = None;
    let vd = ensure_visitor_data(&state, false).await.ok();
    let profile = state
        .innertube
        .fetch_account_profile(vd.as_deref(), &clean)
        .await
        .ok()
        .flatten();
    *state.account_profile.write().await = profile.clone();
    save_persisted_auth_session(&state).await;
    Ok(YtSessionStatus {
        signed_in: true,
        has_sapisid: true,
        account_name: profile.as_ref().map(|p| p.name.clone()),
        avatar_url: profile.and_then(|p| p.avatar_url),
    })
}

#[tauri::command]
async fn yt_complete_signin(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<YtSessionStatus, String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let window = app
            .get_webview_window("yt-signin")
            .ok_or_else(|| "Jendela login belum terbuka. Klik 'Sign in YouTube' dulu.".to_string())?;

        let cookie_header = extract_yt_cookie_from_webview(&window).ok_or_else(|| {
            "Belum terdeteksi login Google/YouTube Music (cookie SAPISID belum ada). Selesaikan login di jendela terlebih dahulu.".to_string()
        })?;

        *state.youtube_cookie.write().await = Some(cookie_header.clone());
        state.yt_explicit_signout.store(false, Ordering::Relaxed);
        // Refresh visitorData cleanly after sign-in.
        *state.visitor_data.write().await = None;
        let _ = window.close();

        let vd = ensure_visitor_data(&state, false).await.ok();
        let profile = state
            .innertube
            .fetch_account_profile(vd.as_deref(), &cookie_header)
            .await
            .ok()
            .flatten();
        *state.account_profile.write().await = profile.clone();
        save_persisted_auth_session(&state).await;

        Ok(YtSessionStatus {
            signed_in: true,
            has_sapisid: true,
            account_name: profile.as_ref().map(|p| p.name.clone()),
            avatar_url: profile.and_then(|p| p.avatar_url),
        })
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, state);
        Err("Use YouTube Music cookie input on mobile.".to_string())
    }
}


#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct YtDeviceCodeView {
    user_code: String,
    verification_url: String,
    expires_in_secs: u64,
    interval_secs: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct YtDevicePollView {
    /// "pending" while waiting for approval, "signed_in" once authorized.
    status: String,
    session: Option<YtSessionStatus>,
}

/// Starts the OAuth device flow (Android sign-in path). Returns only the
/// user code and activation URL; the secret device code stays in Rust.
#[tauri::command]
async fn yt_device_start(state: State<'_, AppState>) -> Result<YtDeviceCodeView, String> {
    let auth = request_device_authorization(state.innertube.http_client())
        .await
        .map_err(|e| e.to_string())?;
    let view = YtDeviceCodeView {
        user_code: auth.user_code.clone(),
        verification_url: auth.verification_url.clone(),
        expires_in_secs: auth.expires_in_secs,
        interval_secs: auth.interval_secs,
    };
    *state.yt_device_auth.write().await = Some(auth);
    Ok(view)
}

/// One poll for device-flow approval. The frontend calls this every
/// `interval_secs` until status is "signed_in" or the user cancels.
#[tauri::command]
async fn yt_device_poll(state: State<'_, AppState>) -> Result<YtDevicePollView, String> {
    let device_code = state
        .yt_device_auth
        .read()
        .await
        .as_ref()
        .map(|a| a.device_code.clone())
        .ok_or_else(|| "Tidak ada proses login perangkat yang berjalan.".to_string())?;
    match poll_device_token(state.innertube.http_client(), &device_code)
        .await
        .map_err(|e| e.to_string())?
    {
        DevicePollOutcome::Pending | DevicePollOutcome::SlowDown => Ok(YtDevicePollView {
            status: "pending".to_string(),
            session: None,
        }),
        DevicePollOutcome::Authorized(token) => {
            let access = token.access_token.clone();
            *state.youtube_oauth.write().await = Some(token);
            *state.yt_device_auth.write().await = None;
            state.yt_explicit_signout.store(false, Ordering::Relaxed);
            *state.visitor_data.write().await = None;
            let vd = ensure_visitor_data(&state, false).await.ok();
            let profile = state
                .innertube
                .fetch_account_profile(vd.as_deref(), &format!("Bearer {access}"))
                .await
                .ok()
                .flatten();
            *state.account_profile.write().await = profile.clone();
            save_persisted_auth_session(&state).await;
            Ok(YtDevicePollView {
                status: "signed_in".to_string(),
                session: Some(YtSessionStatus {
                    signed_in: true,
                    has_sapisid: false,
                    account_name: profile.as_ref().map(|p| p.name.clone()),
                    avatar_url: profile.and_then(|p| p.avatar_url),
                }),
            })
        }
    }
}

#[tauri::command]
async fn yt_device_cancel(state: State<'_, AppState>) -> Result<(), String> {
    *state.yt_device_auth.write().await = None;
    Ok(())
}

#[tauri::command]
async fn yt_signout(state: State<'_, AppState>) -> Result<YtSessionStatus, String> {
    *state.youtube_cookie.write().await = None;
    *state.youtube_oauth.write().await = None;
    *state.yt_device_auth.write().await = None;
    *state.visitor_data.write().await = None;
    *state.account_profile.write().await = None;
    state.yt_explicit_signout.store(true, Ordering::Relaxed);
    save_persisted_auth_session(&state).await;
    Ok(YtSessionStatus {
        signed_in: false,
        has_sapisid: false,
        account_name: None,
        avatar_url: None,
    })
}

#[tauri::command]
async fn yt_search_songs(
    state: State<'_, AppState>,
    query: String,
    filter: Option<SearchFilter>,
) -> Result<Vec<SearchTrackResult>, String> {
    let vd = ensure_visitor_data(&state, false).await.ok();
    let cookie = current_yt_auth(&state).await;
    state
        .innertube
        .search_filtered(
            &query,
            filter.unwrap_or(SearchFilter::All),
            vd.as_deref(),
            cookie.as_deref(),
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn yt_get_search_suggestions(
    state: State<'_, AppState>,
    input: String,
) -> Result<SearchSuggestionsResult, String> {
    let vd = ensure_visitor_data(&state, false).await.ok();
    let cookie = current_yt_auth(&state).await;
    state
        .innertube
        .get_search_suggestions(&input, vd.as_deref(), cookie.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn yt_get_home_shelves(
    state: State<'_, AppState>,
    browse_id: Option<String>,
) -> Result<Vec<HomeShelf>, String> {
    let target = browse_id.as_deref().unwrap_or("FEmusic_home");
    let vd = ensure_visitor_data(&state, false).await.ok();
    let cookie = current_yt_auth(&state).await;
    state
        .innertube
        .browse_shelves(target, vd.as_deref(), cookie.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn yt_get_up_next(
    state: State<'_, AppState>,
    video_id: String,
) -> Result<Vec<SearchTrackResult>, String> {
    let vd = ensure_visitor_data(&state, false).await.ok();
    let cookie = current_yt_auth(&state).await;
    state
        .innertube
        .fetch_up_next(&video_id, vd.as_deref(), cookie.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn yt_get_artist_page(
    state: State<'_, AppState>,
    browse_id: String,
) -> Result<ArtistPageResult, String> {
    let vd = ensure_visitor_data(&state, false).await.ok();
    let cookie = current_yt_auth(&state).await;
    state
        .innertube
        .fetch_artist_page(&browse_id, vd.as_deref(), cookie.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_artwork_data_url(
    state: State<'_, AppState>,
    url: String,
) -> Result<String, String> {
    state.innertube.fetch_image_data_url(&url).await
}

#[tauri::command]
async fn yt_get_moods_and_genres(
    state: State<'_, AppState>,
) -> Result<Vec<MoodGenreSection>, String> {
    let vd = ensure_visitor_data(&state, false).await.ok();
    let cookie = current_yt_auth(&state).await;
    state
        .innertube
        .fetch_moods_and_genres(vd.as_deref(), cookie.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn yt_browse_category_tracks(
    state: State<'_, AppState>,
    browse_id: String,
    params: Option<String>,
    fallback_query: Option<String>,
) -> Result<Vec<SearchTrackResult>, String> {
    let vd = ensure_visitor_data(&state, false).await.ok();
    let cookie = current_yt_auth(&state).await;
    state
        .innertube
        .browse_category_tracks(
            &browse_id,
            params.as_deref(),
            fallback_query.as_deref(),
            vd.as_deref(),
            cookie.as_deref(),
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn lyrics_get(
    state: State<'_, AppState>,
    title: String,
    artist: String,
    duration_ms: Option<u64>,
    providers: Option<Vec<LyricsProviderConfig>>,
) -> Result<LyricsResult, String> {
    fetch_lyrics_with_providers(
        state.innertube.http_client(),
        &title,
        &artist,
        duration_ms,
        providers,
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn lyrics_test_provider(
    state: State<'_, AppState>,
    name: String,
    url: String,
) -> Result<LyricsProviderTestResult, String> {
    Ok(test_custom_lyrics_provider(state.innertube.http_client(), &name, &url).await)
}

#[tauri::command]
async fn lyrics_translate(
    state: State<'_, AppState>,
    lines: Vec<String>,
    target_lang: String,
) -> Result<Vec<String>, String> {
    translate_lyric_lines(state.innertube.http_client(), lines, &target_lang)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn cross_control_status(state: State<'_, AppState>) -> Result<CrossControlStatus, String> {
    Ok(state.cross_server.status().await)
}

#[tauri::command]
async fn cross_control_start(
    state: State<'_, AppState>,
    port: Option<u16>,
) -> Result<CrossControlStatus, String> {
    state
        .cross_server
        .start(port.unwrap_or(DEFAULT_CROSS_CONTROL_PORT))
        .await
}

#[tauri::command]
async fn cross_control_stop(state: State<'_, AppState>) -> Result<CrossControlStatus, String> {
    state.cross_server.stop().await;
    Ok(state.cross_server.status().await)
}

#[tauri::command]
async fn cross_control_update_state(
    state: State<'_, AppState>,
    snapshot: CrossControlPlaybackSnapshot,
) -> Result<(), String> {
    state.cross_server.update_snapshot(snapshot).await;
    Ok(())
}

#[tauri::command]
fn os_set_tray_behavior(state: State<'_, AppState>, minimize_to_tray: bool) {
    state
        .minimize_to_tray
        .store(minimize_to_tray, Ordering::Relaxed);
}

#[tauri::command]
fn os_set_media_keys(state: State<'_, AppState>, enabled: bool) {
    state.media_keys_enabled.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
async fn osd_lyrics_toggle(app: AppHandle, open: bool) -> Result<bool, String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if let Some(existing) = app.get_webview_window("osd-lyrics") {
            if open {
                let _ = existing.show();
                let _ = existing.set_focus();
                return Ok(true);
            } else {
                let _ = existing.close();
                return Ok(false);
            }
        }
        if !open {
            return Ok(false);
        }

        let mut builder = WebviewWindowBuilder::new(
            &app,
            "osd-lyrics",
            WebviewUrl::App("index.html?mode=osd".into()),
        )
        .title("FungChord Lyrics OSD")
        .inner_size(640.0, 96.0)
        .min_inner_size(340.0, 68.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(true);

        if let Some(main_win) = app.get_webview_window("main") {
            if let Ok(Some(monitor)) = main_win.current_monitor() {
                let size = monitor.size();
                let scale = monitor.scale_factor();
                let screen_w = size.width as f64 / scale;
                let screen_h = size.height as f64 / scale;
                let x = ((screen_w - 640.0) / 2.0).max(24.0);
                let y = (screen_h - 156.0).max(40.0);
                builder = builder.position(x, y);
            }
        }

        builder
            .build()
            .map_err(|e| format!("Failed opening OSD Lyrics window: {e}"))?;
        Ok(true)
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, open);
        Ok(false)
    }
}

#[tauri::command]
async fn osd_lyrics_update(app: AppHandle, payload: Value) -> Result<(), String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    if app.get_webview_window("osd-lyrics").is_some() {
        let _ = app.emit_to("osd-lyrics", "osd://lyrics-state", payload);
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    let _ = (app, payload);
    Ok(())
}

#[tauri::command]
async fn set_window_theme(app: AppHandle, dark: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    if let Some(window) = app.get_webview_window("main") {
        let _ = window_vibrancy::clear_mica(&window);
        let _ = window_vibrancy::apply_mica(&window, Some(dark));
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, dark);
    Ok(())
}

#[tauri::command]
async fn yt_mint_potoken(
    app: AppHandle,
    state: State<'_, AppState>,
    video_id: String,
) -> Result<PoTokenPair, String> {
    mint_po_token_pair(&app, &state, &video_id).await
}

fn append_pot_param(raw_url: &str, pot: Option<&str>) -> String {
    let Some(token) = pot else {
        return raw_url.to_string();
    };
    if raw_url.contains("pot=") {
        return raw_url.to_string();
    }
    let sep = if raw_url.contains('?') { '&' } else { '?' };
    format!("{raw_url}{sep}pot={token}")
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PerfTrimResult {
    potato_mode: bool,
    cleared_stream_tickets: usize,
    botguard_closed: bool,
    working_set_trimmed: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessPerfMetrics {
    working_set_mb: f64,
    peak_working_set_mb: f64,
    private_mb: f64,
    uptime_secs: u64,
}

static APP_STARTED_AT: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

#[cfg(target_os = "windows")]
fn read_windows_process_memory() -> (f64, f64, f64) {
    #[repr(C)]
    #[derive(Default)]
    struct ProcessMemoryCountersEx {
        cb: u32,
        page_fault_count: u32,
        peak_working_set_size: usize,
        working_set_size: usize,
        quota_peak_paged_pool_usage: usize,
        quota_paged_pool_usage: usize,
        quota_peak_non_paged_pool_usage: usize,
        quota_non_paged_pool_usage: usize,
        pagefile_usage: usize,
        peak_pagefile_usage: usize,
        private_usage: usize,
    }
    unsafe extern "system" {
        fn GetCurrentProcess() -> isize;
        fn K32GetProcessMemoryInfo(
            h_process: isize,
            ppsmem_counters: *mut ProcessMemoryCountersEx,
            cb: u32,
        ) -> i32;
    }
    let mut pmc = ProcessMemoryCountersEx {
        cb: std::mem::size_of::<ProcessMemoryCountersEx>() as u32,
        ..Default::default()
    };
    let ok = unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut pmc, pmc.cb) != 0 };
    if !ok {
        return (0.0, 0.0, 0.0);
    }
    const MB: f64 = 1024.0 * 1024.0;
    (
        pmc.working_set_size as f64 / MB,
        pmc.peak_working_set_size as f64 / MB,
        pmc.private_usage as f64 / MB,
    )
}

#[cfg(not(target_os = "windows"))]
fn read_windows_process_memory() -> (f64, f64, f64) {
    (0.0, 0.0, 0.0)
}

#[cfg(target_os = "windows")]
fn trim_windows_working_set() -> bool {
    unsafe extern "system" {
        fn GetCurrentProcess() -> isize;
        fn SetProcessWorkingSetSize(
            h_process: isize,
            dw_minimum_working_set_size: usize,
            dw_maximum_working_set_size: usize,
        ) -> i32;
    }
    unsafe { SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX) != 0 }
}

#[cfg(target_os = "windows")]
fn spawn_windows_media_key_listener(app: AppHandle, enabled_flag: Arc<AtomicBool>) {
    #[repr(C)]
    #[derive(Default)]
    struct Point {
        x: i32,
        y: i32,
    }
    #[repr(C)]
    #[derive(Default)]
    struct Msg {
        hwnd: isize,
        message: u32,
        w_param: usize,
        l_param: isize,
        time: u32,
        pt: Point,
        l_private: u32,
    }
    unsafe extern "system" {
        fn RegisterHotKey(hwnd: isize, id: i32, fs_modifiers: u32, vk: u32) -> i32;
        fn UnregisterHotKey(hwnd: isize, id: i32) -> i32;
        fn GetMessageW(lp_msg: *mut Msg, hwnd: isize, min: u32, max: u32) -> i32;
    }

    const MOD_NOREPEAT: u32 = 0x4000;
    const WM_HOTKEY: u32 = 0x0312;
    const VK_MEDIA_NEXT_TRACK: u32 = 0xB0;
    const VK_MEDIA_PREV_TRACK: u32 = 0xB1;
    const VK_MEDIA_STOP: u32 = 0xB2;
    const VK_MEDIA_PLAY_PAUSE: u32 = 0xB3;

    std::thread::Builder::new()
        .name("fungchord-media-keys".to_string())
        .spawn(move || unsafe {
            let _ = RegisterHotKey(0, 1, MOD_NOREPEAT, VK_MEDIA_PLAY_PAUSE);
            let _ = RegisterHotKey(0, 2, MOD_NOREPEAT, VK_MEDIA_NEXT_TRACK);
            let _ = RegisterHotKey(0, 3, MOD_NOREPEAT, VK_MEDIA_PREV_TRACK);
            let _ = RegisterHotKey(0, 4, MOD_NOREPEAT, VK_MEDIA_STOP);

            let mut msg = Msg::default();
            while GetMessageW(&mut msg as *mut Msg, 0, 0, 0) > 0 {
                if msg.message == WM_HOTKEY && enabled_flag.load(Ordering::Relaxed) {
                    let action = match msg.w_param {
                        1 => Some("play_pause"),
                        2 => Some("next"),
                        3 => Some("prev"),
                        4 => Some("stop"),
                        _ => None,
                    };
                    if let Some(act) = action {
                        let _ = app.emit("os://media-key", act);
                    }
                }
            }

            let _ = UnregisterHotKey(0, 1);
            let _ = UnregisterHotKey(0, 2);
            let _ = UnregisterHotKey(0, 3);
            let _ = UnregisterHotKey(0, 4);
        })
        .ok();
}

#[cfg(not(target_os = "windows"))]
fn trim_windows_working_set() -> bool {
    false
}

#[tauri::command]
async fn party_host_status(state: State<'_, AppState>) -> Result<LocalHostStatus, String> {
    let guard = state.party_host.lock().await;
    Ok(match guard.as_ref() {
        Some(srv) => srv.status(),
        None => LocalHostStatus {
            running: false,
            url: None,
            lan_url: None,
            port: None,
        },
    })
}

#[tauri::command]
async fn party_host_start(
    state: State<'_, AppState>,
    port: Option<u16>,
) -> Result<LocalHostStatus, String> {
    let mut guard = state.party_host.lock().await;
    if let Some(existing) = guard.as_ref() {
        return Ok(existing.status());
    }
    let srv = PartyHostServer::start(port.unwrap_or(8765)).await?;
    let st = srv.status();
    *guard = Some(srv);
    Ok(st)
}

#[tauri::command]
async fn party_host_stop(state: State<'_, AppState>) -> Result<LocalHostStatus, String> {
    let mut guard = state.party_host.lock().await;
    *guard = None;
    Ok(LocalHostStatus {
        running: false,
        url: None,
        lan_url: None,
        port: None,
    })
}

#[tauri::command]
async fn party_status(state: State<'_, AppState>) -> Result<PartySessionView, String> {
    Ok(state.party_client.status().await)
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn party_create(
    app: AppHandle,
    state: State<'_, AppState>,
    server_url: String,
    display_name: String,
    user_id: String,
    device_id: String,
    avatar_url: Option<String>,
    max_members: Option<usize>,
) -> Result<PartySessionView, String> {
    let app_emit = app.clone();
    state
        .party_client
        .create_and_connect(
            &server_url,
            JoinPartyRequest {
                user_id,
                device_id,
                display_name,
                avatar_url,
                max_members,
                autoplay_enabled: Some(true),
            },
            move |view| {
                let _ = app_emit.emit("party://update", &view);
            },
        )
        .await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn party_join(
    app: AppHandle,
    state: State<'_, AppState>,
    server_url: String,
    code: String,
    display_name: String,
    user_id: String,
    device_id: String,
    avatar_url: Option<String>,
) -> Result<PartySessionView, String> {
    let app_emit = app.clone();
    state
        .party_client
        .join_and_connect(
            &server_url,
            &code,
            JoinPartyRequest {
                user_id,
                device_id,
                display_name,
                avatar_url,
                max_members: None,
                autoplay_enabled: None,
            },
            move |view| {
                let _ = app_emit.emit("party://update", &view);
            },
        )
        .await
}

#[tauri::command]
async fn party_leave(app: AppHandle, state: State<'_, AppState>) -> Result<PartySessionView, String> {
    state.party_client.leave().await;
    let st = state.party_client.status().await;
    let _ = app.emit("party://update", &st);
    Ok(st)
}

#[tauri::command]
async fn party_control(state: State<'_, AppState>, payload: Value) -> Result<(), String> {
    state.party_client.send_control(payload).await
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadedTrackInfo {
    file_name: String,
    file_path: String,
    size_bytes: u64,
    ext: String,
    modified_ms: u64,
}

fn default_downloads_path() -> PathBuf {
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        return PathBuf::from(home).join("Music").join("FungChord");
    }
    if let Some(dir) = APP_DATA_DIR.get() {
        return dir.join("Downloads");
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        return PathBuf::from(local).join("FungChord").join("Downloads");
    }
    std::env::temp_dir().join("FungChord-Downloads")
}

fn sanitize_filename_part(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => ' ',
            other => other,
        })
        .collect();
    cleaned.trim().trim_end_matches('.').to_string()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SongCacheStats {
    cache_dir: String,
    file_count: usize,
    used_bytes: u64,
}

fn song_cache_dir_path() -> PathBuf {
    if let Some(dir) = APP_DATA_DIR.get() {
        return dir.join("SongCache");
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        return PathBuf::from(local).join("FungChord").join("SongCache");
    }
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        return PathBuf::from(home).join(".fungchord").join("SongCache");
    }
    std::env::temp_dir().join("FungChord-SongCache")
}

fn collect_cache_entries(dir: &PathBuf) -> Vec<(PathBuf, u64, std::time::SystemTime)> {
    let mut entries = Vec::new();
    let Ok(rd) = std::fs::read_dir(dir) else {
        return entries;
    };
    for ent in rd.flatten() {
        let p = ent.path();
        if !p.is_file() {
            continue;
        }
        if p.extension().and_then(|e| e.to_str()) == Some("part") {
            let _ = std::fs::remove_file(&p);
            continue;
        }
        let Ok(meta) = ent.metadata() else {
            continue;
        };
        let modified = meta
            .modified()
            .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
        entries.push((p, meta.len(), modified));
    }
    entries
}

fn enforce_song_cache_limit_sync(limit_mb: u64) -> SongCacheStats {
    let dir = song_cache_dir_path();
    let _ = std::fs::create_dir_all(&dir);
    let mut items = collect_cache_entries(&dir);
    if limit_mb == 0 {
        for (p, _, _) in &items {
            let _ = std::fs::remove_file(p);
        }
        return SongCacheStats {
            cache_dir: dir.to_string_lossy().to_string(),
            file_count: 0,
            used_bytes: 0,
        };
    }

    let mut total_bytes: u64 = items.iter().map(|(_, s, _)| *s).sum();
    // Treat >= 1_000_000 MB as Unlimited
    if limit_mb < 1_000_000 {
        let max_bytes = limit_mb.saturating_mul(1024 * 1024);
        if total_bytes > max_bytes {
            items.sort_by_key(|(_, _, modified)| *modified);
            for (p, sz, _) in items {
                if total_bytes <= max_bytes {
                    break;
                }
                if std::fs::remove_file(&p).is_ok() {
                    total_bytes = total_bytes.saturating_sub(sz);
                }
            }
        }
    }

    let remaining = collect_cache_entries(&dir);
    let used_bytes: u64 = remaining.iter().map(|(_, s, _)| *s).sum();
    SongCacheStats {
        cache_dir: dir.to_string_lossy().to_string(),
        file_count: remaining.len(),
        used_bytes,
    }
}

fn find_cached_song_file(video_id: &str) -> Option<PathBuf> {
    let clean_id = sanitize_filename_part(video_id);
    if clean_id.is_empty() {
        return None;
    }
    let dir = song_cache_dir_path();
    for ext in ["flac", "m4a", "mp3", "opus", "ogg", "wav"] {
        let candidate = dir.join(format!("{clean_id}.{ext}"));
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn spawn_song_cache_fill(
    innertube: Arc<InnerTubeClient>,
    proxied_url: String,
    video_id: String,
    codec: String,
    limit_mb: u64,
) {
    if limit_mb == 0 || video_id.trim().is_empty() {
        return;
    }
    let clean_id = sanitize_filename_part(&video_id);
    if clean_id.is_empty() {
        return;
    }
    let ext = match codec.to_ascii_lowercase().as_str() {
        "flac" => "flac",
        "wav" => "wav",
        "mp3" => "mp3",
        "ogg" | "vorbis" => "ogg",
        "opus" => "opus",
        _ => "m4a",
    };
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(2)).await;
        let dir = song_cache_dir_path();
        if std::fs::create_dir_all(&dir).is_err() {
            return;
        }
        let target = dir.join(format!("{clean_id}.{ext}"));
        if target.is_file() {
            return;
        }
        let part = dir.join(format!("{clean_id}.{ext}.part"));
        let Ok(resp) = innertube
            .http_client()
            .get(&proxied_url)
            .timeout(Duration::from_secs(90))
            .send()
            .await
        else {
            return;
        };
        if !resp.status().is_success() {
            return;
        }
        let Ok(bytes) = resp.bytes().await else {
            return;
        };
        if bytes.is_empty() {
            return;
        }
        if std::fs::write(&part, &bytes).is_ok() {
            let _ = std::fs::rename(&part, &target);
            enforce_song_cache_limit_sync(limit_mb);
        }
    });
}

#[tauri::command]
fn storage_get_song_cache_stats() -> SongCacheStats {
    let dir = song_cache_dir_path();
    let items = collect_cache_entries(&dir);
    let used_bytes = items.iter().map(|(_, s, _)| *s).sum();
    SongCacheStats {
        cache_dir: dir.to_string_lossy().to_string(),
        file_count: items.len(),
        used_bytes,
    }
}

#[tauri::command]
fn storage_enforce_cache_limit(limit_mb: u64) -> SongCacheStats {
    enforce_song_cache_limit_sync(limit_mb)
}

#[tauri::command]
fn storage_clear_song_cache() -> SongCacheStats {
    enforce_song_cache_limit_sync(0)
}

#[tauri::command]
fn downloads_default_dir() -> Result<String, String> {
    let path = default_downloads_path();
    std::fs::create_dir_all(&path).map_err(|e| format!("Failed creating downloads folder: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
async fn downloads_pick_folder(initial_dir: Option<String>) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let initial = initial_dir
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| default_downloads_path().to_string_lossy().to_string());
            let escaped = initial.replace('\'', "''");
            let script = format!(
                "Add-Type -AssemblyName System.Windows.Forms; \
                 $d = New-Object System.Windows.Forms.FolderBrowserDialog; \
                 $d.Description = 'Choose folder for FungChord downloaded music'; \
                 $d.ShowNewFolderButton = $true; \
                 if (Test-Path -LiteralPath '{escaped}') {{ $d.SelectedPath = '{escaped}' }}; \
                 if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $d.SelectedPath }}"
            );
            let output = std::process::Command::new("powershell.exe")
                .args(["-NoProfile", "-STA", "-Command", &script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed opening Windows folder dialog: {e}"))?;
            if !output.status.success() {
                return Err("Folder dialog failed".to_string());
            }
            let picked = String::from_utf8_lossy(&output.stdout).trim().to_string();
            Ok((!picked.is_empty()).then_some(picked))
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = initial_dir;
            Err("Native folder picker is only implemented for Windows".to_string())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn downloads_open_in_explorer(path: String, select_file: Option<bool>) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Folder path is empty".to_string());
    }
    let pb = PathBuf::from(trimmed);
    let select = select_file.unwrap_or(false) && pb.is_file();
    if !select {
        std::fs::create_dir_all(&pb).map_err(|e| format!("Failed creating folder: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = std::process::Command::new("explorer.exe");
        if select {
            cmd.arg(format!("/select,{}", pb.to_string_lossy()));
        } else {
            cmd.arg(&pb);
        }
        cmd.spawn()
            .map_err(|e| format!("Failed opening File Explorer: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("File Explorer shortcut is Windows-only".to_string())
    }
}

#[tauri::command]
fn downloads_list_files(dir: String) -> Result<Vec<DownloadedTrackInfo>, String> {
    let pb = if dir.trim().is_empty() {
        default_downloads_path()
    } else {
        PathBuf::from(dir.trim())
    };
    if !pb.exists() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    let entries = std::fs::read_dir(&pb).map_err(|e| format!("Failed reading downloads folder: {e}"))?;
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !matches!(
            ext.as_str(),
            "m4a" | "mp3" | "flac" | "wav" | "aac" | "opus" | "ogg" | "alac"
        ) {
            continue;
        }
        let meta = entry.metadata().ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified_ms = meta
            .as_ref()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        items.push(DownloadedTrackInfo {
            file_name: p
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("track")
                .to_string(),
            file_path: p.to_string_lossy().to_string(),
            size_bytes,
            ext,
            modified_ms,
        });
    }
    items.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    Ok(items)
}

#[tauri::command]
fn downloads_delete_file(file_path: String) -> Result<(), String> {
    let pb = PathBuf::from(file_path.trim());
    if !pb.is_file() {
        return Err("File does not exist".to_string());
    }
    std::fs::remove_file(&pb).map_err(|e| format!("Failed deleting file: {e}"))
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn downloads_save_track(
    app: AppHandle,
    state: State<'_, AppState>,
    target_dir: String,
    video_id: String,
    title: String,
    artist: String,
    duration_sec: Option<u32>,
    client_profile: PlayerClientProfile,
    use_potoken: bool,
    quality: Option<AudioQuality>,
    jiosaavn_enabled: Option<bool>,
    addons: Option<Vec<AddonSourceConfig>>,
) -> Result<DownloadedTrackInfo, String> {
    let dir_path = if target_dir.trim().is_empty() {
        default_downloads_path()
    } else {
        PathBuf::from(target_dir.trim())
    };
    std::fs::create_dir_all(&dir_path)
        .map_err(|e| format!("Failed creating downloads folder: {e}"))?;

    let resolved = yt_resolve_and_proxy(
        app,
        state.clone(),
        video_id,
        client_profile,
        use_potoken,
        Some(title.clone()),
        Some(artist.clone()),
        duration_sec,
        quality,
        jiosaavn_enabled,
        addons,
        Some(false),
        Some(false),
        Some(0),
    )
    .await?;

    let stream_url = resolved
        .proxied_audio_url
        .ok_or_else(|| "No downloadable audio stream available for this track".to_string())?;

    let codec = resolved
        .resolved_source
        .as_ref()
        .map(|s| s.codec.to_ascii_lowercase())
        .unwrap_or_else(|| "m4a".to_string());
    let ext = match codec.as_str() {
        "flac" => "flac",
        "wav" => "wav",
        "mp3" => "mp3",
        "ogg" | "vorbis" => "ogg",
        "opus" => "opus",
        _ => "m4a",
    };

    let clean_artist = sanitize_filename_part(&artist);
    let clean_title = sanitize_filename_part(&title);
    let base_name = if clean_artist.is_empty() {
        if clean_title.is_empty() {
            "FungChord Track".to_string()
        } else {
            clean_title
        }
    } else {
        format!("{clean_artist} - {clean_title}")
    };
    let file_name = format!("{base_name}.{ext}");
    let out_path = dir_path.join(&file_name);

    let resp = state
        .innertube
        .http_client()
        .get(&stream_url)
        .timeout(Duration::from_secs(120))
        .send()
        .await
        .map_err(|e| format!("Download stream failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Download HTTP {}", resp.status().as_u16()));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed reading downloaded bytes: {e}"))?;
    if bytes.is_empty() {
        return Err("Downloaded audio was empty".to_string());
    }
    std::fs::write(&out_path, &bytes)
        .map_err(|e| format!("Failed writing audio file: {e}"))?;

    let size_bytes = bytes.len() as u64;
    let modified_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Ok(DownloadedTrackInfo {
        file_name,
        file_path: out_path.to_string_lossy().to_string(),
        size_bytes,
        ext: ext.to_string(),
        modified_ms,
    })
}

#[tauri::command]
fn perf_get_metrics() -> ProcessPerfMetrics {
    let (ws, peak, priv_mb) = read_windows_process_memory();
    let uptime_secs = APP_STARTED_AT
        .get()
        .map(|t| t.elapsed().as_secs())
        .unwrap_or(0);
    ProcessPerfMetrics {
        working_set_mb: (ws * 10.0).round() / 10.0,
        peak_working_set_mb: (peak * 10.0).round() / 10.0,
        private_mb: (priv_mb * 10.0).round() / 10.0,
        uptime_secs,
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressEvent {
    stage: String,
    downloaded_bytes: u64,
    total_bytes: u64,
    percent: u8,
    message: String,
}

#[tauri::command]
async fn app_check_update(
    state: State<'_, AppState>,
    repo: Option<String>,
) -> Result<AppUpdateInfo, String> {
    Ok(check_github_release_update(
        state.innertube.http_client(),
        env!("CARGO_PKG_VERSION"),
        repo.as_deref(),
    )
    .await)
}

#[tauri::command]
async fn app_download_and_install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
    asset_name: Option<String>,
    asset_size_bytes: Option<u64>,
    asset_sha256: Option<String>,
) -> Result<String, String> {
    state.update_cancelled.store(false, Ordering::Relaxed);
    let url_trim = download_url.trim();
    if !url_trim.starts_with("https://") {
        return Err("Only HTTPS GitHub Release downloads are allowed.".to_string());
    }

    let raw_name = asset_name
        .as_deref()
        .and_then(|s| s.rsplit('/').next())
        .or_else(|| url_trim.rsplit('/').next())
        .unwrap_or("FungChord-update-setup.exe");
    let clean_name: String = raw_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let final_name = if clean_name.to_ascii_lowercase().ends_with(".exe")
        || clean_name.to_ascii_lowercase().ends_with(".msi")
        || clean_name.to_ascii_lowercase().ends_with(".apk")
    {
        clean_name
    } else {
        format!("{clean_name}.exe")
    };

    #[cfg(target_os = "android")]
    let updates_dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("updates");
    #[cfg(not(target_os = "android"))]
    let updates_dir = std::env::temp_dir().join("FungChord-Updates");
    std::fs::create_dir_all(&updates_dir)
        .map_err(|e| format!("Failed creating update cache folder: {e}"))?;
    let dest_path = updates_dir.join(&final_name);
    let partial_path = updates_dir.join(format!("{final_name}.part"));
    let have = std::fs::metadata(&partial_path).map(|m| m.len()).unwrap_or(0);

    let _ = app.emit(
        "updater://progress",
        UpdateProgressEvent {
            stage: "downloading".into(),
            downloaded_bytes: 0,
            total_bytes: 0,
            percent: 0,
            message: format!("Connecting to download {final_name}..."),
        },
    );

    let mut req = state
        .innertube
        .http_client()
        .get(url_trim)
        .header("User-Agent", "FungChord-Updater/0.2")
        .header(reqwest::header::ACCEPT_ENCODING, "identity")
        .timeout(Duration::from_secs(300));
    if have > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
    }
    let mut resp = req.send().await.map_err(|e| format!("Download request failed: {e}"))?;
    if resp.status().as_u16() == 416 && asset_size_bytes == Some(have) && have > 0 {
        // Partial already complete; fall through to verification below.
        let total_bytes = have;
        let downloaded_bytes = have;
        verify_download_bytes(asset_size_bytes, asset_sha256.as_deref(), &partial_path)
            .inspect_err(|_| { let _ = std::fs::remove_file(&partial_path); })?;
        std::fs::rename(&partial_path, &dest_path).map_err(|e| e.to_string())?;
        return finish_update_install(&app, &dest_path, &final_name, downloaded_bytes, total_bytes);
    }
    if !resp.status().is_success() {
        return Err(format!("Download returned HTTP {}", resp.status().as_u16()));
    }
    let resumed = resp.status().as_u16() == 206 && have > 0;
    let total_bytes = asset_size_bytes.unwrap_or_else(|| resp.content_length().unwrap_or(0) + if resumed { have } else { 0 });
    let mut file = std::fs::OpenOptions::new().create(true).write(true).append(resumed).truncate(!resumed).open(&partial_path)
        .map_err(|e| format!("Failed creating installer file: {e}"))?;
    let mut downloaded_bytes: u64 = if resumed { have } else { 0 };
    let mut last_pct: i16 = -1;

    use std::io::Write;
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Download interrupted: {e}"))?
    {
        if state.update_cancelled.load(Ordering::Relaxed) {
            return Err("Download cancelled".into());
        }
        file.write_all(&chunk)
            .map_err(|e| format!("Failed writing update file: {e}"))?;
        downloaded_bytes += chunk.len() as u64;
        let pct: u8 = if total_bytes > 0 {
            ((downloaded_bytes.saturating_mul(100)) / total_bytes).min(100) as u8
        } else {
            0
        };
        if pct as i16 != last_pct {
            last_pct = pct as i16;
            let _ = app.emit(
                "updater://progress",
                UpdateProgressEvent {
                    stage: "downloading".into(),
                    downloaded_bytes,
                    total_bytes,
                    percent: pct,
                    message: if total_bytes > 0 {
                        format!(
                            "Downloading {final_name} ({:.1} / {:.1} MB)",
                            downloaded_bytes as f64 / (1024.0 * 1024.0),
                            total_bytes as f64 / (1024.0 * 1024.0)
                        )
                    } else {
                        format!(
                            "Downloading {final_name} ({:.1} MB)",
                            downloaded_bytes as f64 / (1024.0 * 1024.0)
                        )
                    },
                },
            );
        }
    }
    file.flush()
        .map_err(|e| format!("Failed flushing update file: {e}"))?;
    drop(file);
    verify_download_bytes(asset_size_bytes, asset_sha256.as_deref(), &partial_path)
        .inspect_err(|_| { let _ = std::fs::remove_file(&partial_path); })?;
    std::fs::rename(&partial_path, &dest_path).map_err(|e| format!("Failed saving update: {e}"))?;
    return finish_update_install(&app, &dest_path, &final_name, downloaded_bytes, total_bytes);
}

fn finish_update_install(app: &AppHandle, dest_path: &std::path::Path, final_name: &str, downloaded_bytes: u64, total_bytes: u64) -> Result<String, String> {
    let _ = app.emit("updater://progress", UpdateProgressEvent {
        stage: "installing".into(), downloaded_bytes,
        total_bytes: total_bytes.max(downloaded_bytes), percent: 100,
        message: "Download complete. Launching FungChord installer...".into(),
    });
    #[cfg(target_os = "android")]
    {
        use tauri_plugin_opener::OpenerExt;
        app.opener().open_path(dest_path.to_string_lossy().to_string(), Some("application/vnd.android.package-archive"))
            .map_err(|e| format!("Failed opening Android installer: {e}"))?;
    }
    #[cfg(target_os = "windows")]
    {
        let mut cmd = if final_name.to_ascii_lowercase().ends_with(".msi") {
            let mut c = std::process::Command::new("msiexec");
            c.args(["/i", &dest_path.to_string_lossy(), "/passive"]); c
        } else {
            let mut c = std::process::Command::new(dest_path);
            c.args(["/P", "/UPDATE"]); c
        };
        cmd.spawn().map_err(|e| format!("Failed launching installer {}: {e}", dest_path.display()))?;
    }
    #[cfg(not(target_os = "android"))]
    {
        let app_handle = app.clone();
        std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(650)); app_handle.exit(0); });
    }
    let _ = final_name;
    Ok(dest_path.to_string_lossy().to_string())
}

#[tauri::command]
fn app_cancel_update(state: State<'_, AppState>) {
    state.update_cancelled.store(true, Ordering::Relaxed);
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return Err("Only http/https links are allowed.".to_string());
    }
    #[cfg(target_os = "android")]
    {
        // handled by frontend release-page fallback if needed
        let _ = trimmed;
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|e| format!("Failed opening URL: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn perf_apply_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    potato_mode: bool,
    dark_theme: Option<bool>,
) -> Result<PerfTrimResult, String> {
    let cleared_stream_tickets = state
        .stream_proxy
        .trim_old(if potato_mode { 1 } else { 12 })
        .await;

    let mut botguard_closed = false;
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    if potato_mode {
        if let Some(bg) = app.get_webview_window("botguard") {
            let _ = bg.close();
            botguard_closed = true;
        }
        state.botguard.reset().await;
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    if potato_mode {
        state.botguard.reset().await;
    }

    #[cfg(target_os = "windows")]
    if let Some(window) = app.get_webview_window("main") {
        let _ = window_vibrancy::clear_mica(&window);
        if !potato_mode {
            let _ = window_vibrancy::apply_mica(&window, Some(dark_theme.unwrap_or(true)));
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = dark_theme;

    let working_set_trimmed = if potato_mode {
        trim_windows_working_set()
    } else {
        false
    };

    Ok(PerfTrimResult {
        potato_mode,
        cleared_stream_tickets,
        botguard_closed,
        working_set_trimmed,
    })
}

#[tauri::command]
async fn source_test_addon(
    state: State<'_, AppState>,
    url: String,
) -> Result<AddonTestResult, String> {
    Ok(test_addon_server(state.innertube.http_client(), &url).await)
}

#[allow(clippy::too_many_arguments)]
static LAST_GOOD_CLIENT: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);

fn profile_code(p: PlayerClientProfile) -> u8 {
    match p {
        PlayerClientProfile::Auto | PlayerClientProfile::VisionOs => 1,
        PlayerClientProfile::Android => 2,
        PlayerClientProfile::WebRemix => 3,
        PlayerClientProfile::Ios => 4,
        PlayerClientProfile::AndroidVr => 5,
    }
}

fn code_to_profile(c: u8) -> Option<PlayerClientProfile> {
    match c {
        1 => Some(PlayerClientProfile::VisionOs),
        2 => Some(PlayerClientProfile::Android),
        3 => Some(PlayerClientProfile::WebRemix),
        4 => Some(PlayerClientProfile::Ios),
        5 => Some(PlayerClientProfile::AndroidVr),
        _ => None,
    }
}

#[tauri::command]
async fn yt_resolve_and_proxy(
    app: AppHandle,
    state: State<'_, AppState>,
    video_id: String,
    client_profile: PlayerClientProfile,
    use_potoken: bool,
    title: Option<String>,
    artist: Option<String>,
    duration_sec: Option<u32>,
    quality: Option<AudioQuality>,
    jiosaavn_enabled: Option<bool>,
    addons: Option<Vec<AddonSourceConfig>>,
    spatial_enabled: Option<bool>,
    potato_mode: Option<bool>,
    cache_limit_mb: Option<u64>,
) -> Result<YtResolvedPlayback, String> {
    let potato = potato_mode.unwrap_or(false);
    let effective_cache_limit_mb = if potato {
        0
    } else {
        cache_limit_mb.unwrap_or(512)
    };
    let _ = state.stream_proxy.trim_old(if potato { 1 } else { 12 }).await;

    let quality_tier = quality.unwrap_or(AudioQuality::Lossless);
    let saavn_on = if potato {
        false
    } else {
        jiosaavn_enabled.unwrap_or(true)
    };
    let spatial = if potato {
        false
    } else {
        spatial_enabled.unwrap_or(false)
    };
    let active_addons: Vec<AddonSourceConfig> = addons
        .unwrap_or_default()
        .into_iter()
        .filter(|a| a.enabled && !a.url.trim().is_empty())
        .collect();

    let track_title = title.as_deref().unwrap_or("").trim();
    let track_artist = artist.as_deref().unwrap_or("").trim();

    let is_mobile_runtime = cfg!(any(target_os = "android", target_os = "ios"));
    if effective_cache_limit_mb > 0 && !is_mobile_runtime {
        if let Some(cached_path) = find_cached_song_file(&video_id) {
            let ext = cached_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("m4a")
                .to_ascii_lowercase();
            let lossless = matches!(ext.as_str(), "flac" | "wav");
            if lossless || quality_tier != AudioQuality::Lossless || active_addons.is_empty() {
                return Ok(YtResolvedPlayback {
                    player: PlayerResolveResult {
                        video_id: video_id.clone(),
                        client_used: "SONG_CACHE".to_string(),
                        playability_status: "OK".to_string(),
                        playability_reason: None,
                        title: (!track_title.is_empty()).then(|| track_title.to_string()),
                        author: (!track_artist.is_empty()).then(|| track_artist.to_string()),
                        length_seconds: duration_sec.map(|d| d.to_string()),
                        audio_formats: Vec::new(),
                        video_formats: Vec::new(),
                        media_headers: HashMap::new(),
                        resolve_ms: 0,
                    },
                    po_token: None,
                    proxied_audio_url: None,
                    proxied_audio_fallback_urls: Vec::new(),
                    proxied_video_url: None,
                    resolved_source: Some(SourceResolutionMeta {
                        source_kind: "cache".to_string(),
                        source_name: "Song Cache".to_string(),
                        codec: ext.clone(),
                        kbps: None,
                        bit_depth: None,
                        sample_rate_hz: None,
                        is_lossless: lossless,
                        quality_label: format!("{} (Cached Offline)", ext.to_ascii_uppercase()),
                        fallback_reason: None,
                    }),
                    cached_file_path: Some(cached_path.to_string_lossy().to_string()),
                });
            }
        }
    }
    let ext_start = std::time::Instant::now();
    let mut fallback_reason: Option<String> = None;

    if !track_title.is_empty() && !potato {
        // 1. Addons (checked only when AudioQuality == Lossless and not in Potato Mode)
        if quality_tier.allows_addons() && !active_addons.is_empty() {
            for addon in &active_addons {
                if let Some(ext) = resolve_from_addon(
                    state.innertube.http_client(),
                    addon,
                    track_title,
                    track_artist,
                    duration_sec,
                    quality_tier,
                    spatial,
                )
                .await
                {
                    let proxied = state
                        .stream_proxy
                        .register(ProxyStreamSpec {
                            url: ext.url,
                            headers: ext.headers,
                            content_type: ext.content_type,
                        })
                        .await;
                    let ms = ext_start.elapsed().as_millis() as u64;
                    spawn_song_cache_fill(
                        Arc::clone(&state.innertube),
                        proxied.clone(),
                        video_id.clone(),
                        ext.codec.clone(),
                        effective_cache_limit_mb,
                    );
                    return Ok(YtResolvedPlayback {
                        player: PlayerResolveResult {
                            video_id: video_id.clone(),
                            client_used: format!("ADDON:{}", ext.source_name),
                            playability_status: "OK".to_string(),
                            playability_reason: None,
                            title: Some(track_title.to_string()),
                            author: (!track_artist.is_empty()).then(|| track_artist.to_string()),
                            length_seconds: duration_sec.map(|d| d.to_string()),
                            audio_formats: Vec::new(),
                            video_formats: Vec::new(),
                            media_headers: HashMap::new(),
                            resolve_ms: ms,
                        },
                        po_token: None,
                        proxied_audio_url: Some(proxied),
                    proxied_audio_fallback_urls: Vec::new(),
                        proxied_video_url: None,
                        resolved_source: Some(SourceResolutionMeta {
                            source_kind: ext.source_kind,
                            source_name: ext.source_name,
                            codec: ext.codec,
                            kbps: ext.kbps,
                            bit_depth: ext.bit_depth,
                            sample_rate_hz: ext.sample_rate_hz,
                            is_lossless: ext.is_lossless,
                            quality_label: ext.quality_label,
                            fallback_reason: None,
                        }),
                        cached_file_path: None,
                    });
                }
            }
            fallback_reason = Some("No lossless match on configured addons".to_string());
        } else if quality_tier == AudioQuality::Lossless {
            fallback_reason = Some("No lossless addon configured".to_string());
        }

        // 2. JioSaavn built-in source (checked for High & Lossless when enabled)
        if quality_tier.allows_jiosaavn() && saavn_on {
            if let Some(ext) = resolve_from_jiosaavn(
                state.innertube.http_client(),
                track_title,
                track_artist,
                duration_sec,
            )
            .await
            {
                let proxied = state
                    .stream_proxy
                    .register(ProxyStreamSpec {
                        url: ext.url,
                        headers: ext.headers,
                        content_type: ext.content_type,
                    })
                    .await;
                let ms = ext_start.elapsed().as_millis() as u64;
                spawn_song_cache_fill(
                    Arc::clone(&state.innertube),
                    proxied.clone(),
                    video_id.clone(),
                    ext.codec.clone(),
                    effective_cache_limit_mb,
                );
                return Ok(YtResolvedPlayback {
                    player: PlayerResolveResult {
                        video_id: video_id.clone(),
                        client_used: "JIOSAAVN".to_string(),
                        playability_status: "OK".to_string(),
                        playability_reason: None,
                        title: Some(track_title.to_string()),
                        author: (!track_artist.is_empty()).then(|| track_artist.to_string()),
                        length_seconds: duration_sec.map(|d| d.to_string()),
                        audio_formats: Vec::new(),
                        video_formats: Vec::new(),
                        media_headers: HashMap::new(),
                        resolve_ms: ms,
                    },
                    po_token: None,
                    proxied_audio_url: Some(proxied),
                    proxied_audio_fallback_urls: Vec::new(),
                    proxied_video_url: None,
                    resolved_source: Some(SourceResolutionMeta {
                        source_kind: ext.source_kind,
                        source_name: ext.source_name,
                        codec: ext.codec,
                        kbps: ext.kbps,
                        bit_depth: ext.bit_depth,
                        sample_rate_hz: ext.sample_rate_hz,
                        is_lossless: ext.is_lossless,
                        quality_label: ext.quality_label,
                        fallback_reason,
                    }),
                    cached_file_path: None,
                });
            }
        }
    }

    // 3. YouTube Music universal catalogue & guaranteed fallback
    let visitor_data = ensure_visitor_data(&state, false).await?;
    let cookie = current_yt_auth(&state).await;

    // Smart Auto selection:
    // - On Desktop when signed in, prefer WEB_REMIX (authenticated + EJS + PoToken).
    // - On Mobile or Guest, prefer VISIONOS / ANDROID_VR without hidden secondary BotGuard windows.
    let is_mobile = cfg!(any(target_os = "android", target_os = "ios"));
    let mut active_profile = if client_profile == PlayerClientProfile::Auto {
        if let Some(last) = code_to_profile(LAST_GOOD_CLIENT.load(std::sync::atomic::Ordering::Relaxed)) {
            if !is_mobile || last != PlayerClientProfile::WebRemix {
                last
            } else {
                PlayerClientProfile::VisionOs
            }
        } else if cookie.is_some() && !is_mobile {
            PlayerClientProfile::WebRemix
        } else {
            PlayerClientProfile::VisionOs
        }
    } else {
        client_profile
    };

    let mut po_token = if !is_mobile && (active_profile == PlayerClientProfile::WebRemix || use_potoken) {
        Some(mint_po_token_pair(&app, &state, &video_id).await?)
    } else {
        None
    };

    let mut player = state
        .innertube
        .fetch_player(
            &video_id,
            active_profile,
            Some(&visitor_data),
            None,
            cookie.as_deref(),
        )
        .await
        .map_err(|e| e.to_string())?;

    if player.playability_status != "OK" {
        if let Ok(fresh_vd) = ensure_visitor_data(&state, true).await {
            if let Ok(retried) = state
                .innertube
                .fetch_player(
                    &video_id,
                    active_profile,
                    Some(&fresh_vd),
                    None,
                    cookie.as_deref(),
                )
                .await
            {
                player = retried;
            }
        }
    }

    // Fallback from VISIONOS -> ANDROID (mobile) or WEB_REMIX + EJS + PoToken (desktop) if VISIONOS failed.
    if client_profile == PlayerClientProfile::Auto
        && active_profile == PlayerClientProfile::VisionOs
        && (player.playability_status != "OK"
            || !player.audio_formats.iter().any(|f| f.direct_url.is_some()))
    {
        if is_mobile {
            active_profile = PlayerClientProfile::Android;
            let vd_now = ensure_visitor_data(&state, false).await?;
            player = state
                .innertube
                .fetch_player(
                    &video_id,
                    PlayerClientProfile::Android,
                    Some(&vd_now),
                    None,
                    cookie.as_deref(),
                )
                .await
                .map_err(|e| e.to_string())?;
        } else {
            active_profile = PlayerClientProfile::WebRemix;
            if po_token.is_none() {
                po_token = Some(mint_po_token_pair(&app, &state, &video_id).await?);
            }
            let vd_now = ensure_visitor_data(&state, false).await?;
            player = state
                .innertube
                .fetch_player(
                    &video_id,
                    PlayerClientProfile::WebRemix,
                    Some(&vd_now),
                    None,
                    cookie.as_deref(),
                )
                .await
                .map_err(|e| e.to_string())?;
        }
    }

    let pot_query = if active_profile == PlayerClientProfile::WebRemix {
        po_token
            .as_ref()
            .map(|p| p.streaming_data_po_token.as_str())
    } else {
        None
    };

    // Android WebView media element: prefer AAC/mp4 itag 140 (128 kbps).
    // itag 141 (256 kbps AAC) is frequently listed but its googlevideo URL
    // returns 403 for non-Premium/OAuth-TV sessions, which surfaces in the
    // WebView as NotSupportedError "Failed to load because no supported
    // source was found". Opus/webm ranks last for the same reason.
    // Rank owned copies so the player result can be swapped when probing
    // falls through to another InnerTube client (see below).
    let rank_audio = |formats: &[bitchord_innertube::StreamFormatInfo]| {
        let mut ranked: Vec<bitchord_innertube::StreamFormatInfo> = formats
            .iter()
            .filter(|f| f.direct_url.is_some())
            .cloned()
            .collect();
        ranked.sort_by_key(|f| {
            let mp4 = f.mime_type.contains("audio/mp4");
            let br = f.bitrate.unwrap_or(0);
            if is_mobile {
                match f.itag {
                    140 => (0u8, 0u64),
                    139 => (1, 0),
                    _ if mp4 && br <= 160_000 => (2, u64::MAX - br),
                    _ if mp4 => (3, br),
                    _ => (4, u64::MAX - br),
                }
            } else if quality_tier == AudioQuality::Low || potato {
                if mp4 { (0, br) } else { (1, br) }
            } else if mp4 {
                (0, u64::MAX - br)
            } else {
                (1, u64::MAX - br)
            }
        });
        ranked
    };
    let mut ranked_audio = rank_audio(&player.audio_formats);

    // Probe upstream before registering proxy tickets. Guest VISIONOS /
    // ANDROID_VR format URLs are now frequently rejected by googlevideo
    // with HTTP 403 (PO-token/SABR enforcement) even though the player
    // response lists them; on Android that only surfaces as
    // NotSupportedError "no supported source was found", and same-client
    // format fallbacks all fail identically. Probe the top formats, and if
    // none stream, fall through to the other player clients in turn.
    let mut probe_log: Vec<String> = Vec::new();
    let probe_ranked = |ranked: &[bitchord_innertube::StreamFormatInfo],
                        headers: &HashMap<String, String>,
                        client_name: &str,
                        log: &mut Vec<String>| {
        let innertube = Arc::clone(&state.innertube);
        let candidates: Vec<(u64, String)> = ranked
            .iter()
            .take(2)
            .filter_map(|f| f.direct_url.clone().map(|u| (f.itag, u)))
            .collect();
        let headers = headers.clone();
        let client_name = client_name.to_string();
        let mut log = std::mem::take(log);
        async move {
            let mut working: Option<usize> = None;
            for (idx, (itag, url)) in candidates.iter().enumerate() {
                let status = innertube.probe_stream_url(url, &headers).await;
                log.push(format!("{client_name} itag {itag} HTTP {status}"));
                if (200..300).contains(&status) {
                    working = Some(idx);
                    break;
                }
            }
            (working, log)
        }
    };
    let (mut working_idx, log) = probe_ranked(
        &ranked_audio,
        &player.media_headers,
        &player.client_used.clone(),
        &mut probe_log,
    )
    .await;
    probe_log = log;
    if working_idx.is_none() && client_profile == PlayerClientProfile::Auto {
        for profile in [
            PlayerClientProfile::VisionOs,
            PlayerClientProfile::Android,
            PlayerClientProfile::WebRemix,
            PlayerClientProfile::Ios,
            PlayerClientProfile::AndroidVr,
        ] {
            if profile == active_profile {
                continue;
            }
            let vd_now = ensure_visitor_data(&state, false).await?;
            let Ok(candidate) = state
                .innertube
                .fetch_player(&video_id, profile, Some(&vd_now), None, cookie.as_deref())
                .await
            else {
                probe_log.push(format!("{} player request failed", profile.client_name()));
                continue;
            };
            if candidate.playability_status != "OK" {
                probe_log.push(format!(
                    "{} playability {}",
                    profile.client_name(),
                    candidate.playability_status
                ));
                continue;
            }
            let candidate_ranked = rank_audio(&candidate.audio_formats);
            let (idx, log) = probe_ranked(
                &candidate_ranked,
                &candidate.media_headers,
                &candidate.client_used.clone(),
                &mut probe_log,
            )
            .await;
            probe_log = log;
            if idx.is_some() {
                active_profile = profile;
                player = candidate;
                ranked_audio = candidate_ranked;
                working_idx = idx;
                break;
            }
        }
    }
    if let Some(idx) = working_idx {
        LAST_GOOD_CLIENT.store(profile_code(active_profile), std::sync::atomic::Ordering::Relaxed);
        if idx > 0 {
            let working = ranked_audio.remove(idx);
            ranked_audio.insert(0, working);
        }
    } else if !probe_log.is_empty() {
        // Every probed upstream rejected the stream. Still register the
        // best ticket (probe can false-negative on transient errors), but
        // surface the upstream statuses so the error UI is diagnosable
        // instead of a bare NotSupportedError.
        fallback_reason = Some(format!(
            "Upstream stream probe failed (last client {}): {}",
            active_profile.client_name(),
            probe_log.join(", ")
        ));
    }
    let best_audio = ranked_audio.first();
    let yt_kbps = best_audio.and_then(|f| f.bitrate).map(|b| (b / 1000) as u32);
    let yt_codec = best_audio
        .map(|f| {
            if f.mime_type.contains("opus") {
                "opus"
            } else {
                "aac"
            }
            .to_string()
        })
        .unwrap_or_else(|| "aac".to_string());
    let yt_sample_rate = best_audio
        .and_then(|f| f.audio_sample_rate.as_deref())
        .and_then(|s| s.parse::<u32>().ok());

    let proxied_audio_url = match best_audio.and_then(|f| f.direct_url.as_ref()) {
        Some(raw) => {
            let content_type = best_audio
                .map(|f| f.mime_type.split(';').next().unwrap_or("audio/mp4").to_string());
            Some(
                state
                    .stream_proxy
                    .register(ProxyStreamSpec {
                        url: append_pot_param(raw, pot_query),
                        headers: player.media_headers.clone(),
                        content_type,
                    })
                    .await,
            )
        }
        None => None,
    };

    let mut proxied_audio_fallback_urls = Vec::new();
    if is_mobile {
        for f in ranked_audio.iter().skip(1).take(3) {
            if let Some(raw) = f.direct_url.as_ref() {
                let content_type = Some(
                    f.mime_type
                        .split(';')
                        .next()
                        .unwrap_or("audio/mp4")
                        .to_string(),
                );
                proxied_audio_fallback_urls.push(
                    state
                        .stream_proxy
                        .register(ProxyStreamSpec {
                            url: append_pot_param(raw, pot_query),
                            headers: player.media_headers.clone(),
                            content_type,
                        })
                        .await,
                );
            }
        }
    }

    let best_video = player
        .video_formats
        .iter()
        .find(|f| {
            f.direct_url.is_some()
                && f.mime_type.contains("video/mp4")
                && f.mime_type.contains("avc1")
                && f.height.unwrap_or(0) <= 1080
        })
        .or_else(|| {
            player.video_formats.iter().find(|f| {
                f.direct_url.is_some()
                    && f.mime_type.contains("video/mp4")
                    && f.height.unwrap_or(0) <= 1080
            })
        })
        .or_else(|| player.video_formats.iter().find(|f| f.direct_url.is_some()));

    let proxied_video_url = if potato {
        None
    } else {
        match best_video.and_then(|f| f.direct_url.as_ref()) {
            Some(raw) => {
                let content_type = best_video
                    .map(|f| f.mime_type.split(';').next().unwrap_or("video/mp4").to_string());
                Some(
                    state
                        .stream_proxy
                        .register(ProxyStreamSpec {
                            url: append_pot_param(raw, pot_query),
                            headers: player.media_headers.clone(),
                            content_type,
                        })
                        .await,
                )
            }
            None => None,
        }
    };

    if let Some(ref p_url) = proxied_audio_url {
        if !is_mobile {
            spawn_song_cache_fill(
                Arc::clone(&state.innertube),
                p_url.clone(),
                player.video_id.clone(),
                yt_codec.clone(),
                effective_cache_limit_mb,
            );
        }
    }

    Ok(YtResolvedPlayback {
        player,
        po_token,
        proxied_audio_url,
        proxied_audio_fallback_urls,
        proxied_video_url,
        resolved_source: Some(SourceResolutionMeta {
            source_kind: "youtube".to_string(),
            source_name: "YouTube Music".to_string(),
            codec: yt_codec.clone(),
            kbps: yt_kbps,
            bit_depth: None,
            sample_rate_hz: yt_sample_rate,
            is_lossless: false,
            quality_label: yt_kbps
                .map(|k| format!("{} · {} kbps (YouTube Music)", yt_codec.to_ascii_uppercase(), k))
                .unwrap_or_else(|| format!("{} (YouTube Music)", yt_codec.to_ascii_uppercase())),
            fallback_reason,
        }),
        cached_file_path: None,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = APP_STARTED_AT.set(std::time::Instant::now());
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "bitchord=info,warn".into()),
        )
        .try_init();

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("failed to build Tokio runtime");

    let stream_proxy = runtime
        .block_on(StreamProxy::start())
        .expect("failed to start BitChord local stream proxy");

    let botguard = runtime
        .block_on(BotGuardBridge::start())
        .expect("failed to start BotGuard local bridge");

    let innertube = InnerTubeClient::new().expect("failed to build InnerTube HTTP client");

    let audio_engine = Arc::new(AudioEngine::new(runtime.handle().clone()));

    let party_client = Arc::new(ListenTogetherClient::new(
        innertube.http_client().clone(),
    ));

    let (cross_server, mut cross_cmd_rx) = CrossControlServer::new();
    let minimize_to_tray = Arc::new(AtomicBool::new(false));
    let media_keys_enabled = Arc::new(AtomicBool::new(true));
    let persisted_auth = load_persisted_auth_session();

    let app_state = AppState {
        stream_proxy: Arc::new(stream_proxy),
        audio_engine,
        innertube: Arc::new(innertube),
        botguard: Arc::new(botguard),
        visitor_data: Arc::new(RwLock::new(None)),
        youtube_cookie: Arc::new(RwLock::new(persisted_auth.youtube_cookie.clone())),
        youtube_oauth: Arc::new(RwLock::new(persisted_auth.youtube_oauth.clone())),
        yt_device_auth: Arc::new(RwLock::new(None)),
        spotify_cookie: Arc::new(RwLock::new(persisted_auth.spotify_cookie.clone())),
        account_profile: Arc::new(RwLock::new(persisted_auth.account_profile.clone())),
        botguard_lock: Arc::new(Mutex::new(())),
        party_client,
        party_host: Arc::new(Mutex::new(None)),
        cross_server,
        minimize_to_tray: Arc::clone(&minimize_to_tray),
        media_keys_enabled: Arc::clone(&media_keys_enabled),
        yt_explicit_signout: Arc::new(AtomicBool::new(persisted_auth.yt_explicit_signout)),
        sp_explicit_signout: Arc::new(AtomicBool::new(persisted_auth.sp_explicit_signout)),
        update_cancelled: Arc::new(AtomicBool::new(false)),
    };

    let mut builder = tauri::Builder::default().manage(app_state).plugin(tauri_plugin_opener::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.on_window_event(|window, event| {
            let label = window.label();
            if label == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let st = window.state::<AppState>();
                    if st.minimize_to_tray.load(Ordering::Relaxed) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            } else if label == "yt-signin" {
                if matches!(event, WindowEvent::CloseRequested { .. }) {
                    let app_handle = window.app_handle().clone();
                    if let Some(wv) = app_handle.get_webview_window("yt-signin") {
                        if let Some(cookie_header) = extract_yt_cookie_from_webview(&wv) {
                            tauri::async_runtime::spawn(async move {
                                let st = app_handle.state::<AppState>();
                                *st.youtube_cookie.write().await = Some(cookie_header.clone());
                                st.yt_explicit_signout.store(false, Ordering::Relaxed);
                                *st.visitor_data.write().await = None;
                                let vd = ensure_visitor_data(&st, false).await.ok();
                                let profile = st
                                    .innertube
                                    .fetch_account_profile(vd.as_deref(), &cookie_header)
                                    .await
                                    .ok()
                                    .flatten();
                                *st.account_profile.write().await = profile;
                                save_persisted_auth_session(&st).await;
                                let _ = app_handle.emit("auth://updated", "youtube");
                            });
                        }
                    }
                }
            } else if label == "spotify-signin" {
                if matches!(event, WindowEvent::CloseRequested { .. }) {
                    let app_handle = window.app_handle().clone();
                    if let Some(wv) = app_handle.get_webview_window("spotify-signin") {
                        if let Some(sp_dc) = extract_spotify_sp_dc_from_webview(&wv) {
                            tauri::async_runtime::spawn(async move {
                                let st = app_handle.state::<AppState>();
                                *st.spotify_cookie.write().await = Some(sp_dc);
                                st.sp_explicit_signout.store(false, Ordering::Relaxed);
                                save_persisted_auth_session(&st).await;
                                let _ = app_handle.emit("auth://updated", "spotify");
                            });
                        }
                    }
                }
            }
        });
    }

    builder
        .setup(move |app| {
            // Keep Tokio runtime alive and resolve platform app data folder cleanly (Windows & Android)
            let rt_handle = runtime.handle().clone();
            app.manage(runtime);
            if let Ok(local_dir) = app.path().app_local_data_dir() {
                let _ = std::fs::create_dir_all(&local_dir);
                let _ = APP_DATA_DIR.set(local_dir);
            }

            // Re-hydrate persisted auth from app_local_data_dir if needed (essential on Android where LOCALAPPDATA doesn't exist)
            {
                let persisted_now = load_persisted_auth_session();
                if persisted_now.youtube_cookie.is_some()
                    || persisted_now.youtube_oauth.is_some()
                    || persisted_now.spotify_cookie.is_some()
                    || persisted_now.account_profile.is_some()
                    || persisted_now.yt_explicit_signout
                    || persisted_now.sp_explicit_signout
                {
                    let app_handle = app.handle().clone();
                    rt_handle.spawn(async move {
                        let st = app_handle.state::<AppState>();
                        let mut hydrated = false;
                        if st.youtube_oauth.read().await.is_none() {
                            if let Some(oauth) = persisted_now.youtube_oauth {
                                *st.youtube_oauth.write().await = Some(oauth);
                                *st.account_profile.write().await =
                                    persisted_now.account_profile.clone();
                                hydrated = true;
                            }
                        }
                        if st.youtube_cookie.read().await.is_none() {
                            if let Some(yt) = persisted_now.youtube_cookie {
                                *st.youtube_cookie.write().await = Some(yt);
                                *st.account_profile.write().await = persisted_now.account_profile;
                                hydrated = true;
                            }
                        }
                        if st.spotify_cookie.read().await.is_none() {
                            if let Some(sp) = persisted_now.spotify_cookie {
                                *st.spotify_cookie.write().await = Some(sp);
                                hydrated = true;
                            }
                        }
                        st.yt_explicit_signout
                            .store(persisted_now.yt_explicit_signout, Ordering::Relaxed);
                        st.sp_explicit_signout
                            .store(persisted_now.sp_explicit_signout, Ordering::Relaxed);
                        if hydrated {
                            let _ = app_handle.emit("auth://updated", "startup");
                        }
                    });
                }
            }

            // Hydrate missing cookies from persistent WebView2 store if user signed in previously
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            if let Some(main_win) = app.get_webview_window("main") {
                let maybe_yt = extract_yt_cookie_from_webview(&main_win);
                let maybe_sp = extract_spotify_sp_dc_from_webview(&main_win);
                if maybe_yt.is_some() || maybe_sp.is_some() {
                    let app_handle = app.handle().clone();
                    rt_handle.spawn(async move {
                        let st = app_handle.state::<AppState>();
                        let mut changed = false;
                        if st.youtube_cookie.read().await.is_none()
                            && !st.yt_explicit_signout.load(Ordering::Relaxed)
                        {
                            if let Some(cookie_header) = maybe_yt {
                                *st.youtube_cookie.write().await = Some(cookie_header.clone());
                                let vd = ensure_visitor_data(&st, false).await.ok();
                                let profile = st
                                    .innertube
                                    .fetch_account_profile(vd.as_deref(), &cookie_header)
                                    .await
                                    .ok()
                                    .flatten();
                                *st.account_profile.write().await = profile;
                                changed = true;
                            }
                        }
                        if st.spotify_cookie.read().await.is_none()
                            && !st.sp_explicit_signout.load(Ordering::Relaxed)
                        {
                            if let Some(sp_dc) = maybe_sp {
                                *st.spotify_cookie.write().await = Some(sp_dc);
                                changed = true;
                            }
                        }
                        if changed {
                            save_persisted_auth_session(&st).await;
                            let _ = app_handle.emit("auth://updated", "startup");
                        }
                    });
                }
            }

            let cross_handle = app.handle().clone();
            rt_handle.spawn(async move {
                while let Some(cmd) = cross_cmd_rx.recv().await {
                    let _ = cross_handle.emit("cross://command", &cmd);
                }
            });

            #[cfg(target_os = "windows")]
            {
                if let Some(window) = app.get_webview_window("main") {
                    if let Err(err) = window_vibrancy::apply_mica(&window, Some(true)) {
                        info!("Mica backdrop unavailable on this Windows build: {err}");
                    }
                }
                spawn_windows_media_key_listener(
                    app.handle().clone(),
                    Arc::clone(&media_keys_enabled),
                );
            }

            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            if let (Ok(show_i), Ok(sep1), Ok(pp_i), Ok(next_i), Ok(prev_i), Ok(sep2), Ok(quit_i)) = (
                MenuItem::with_id(app, "show", "Show FungChord", true, None::<&str>),
                PredefinedMenuItem::separator(app),
                MenuItem::with_id(app, "play_pause", "Play / Pause", true, None::<&str>),
                MenuItem::with_id(app, "next", "Next Track", true, None::<&str>),
                MenuItem::with_id(app, "prev", "Previous Track", true, None::<&str>),
                PredefinedMenuItem::separator(app),
                MenuItem::with_id(app, "quit", "Quit FungChord", true, None::<&str>),
            ) {
                if let Ok(menu) =
                    Menu::with_items(app, &[&show_i, &sep1, &pp_i, &next_i, &prev_i, &sep2, &quit_i])
                {
                    let mut tray = TrayIconBuilder::with_id("fungchord-tray")
                        .tooltip("FungChord Desktop")
                        .menu(&menu)
                        .show_menu_on_left_click(false)
                        .on_menu_event(|app, event| match event.id().as_ref() {
                            "show" => {
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.show();
                                    let _ = w.unminimize();
                                    let _ = w.set_focus();
                                }
                            }
                            "play_pause" => {
                                let _ = app.emit("os://media-key", "play_pause");
                            }
                            "next" => {
                                let _ = app.emit("os://media-key", "next");
                            }
                            "prev" => {
                                let _ = app.emit("os://media-key", "prev");
                            }
                            "quit" => {
                                app.exit(0);
                            }
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| {
                            if let TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } = event
                            {
                                let app = tray.app_handle();
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.show();
                                    let _ = w.unminimize();
                                    let _ = w.set_focus();
                                }
                            }
                        });
                    if let Some(icon) = app.default_window_icon() {
                        tray = tray.icon(icon.clone());
                    }
                    if let Err(err) = tray.build(app) {
                        info!("System tray unavailable: {err}");
                    }
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_engine_status,
            list_audio_devices,
            register_video_stream,
            probe_local_audio,
            audio_play_url,
            audio_play_file,
            audio_pause,
            audio_resume,
            audio_stop,
            audio_seek_ms,
            audio_set_output_config,
            audio_get_dsp,
            audio_update_dsp,
            audio_set_fade_gain,
            audio_get_state,
            yt_session_status,
            yt_open_signin,
            yt_set_cookie,
            yt_complete_signin,
            yt_device_start,
            yt_device_poll,
            yt_device_cancel,
            yt_signout,
            yt_search_songs,
            yt_get_search_suggestions,
            yt_get_home_shelves,
            yt_get_up_next,
            yt_get_artist_page,
            fetch_artwork_data_url,
            yt_get_moods_and_genres,
            yt_browse_category_tracks,
            yt_mint_potoken,
            yt_resolve_and_proxy,
            party_host_status,
            party_host_start,
            party_host_stop,
            party_status,
            party_create,
            party_join,
            party_leave,
            party_control,
            cross_control_status,
            cross_control_start,
            cross_control_stop,
            cross_control_update_state,
            os_set_tray_behavior,
            os_set_media_keys,
            osd_lyrics_toggle,
            osd_lyrics_update,
            downloads_default_dir,
            downloads_pick_folder,
            downloads_open_in_explorer,
            downloads_list_files,
            downloads_delete_file,
            downloads_save_track,
            storage_get_song_cache_stats,
            storage_enforce_cache_limit,
            storage_clear_song_cache,
            perf_apply_mode,
            perf_get_metrics,
            app_check_update,
            app_download_and_install_update,
            app_cancel_update,
            open_external_url,
            source_test_addon,
            spotify_session_status,
            spotify_set_cookie,
            spotify_open_signin,
            spotify_complete_signin,
            spotify_signout,
            spotify_get_playlists,
            spotify_get_playlist_tracks,
            discord_probe_ipc,
            discord_update_presence,
            scrobble_validate_listenbrainz,
            scrobble_validate_resonance,
            scrobble_lastfm_auth,
            scrobble_dispatch,
            lyrics_get,
            lyrics_test_provider,
            lyrics_translate,
            set_window_theme,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FungChord Desktop");
}
