# FungChord Desktop & Android v0.1.1

Release **v0.1.1** brings **FungChord for Android (ARM64 APK)** alongside persistent encrypted Windows login sessions and Auto-Updater support!

## What's New in v0.1.1
- **FungChord for Android (`FungChord_0.1.1_android_arm64.apk`, ~5.3 MiB)**:
  - Shares the exact Rust core (`bitchord-core` `StreamProxy`, `ListenTogether`, `CrossControl`, `bitchord-innertube` YouTube Music / JioSaavn / Lyrics / Spotify) with a responsive mobile *Visual Astra* Liquid Glass interface.
  - Bottom Navigation Bar (`Home`, `New`, `Search`, `Library`, `Settings`), floating mobile mini-player, touch-friendly grids, and native Android **`MediaSession`** playback controls (lockscreen, notification shade, Bluetooth headsets).
- **Persistent Login Sessions (Windows DPAPI & Android Local Storage)**:
  - Google (YouTube Music) and Spotify (`sp_dc`) sessions now persist securely across app restarts via Windows DPAPI encryption (`%LOCALAPPDATA%\FungChord\auth_session.dat`) and Android `app_local_data_dir()`, plus WebView2 cookie hydration and popup auto-capture.
- **GitHub Releases Auto-Updater**:
  - Automatically checks GitHub Releases on launch, notifies when a newer version is available (ON by default, toggleable in Settings), and downloads & launches upgrades automatically.

## Downloads
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.1_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.1_x64_en-US.msi`
- **Android ARM64 APK**: `FungChord_0.1.1_android_arm64.apk`
