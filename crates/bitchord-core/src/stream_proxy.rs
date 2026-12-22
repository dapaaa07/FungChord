use crate::models::ProxyStreamSpec;
use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use futures_util::{stream, StreamExt};
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
};
use thiserror::Error;
use tokio::{net::TcpListener, sync::RwLock};
use tracing::{debug, warn};

#[derive(Debug, Error)]
pub enum ProxyError {
    #[error("failed to bind local stream proxy: {0}")]
    Bind(#[from] std::io::Error),
    #[error("failed to build HTTP client: {0}")]
    HttpClient(#[from] reqwest::Error),
}

#[derive(Clone)]
struct ProxyState {
    client: reqwest::Client,
    streams: Arc<RwLock<HashMap<String, ProxyStreamSpec>>>,
}

/// Lightweight local HTTP proxy that attaches the originating InnerTube client's headers
/// and guarantees a `Range` header on upstream `googlevideo.com` requests so WebView2's
/// native `<audio>` / `<video>` elements can stream and seek smoothly.
pub struct StreamProxy {
    addr: SocketAddr,
    streams: Arc<RwLock<HashMap<String, ProxyStreamSpec>>>,
    next_id: AtomicU64,
    shutdown_tx: Option<tokio::sync::oneshot::Sender<()>>,
}

impl StreamProxy {
    pub async fn start() -> Result<Self, ProxyError> {
        let client = reqwest::Client::builder()
            .tcp_nodelay(true)
            .build()?;

        let streams = Arc::new(RwLock::new(HashMap::new()));
        let state = ProxyState {
            client,
            streams: Arc::clone(&streams),
        };

        let app = Router::new()
            .route("/health", get(|| async { "ok" }))
            .route(
                "/stream/{id}",
                get(handle_stream).options(handle_stream_options),
            )
            .with_state(state);

        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let addr = listener.local_addr()?;
        let (shutdown_tx, shutdown_rx) = tokio::sync::oneshot::channel();

        tokio::spawn(async move {
            let server = axum::serve(listener, app).with_graceful_shutdown(async {
                let _ = shutdown_rx.await;
            });
            if let Err(err) = server.await {
                warn!("stream proxy server exited with error: {err}");
            }
        });

        debug!("BitChord local stream proxy listening on http://{addr}");
        Ok(Self {
            addr,
            streams,
            next_id: AtomicU64::new(1),
            shutdown_tx: Some(shutdown_tx),
        })
    }

    pub fn base_url(&self) -> String {
        format!("http://{}", self.addr)
    }

    pub async fn register(&self, spec: ProxyStreamSpec) -> String {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed).to_string();
        self.streams.write().await.insert(id.clone(), spec);
        format!("{}/stream/{id}", self.base_url())
    }

    pub async fn unregister(&self, id: &str) {
        self.streams.write().await.remove(id);
    }

    /// Removes older proxy stream tickets, keeping only the `keep_latest` most recent entries
    /// so long playback sessions stay flat in memory.
    pub async fn trim_old(&self, keep_latest: usize) -> usize {
        let mut guard = self.streams.write().await;
        if guard.len() <= keep_latest {
            return 0;
        }
        let mut ids: Vec<u64> = guard
            .keys()
            .filter_map(|k| k.parse::<u64>().ok())
            .collect();
        ids.sort_unstable();
        let to_remove = ids.len().saturating_sub(keep_latest);
        let mut removed = 0usize;
        for id_num in ids.into_iter().take(to_remove) {
            if guard.remove(&id_num.to_string()).is_some() {
                removed += 1;
            }
        }
        guard.shrink_to_fit();
        removed
    }
}

impl Drop for StreamProxy {
    fn drop(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
}

fn parse_total_from_content_range(val: &str) -> Option<u64> {
    let (_, total_s) = val.trim().rsplit_once('/')?;
    if total_s == "*" {
        return None;
    }
    total_s.parse().ok()
}

fn attach_cors_headers(headers: &mut HeaderMap) {
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        HeaderValue::from_static("*"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, HEAD, OPTIONS"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Range, Content-Type"),
    );
    headers.insert(
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static(
            "Content-Length, Content-Range, Content-Type, Accept-Ranges, X-Upstream-Status",
        ),
    );
}

async fn handle_stream_options() -> Response {
    let mut resp = StatusCode::NO_CONTENT.into_response();
    attach_cors_headers(resp.headers_mut());
    resp
}

const CHUNK_BYTES: u64 = 1024 * 1024;

fn parse_open_range_start(requested: Option<&str>) -> Option<u64> {
    let val = requested?;
    let rest = val.trim().strip_prefix("bytes=")?;
    let (start_s, end_s) = rest.split(',').next().unwrap_or("").trim().split_once('-')?;
    if !end_s.is_empty() {
        return None;
    }
    start_s.parse::<u64>().ok()
}

fn is_googlevideo_url(url: &str) -> bool {
    url.contains("googlevideo.com")
}

async fn handle_stream(
    Path(id): Path<String>,
    State(state): State<ProxyState>,
    req_headers: HeaderMap,
) -> Response {
    let spec = {
        let guard = state.streams.read().await;
        guard.get(&id).cloned()
    };

    let Some(spec) = spec else {
        let mut resp = (StatusCode::NOT_FOUND, "stream ticket not found").into_response();
        attach_cors_headers(resp.headers_mut());
        return resp;
    };

    let client_range_str = req_headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    let open_start = if client_range_str.is_none() {
        Some(0u64)
    } else {
        parse_open_range_start(client_range_str.as_deref())
    };

    let send_upstream = |range_val: String| {
        let mut upstream = state.client.get(&spec.url);
        for (key, value) in &spec.headers {
            if let (Ok(name), Ok(val)) = (
                HeaderName::from_bytes(key.as_bytes()),
                HeaderValue::from_str(value),
            ) {
                upstream = upstream.header(name, val);
            }
        }
        upstream.header(header::RANGE, range_val).send()
    };

    // For open-ended requests against googlevideo.com, proactively stream in
    // bounded 1 MiB Range chunks (matching BitChord's ChunkedDataSource.kt).
    // Measured live: open-ended GET throttles to ~32 KB/s while 1 MiB bounded
    // Range chunks sustain 5–7.6 MB/s and avoid open-ended HTTP 403 rejections.
    let use_chunked_open = open_start.is_some() && is_googlevideo_url(&spec.url);
    let initial_range = if let (true, Some(start)) = (use_chunked_open, open_start) {
        format!("bytes={start}-{}", start + CHUNK_BYTES - 1)
    } else {
        client_range_str
            .clone()
            .unwrap_or_else(|| "bytes=0-".to_string())
    };

    let mut chunked_mode = use_chunked_open;
    let mut resp = match send_upstream(initial_range.clone()).await {
        Ok(r) => r,
        Err(err) => {
            warn!("upstream media fetch failed for {id}: {err}");
            let mut resp = (StatusCode::BAD_GATEWAY, format!("upstream fetch failed: {err}")).into_response();
            attach_cors_headers(resp.headers_mut());
            return resp;
        }
    };

    // Non-googlevideo fallback: if an open-ended request is rejected with 403,
    // transparently switch into bounded 1 MiB chunk stitching as well.
    if resp.status() == StatusCode::FORBIDDEN && open_start.is_some() && !chunked_mode {
        let start = open_start.unwrap_or(0);
        let fallback_range = format!("bytes={start}-{}", start + CHUNK_BYTES - 1);
        debug!("upstream 403 on open-ended {initial_range}; switching to chunked {fallback_range}");
        if let Ok(retried) = send_upstream(fallback_range).await {
            if retried.status().is_success() {
                resp = retried;
                chunked_mode = true;
            }
        }
    }

    let upstream_status = resp.status();
    if !upstream_status.is_success() {
        warn!(
            "upstream returned HTTP {} for stream {id}",
            upstream_status.as_u16()
        );
        let mut resp = (
            StatusCode::from_u16(upstream_status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY),
            format!(
                "upstream rejected media request with HTTP {}",
                upstream_status.as_u16()
            ),
        )
            .into_response();
        resp.headers_mut().insert(
            "x-upstream-status",
            HeaderValue::from_str(&upstream_status.as_u16().to_string())
                .unwrap_or_else(|_| HeaderValue::from_static("0")),
        );
        attach_cors_headers(resp.headers_mut());
        return resp;
    }

    // If the browser didn't send a Range header, answer with 200 OK + full Content-Length.
    // Only claim 206 when upstream actually honored the range; a 200
    // upstream body labelled 206 without Content-Range makes Android
    // WebView reject the source with NotSupportedError.
    let response_status = if client_range_str.is_some()
        && upstream_status == StatusCode::PARTIAL_CONTENT
    {
        StatusCode::PARTIAL_CONTENT
    } else {
        StatusCode::OK
    };

    let mut builder = Response::builder()
        .status(response_status)
        .header(header::ACCEPT_RANGES, "bytes")
        .header("x-upstream-status", upstream_status.as_u16().to_string())
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            "Content-Length, Content-Range, Content-Type, Accept-Ranges, X-Upstream-Status",
        );

