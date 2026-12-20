use axum::{
    extract::{
        ws::{Message as AxumWsMessage, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    net::{SocketAddr, UdpSocket},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, OnceLock,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::sync::{broadcast, mpsc, oneshot, Mutex, RwLock};
use tokio_tungstenite::{connect_async, tungstenite::client::IntoClientRequest, tungstenite::Message as TsMessage};
use tracing::{debug, info, warn};

pub const CODE_ALPHABET: &[u8] = b"0123456789ABCDEFGHJKMNPQRSTUVWXYZ";
pub const CODE_LENGTH: usize = 6;
pub const PLAY_LEAD_MS: i64 = 350;
pub const HEARTBEAT_INTERVAL_MS: u64 = 5000;
pub const MAX_UPCOMING_QUEUE: usize = 25;
pub const DEFAULT_SERVER_URL: &str = "https://api.bitchord.kushagrasingh.in";

// ── Monotonic Process Clock ────────────────────────────────────────────────

struct AnchorClock {
    epoch_at_boot_ms: i64,
    boot: Instant,
}

fn process_clock() -> &'static AnchorClock {
    static CLOCK: OnceLock<AnchorClock> = OnceLock::new();
    CLOCK.get_or_init(|| {
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);
        AnchorClock {
            epoch_at_boot_ms: now_ms,
            boot: Instant::now(),
        }
    })
}

/// Monotonic wall-clock milliseconds matching BitChord's `clock/clock.go`: reads OS wall clock
/// once and advances purely monotonically thereafter so anchors never jump backwards/forwards.
pub fn monotonic_now_ms() -> i64 {
    let c = process_clock();
    c.epoch_at_boot_ms + (c.boot.elapsed().as_millis() as i64)
}

/// Monotonic local milliseconds elapsed since process boot (for NTP RTT calculation).
pub fn monotonic_ms() -> i64 {
    process_clock().boot.elapsed().as_millis() as i64
}

// ── BitChord 6-Char Party Code Codec ───────────────────────────────────────

pub fn normalize_party_code(raw: &str) -> String {
    let mut out = String::with_capacity(CODE_LENGTH);
    for ch in raw.trim().to_ascii_uppercase().chars() {
        if !ch.is_ascii_alphanumeric() {
            continue;
        }
        match ch {
            'I' | 'L' => out.push('1'),
            'O' => out.push('0'),
            _ => out.push(ch),
        }
    }
    out
}

pub fn is_valid_party_code(code: &str) -> bool {
    code.len() == CODE_LENGTH && code.bytes().all(|b| CODE_ALPHABET.contains(&b))
}

pub fn generate_random_token(len_bytes: usize) -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(1);
    let mut state = (SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0x9E37_79B9_7F4A_7C15))
        ^ (std::process::id() as u64).wrapping_mul(0xBF58_476D_1CE4_E5B9)
        ^ COUNTER.fetch_add(1, Ordering::Relaxed).wrapping_mul(0x94D0_49BB_1331_11EB);
    let mut out = String::with_capacity(len_bytes * 2);
    for _ in 0..len_bytes {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        out.push_str(&format!("{:02x}", (state & 0xFF) as u8));
    }
    out
}

pub fn generate_party_code() -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(7);
    let mut seed = (SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(1))
        ^ COUNTER.fetch_add(1, Ordering::Relaxed).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    let mut out = String::with_capacity(CODE_LENGTH);
    for _ in 0..CODE_LENGTH {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let idx = ((seed >> 32) as usize) % CODE_ALPHABET.len();
        out.push(CODE_ALPHABET[idx] as char);
    }
    out
}

// ── Client NTP ServerClock (Smallest-RTT Winner) ───────────────────────────

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerClockState {
    pub offset_ms: i64,
    pub best_rtt_ms: Option<i64>,
    pub sample_count: u32,
}

impl ServerClockState {
    pub fn record_sample(&mut self, t0_monotonic_ms: i64, server_ms: i64, t1_monotonic_ms: i64) {
        let rtt = (t1_monotonic_ms - t0_monotonic_ms).max(0);
        let midpoint = t0_monotonic_ms + rtt / 2;
        let sample_offset = server_ms - midpoint;
        self.sample_count = self.sample_count.saturating_add(1);
        match self.best_rtt_ms {
            None => {
                self.best_rtt_ms = Some(rtt);
                self.offset_ms = sample_offset;
            }
            Some(best) if rtt <= best || (rtt <= best + 40 && (sample_offset - self.offset_ms).abs() < 200) => {
                if rtt <= best {
                    self.best_rtt_ms = Some(rtt);
                }
                self.offset_ms = sample_offset;
            }
            _ => {}
        }
    }

    pub fn server_now_ms(&self) -> i64 {
        monotonic_ms() + self.offset_ms
    }

    /// Computes true party playhead position (`positionMs + max(0, serverNow - anchorMs)` when playing).
    /// Handles 350ms future play-lead anchors cleanly without running backwards.
    pub fn party_position_ms(&self, playback: &PartyPlayback) -> i64 {
        if !playback.is_playing {
            return playback.position_ms.max(0);
        }
        let elapsed = (self.server_now_ms() - playback.anchor_ms).max(0);
        (playback.position_ms + elapsed).max(0)
    }
}

