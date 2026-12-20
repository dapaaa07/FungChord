# FungChord Desktop & Android v0.1.2

Release **v0.1.2** brings full mobile responsive layout fixes, the official **FungChord** yellow-black launcher icon across Windows & Android APK, GNU GPL-3.0 licensing, and an upgraded **About FungChord** page.

## What's New in v0.1.2
- **Android Mobile Responsive UI (`max-width: 900px`)**:
  - Fixed grid shell collapsing the desktop sidebar column (`grid-template-columns: minmax(0, 1fr)`), full-width Apple Music mobile mini-player dock (`display: flex`) with tap-to-open Fullscreen Now Playing, mobile scroll margins (`safe-area-inset-*`), responsive 1–2 column Home/Search/Library/Artist/Settings/Fullscreen Now Playing layouts, and mobile Lyrics / Up Next sheet.
- **Official FungChord App Icon (Windows & Android APK)**:
  - Replaced placeholder icons across `src-tauri/icons` (`.ico`, `.png`, Windows Store tiles, and Android `mipmap-*` + `#FACC15` adaptive icon background) and synced them directly into the Android Gradle build.
- **GNU GPL v3.0 License & Upgraded About FungChord**:
  - Added full [`LICENSE`](https://github.com/dapaaa07/FungChord/blob/main/LICENSE) (`GPL-3.0-only`), BitChord / BitChord Desktop Revived credits, bundle license metadata, and interactive GPL-3.0 notice inside **Settings → About FungChord**.

## Downloads
- **Android ARM64 APK**: `FungChord_0.1.2_android_arm64.apk`
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.2_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.2_x64_en-US.msi`