    // Prefer the known format mime (audio/mp4 for AAC) over whatever
    // googlevideo returns; generic/incorrect types break WebView sniffing.
    let content_type = spec
        .content_type
        .clone()
        .or_else(|| {
            resp.headers()
                .get(header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string())
        });
    if let Some(ct) = content_type {
        builder = builder.header(header::CONTENT_TYPE, ct);
    }

    let total_len_opt = resp
        .headers()
        .get(header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(parse_total_from_content_range)
        .or_else(|| {
            resp.headers()
                .get(header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok())
        });

    let first_chunk_len = resp
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok());

    let start_pos = open_start.unwrap_or(0);
    let stitch_chunks = chunked_mode
        && upstream_status == StatusCode::PARTIAL_CONTENT
        && total_len_opt.is_some();

    if response_status == StatusCode::OK {
        if let Some(len) = total_len_opt {
            builder = builder.header(header::CONTENT_LENGTH, len.to_string());
        }
    } else if stitch_chunks {
        let total = total_len_opt.unwrap();
        let end = total.saturating_sub(1);
        builder = builder
            .header(header::CONTENT_LENGTH, total.saturating_sub(start_pos).to_string())
            .header(
                header::CONTENT_RANGE,
                format!("bytes {start_pos}-{end}/{total}"),
            );
    } else {
        for hdr in [header::CONTENT_LENGTH, header::CONTENT_RANGE] {
            if let Some(val) = resp.headers().get(&hdr) {
                builder = builder.header(hdr, val.clone());
            }
        }
    }

