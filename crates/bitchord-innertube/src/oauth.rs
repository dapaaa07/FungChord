//! YouTube OAuth 2.0 device authorization flow (RFC 8628) for TV and
//! limited-input devices.
//!
//! This is the sign-in path used on Android, where Tauri has a single
//! WebView and cannot open a second sign-in window to capture cookies the
//! way the desktop build does. The user approves a short code at
//! youtube.com/activate on any device, and the app polls Google's token
//! endpoint until it receives an access token plus a refresh token. The
//! access token is then sent to InnerTube as `Authorization: Bearer …`
//! instead of the cookie + SAPISIDHASH pair.
//!
//! The client id/secret below are the public, embedded credentials of the
//! YouTube TV client itself, the same pair every third-party YouTube client
//! (InnerTune, yt-dlp, …) ships for this flow. They identify the TV app to
//! Google, not any individual user, and are not a private secret.

use serde::{Deserialize, Serialize};
use thiserror::Error;

const TV_CLIENT_ID: &str =
    "861556708454-d6dlm3lh05idd8npek18k6be8ba3oc68.apps.googleusercontent.com";
const TV_CLIENT_SECRET: &str = "SboVhoG9s0rNafixCSGGKXAT";
const YOUTUBE_SCOPE: &str = "https://www.googleapis.com/auth/youtube";
const DEVICE_CODE_URL: &str = "https://oauth2.googleapis.com/device/code";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";

#[derive(Debug, Error)]
pub enum OAuthError {
    #[error("network request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("OAuth error: {0}")]
    Remote(String),
}

/// A device authorization the user still has to approve. `device_code` is
/// secret and must never be shown in the UI; only `user_code` and
/// `verification_url` are displayed.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceAuthorization {
    pub device_code: String,
    pub user_code: String,
    pub verification_url: String,
    pub expires_in_secs: u64,
    pub interval_secs: u64,
}

/// Persisted OAuth session. Stored in the app's private auth session file
/// alongside the cookie session, never sent to the frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtOAuthToken {
    pub access_token: String,
    pub refresh_token: Option<String>,
    /// Unix seconds when `access_token` stops being accepted.
    pub expires_at_unix: u64,
}