// ── Protocol Wire Structs (100% compatible with BitChord Go server) ─────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PartyTrack {
    pub video_id: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub thumbnail_url: Option<String>,
    #[serde(default)]
    pub duration_ms: i64,
    #[serde(default)]
    pub from_autoplay: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyMember {
    pub id: String,
    pub user_id: String,
    pub device_id: String,
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub is_host: bool,
    #[serde(default)]
    pub connected: bool,
    #[serde(default)]
    pub joined_at_ms: i64,
    #[serde(default)]
    pub last_seen_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PartyPlayback {
    #[serde(default)]
    pub seq: i64,
    #[serde(default)]
    pub track: Option<PartyTrack>,
    #[serde(default)]
    pub queue_seq: i64,
    #[serde(default)]
    pub queue_length: usize,
    #[serde(default = "default_neg_one")]
    pub queue_index: i64,
    #[serde(default)]
    pub is_playing: bool,
    #[serde(default)]
    pub position_ms: i64,
    #[serde(default)]
    pub anchor_ms: i64,
    #[serde(default)]
    pub effective_position_ms: i64,
    #[serde(default)]
    pub updated_by: Option<String>,
    #[serde(default)]
    pub started_by: Option<String>,
    #[serde(default)]
    pub started_by_name: Option<String>,
    #[serde(default)]
    pub autoplay_enabled: bool,
    #[serde(default)]
    pub updated_at_ms: i64,
}

fn default_neg_one() -> i64 {
    -1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyQueue {
    #[serde(default)]
    pub seq: i64,
    #[serde(default = "default_neg_one")]
    pub index: i64,
    #[serde(default)]
    pub items: Vec<PartyTrack>,
}

impl Default for PartyQueue {
    fn default() -> Self {
        Self {
            seq: 0,
            index: -1,
            items: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PartySnapshot {
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub created_at_ms: i64,
    #[serde(default = "default_max_members")]
    pub max_members: usize,
    #[serde(default)]
    pub host_only_control: bool,
    #[serde(default)]
    pub members: Vec<PartyMember>,
    #[serde(default)]
    pub playback: PartyPlayback,
    #[serde(default)]
    pub queue: PartyQueue,
    #[serde(default)]
    pub server_ms: i64,
}

fn default_max_members() -> usize {
    5
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyMembership {
    pub code: String,
    pub token: String,
    pub you: PartyMember,
    pub party: PartySnapshot,
    #[serde(default)]
    pub server_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyActivity {
    pub action: String,
    pub by: String,
    pub at_ms: i64,
    #[serde(default)]
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinPartyRequest {
    pub user_id: String,
    pub device_id: String,
    pub display_name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avatar_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_members: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub autoplay_enabled: Option<bool>,
}

// ── Native Rust Host Party Server (Axum + WebSocket) ───────────────────────

struct ServerParty {
    code: String,
    created_at_ms: i64,
    max_members: usize,
    host_only_control: bool,
    members: Vec<ServerMember>,
    playback: PartyPlayback,
    queue: PartyQueue,
    tx: broadcast::Sender<String>,
}

#[derive(Clone)]
struct ServerMember {
    member: PartyMember,
    token: String,
}

impl ServerParty {
    fn effective_position_at(&self, now_ms: i64) -> i64 {
        if !self.playback.is_playing {
            return self.playback.position_ms.max(0);
        }
        (self.playback.position_ms + (now_ms - self.playback.anchor_ms).max(0)).max(0)
    }

    fn snapshot(&self, now_ms: i64) -> PartySnapshot {
        let mut pb = self.playback.clone();
        pb.effective_position_ms = self.effective_position_at(now_ms);
        PartySnapshot {
            code: self.code.clone(),
            created_at_ms: self.created_at_ms,
            max_members: self.max_members,
            host_only_control: self.host_only_control,
            members: self.members.iter().map(|m| m.member.clone()).collect(),
            playback: pb,
            queue: self.queue.clone(),
            server_ms: now_ms,
        }
    }

    fn state_frame(&self, now_ms: i64) -> String {
        let mut pb = self.playback.clone();
        pb.effective_position_ms = self.effective_position_at(now_ms);
        json!({
            "type": "state",
            "playback": pb,
            "serverMs": now_ms
        })
        .to_string()
    }

    fn queue_frame(&self, now_ms: i64) -> String {
        json!({
            "type": "queue",
            "queue": self.queue,
            "serverMs": now_ms
        })
        .to_string()
    }

    fn members_frame(&self, now_ms: i64) -> String {
        let members: Vec<&PartyMember> = self.members.iter().map(|m| &m.member).collect();
        json!({
            "type": "members",
            "members": members,
            "maxMembers": self.max_members,
            "hostOnlyControl": self.host_only_control,
            "serverMs": now_ms
        })
        .to_string()
    }

    fn member_by_token(&self, token: &str) -> Option<&ServerMember> {
        self.members.iter().find(|m| m.token == token)
    }

    fn ensure_host_invariant(&mut self) {
        if !self.members.is_empty() && !self.members.iter().any(|m| m.member.is_host) {
            self.members[0].member.is_host = true;
        }
    }
}

#[derive(Clone)]
struct HostServerState {
    parties: Arc<RwLock<HashMap<String, Arc<Mutex<ServerParty>>>>>,
}

pub struct PartyHostServer {
    port: u16,
    lan_ip: String,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalHostStatus {
    pub running: bool,
    pub url: Option<String>,
    pub lan_url: Option<String>,
    pub port: Option<u16>,
}

fn detect_lan_ip() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(local) = sock.local_addr() {
                return local.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

impl PartyHostServer {
    pub async fn start(bind_port: u16) -> Result<Self, String> {
        let state = HostServerState {
            parties: Arc::new(RwLock::new(HashMap::new())),
        };
        let app = Router::new()
            .route("/healthz", get(|| async { Json(json!({"ok": true, "engine": "fungchord-rust"})) }))
            .route("/api/time", get(|| async { Json(json!({"serverMs": monotonic_now_ms()})) }))
            .route("/api/parties", post(host_create_party))
            .route("/api/parties/{code}/join", post(host_join_party))
            .route("/api/parties/{code}", get(host_get_party))
            .route("/api/parties/{code}/leave", post(host_leave_party))
            .route("/ws/parties/{code}", get(host_ws_upgrade))
            .with_state(state.clone());

        let addr_str = format!("0.0.0.0:{bind_port}");
        let listener = tokio::net::TcpListener::bind(&addr_str)
            .await
            .or_else(|_| std::net::TcpListener::bind("0.0.0.0:0").and_then(|l| {
                l.set_nonblocking(true)?;
                tokio::net::TcpListener::from_std(l)
            }))
            .map_err(|e| format!("Failed binding Listen Together host port: {e}"))?;

        let local_addr: SocketAddr = listener
            .local_addr()
            .map_err(|e| format!("Local addr error: {e}"))?;
        let port = local_addr.port();
        let lan_ip = detect_lan_ip();
        let (shutdown_tx, shutdown_rx) = oneshot::channel();
        let heartbeat_state = state.clone();

        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_millis(HEARTBEAT_INTERVAL_MS));
            loop {
                ticker.tick().await;
                let now = monotonic_now_ms();
                let snapshot_list: Vec<Arc<Mutex<ServerParty>>> = {
                    heartbeat_state.parties.read().await.values().cloned().collect()
                };
                for party_arc in snapshot_list {
                    let guard = party_arc.lock().await;
                    if guard.members.iter().any(|m| m.member.connected) {
                        let _ = guard.tx.send(guard.state_frame(now));
                    }
                }
            }
        });

        tokio::spawn(async move {
            let server = axum::serve(listener, app).with_graceful_shutdown(async {
                let _ = shutdown_rx.await;
            });
            if let Err(err) = server.await {
                warn!("FungChord Listen Together host server stopped: {err}");
            }
        });

        info!("FungChord Rust Listen Together host running on http://{lan_ip}:{port}");
        Ok(Self {
            port,
            lan_ip,
            shutdown_tx: Some(shutdown_tx),
        })
    }

    pub fn status(&self) -> LocalHostStatus {
        LocalHostStatus {
            running: true,
            url: Some(format!("http://127.0.0.1:{}", self.port)),
            lan_url: Some(format!("http://{}:{}", self.lan_ip, self.port)),
            port: Some(self.port),
        }
    }
}

impl Drop for PartyHostServer {
    fn drop(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
}

fn extract_bearer_or_ws_token(headers: &HeaderMap) -> Option<String> {
    if let Some(auth) = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()) {
        if let Some(tok) = auth.strip_prefix("Bearer ").or_else(|| auth.strip_prefix("bearer ")) {
            let trimmed = tok.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    if let Some(proto) = headers
        .get("sec-websocket-protocol")
        .and_then(|v| v.to_str().ok())
    {
        for part in proto.split(',') {
            let trimmed = part.trim();
            if let Some(tok) = trimmed.strip_prefix("bitchord.token.") {
                if !tok.is_empty() {
                    return Some(tok.to_string());
                }
            }
        }
    }
    None
}

async fn host_create_party(
    State(state): State<HostServerState>,
    Json(req): Json<JoinPartyRequest>,
) -> impl IntoResponse {
    let display = req.display_name.trim();
    if req.user_id.trim().is_empty() || req.device_id.trim().is_empty() || display.is_empty() {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(json!({"error": "invalid_identity", "message": "Missing userId, deviceId, or displayName"})),
        );
    }

    let now = monotonic_now_ms();
    let code = {
        let map = state.parties.read().await;
        let mut candidate = generate_party_code();
        while map.contains_key(&candidate) {
            candidate = generate_party_code();
        }
        candidate
    };
    let token = generate_random_token(24);
    let member_id = generate_random_token(8);
    let you = PartyMember {
        id: member_id,
        user_id: req.user_id.trim().to_string(),
        device_id: req.device_id.trim().to_string(),
        display_name: display.to_string(),
        avatar_url: req.avatar_url,
        is_host: true,
        connected: false,
        joined_at_ms: now,
        last_seen_ms: now,
    };
    let (tx, _) = broadcast::channel(64);
    let max_m = req.max_members.unwrap_or(5).clamp(2, 10);
    let party = ServerParty {
        code: code.clone(),
        created_at_ms: now,
        max_members: max_m,
        host_only_control: false,
        members: vec![ServerMember {
            member: you.clone(),
            token: token.clone(),
        }],
        playback: PartyPlayback {
            autoplay_enabled: req.autoplay_enabled.unwrap_or(true),
            updated_at_ms: now,
            ..PartyPlayback::default()
        },
        queue: PartyQueue::default(),
        tx,
    };
    let snap = party.snapshot(now);
    state
        .parties
        .write()
        .await
        .insert(code.clone(), Arc::new(Mutex::new(party)));

    (
        StatusCode::CREATED,
        Json(json!({
            "code": code,
            "token": token,
            "you": you,
            "party": snap,
            "serverMs": now
        })),
    )
}

async fn host_join_party(
    State(state): State<HostServerState>,
    Path(raw_code): Path<String>,
    Json(req): Json<JoinPartyRequest>,
) -> impl IntoResponse {
    let code = normalize_party_code(&raw_code);
    let Some(party_arc) = state.parties.read().await.get(&code).cloned() else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({"error": "not_found", "message": "Party not found"})),
        );
    };
    let display = req.display_name.trim();
    if req.user_id.trim().is_empty() || req.device_id.trim().is_empty() || display.is_empty() {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(json!({"error": "invalid_identity", "message": "Missing identity"})),
        );
    }

    let now = monotonic_now_ms();
    let mut guard = party_arc.lock().await;
    if let Some(existing) = guard
        .members
        .iter_mut()
        .find(|m| m.member.device_id == req.device_id.trim())
    {
        existing.member.display_name = display.to_string();
        existing.member.last_seen_ms = now;
        let tok = existing.token.clone();
        let you = existing.member.clone();
        let snap = guard.snapshot(now);
        return (
            StatusCode::OK,
            Json(json!({
                "code": code,
                "token": tok,
                "you": you,
                "party": snap,
                "serverMs": now
            })),
        );
    }

    if guard.members.len() >= guard.max_members {
        return (
            StatusCode::CONFLICT,
            Json(json!({"error": "party_full", "message": "Party is full"})),
        );
    }

    let token = generate_random_token(24);
    let you = PartyMember {
        id: generate_random_token(8),
        user_id: req.user_id.trim().to_string(),
        device_id: req.device_id.trim().to_string(),
        display_name: display.to_string(),
        avatar_url: req.avatar_url,
        is_host: false,
        connected: false,
        joined_at_ms: now,
        last_seen_ms: now,
    };
    guard.members.push(ServerMember {
        member: you.clone(),
        token: token.clone(),
    });
    let _ = guard.tx.send(guard.members_frame(now));
    let snap = guard.snapshot(now);

    (
        StatusCode::OK,
        Json(json!({
            "code": code,
            "token": token,
            "you": you,
            "party": snap,
            "serverMs": now
        })),
    )
}

async fn host_get_party(
    State(state): State<HostServerState>,
    Path(raw_code): Path<String>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let code = normalize_party_code(&raw_code);
    let Some(token) = extract_bearer_or_ws_token(&headers) else {
        return (StatusCode::UNAUTHORIZED, Json(json!({"error": "unauthorized"})));
    };
    let Some(party_arc) = state.parties.read().await.get(&code).cloned() else {
        return (StatusCode::NOT_FOUND, Json(json!({"error": "not_found"})));
    };
    let guard = party_arc.lock().await;
    if guard.member_by_token(&token).is_none() {
        return (StatusCode::UNAUTHORIZED, Json(json!({"error": "unauthorized"})));
    }
    (StatusCode::OK, Json(json!(guard.snapshot(monotonic_now_ms()))))
}

async fn host_leave_party(
    State(state): State<HostServerState>,
    Path(raw_code): Path<String>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let code = normalize_party_code(&raw_code);
    let Some(token) = extract_bearer_or_ws_token(&headers) else {
        return (StatusCode::UNAUTHORIZED, Json(json!({"error": "unauthorized"})));
    };
    let Some(party_arc) = state.parties.read().await.get(&code).cloned() else {
        return (StatusCode::NOT_FOUND, Json(json!({"error": "not_found"})));
    };
    let empty_now = {
        let now = monotonic_now_ms();
        let mut guard = party_arc.lock().await;
        guard.members.retain(|m| m.token != token);
        guard.ensure_host_invariant();
        let _ = guard.tx.send(guard.members_frame(now));
        guard.members.is_empty()
    };
    if empty_now {
        state.parties.write().await.remove(&code);
    }
    (StatusCode::OK, Json(json!({"ok": true})))
}

async fn host_ws_upgrade(
    State(state): State<HostServerState>,
    Path(raw_code): Path<String>,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    let code = normalize_party_code(&raw_code);
    let Some(token) = extract_bearer_or_ws_token(&headers) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    let Some(party_arc) = state.parties.read().await.get(&code).cloned() else {
        return StatusCode::NOT_FOUND.into_response();
    };
    {
        let guard = party_arc.lock().await;
        if guard.member_by_token(&token).is_none() {
            return StatusCode::UNAUTHORIZED.into_response();
        }
    }
    let has_subproto = headers
        .get("sec-websocket-protocol")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|s| s.contains("bitchord.v1"));

    let mut builder = ws;
    if has_subproto {
        builder = builder.protocols(["bitchord.v1"]);
    }
    builder.on_upgrade(move |socket| handle_host_ws(state, party_arc, code, token, socket))
}

async fn handle_host_ws(
    state: HostServerState,
    party_arc: Arc<Mutex<ServerParty>>,
    code: String,
    token: String,
    socket: WebSocket,
) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let mut rx = {
        let now = monotonic_now_ms();
        let mut guard = party_arc.lock().await;
        if let Some(m) = guard.members.iter_mut().find(|m| m.token == token) {
            m.member.connected = true;
            m.member.last_seen_ms = now;
        }
        let you = guard
            .member_by_token(&token)
            .map(|m| m.member.clone());
        let welcome = json!({
            "type": "welcome",
            "you": you,
            "party": guard.snapshot(now),
            "serverMs": now
        })
        .to_string();
        let _ = guard.tx.send(guard.members_frame(now));
        let rx = guard.tx.subscribe();
        drop(guard);
        if ws_tx.send(AxumWsMessage::Text(welcome.into())).await.is_err() {
            return;
        }
        rx
    };

    let (direct_tx, mut direct_rx) = mpsc::channel::<String>(32);

    let send_task = tokio::spawn(async move {
        loop {
            tokio::select! {
                Ok(msg) = rx.recv() => {
                    if ws_tx.send(AxumWsMessage::Text(msg.into())).await.is_err() {
                        break;
                    }
                }
                Some(msg) = direct_rx.recv() => {
                    if ws_tx.send(AxumWsMessage::Text(msg.into())).await.is_err() {
                        break;
                    }
                }
                else => break,
            }
        }
    });

    while let Some(Ok(frame)) = ws_rx.next().await {
        let AxumWsMessage::Text(txt) = frame else {
            continue;
        };
        let Ok(v) = serde_json::from_str::<Value>(&txt) else {
            continue;
        };
        let frame_type = v.get("type").and_then(|s| s.as_str()).unwrap_or("");
        let now = monotonic_now_ms();

        match frame_type {
            "ping" => {
                let client_ms = v.get("clientMs").and_then(|n| n.as_i64()).unwrap_or(0);
                let pong = json!({
                    "type": "pong",
                    "clientMs": client_ms,
                    "serverMs": now
                })
                .to_string();
                let _ = direct_tx.send(pong).await;
            }
            "sync" => {
                let guard = party_arc.lock().await;
                let _ = direct_tx.send(guard.state_frame(now)).await;
            }
            "syncQueue" => {
                let guard = party_arc.lock().await;
                let _ = direct_tx.send(guard.queue_frame(now)).await;
            }
            "control" => {
                let action = v.get("action").and_then(|a| a.as_str()).unwrap_or("");
                let mut guard = party_arc.lock().await;
                let Some(actor) = guard.member_by_token(&token).map(|m| m.member.clone()) else {
                    continue;
                };
                let host_only_err = (action == "kick"
                    || action == "setMaxMembers"
                    || action == "setHostOnlyControl"
                    || guard.host_only_control)
                    && !actor.is_host;
                if host_only_err {
                    let err_msg = json!({
                        "type": "error",
                        "error": "host_only",
                        "message": "Only the host can control this party"
                    })
                    .to_string();
                    let _ = direct_tx.send(err_msg).await;
                    continue;
                }

                let mut send_queue = false;
                let mut send_members = false;
                let mut send_state = false;
                let mut activity_detail = String::new();

                match action {
                    "play" => {
                        let pos = v
                            .get("positionMs")
                            .and_then(|n| n.as_i64())
                            .unwrap_or_else(|| guard.effective_position_at(now));
                        guard.playback.position_ms = pos.max(0);
                        guard.playback.anchor_ms = now + PLAY_LEAD_MS;
                        guard.playback.is_playing = true;
                        guard.playback.seq += 1;
                        guard.playback.updated_by = Some(actor.id.clone());
                        guard.playback.updated_at_ms = now;
                        send_state = true;
                        activity_detail = "Started playback".to_string();
                    }
                    "pause" => {
                        let pos = v
                            .get("positionMs")
                            .and_then(|n| n.as_i64())
                            .unwrap_or_else(|| guard.effective_position_at(now));
                        guard.playback.position_ms = pos.max(0);
                        guard.playback.anchor_ms = now;
                        guard.playback.is_playing = false;
                        guard.playback.seq += 1;
                        guard.playback.updated_by = Some(actor.id.clone());
                        guard.playback.updated_at_ms = now;
                        send_state = true;
                        activity_detail = "Paused playback".to_string();
                    }
                    "seek" => {
                        if let Some(pos) = v.get("positionMs").and_then(|n| n.as_i64()) {
                            guard.playback.position_ms = pos.max(0);
                            guard.playback.anchor_ms = if guard.playback.is_playing {
                                now + PLAY_LEAD_MS
                            } else {
                                now
                            };
                            guard.playback.seq += 1;
                            guard.playback.updated_by = Some(actor.id.clone());
                            guard.playback.updated_at_ms = now;
                            send_state = true;
                            activity_detail = "Seeked playback".to_string();
                        }
                    }
                    "setTrack" => {
                        if let Some(trk_val) = v.get("track") {
                            if let Ok(track) = serde_json::from_value::<PartyTrack>(trk_val.clone()) {
                                let pos = v.get("positionMs").and_then(|n| n.as_i64()).unwrap_or(0).max(0);
                                let playing = v.get("isPlaying").and_then(|b| b.as_bool()).unwrap_or(true);
                                activity_detail = format!("Changed the song to \"{}\"", track.title);
                                if let Some(idx) = guard.queue.items.iter().position(|t| t.video_id == track.video_id) {
                                    guard.queue.index = idx as i64;
                                } else {
                                    guard.queue.items.push(track.clone());
                                    guard.queue.index = (guard.queue.items.len() as i64) - 1;
                                    guard.queue.seq += 1;
                                    send_queue = true;
                                }
                                guard.playback.track = Some(track);
                                guard.playback.queue_index = guard.queue.index;
                                guard.playback.queue_length = guard.queue.items.len();
                                guard.playback.queue_seq = guard.queue.seq;
                                guard.playback.position_ms = pos;
                                guard.playback.is_playing = playing;
                                guard.playback.anchor_ms = if playing { now + PLAY_LEAD_MS } else { now };
                                guard.playback.seq += 1;
                                guard.playback.updated_by = Some(actor.id.clone());
                                guard.playback.started_by = Some(actor.id.clone());
                                guard.playback.started_by_name = Some(actor.display_name.clone());
                                guard.playback.updated_at_ms = now;
                                send_state = true;
                            }
                        }
                    }
                    "setQueue" => {
                        if let Some(q_val) = v.get("queue") {
                            if let Ok(mut items) = serde_json::from_value::<Vec<PartyTrack>>(q_val.clone()) {
                                if items.len() > MAX_UPCOMING_QUEUE + 1 {
                                    items.truncate(MAX_UPCOMING_QUEUE + 1);
                                }
                                let idx = v.get("queueIndex").and_then(|n| n.as_i64()).unwrap_or(0);
                                let clamped = if items.is_empty() {
                                    -1
                                } else {
                                    idx.clamp(0, (items.len() as i64) - 1)
                                };
                                guard.queue.items = items;
                                guard.queue.index = clamped;
                                guard.queue.seq += 1;
                                guard.playback.queue_seq = guard.queue.seq;
                                guard.playback.queue_index = clamped;
                                guard.playback.queue_length = guard.queue.items.len();
                                if clamped >= 0 {
                                    guard.playback.track = guard.queue.items.get(clamped as usize).cloned();
                                }
                                guard.playback.seq += 1;
                                send_queue = true;
                                send_state = true;
                                activity_detail = format!("Updated queue ({} tracks)", guard.queue.items.len());
                            }
                        }
                    }
                    "queueAdd" => {
                        if let Some(trks) = v.get("tracks") {
                            if let Ok(incoming) = serde_json::from_value::<Vec<PartyTrack>>(trks.clone()) {
                                let upcoming_start = if guard.queue.index >= 0 {
                                    (guard.queue.index as usize + 1).min(guard.queue.items.len())
                                } else {
                                    0
                                };
                                let existing_upcoming: HashSet<String> = guard.queue.items[upcoming_start..]
                                    .iter()
                                    .map(|t| t.video_id.clone())
                                    .collect();
                                let play_next = v.get("playNext").and_then(|b| b.as_bool()).unwrap_or(false);
                                let mut added = 0usize;
                                for t in incoming {
                                    let upcoming_count = guard.queue.items.len().saturating_sub(upcoming_start);
                                    if upcoming_count >= MAX_UPCOMING_QUEUE {
                                        break;
                                    }
                                    if t.from_autoplay && existing_upcoming.contains(&t.video_id) {
                                        continue;
                                    }
                                    if play_next && upcoming_start <= guard.queue.items.len() {
                                        guard.queue.items.insert(upcoming_start + added, t);
                                    } else {
                                        guard.queue.items.push(t);
                                    }
                                    added += 1;
                                }
                                if added > 0 {
                                    guard.queue.seq += 1;
                                    guard.playback.queue_seq = guard.queue.seq;
                                    guard.playback.queue_length = guard.queue.items.len();
                                    guard.playback.seq += 1;
                                    send_queue = true;
                                    send_state = true;
                                    activity_detail = format!("Added {added} track(s) to queue");
                                }
                            }
                        }
                    }
                    "next" => {
                        if (guard.queue.index + 1) < (guard.queue.items.len() as i64) {
                            guard.queue.index += 1;
                            let track = guard.queue.items[guard.queue.index as usize].clone();
                            activity_detail = format!("Skipped to \"{}\"", track.title);
                            guard.playback.track = Some(track);
                            guard.playback.queue_index = guard.queue.index;
                            guard.playback.position_ms = 0;
                            guard.playback.is_playing = true;
                            guard.playback.anchor_ms = now + PLAY_LEAD_MS;
                            guard.playback.seq += 1;
                            guard.playback.started_by = Some(actor.id.clone());
                            guard.playback.started_by_name = Some(actor.display_name.clone());
                            guard.playback.updated_by = Some(actor.id.clone());
                            guard.playback.updated_at_ms = now;
                            send_state = true;
                        }
                    }
                    "previous" => {
                        if guard.queue.index > 0 {
                            guard.queue.index -= 1;
                            let track = guard.queue.items[guard.queue.index as usize].clone();
                            activity_detail = format!("Went back to \"{}\"", track.title);
                            guard.playback.track = Some(track);
                            guard.playback.queue_index = guard.queue.index;
                            guard.playback.position_ms = 0;
                            guard.playback.is_playing = true;
                            guard.playback.anchor_ms = now + PLAY_LEAD_MS;
                            guard.playback.seq += 1;
                            guard.playback.started_by = Some(actor.id.clone());
                            guard.playback.started_by_name = Some(actor.display_name.clone());
                            guard.playback.updated_by = Some(actor.id.clone());
                            guard.playback.updated_at_ms = now;
                            send_state = true;
                        }
                    }
                    "setHostOnlyControl" => {
                        let enabled = v.get("enabled").and_then(|b| b.as_bool()).unwrap_or(false);
                        guard.host_only_control = enabled;
                        send_members = true;
                        activity_detail = if enabled {
                            "Enabled host-only control".to_string()
                        } else {
                            "Allowed everyone to control".to_string()
                        };
                    }
                    "kick" => {
                        if let Some(target_id) = v.get("memberId").and_then(|s| s.as_str()) {
                            guard.members.retain(|m| m.member.id != target_id || m.token == token);
                            send_members = true;
                            activity_detail = "Removed a listener from the party".to_string();
                        }
                    }
                    _ => {}
                }

                // Queue travels BEFORE state so no client ever holds a stale queue index
                if send_queue {
                    let _ = guard.tx.send(guard.queue_frame(now));
                }
                if send_members {
                    let _ = guard.tx.send(guard.members_frame(now));
                }
                if send_state {
                    let _ = guard.tx.send(guard.state_frame(now));
                }
                if !activity_detail.is_empty() {
                    let act = json!({
                        "type": "activity",
                        "action": action,
                        "by": actor.display_name,
                        "detail": activity_detail,
                        "atMs": now
                    })
                    .to_string();
                    let _ = guard.tx.send(act);
                }
            }
            _ => {}
        }
    }

    send_task.abort();
    {
        let now = monotonic_now_ms();
        let mut guard = party_arc.lock().await;
        if let Some(m) = guard.members.iter_mut().find(|m| m.token == token) {
            m.member.connected = false;
            m.member.last_seen_ms = now;
        }
        let _ = guard.tx.send(guard.members_frame(now));
        let _ = state;
        let _ = code;
    }
}

// ── Native Rust WebSocket + REST Client for Listen Together ────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartySessionView {
    pub active: bool,
    pub connected: bool,
    pub server_url: String,
    pub code: Option<String>,
    pub you: Option<PartyMember>,
    pub party: Option<PartySnapshot>,
    pub clock: ServerClockState,
    pub computed_position_ms: i64,
    pub activities: Vec<PartyActivity>,
    pub last_error: Option<String>,
}

struct ActivePartyClient {
    server_url: String,
    code: String,
    token: String,
    you: PartyMember,
    party: PartySnapshot,
    clock: ServerClockState,
    activities: Vec<PartyActivity>,
    connected: bool,
    last_error: Option<String>,
    last_applied_seq: i64,
    ws_out_tx: mpsc::Sender<String>,
    stop_flag: Arc<AtomicBool>,
}

pub struct ListenTogetherClient {
    http: reqwest::Client,
    session: Arc<RwLock<Option<ActivePartyClient>>>,
}

impl ListenTogetherClient {
    pub fn new(http: reqwest::Client) -> Self {
        Self {
            http,
            session: Arc::new(RwLock::new(None)),
        }
    }

    pub async fn status(&self) -> PartySessionView {
        let guard = self.session.read().await;
        match guard.as_ref() {
            None => PartySessionView {
                active: false,
                connected: false,
                server_url: DEFAULT_SERVER_URL.to_string(),
                code: None,
                you: None,
                party: None,
                clock: ServerClockState::default(),
                computed_position_ms: 0,
                activities: Vec::new(),
                last_error: None,
            },
            Some(s) => {
                let computed = s.clock.party_position_ms(&s.party.playback);
                PartySessionView {
                    active: true,
                    connected: s.connected,
                    server_url: s.server_url.clone(),
                    code: Some(s.code.clone()),
                    you: Some(s.you.clone()),
                    party: Some(s.party.clone()),
                    clock: s.clock.clone(),
                    computed_position_ms: computed,
                    activities: s.activities.clone(),
                    last_error: s.last_error.clone(),
                }
            }
        }
    }

    pub async fn create_and_connect<F>(
        &self,
        raw_server_url: &str,
        req: JoinPartyRequest,
        on_update: F,
    ) -> Result<PartySessionView, String>
    where
        F: Fn(PartySessionView) + Send + Sync + 'static,
    {
        self.leave().await;
        let base = normalize_server_base(raw_server_url)?;
        let resp = self
            .http
            .post(format!("{base}/api/parties"))
            .timeout(Duration::from_secs(12))
            .json(&req)
            .send()
            .await
            .map_err(|e| format!("Failed connecting to party server: {e}"))?;

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let txt = resp.text().await.unwrap_or_default();
            return Err(format!("Create party failed (HTTP {status}): {txt}"));
        }

        let membership: PartyMembership = resp
            .json()
            .await
            .map_err(|e| format!("Invalid create response: {e}"))?;
        self.connect_membership(base, membership, on_update).await
    }

    pub async fn join_and_connect<F>(
        &self,
        raw_server_url: &str,
        raw_code: &str,
        req: JoinPartyRequest,
        on_update: F,
    ) -> Result<PartySessionView, String>
    where
        F: Fn(PartySessionView) + Send + Sync + 'static,
    {
        self.leave().await;
        let base = normalize_server_base(raw_server_url)?;
        let code = normalize_party_code(raw_code);
        if !is_valid_party_code(&code) {
            return Err("Party code must be 6 letters/digits".to_string());
        }
        let resp = self
            .http
            .post(format!("{base}/api/parties/{code}/join"))
            .timeout(Duration::from_secs(12))
            .json(&req)
            .send()
            .await
            .map_err(|e| format!("Failed connecting to party server: {e}"))?;

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let txt = resp.text().await.unwrap_or_default();
            let friendly = match status {
                404 => "Party not found or expired".to_string(),
                409 => "Party is full".to_string(),
                _ => format!("Join failed (HTTP {status}): {txt}"),
            };
            return Err(friendly);
        }

        let membership: PartyMembership = resp
            .json()
            .await
            .map_err(|e| format!("Invalid join response: {e}"))?;
        self.connect_membership(base, membership, on_update).await
    }

    async fn connect_membership<F>(
        &self,
        base: String,
        membership: PartyMembership,
        on_update: F,
    ) -> Result<PartySessionView, String>
    where
        F: Fn(PartySessionView) + Send + Sync + 'static,
    {
        let ws_base = if let Some(rest) = base.strip_prefix("https://") {
            format!("wss://{rest}")
        } else if let Some(rest) = base.strip_prefix("http://") {
            format!("ws://{rest}")
        } else {
            return Err("Invalid server URL scheme".to_string());
        };
        let ws_url = format!("{ws_base}/ws/parties/{}", membership.code);

        let mut ws_req = ws_url
            .into_client_request()
            .map_err(|e| format!("Invalid WebSocket URL: {e}"))?;
        ws_req.headers_mut().insert(
            "Authorization",
            format!("Bearer {}", membership.token)
                .parse()
                .map_err(|_| "Invalid auth token header")?,
        );

        let (ws_stream, _) = connect_async(ws_req)
            .await
            .map_err(|e| format!("Party WebSocket connect failed: {e}"))?;

        let (mut ws_sink, mut ws_stream_rx) = ws_stream.split();
        let (tx, mut rx) = mpsc::channel::<String>(64);
        let stop_flag = Arc::new(AtomicBool::new(false));
        let stop_ws = Arc::clone(&stop_flag);
        let stop_ping = Arc::clone(&stop_flag);

        let mut clock = ServerClockState::default();
        if membership.server_ms > 0 {
            let now_mono = monotonic_ms();
            clock.record_sample(now_mono, membership.server_ms, now_mono);
        }

        let seq = membership.party.playback.seq;
        {
            let mut guard = self.session.write().await;
            *guard = Some(ActivePartyClient {
                server_url: base,
                code: membership.code,
                token: membership.token,
                you: membership.you,
                party: membership.party,
                clock,
                activities: Vec::new(),
                connected: true,
                last_error: None,
                last_applied_seq: seq,
                ws_out_tx: tx.clone(),
                stop_flag: Arc::clone(&stop_flag),
            });
        }

        // Send an initial burst of 3 NTP clock pings so offset converges within ~50ms
        for i in 0..3 {
            let t0 = monotonic_ms();
            let _ = tx.send(json!({"type": "ping", "clientMs": t0 + (i * 0)}).to_string()).await;
        }

        // Periodic clock maintenance every 20s
        let ping_tx = tx.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(20));
            interval.tick().await;
            while !stop_ping.load(Ordering::Relaxed) {
                interval.tick().await;
                if stop_ping.load(Ordering::Relaxed) {
                    break;
                }
                let ping = json!({"type": "ping", "clientMs": monotonic_ms()}).to_string();
                if ping_tx.send(ping).await.is_err() {
                    break;
                }
            }
        });

        let session_arc = Arc::clone(&self.session);
        let on_update = Arc::new(on_update);
        let on_update_rx = Arc::clone(&on_update);

        // Writer + reader loop
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    biased;
                    Some(outbound) = rx.recv() => {
                        if stop_ws.load(Ordering::Relaxed) {
                            break;
                        }
                        if ws_sink.send(TsMessage::Text(outbound.into())).await.is_err() {
                            break;
                        }
                    }
                    incoming = ws_stream_rx.next() => {
                        match incoming {
                            Some(Ok(TsMessage::Text(txt))) => {
                                let t1 = monotonic_ms();
                                if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                                    handle_server_frame(&session_arc, &tx, &on_update_rx, v, t1).await;
                                }
                            }
                            Some(Ok(TsMessage::Close(_))) | None | Some(Err(_)) => {
                                let mut guard = session_arc.write().await;
                                if let Some(s) = guard.as_mut() {
                                    s.connected = false;
                                }
                                break;
                            }
                            _ => {}
                        }
                    }
                }
            }
            let _ = ws_sink.close().await;
        });

        let view = self.status().await;
        on_update(view.clone());
        Ok(view)
    }

    pub async fn send_control(&self, payload: Value) -> Result<(), String> {
        let tx = {
            let guard = self.session.read().await;
            let Some(s) = guard.as_ref() else {
                return Err("Not in a party".to_string());
            };
            s.ws_out_tx.clone()
        };
        tx.send(payload.to_string())
            .await
            .map_err(|_| "Party connection closed".to_string())
    }

    pub async fn leave(&self) {
        let removed = {
            let mut guard = self.session.write().await;
            guard.take()
        };
        if let Some(s) = removed {
            s.stop_flag.store(true, Ordering::Relaxed);
            let _ = self
                .http
                .post(format!("{}/api/parties/{}/leave", s.server_url, s.code))
                .timeout(Duration::from_secs(4))
                .header("Authorization", format!("Bearer {}", s.token))
                .send()
                .await;
        }
    }
}

