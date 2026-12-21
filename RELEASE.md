# FungChord Desktop & Android v0.1.4

Release **v0.1.4** fixes the InnerTube HTTP 400 error after OAuth sign-in and makes OAuth the primary sign-in on every platform.

## What's New in v0.1.4
- **OAuth-Only Sign-In (All Platforms)**:
  - Sign in now uses the YouTube TV OAuth device flow on desktop and Android alike: the app shows a short code, you approve it at youtube.com/activate, and the app polls until Google returns an access token plus refresh token. No cookie or SAPISID is required; pasting a cookie in Settings remains an optional fallback only.
- **InnerTube HTTP 400 Fix**:
  - Bearer-token requests to WEB_REMIX now send `X-Goog-Request-Time` (and no `X-Goog-AuthUser`), matching ytmusicapi's OAuth headers. Missing that header made YouTube reject authenticated search/browse/next requests with HTTP 400 "Request contains an invalid argument" right after sign-in.
  - The request context no longer sends a null `visitorData`.
  - If YouTube still rejects the OAuth token (HTTP 400/401/403), the request retries once as guest so search, browse, and playback keep working instead of erroring the whole app.

## Downloads
- **Android ARM64 APK**: `FungChord_0.1.4_android_arm64.apk`
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.4_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.4_x64_en-US.msi`
