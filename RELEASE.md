# FungChord Desktop & Android v0.1.3

Release **v0.1.3** fixes YouTube sign-in on Android and makes the Android back button navigate inside the app instead of closing it.

## What's New in v0.1.3
- **Android YouTube Sign-In (OAuth Device Flow)**:
  - Tauri on Android has a single WebView, so the desktop cookie-capture sign-in window cannot open there and the Sign in button previously failed. Android now uses the YouTube TV OAuth device flow: the app shows a short code, you approve it at youtube.com/activate on any device, and the app polls until Google returns an access token plus refresh token.
  - The token is stored in the app's private auth session file, refreshed automatically before expiry, and sent to InnerTube as `Authorization: Bearer …`. Desktop sign-in and the paste-cookie option in Settings keep working as before.
- **Android Back Button Navigation**:
  - Back now closes the topmost open layer first (context menu, song info, modals, fullscreen player, queue/lyrics panel, open playlist or settings section), then walks back through in-app page history, returns Home from a root page, and only exits the app from Home with nothing open.

## Downloads
- **Android ARM64 APK**: `FungChord_0.1.3_android_arm64.apk`
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.3_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.3_x64_en-US.msi`
