use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    http::{header, HeaderValue, StatusCode},
    response::{Html, IntoResponse},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    net::{IpAddr, SocketAddr, UdpSocket},
    sync::{
        atomic::{AtomicBool, AtomicU16, AtomicUsize, Ordering},
        Arc,
    },
};
use tokio::sync::{broadcast, mpsc, oneshot, Mutex, RwLock};
use tracing::{info, warn};

pub const DEFAULT_CROSS_CONTROL_PORT: u16 = 9753;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CrossQueueItem {
    pub video_id: String,
    pub title: String,
    pub artist: String,
    pub duration: Option<String>,
    pub thumbnail_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CrossControlPlaybackSnapshot {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub thumbnail_url: Option<String>,
    pub video_id: Option<String>,
    pub is_playing: bool,
    pub is_paused: bool,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub volume: f32,
    pub playback_speed: f32,
    #[serde(default)]
    pub queue: Vec<CrossQueueItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrossControlCommand {
    pub action: String,
    #[serde(default)]
    pub value: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrossControlStatus {
    pub running: bool,
    pub port: u16,
    pub urls: Vec<String>,
    pub connected_clients: usize,
    pub last_error: Option<String>,
}

struct CrossInner {
    snapshot: RwLock<CrossControlPlaybackSnapshot>,
    broadcast_tx: broadcast::Sender<String>,
    cmd_tx: mpsc::UnboundedSender<CrossControlCommand>,
    connected_clients: AtomicUsize,
}

struct RunningServer {
    port: u16,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

/// Native Rust Axum HTTP + WebSocket remote control server for phone/tablet on Wi-Fi
/// and BitChord Android Cross Control. Zero external runtime required.
pub struct CrossControlServer {
    inner: Arc<CrossInner>,
    running: AtomicBool,
    port: AtomicU16,
    last_error: Mutex<Option<String>>,
    handle: Mutex<Option<RunningServer>>,
}

impl CrossControlServer {
    pub fn new() -> (Arc<Self>, mpsc::UnboundedReceiver<CrossControlCommand>) {
        let (broadcast_tx, _) = broadcast::channel(64);
        let (cmd_tx, cmd_rx) = mpsc::unbounded_channel();
        let server = Arc::new(Self {
            inner: Arc::new(CrossInner {
                snapshot: RwLock::new(CrossControlPlaybackSnapshot::default()),
                broadcast_tx,
                cmd_tx,
                connected_clients: AtomicUsize::new(0),
            }),
            running: AtomicBool::new(false),
            port: AtomicU16::new(DEFAULT_CROSS_CONTROL_PORT),
            last_error: Mutex::new(None),
            handle: Mutex::new(None),
        });
        (server, cmd_rx)
    }

    pub async fn start(&self, requested_port: u16) -> Result<CrossControlStatus, String> {
        self.stop().await;
        let port = if requested_port == 0 {
            DEFAULT_CROSS_CONTROL_PORT
        } else {
            requested_port
        };

        let addr = SocketAddr::from(([0, 0, 0, 0], port));
        let listener = match tokio::net::TcpListener::bind(addr).await {
            Ok(l) => l,
            Err(err) => {
                let msg = format!("Could not bind port {port}: {err}");
                *self.last_error.lock().await = Some(msg.clone());
                return Err(msg);
            }
        };

        let bound_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
        let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();

        let router = Router::new()
            .route("/", get(serve_remote_ui))
            .route("/api/state", get(get_api_state))
            .route("/api/control", post(post_api_control))
            .route("/ws", get(ws_handler))
            .with_state(Arc::clone(&self.inner));

        self.port.store(bound_port, Ordering::Relaxed);
        self.running.store(true, Ordering::Release);
        *self.last_error.lock().await = None;

        tokio::spawn(async move {
            let _ = axum::serve(listener, router)
                .with_graceful_shutdown(async move {
                    let _ = shutdown_rx.await;
                })
                .await;
        });

        *self.handle.lock().await = Some(RunningServer {
            port: bound_port,
            shutdown_tx: Some(shutdown_tx),
        });

        info!("Cross Control LAN server listening on 0.0.0.0:{bound_port}");
        Ok(self.status().await)
    }

    pub async fn stop(&self) {
        if let Some(mut srv) = self.handle.lock().await.take() {
            if let Some(tx) = srv.shutdown_tx.take() {
                let _ = tx.send(());
            }
            let _ = srv.port;
        }
        self.running.store(false, Ordering::Release);
    }

    pub async fn update_snapshot(&self, snap: CrossControlPlaybackSnapshot) {
        if let Ok(json) = serde_json::to_string(&snap) {
            *self.inner.snapshot.write().await = snap;
            let _ = self.inner.broadcast_tx.send(json);
        } else {
            *self.inner.snapshot.write().await = snap;
        }
    }

    pub async fn status(&self) -> CrossControlStatus {
        let running = self.running.load(Ordering::Acquire);
        let port = self.port.load(Ordering::Relaxed);
        let urls = if running {
            detect_lan_urls(port)
        } else {
            Vec::new()
        };
        CrossControlStatus {
            running,
            port,
            urls,
            connected_clients: self.inner.connected_clients.load(Ordering::Relaxed),
            last_error: self.last_error.lock().await.clone(),
        }
    }
}

pub fn detect_lan_urls(port: u16) -> Vec<String> {
    let mut urls = Vec::new();
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                if let IpAddr::V4(v4) = addr.ip() {
                    if !v4.is_loopback() && !v4.is_unspecified() {
                        urls.push(format!("http://{v4}:{port}"));
                    }
                }
            }
        }
    }
    let localhost = format!("http://127.0.0.1:{port}");
    if !urls.contains(&localhost) {
        urls.push(localhost);
    }
    urls
}

async fn serve_remote_ui() -> impl IntoResponse {
    (
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/html; charset=utf-8"),
        )],
        Html(REMOTE_UI_HTML),
    )
}

