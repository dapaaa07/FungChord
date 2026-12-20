<div align="center">

# FungChord

**High-performance YouTube Music & Hi-Fi audio client for Windows & Android — rewritten from scratch in Rust + Tauri v2 + SolidJS under GNU GPL v3.0.**

[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64%20%7C%20Android%20arm64-09090b?style=flat-square)](https://github.com/dapaaa07/FungChord/releases)
[![Installer Size](https://img.shields.io/badge/installer-5.07%20MiB%20(.exe)%20%7C%20APK-facc15?style=flat-square)](https://github.com/dapaaa07/FungChord/releases)
[![License](https://img.shields.io/badge/license-GPL--3.0-27272a?style=flat-square)](https://github.com/dapaaa07/FungChord/blob/main/LICENSE)
[![Release](https://img.shields.io/github/v/release/dapaaa07/FungChord?style=flat-square&color=facc15)](https://github.com/dapaaa07/FungChord/releases)

**[Download Latest Release](https://github.com/dapaaa07/FungChord/releases)** · **[Release Notes](https://github.com/dapaaa07/FungChord/blob/main/RELEASE.md)** · **[Report an Issue](https://github.com/dapaaa07/FungChord/issues)**

</div>

---

## About & Overview

**FungChord** is a ground-up native Rust rewrite derived from and inspired by open-source **[BitChord Desktop Revived](https://github.com/Bntagaaa/BitChord-Desktop-Revived)** and upstream **[BitChord](https://github.com/kushagrasinghx/BitChord)** (both licensed under **GNU GPL v3.0**). It preserves BitChord's signature Apple Music-inspired *Visual Astra* Liquid Glass interface while replacing the heavy JVM / Compose Desktop stack with a lightweight Rust core, native Windows WASAPI audio pipeline, Android `MediaSession` runtime, and fine-grained SolidJS UI.

Because FungChord is a derivative work of BitChord, the entire project retains and is distributed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**.

The result is a sub-10 MB binary (`~5 MiB` Windows setup installer), ~185 ms cold window launch, and dramatic reductions in memory overhead — complete with **Potato Mode (MVP)** for low-end PCs and laptops.

---

## Verified Performance & Size Benchmarks (Windows x64)

Measured on Windows x64 production release (`lto = "fat"`, `opt-level = "s"`, `strip = "symbols"`) side-by-side against the original JVM build:

| Metric | BitChord (Original JVM) | **FungChord (Rust + Tauri v2)** | Improvement |
| :--- | :--- | :--- | :--- |
| **Installer Size** | ~278 MB | **5.05 MiB** (`.exe`) / **6.24 MiB** (`.msi`) | **~44× – 55× smaller** |
| **Main Executable** | JVM + Compose Runtime | **9.22 MiB** (`bitchord-desktop.exe`) | Native x64 binary |
| **Cold Startup** | ~2,000+ ms | **185 ms** (Window Ready) | **Instant launch** |
| **Core Private Commit RAM** | 1,158.8 MiB (JVM process) | **8.8 MiB** Rust core (+28.7 MiB WebView2) | **~30× lower total private commit** |
| **Working Set RAM (Idle Core)** | 72.2 MiB paged | **33.1 MiB** Rust core (+99.4 MiB WebView2) | **Zero JVM GC pauses** |

---

## Features

### Hi-Fi Audio Engine & DSP (`bitchord-audio`)
- **Native Rust Decoding**: Pure-Rust `symphonia` decoder supporting FLAC, ALAC, AAC, Opus, MP3, Vorbis, and WAV.
- **WASAPI Shared & Exclusive (Bit-Perfect)**: Direct `cpal` shared output or true `wasapi` Exclusive mode bypassing the Windows mixer, complete with automatic Bit-Perfect verification status.
- **Lock-Free DSP Chain**: 10-band State-Variable Filter Parametric Equalizer with presets, Spatial Crossfeed, `-14 LUFS` Loudness Normalization, **Playback Speed (`0.75×` – `2.0×`)**, **Smooth Crossfade (`0–8s`)**, and **Sleep Timer** (`15m`, `30m`, `45m`, `60m`, or `End of track`).
- **Multi-Tier Audio Sources & Addons**: Quality tiers (`Low`, `Medium`, `High`, `Lossless`) across built-in JioSaavn (`320 kbps` encrypted MP4 stream decryptor), custom HTTP Addon servers, and YouTube Music fallback.

### Visual Astra UI & Experience
- **Liquid Glass + Windows DWM Mica**: Translucent dock, sidebars, adaptive light/dark theme, and Apple Music-style **Right-Click / `···` Track Context Menu** (*Like, Dislike, Share, Add to playlist, Start radio, Play next, Add to queue, Download, Song Info*).
- **Dynamic Artist Pages**: Adaptive dominant-color background gradient extracted from artist artwork, Latest Release hero, 3×3 Top Songs matrix, Albums, Singles, Videos, and Similar Artists.
- **YouTube Music Search & Library**: Filterable Search (`All`, `Songs`, `Videos`, `Albums`, `Artists`, `Playlists`), debounced autocomplete + local/account search history, Local Playlists, Spotify Playlists in Sidebar/Library, and JSON Backup Export & Restore.
- **Potato Mode (MVP)**: One-click extreme optimization disabling animations, blurs, blend effects, and ambient layers, freeing WebView2/BotGuard memory, throttling polling (`950 ms`), forcing lightweight AAC streams, and trimming the Windows RAM working set.

### Multi-Provider Lyrics Engine
- **Synced & Word-Synced Providers**: Built-in cascade across `lrc.red`, `BiniLyrics`, `BetterLyrics`, `BetterLyrics Portato`, `LyricsPlus`, `Unison`, `KuGou`, `LRCLIB`, plus custom HTTP/TTML/LRC provider configuration with live connection tester.
- **Smooth Motion & Helpers**: `requestAnimationFrame` quintic-eased auto-scroll, offline **Romaji** phonetic aid (Japanese Hiragana/Katakana & Korean Hangul), on-demand **ID / EN Translation**, and an **Always-on-Top Floating Desktop Lyrics (OSD)** window.

### Connectivity & Windows Integration
- **Listen Together (Pure Rust)**: Built-in `axum` WebSocket Party Host + NTP clock-sync client (compatible with BitChord party codes, no Go runtime needed).
- **Cross Control (LAN Wi-Fi Remote)**: Built-in Wi-Fi HTTP/WebSocket remote control server (`0.0.0.0:9753`) with a mobile-ready remote web interface so any phone browser or BitChord Android on the same Wi-Fi can control playback, volume, seek, and queue.
- **Integrations**: YouTube Music authenticated session + local QuickJS `yt-dlp/ejs` cipher solver & WebView2 `PoToken` minting, Spotify playlist sync, Discord Desktop Local IPC Rich Presence, and ListenBrainz / Resonance / Last.fm scrobbling.
- **Windows Native OS Integration**: System Tray menu (*Show, Play/Pause, Next, Previous, Quit*), *Minimize to Tray on Close*, Global Windows Multimedia Keys (`Play/Pause`, `Next`, `Prev`, `Stop`), configurable Downloads folder + File Explorer shortcut, and LRU Song Cache Limit.
- **Auto-Updater (GitHub Releases)**: Automatically checks the [Releases Page](https://github.com/dapaaa07/FungChord/releases) on startup, notifies when a newer version is available (toggleable in Settings, **ON by default**), and downloads & launches the seamless Windows update installer.
- **Android Mobile Build (`.apk`)**: Shares the exact Rust core (`bitchord-core`, `bitchord-innertube`) and SolidJS *Visual Astra* UI via **Tauri v2 Mobile**, featuring a touch-friendly bottom navigation bar, floating mobile mini-player, and Android **`MediaSession`** playback controls (lockscreen, notification shade, Bluetooth headsets).

---

## Installation

### Windows 10 / 11 (x64)
1. Open the **[FungChord Releases Page](https://github.com/dapaaa07/FungChord/releases)**.
2. Download either:
   - **`FungChord_<version>_x64-setup.exe`** (Recommended — supports passive `/P /UPDATE` auto-updates)
   - **`FungChord_<version>_x64_en-US.msi`** (Enterprise / Windows Installer package)
3. Run the installer. Microsoft Edge WebView2 Runtime is included by default on Windows 11 and bootstrapped automatically on Windows 10 if absent.

> Subsequent updates are checked automatically from inside the app and can be managed in **Settings → About FungChord** or **Settings → Window & system**.

### Android (ARM64)
1. Open the **[FungChord Releases Page](https://github.com/dapaaa07/FungChord/releases)** on your phone and download **`FungChord_<version>_android_arm64.apk`**.
2. Install the APK (allow installation from your browser if prompted).
3. Supports YouTube Music discovery, Multi-Provider Lyrics, Listen Together, Cross Control, Spotify/YouTube cookie sync, and Android lockscreen/Bluetooth `MediaSession`.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Ctrl + K` | Quick Search overlay |
| `Ctrl + B` or `Ctrl + \` | Collapse / Expand sidebar |
| `Ctrl + L` | Toggle Lyrics panel |
| `Ctrl + U` | Toggle Up Next queue panel |
| `Ctrl + Right` / `Ctrl + Left` | Next / Previous track |
| `F` or `F11` | Toggle Fullscreen Now Playing |
| `Ctrl + /` | Show Keyboard Shortcuts |

---

## Workspace Architecture

| Crate / Directory | Responsibility |
| :--- | :--- |
| [`crates/bitchord-core`](crates/bitchord-core) | StreamProxy HTTP range server, Listen Together Rust host/client, Cross Control LAN server, GitHub Releases SemVer auto-updater |
| [`crates/bitchord-audio`](crates/bitchord-audio) | `symphonia` decoder, `cpal` Shared & `wasapi` Exclusive engine, lock-free SVF 10-band EQ, spatial crossfeed, loudness norm, varispeed Catmull-Rom resampler |
| [`crates/bitchord-innertube`](crates/bitchord-innertube) | YouTube Music & YouTube InnerTube API, QuickJS `ejs` cipher solver, BotGuard PoToken bridge, JioSaavn DES-ECB decryptor, HTTP addons, Spotify/Discord/Scrobblers, multi-provider lyrics & translation |
| [`src-tauri`](src-tauri) | Tauri v2 desktop runtime, DWM Mica (`window-vibrancy`), System Tray, Win32 Global Media Keys, OSD Lyrics window, Song Cache, Auto-Updater installer |
| [`src`](src) | SolidJS + TypeScript *Visual Astra* Liquid Glass interface |

---

## Building from Source (Windows)

### Prerequisites
- **Node.js 20+** and **npm**
- **Rust stable** (`x86_64-pc-windows-msvc`) via [rustup](https://rustup.rs/)
- **MSVC Build Tools** (Desktop development with C++)

### Development & Production Commands

```bash
# Install frontend dependencies
npm install

# Run in development mode
npm run tauri dev

# Typecheck, bundle frontend, and run Rust tests
npm run build
cargo test --workspace --exclude bitchord-desktop

# Build production NSIS (.exe) & WiX (.msi) installers
npm run tauri build
```

Generated installers will be written to:
- `target/release/bundle/nsis/FungChord_<version>_x64-setup.exe`
- `target/release/bundle/msi/FungChord_<version>_x64_en-US.msi`

---

## About, Credits & License (GNU GPL v3.0)

- **Origin & Lineage**: FungChord is a Rust + Tauri v2 + SolidJS rewrite and derivative of **[BitChord Desktop Revived](https://github.com/Bntagaaa/BitChord-Desktop-Revived)** and original **[BitChord](https://github.com/kushagrasinghx/BitChord)**.
- **License**: Distributed under the **GNU General Public License v3.0 (`GPL-3.0-only`)** — see the full license text in [`LICENSE`](LICENSE).
- **Copyleft Notice**: In accordance with GNU GPL v3.0, FungChord remains free and open-source software; anyone redistributing or modifying FungChord must preserve copyright/origin notices and release derivative works under the same GPL-3.0 license without additional restrictions.
- **Core Open-Source Stack**: Rust, Tauri v2, SolidJS, Symphonia, WASAPI / `cpal`, `rquickjs` (`yt-dlp/ejs`), `axum`, and `tokio`.