    let body = if stitch_chunks {
        let total = total_len_opt.unwrap();
        let next_start = start_pos.saturating_add(first_chunk_len.unwrap_or(0));
        let client = state.client.clone();
        let url = spec.url.clone();
        let headers = spec.headers.clone();
        let first_stream = resp.bytes_stream().boxed();
        let chained = stream::unfold(
            (Some(first_stream), next_start),
            move |(mut active, mut pos)| {
                let client = client.clone();
                let url = url.clone();
                let headers = headers.clone();
                async move {
                    loop {
                        if let Some(mut s) = active.take() {
                            if let Some(item) = s.next().await {
                                return Some((item, (Some(s), pos)));
                            }
                        }
                        if pos >= total {
                            return None;
                        }
                        let end = (pos + CHUNK_BYTES - 1).min(total - 1);
                        let range_hdr = format!("bytes={pos}-{end}");
                        let mut req = client.get(&url);
                        for (k, v) in &headers {
                            if let (Ok(name), Ok(val)) = (
                                HeaderName::from_bytes(k.as_bytes()),
                                HeaderValue::from_str(v),
                            ) {
                                req = req.header(name, val);
                            }
                        }
                        match req.header(header::RANGE, range_hdr).send().await {
                            Ok(r) if r.status().is_success() => {
                                let cl = r
                                    .headers()
                                    .get(header::CONTENT_LENGTH)
                                    .and_then(|v| v.to_str().ok())
                                    .and_then(|s| s.parse::<u64>().ok())
                                    .unwrap_or(end - pos + 1);
                                if cl == 0 {
                                    return None;
                                }
                                pos = pos.saturating_add(cl);
                                active = Some(r.bytes_stream().boxed());
                            }
                            Ok(r) => {
                                warn!("chunked upstream returned HTTP {} at byte {pos}", r.status().as_u16());
                                return Some((
                                    Err(reqwest::Error::from(r.error_for_status().unwrap_err())),
                                    (None, total),
                                ));
                            }
                            Err(err) => {
                                warn!("chunked upstream error at byte {pos}: {err}");
                                return Some((Err(err), (None, total)));
                            }
                        }
                    }
                }
            },
        );
        Body::from_stream(chained)
    } else {
        Body::from_stream(resp.bytes_stream())
    };