async fn handle_server_frame<F>(
    session_arc: &Arc<RwLock<Option<ActivePartyClient>>>,
    tx: &mpsc::Sender<String>,
    on_update: &Arc<F>,
    v: Value,
    t1: i64,
) where
    F: Fn(PartySessionView) + Send + Sync + 'static,
{
    let frame_type = v.get("type").and_then(|t| t.as_str()).unwrap_or("");
    let mut need_queue_sync = false;
    let mut view_to_emit: Option<PartySessionView> = None;

    {
        let mut guard = session_arc.write().await;
        let Some(s) = guard.as_mut() else {
            return;
        };
        match frame_type {
            "pong" => {
                if let (Some(t0), Some(srv)) = (
                    v.get("clientMs").and_then(|n| n.as_i64()),
                    v.get("serverMs").and_then(|n| n.as_i64()),
                ) {
                    s.clock.record_sample(t0, srv, t1);
                }
            }
            "welcome" => {
                if let Some(srv) = v.get("serverMs").and_then(|n| n.as_i64()) {
                    s.clock.record_sample(t1, srv, t1);
                }
                if let Some(you) = v.get("you").and_then(|y| serde_json::from_value::<PartyMember>(y.clone()).ok()) {
                    s.you = you;
                }
                if let Some(party) = v.get("party").and_then(|p| serde_json::from_value::<PartySnapshot>(p.clone()).ok()) {
                    s.last_applied_seq = party.playback.seq;
                    s.party = party;
                }
                s.connected = true;
            }
            "state" => {
                if let Some(pb) = v
                    .get("playback")
                    .and_then(|p| serde_json::from_value::<PartyPlayback>(p.clone()).ok())
                {
                    if pb.seq > s.last_applied_seq {
                        s.last_applied_seq = pb.seq;
                        if pb.queue_seq > s.party.queue.seq {
                            need_queue_sync = true;
                        }
                        s.party.playback = pb;
                    }
                }
            }
            "queue" => {
                if let Some(q) = v
                    .get("queue")
                    .and_then(|qv| serde_json::from_value::<PartyQueue>(qv.clone()).ok())
                {
                    s.party.queue = q;
                }
            }
            "members" => {
                if let Some(members) = v
                    .get("members")
                    .and_then(|m| serde_json::from_value::<Vec<PartyMember>>(m.clone()).ok())
                {
                    s.party.members = members.clone();
                    if let Some(updated_you) = members.into_iter().find(|m| m.id == s.you.id) {
                        s.you = updated_you;
                    }
                }
                if let Some(max_m) = v.get("maxMembers").and_then(|n| n.as_u64()) {
                    s.party.max_members = max_m as usize;
                }
                if let Some(hoc) = v.get("hostOnlyControl").and_then(|b| b.as_bool()) {
                    s.party.host_only_control = hoc;
                }
            }
            "activity" => {
                if let Ok(act) = serde_json::from_value::<PartyActivity>(v.clone()) {
                    s.activities.insert(0, act);
                    s.activities.truncate(20);
                }
            }
            "error" => {
                let msg = v
                    .get("message")
                    .and_then(|m| m.as_str())
                    .unwrap_or("Party error")
                    .to_string();
                s.last_error = Some(msg);
            }
            "bye" => {
                let reason = v
                    .get("reason")
                    .and_then(|r| r.as_str())
                    .unwrap_or("closed");
                s.connected = false;
                s.last_error = Some(format!("Disconnected ({reason})"));
            }
            _ => {}
        }

        if frame_type != "pong" {
            let computed = s.clock.party_position_ms(&s.party.playback);
            view_to_emit = Some(PartySessionView {
                active: true,
                connected: s.connected,
                server_url: s.server_url.clone(),
                code: Some(s.code.clone()),
                you: Some(s.you.clone()),
                party: Some(s.party.clone()),
                clock: s.clock.clone(),
                computed_position_ms: computed,
                activities: s.activities.clone(),
                last_error: s.last_error.clone(),
            });
        }
    }

    if need_queue_sync {
        let _ = tx.send(json!({"type": "syncQueue"}).to_string()).await;
    }
    if let Some(view) = view_to_emit {
        debug!("Party update emitted: seq={:?}", view.party.as_ref().map(|p| p.playback.seq));
        on_update(view);
    }
}

