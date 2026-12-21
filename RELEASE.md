# FungChord Desktop & Android v0.1.5

Release **v0.1.5** fixes Android playback failing with `NotSupportedError: Failed to load because no supported source was found` after selecting a track.

## What's New in v0.1.5
- **Android AAC format ranking**: Android now prefers AAC/mp4 itag 140 (128 kbps), then other AAC/mp4 at or below 160 kbps. itag 141 (256 kbps AAC) is often listed but its googlevideo URL returns 403 for non-Premium/OAuth-TV sessions, and Opus/webm ranks last because Android WebView media elements reject it.
- **Stream fallbacks**: the next ranked formats are registered as fallback stream URLs; if loading the first source fails, playback automatically retries the next format.
- **Stream proxy correctness**: the proxy only returns HTTP 206 when upstream actually honored the Range request, and prefers the known format MIME type (`audio/mp4`) over generic upstream content types.
- **Full error display**: playback errors are no longer truncated in the dock and include the media error code and source URL.
- OAuth device-flow sign-in remains the primary sign-in on every platform; pasting a cookie stays an optional fallback.

## Downloads
- **Android ARM64 APK**: `FungChord_0.1.5_android_arm64.apk`
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.5_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.5_x64_en-US.msi`