    builder
        .body(body)
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    struct ParsedRange {
        start: u64,
        end: Option<u64>,
    }

    fn parse_range_header(val: &str) -> Option<ParsedRange> {
        let rest = val.trim().strip_prefix("bytes=")?;
        let first = rest.split(',').next()?.trim();
        let (start_s, end_s) = first.split_once('-')?;
        if start_s.is_empty() {
            return None;
        }
        let start: u64 = start_s.parse().ok()?;
        let end: Option<u64> = if end_s.is_empty() {
            None
        } else {
            Some(end_s.parse().ok()?)
        };
        if let Some(e) = end {
            if e < start {
                return None;
            }
        }
        Some(ParsedRange { start, end })
    }

    #[test]
    fn parses_range_and_content_range_headers() {
        assert_eq!(
            parse_range_header("bytes=0-"),
            Some(ParsedRange { start: 0, end: None })
        );
        assert_eq!(
            parse_range_header("bytes=1024-2047"),
            Some(ParsedRange {
                start: 1024,
                end: Some(2047)
            })
        );
        assert_eq!(parse_total_from_content_range("bytes 0-65535/3521544"), Some(3521544));
    }

    #[tokio::test]
    async fn registers_and_unregisters_stream_ticket() {
        let proxy = StreamProxy::start().await.expect("proxy should bind");
        let url = proxy
            .register(ProxyStreamSpec {
                url: "https://example.com/video.mp4".to_string(),
                headers: HashMap::new(),
                content_type: Some("video/mp4".to_string()),
            })
            .await;

        assert!(url.starts_with(&proxy.base_url()));
        assert!(url.ends_with("/stream/1"));
        proxy.unregister("1").await;
    }