impl YtOAuthToken {
    pub fn is_expired(&self, now_unix: u64) -> bool {
        // Refresh a minute early so a request never races the expiry.
        now_unix + 60 >= self.expires_at_unix
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DevicePollOutcome {
    /// User has not approved yet; keep polling at the same interval.
    Pending,
    /// Google asked us to back off; add 5 seconds to the interval (RFC 8628).
    SlowDown,
    Authorized(YtOAuthToken),
}

fn now_unix() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Starts a device authorization: returns the code to show the user.
pub async fn request_device_authorization(
    http: &reqwest::Client,
) -> Result<DeviceAuthorization, OAuthError> {
    let resp = http
        .post(DEVICE_CODE_URL)
        .form(&[("client_id", TV_CLIENT_ID), ("scope", YOUTUBE_SCOPE)])
        .send()
        .await?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await?;
    if !status.is_success() {
        return Err(OAuthError::Remote(format!(
            "device code request failed ({status}): {}",
            body["error"].as_str().unwrap_or("unknown error")
        )));
    }
    parse_device_authorization(&body)
        .ok_or_else(|| OAuthError::Remote("device code response missing fields".into()))
}

fn parse_device_authorization(body: &serde_json::Value) -> Option<DeviceAuthorization> {
    Some(DeviceAuthorization {
        device_code: body["device_code"].as_str()?.to_string(),
        user_code: body["user_code"].as_str()?.to_string(),
        verification_url: body["verification_url"]
            .as_str()
            .unwrap_or("https://youtube.com/activate")
            .to_string(),
        expires_in_secs: body["expires_in"].as_u64().unwrap_or(1800),
        interval_secs: body["interval"].as_u64().unwrap_or(5).max(1),
    })
}

/// One poll of the token endpoint for a pending device authorization.
pub async fn poll_device_token(
    http: &reqwest::Client,
    device_code: &str,
) -> Result<DevicePollOutcome, OAuthError> {
    let resp = http
        .post(TOKEN_URL)
        .form(&[
            ("client_id", TV_CLIENT_ID),
            ("client_secret", TV_CLIENT_SECRET),
            ("device_code", device_code),
            (
                "grant_type",
                "urn:ietf:params:oauth:grant-type:device_code",
            ),
        ])
        .send()
        .await?;
    let body: serde_json::Value = resp.json().await?;
    parse_poll_response(&body, now_unix())
}

fn parse_poll_response(
    body: &serde_json::Value,
    now: u64,
) -> Result<DevicePollOutcome, OAuthError> {
    if let Some(access) = body["access_token"].as_str() {
        return Ok(DevicePollOutcome::Authorized(YtOAuthToken {
            access_token: access.to_string(),
            refresh_token: body["refresh_token"].as_str().map(str::to_string),
            expires_at_unix: now + body["expires_in"].as_u64().unwrap_or(3600),
        }));
    }
    match body["error"].as_str() {
        Some("authorization_pending") => Ok(DevicePollOutcome::Pending),
        Some("slow_down") => Ok(DevicePollOutcome::SlowDown),
        Some("expired_token") => Err(OAuthError::Remote(
            "Kode aktivasi sudah kedaluwarsa. Klik Sign in lagi untuk kode baru.".into(),
        )),
        Some("access_denied") => Err(OAuthError::Remote(
            "Login ditolak di halaman aktivasi.".into(),
        )),
        Some(other) => Err(OAuthError::Remote(format!("OAuth error: {other}"))),
        None => Err(OAuthError::Remote(
            "Token response tidak dikenali.".into(),
        )),
    }
}

/// Exchanges the refresh token for a fresh access token.
pub async fn refresh_access_token(
    http: &reqwest::Client,
    token: &YtOAuthToken,
) -> Result<YtOAuthToken, OAuthError> {
    let refresh = token
        .refresh_token
        .as_deref()
        .ok_or_else(|| OAuthError::Remote("Sesi OAuth tidak punya refresh token.".into()))?;
    let resp = http
        .post(TOKEN_URL)
        .form(&[
            ("client_id", TV_CLIENT_ID),
            ("client_secret", TV_CLIENT_SECRET),
            ("refresh_token", refresh),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .await?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await?;
    if !status.is_success() || body["access_token"].as_str().is_none() {
        return Err(OAuthError::Remote(format!(
            "refresh token gagal ({}): {}",
            status,
            body["error"].as_str().unwrap_or("unknown error")
        )));
    }
    Ok(YtOAuthToken {
        access_token: body["access_token"].as_str().unwrap_or_default().to_string(),
        // Google usually does not rotate the refresh token on refresh.
        refresh_token: body["refresh_token"]
            .as_str()
            .map(str::to_string)
            .or_else(|| token.refresh_token.clone()),
        expires_at_unix: now_unix() + body["expires_in"].as_u64().unwrap_or(3600),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_device_authorization() {
        let auth = parse_device_authorization(&json!({
            "device_code": "dev-secret",
            "user_code": "BQDJ-MXWP",
            "verification_url": "https://youtube.com/activate",
            "expires_in": 1800,
            "interval": 5
        }))
        .unwrap();
        assert_eq!(auth.user_code, "BQDJ-MXWP");
        assert_eq!(auth.interval_secs, 5);
        assert_eq!(auth.expires_in_secs, 1800);
    }

    #[test]
    fn poll_pending_and_slow_down() {
        assert_eq!(
            parse_poll_response(&json!({"error": "authorization_pending"}), 100).unwrap(),
            DevicePollOutcome::Pending
        );
        assert_eq!(
            parse_poll_response(&json!({"error": "slow_down"}), 100).unwrap(),
            DevicePollOutcome::SlowDown
        );
        assert!(parse_poll_response(&json!({"error": "expired_token"}), 100).is_err());
        assert!(parse_poll_response(&json!({"error": "access_denied"}), 100).is_err());
    }

    #[test]
    fn poll_authorized_builds_token_with_expiry() {
        let outcome = parse_poll_response(
            &json!({
                "access_token": "ya29.example",
                "refresh_token": "1//refresh",
                "expires_in": 3599,
                "token_type": "Bearer"
            }),
            1_000,
        )
        .unwrap();
        match outcome {
            DevicePollOutcome::Authorized(token) => {
                assert_eq!(token.access_token, "ya29.example");
                assert_eq!(token.refresh_token.as_deref(), Some("1//refresh"));
                assert_eq!(token.expires_at_unix, 4_599);
                assert!(!token.is_expired(1_000));
                assert!(token.is_expired(4_560));
            }
            other => panic!("expected Authorized, got {other:?}"),
        }
    }
}