async fn get_api_state(State(inner): State<Arc<CrossInner>>) -> Json<CrossControlPlaybackSnapshot> {
    Json(inner.snapshot.read().await.clone())
}

async fn post_api_control(
    State(inner): State<Arc<CrossInner>>,
    Json(cmd): Json<CrossControlCommand>,
) -> impl IntoResponse {
    if inner.cmd_tx.send(cmd).is_err() {
        return (StatusCode::SERVICE_UNAVAILABLE, "Receiver closed").into_response();
    }
    (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response()
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(inner): State<Arc<CrossInner>>,
) -> impl IntoResponse {
    ws.on_upgrade(|socket| handle_ws_client(socket, inner))
}

async fn handle_ws_client(mut socket: WebSocket, inner: Arc<CrossInner>) {
    inner.connected_clients.fetch_add(1, Ordering::Relaxed);
    let mut rx = inner.broadcast_tx.subscribe();

    // Send initial playback snapshot immediately.
    if let Ok(json) = serde_json::to_string(&*inner.snapshot.read().await) {
        if socket.send(Message::Text(json.into())).await.is_err() {
            inner.connected_clients.fetch_sub(1, Ordering::Relaxed);
            return;
        }
    }

    loop {
        tokio::select! {
            recv = socket.recv() => {
                match recv {
                    Some(Ok(Message::Text(txt))) => {
                        if let Ok(cmd) = serde_json::from_str::<CrossControlCommand>(&txt) {
                            let _ = inner.cmd_tx.send(cmd);
                        }
                    }
                    Some(Ok(Message::Ping(p))) => {
                        if socket.send(Message::Pong(p)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(err)) => {
                        warn!("Cross Control WS client error: {err}");
                        break;
                    }
                    _ => {}
                }
            }
            push = rx.recv() => {
                match push {
                    Ok(json) => {
                        if socket.send(Message::Text(json.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(_) => break,
                }
            }
        }
    }

    inner.connected_clients.fetch_sub(1, Ordering::Relaxed);
}

const REMOTE_UI_HTML: &str = r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<title>FungChord Remote</title>
<style>
  :root { color-scheme: dark; --bg: #09090b; --card: rgba(255,255,255,.07); --border: rgba(255,255,255,.12); --accent: #facc15; --text: #f5f5f7; --sub: rgba(245,245,247,.64); }
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
  body { margin: 0; background: radial-gradient(circle at top, #1f1b0d 0%, var(--bg) 52%); color: var(--text); min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 20px 16px 32px; }
  .shell { width: 100%; max-width: 420px; display: flex; flex-direction: column; gap: 16px; }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 8px; font-weight: 800; letter-spacing: -0.02em; }
  .badge { background: var(--accent); color: #09090b; width: 26px; height: 26px; border-radius: 7px; display: grid; place-items: center; font-weight: 900; font-size: 13px; }
  .pill { font-size: 11px; padding: 4px 10px; border-radius: 999px; background: var(--card); border: 1px solid var(--border); color: var(--sub); }
  .pill.live { color: #86efac; border-color: rgba(134,239,172,.35); }
  .card { background: var(--card); backdrop-filter: blur(22px); border: 1px solid var(--border); border-radius: 20px; padding: 18px; }
  .art-wrap { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; }
  .art { width: 220px; height: 220px; border-radius: 16px; object-fit: cover; background: rgba(255,255,255,.06); box-shadow: 0 20px 50px rgba(0,0,0,.55); }
  .title { font-size: 19px; font-weight: 700; line-height: 1.25; }
  .artist { font-size: 14px; color: var(--sub); }
  input[type=range] { width: 100%; accent-color: var(--accent); }
  .times { display: flex; justify-content: space-between; font-size: 11px; color: var(--sub); margin-top: 2px; font-variant-numeric: tabular-nums; }
  .controls { display: flex; align-items: center; justify-content: center; gap: 20px; margin-top: 10px; }
  .btn { background: rgba(255,255,255,.08); border: 1px solid var(--border); color: var(--text); width: 52px; height: 52px; border-radius: 999px; font-size: 18px; cursor: pointer; display: grid; place-items: center; }
  .btn.play { width: 66px; height: 66px; background: var(--accent); color: #09090b; border: none; font-size: 22px; font-weight: 800; }
  .btn:active { transform: scale(.94); }
  .vol-row { display: flex; align-items: center; gap: 10px; margin-top: 14px; color: var(--sub); font-size: 12px; }
  .q-title { font-size: 13px; font-weight: 700; margin-bottom: 10px; color: var(--sub); text-transform: uppercase; letter-spacing: .06em; }
  .q-list { display: flex; flex-direction: column; gap: 6px; max-height: 240px; overflow-y: auto; }
  .q-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; background: rgba(255,255,255,.04); cursor: pointer; text-align: left; border: none; color: inherit; width: 100%; }
  .q-item img { width: 38px; height: 38px; border-radius: 8px; object-fit: cover; background: rgba(255,255,255,.08); }
  .q-item .qt { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .q-item .qa { font-size: 11px; color: var(--sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
</head>
<body>
  <div class="shell">
    <div class="top">
      <div class="brand"><div class="badge">F</div><span>FungChord Remote</span></div>
      <div id="conn" class="pill">Connecting…</div>
    </div>
    <div class="card">
      <div class="art-wrap">
        <img id="art" class="art" alt="" />
        <div>
          <div id="title" class="title">Not Playing</div>
          <div id="artist" class="artist">Open FungChord on PC</div>
        </div>
      </div>
      <div style="margin-top:14px">
        <input id="seek" type="range" min="0" max="1" value="0" />
        <div class="times"><span id="pos">0:00</span><span id="dur">0:00</span></div>
      </div>
      <div class="controls">
        <button class="btn" onclick="sendCmd('prev')" title="Previous">&#9198;</button>
        <button id="playBtn" class="btn play" onclick="sendCmd('toggle_play')" title="Play/Pause">&#9654;</button>
        <button class="btn" onclick="sendCmd('next')" title="Next">&#9197;</button>
      </div>
      <div class="vol-row">
        <span>Vol</span>
        <input id="vol" type="range" min="0" max="1" step="0.02" value="1" />
        <span id="volPct">100%</span>
      </div>
    </div>
    <div class="card">
      <div class="q-title">Up Next</div>
      <div id="queue" class="q-list"></div>
    </div>
  </div>
<script>
let ws = null;
let seeking = false;
function fmt(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
function sendCmd(action, value) {
  const payload = JSON.stringify({ action, value: value ?? null });
  if (ws && ws.readyState === 1) { ws.send(payload); return; }
  fetch("/api/control", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload }).catch(() => {});
}
function render(st) {
  document.getElementById("title").textContent = st.title || "Not Playing";
  document.getElementById("artist").textContent = st.artist || "FungChord Desktop";
  const art = document.getElementById("art");
  if (st.thumbnailUrl && art.src !== st.thumbnailUrl) art.src = st.thumbnailUrl;
  const playBtn = document.getElementById("playBtn");
  playBtn.innerHTML = st.isPlaying && !st.isPaused ? "&#10074;&#10074;" : "&#9654;";
  const seek = document.getElementById("seek");
  if (!seeking) {
    seek.max = Math.max(1, st.durationMs || 1);
    seek.value = Math.min(st.positionMs || 0, seek.max);
  }
  document.getElementById("pos").textContent = fmt(st.positionMs);
  document.getElementById("dur").textContent = st.durationMs ? fmt(st.durationMs) : "--:--";
  const vol = document.getElementById("vol");
  vol.value = st.volume ?? 1;
  document.getElementById("volPct").textContent = Math.round((st.volume ?? 1) * 100) + "%";
  const q = document.getElementById("queue");
  q.innerHTML = "";
  (st.queue || []).slice(0, 15).forEach((t, idx) => {
    const btn = document.createElement("button");
    btn.className = "q-item";
    btn.onclick = () => sendCmd("play_queue_index", idx);
    btn.innerHTML = (t.thumbnailUrl ? `<img src="${t.thumbnailUrl}" />` : `<div style="width:38px;height:38px;border-radius:8px;background:rgba(255,255,255,.08)"></div>`)
      + `<div style="min-width:0;flex:1"><div class="qt">${(t.title||"").replace(/</g,"&lt;")}</div><div class="qa">${(t.artist||"").replace(/</g,"&lt;")}</div></div>`;
    q.appendChild(btn);
  });
}
function connect() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${location.host}/ws`);
  const badge = document.getElementById("conn");
  ws.onopen = () => { badge.textContent = "Live Connected"; badge.className = "pill live"; };
  ws.onmessage = (e) => { try { render(JSON.parse(e.data)); } catch {} };
  ws.onclose = () => { badge.textContent = "Reconnecting…"; badge.className = "pill"; setTimeout(connect, 1500); };
}
const seekEl = document.getElementById("seek");
seekEl.addEventListener("pointerdown", () => seeking = true);
seekEl.addEventListener("pointerup", () => { seeking = false; sendCmd("seek_ms", Number(seekEl.value)); });
seekEl.addEventListener("change", () => { seeking = false; sendCmd("seek_ms", Number(seekEl.value)); });
document.getElementById("vol").addEventListener("input", (e) => sendCmd("set_volume", Number(e.target.value)));
connect();
</script>
</body>
</html>
"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn cross_control_starts_serves_state_and_receives_commands() {
        let (srv, mut rx) = CrossControlServer::new();
        let st = srv.start(0).await.expect("start cross control");
        assert!(st.running);
        assert!(st.port > 0);
        assert!(!st.urls.is_empty());

        srv.update_snapshot(CrossControlPlaybackSnapshot {
            title: Some("Track 8".into()),
            artist: Some("The Jeblogs".into()),
            is_playing: true,
            volume: 0.85,
            ..Default::default()
        })
        .await;

        let client = reqwest::Client::new();
        let resp: CrossControlPlaybackSnapshot = client
            .get(format!("http://127.0.0.1:{}/api/state", st.port))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(resp.title.as_deref(), Some("Track 8"));
        assert_eq!(resp.artist.as_deref(), Some("The Jeblogs"));

        let res = client
            .post(format!("http://127.0.0.1:{}/api/control", st.port))
            .json(&CrossControlCommand {
                action: "next".into(),
                value: None,
            })
            .send()
            .await
            .unwrap();
        assert!(res.status().is_success());

        let cmd = rx.recv().await.unwrap();
        assert_eq!(cmd.action, "next");
        srv.stop().await;
    }
}