    #[tokio::test]
    async fn streams_from_upstream_requiring_range() {
        let payload: Vec<u8> = (0..(600 * 1024)).map(|i| (i % 251) as u8).collect();
        let shared_payload = Arc::new(payload.clone());

        let upstream_app = Router::new().route(
            "/media",
            get({
                let data = Arc::clone(&shared_payload);
                move |headers: HeaderMap| {
                    let data = Arc::clone(&data);
                    async move {
                        let Some(range_hdr) =
                            headers.get(header::RANGE).and_then(|v| v.to_str().ok())
                        else {
                            return (StatusCode::FORBIDDEN, "Range header required").into_response();
                        };
                        let parsed = parse_range_header(range_hdr).expect("valid range");
                        let start = parsed.start as usize;
                        let end = parsed
                            .end
                            .map(|e| e as usize)
                            .unwrap_or(data.len() - 1)
                            .min(data.len() - 1);
                        let slice = data[start..=end].to_vec();
                        Response::builder()
                            .status(StatusCode::PARTIAL_CONTENT)
                            .header(header::CONTENT_TYPE, "audio/mp4")
                            .header(header::CONTENT_LENGTH, slice.len().to_string())
                            .header(
                                header::CONTENT_RANGE,
                                format!("bytes {start}-{end}/{}", data.len()),
                            )
                            .body(Body::from(slice))
                            .unwrap()
                    }
                }
            }),
        );

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let upstream_addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, upstream_app).await;
        });

        let proxy = StreamProxy::start().await.unwrap();
        let ticket_url = proxy
            .register(ProxyStreamSpec {
                url: format!("http://{upstream_addr}/media"),
                headers: HashMap::new(),
                content_type: Some("audio/mp4".to_string()),
            })
            .await;

        let client = reqwest::Client::new();
        let full_resp = client.get(&ticket_url).send().await.unwrap();
        assert_eq!(full_resp.status(), StatusCode::OK);
        let got_full = full_resp.bytes().await.unwrap();
        assert_eq!(got_full.as_ref(), payload.as_slice());

        let range_resp = client
            .get(&ticket_url)
            .header(header::RANGE, "bytes=1000-")
            .send()
            .await
            .unwrap();
        assert_eq!(range_resp.status(), StatusCode::PARTIAL_CONTENT);
        let got_tail = range_resp.bytes().await.unwrap();
        assert_eq!(got_tail.as_ref(), &payload[1000..]);
    }

    #[tokio::test]
    async fn trim_old_keeps_most_recent_stream_tickets() {
        let proxy = StreamProxy::start().await.unwrap();
        let spec = || ProxyStreamSpec {
            url: "https://example.com/audio.mp4".to_string(),
            headers: HashMap::new(),
            content_type: Some("audio/mp4".to_string()),
        };
        let u1 = proxy.register(spec()).await;
        let _u2 = proxy.register(spec()).await;
        let u3 = proxy.register(spec()).await;

        let removed = proxy.trim_old(1).await;
        assert_eq!(removed, 2);

        let id1 = u1.rsplit('/').next().unwrap();
        let id3 = u3.rsplit('/').next().unwrap();
        let guard = proxy.streams.read().await;
        assert!(!guard.contains_key(id1));
        assert!(guard.contains_key(id3));
    }

    #[tokio::test]
    async fn cors_and_bounded_fallback_work_when_open_ended_range_is_403() {
        let payload: Vec<u8> = (0..(2500 * 1024)).map(|i| (i % 251) as u8).collect();
        let shared = Arc::new(payload.clone());
        let app = Router::new().route(
            "/chunked",
            get({
                let data = Arc::clone(&shared);
                move |headers: HeaderMap| {
                    let data = Arc::clone(&data);
                    async move {
                        let range_hdr = headers
                            .get(header::RANGE)
                            .and_then(|v| v.to_str().ok())
                            .unwrap_or("");
                        let Some(parsed) = parse_range_header(range_hdr) else {
                            return (StatusCode::FORBIDDEN, "range required").into_response();
                        };
                        let Some(end) = parsed.end else {
                            return (StatusCode::FORBIDDEN, "open-ended range forbidden")
                                .into_response();
                        };
                        let start = parsed.start as usize;
                        let end = (end as usize).min(data.len() - 1);
                        let slice = data[start..=end].to_vec();
                        Response::builder()
                            .status(StatusCode::PARTIAL_CONTENT)
                            .header(header::CONTENT_TYPE, "audio/mp4")
                            .header(header::CONTENT_LENGTH, slice.len().to_string())
                            .header(
                                header::CONTENT_RANGE,
                                format!("bytes {start}-{end}/{}", data.len()),
                            )
                            .body(Body::from(slice))
                            .unwrap()
                    }
                }
            }),
        );
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let upstream_addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let proxy = StreamProxy::start().await.unwrap();
        let ticket_url = proxy
            .register(ProxyStreamSpec {
                url: format!("http://{upstream_addr}/chunked"),
                headers: HashMap::new(),
                content_type: Some("audio/mp4".to_string()),
            })
            .await;

        let client = reqwest::Client::new();
        let preflight = client
            .request(axum::http::Method::OPTIONS, &ticket_url)
            .send()
            .await
            .unwrap();
        assert_eq!(preflight.status(), StatusCode::NO_CONTENT);
        assert_eq!(
            preflight
                .headers()
                .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
                .and_then(|v| v.to_str().ok()),
            Some("*")
        );

        let r = client
            .get(&ticket_url)
            .header(header::RANGE, "bytes=0-")
            .send()
            .await
            .unwrap();
        assert_eq!(r.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(
            r.headers()
                .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
                .and_then(|v| v.to_str().ok()),
            Some("*")
        );
        let bytes = r.bytes().await.unwrap();
        assert_eq!(bytes.len(), payload.len());
        assert_eq!(bytes.as_ref(), payload.as_slice());
    }
}