pub fn normalize_server_base(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(DEFAULT_SERVER_URL.to_string());
    }
    let with_scheme = if trimmed.contains("://") {
        trimmed.to_string()
    } else if trimmed.starts_with("127.0.0.1") || trimmed.starts_with("localhost") || trimmed.starts_with("192.168.") || trimmed.starts_with("10.") {
        format!("http://{trimmed}")
    } else {
        format!("https://{trimmed}")
    };
    if !with_scheme.starts_with("http://") && !with_scheme.starts_with("https://") {
        return Err("Listen Together server URL must start with http:// or https://".to_string());
    }
    Ok(with_scheme)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_normalization_handles_confused_characters() {
        assert_eq!(normalize_party_code(" ab-c iol "), "ABC101");
        assert!(is_valid_party_code("ABC101"));
        assert!(!is_valid_party_code("AB12"));
        let code = generate_party_code();
        assert!(is_valid_party_code(&code));
    }

    #[test]
    fn server_clock_keeps_smallest_rtt_and_honors_play_lead() {
        let mut clock = ServerClockState::default();
        let t0 = monotonic_ms();
        // High RTT sample (offset off by +400)
        clock.record_sample(t0, t0 + 500, t0 + 300);
        // Tight RTT sample (0ms RTT -> exact offset 1000)
        let t1 = monotonic_ms();
        clock.record_sample(t1, t1 + 1000, t1 + 2);
        assert_eq!(clock.best_rtt_ms, Some(2));
        assert!((clock.offset_ms - 999).abs() <= 2);

        // Future anchor (350ms lead): position must hold steady rather than going negative
        let future_anchor = clock.server_now_ms() + 350;
        let pb = PartyPlayback {
            is_playing: true,
            position_ms: 42_000,
            anchor_ms: future_anchor,
            ..PartyPlayback::default()
        };
        assert_eq!(clock.party_position_ms(&pb), 42_000);
    }

    #[tokio::test]
    async fn rust_host_server_and_client_sync_end_to_end() {
        let host = PartyHostServer::start(0).await.unwrap();
        let url = host.status().url.unwrap();

        let client1 = ListenTogetherClient::new(reqwest::Client::new());
        let client2 = ListenTogetherClient::new(reqwest::Client::new());

        let created = client1
            .create_and_connect(
                &url,
                JoinPartyRequest {
                    user_id: "u1".to_string(),
                    device_id: "dev1".to_string(),
                    display_name: "Dafung".to_string(),
                    avatar_url: None,
                    max_members: Some(5),
                    autoplay_enabled: Some(true),
                },
                |_| {},
            )
            .await
            .unwrap();
        let code = created.code.clone().unwrap();
        assert!(is_valid_party_code(&code));

        let joined = client2
            .join_and_connect(
                &url,
                &code,
                JoinPartyRequest {
                    user_id: "u2".to_string(),
                    device_id: "dev2".to_string(),
                    display_name: "Teman".to_string(),
                    avatar_url: None,
                    max_members: None,
                    autoplay_enabled: None,
                },
                |_| {},
            )
            .await
            .unwrap();
        assert_eq!(joined.party.unwrap().members.len(), 2);

        // Client 1 changes track; client 2 receives it over WebSocket
        client1
            .send_control(json!({
                "type": "control",
                "action": "setTrack",
                "track": {
                    "videoId": "vid_test_1",
                    "title": "Track 8",
                    "artist": "The Jeblogs",
                    "durationMs": 225000,
                    "fromAutoplay": false
                },
                "positionMs": 0,
                "isPlaying": true
            }))
            .await
            .unwrap();

        tokio::time::sleep(Duration::from_millis(80)).await;
        let st2 = client2.status().await;
        assert_eq!(
            st2.party.as_ref().and_then(|p| p.playback.track.as_ref()).map(|t| t.title.as_str()),
            Some("Track 8")
        );

        client2.leave().await;
        client1.leave().await;
    }
}
