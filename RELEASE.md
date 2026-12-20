# FungChord Desktop v0.1.0 — First Production Rust Release

**FungChord Desktop v0.1.0** is the inaugural release of the full **Rust + Tauri v2 + SolidJS** rewrite inspired by **BitChord Desktop Revived**, delivering massive installer size and memory reductions while keeping Apple Music-inspired *Visual Astra* Liquid Glass aesthetics.

## Highlights
- **Tiny Native Footprint**: `5.05 MiB` NSIS `.exe` setup & `6.24 MiB` `.msi` installer (`9.22 MiB` core binary), **185 ms** cold startup, and **33.1 MiB** Rust core Working Set (`8.8 MiB` Private Commit).
- **Hi-Fi Rust Audio Engine**: `symphonia` decoder + `cpal` / **WASAPI Exclusive (Bit-Perfect)** output, 10-band Parametric EQ, Spatial Crossfeed, `-14 LUFS` loudness normalization, Playback Speed (`0.75×`–`2.0×`), Smooth Crossfade (`0–8s`), and Sleep Timer.
- **Potato Mode (MVP)**: Disables all GPU animations/blurs/tint layers, trims Windows RAM working set & stream proxy caches, closes unused BotGuard WebView2 instances, and uses lightweight AAC streaming.
- **Visual Astra UI + Liquid Glass Context Menu**: Right-click or `···` track menu (*Like, Dislike, Share, Add to playlist, Start radio, Play next, Add to queue, Download, Song Info*), Dynamic Artist backgrounds, and filterable YouTube Music search with debounced autocomplete.
- **Multi-Provider Lyrics Engine**: Cascade across `lrc.red`, `BiniLyrics`, `BetterLyrics`, `BetterLyrics Portato`, `LyricsPlus`, `Unison`, `KuGou`, `LRCLIB`, plus custom providers, offline **Romaji** (Kana/Hangul), **ID / EN Translation**, and an **Always-on-Top Floating Lyrics OSD** window.
- **Connectivity & Integrations**: Pure-Rust **Listen Together** host & client, **Cross Control LAN Remote** (control from phone browser/BitChord Android over Wi-Fi), Spotify playlist integration, Discord RPC, ListenBrainz / Resonance / Last.fm scrobbling, System Tray, Windows Global Media Keys, Downloads Manager, Song Cache limit, and JSON Backup Export/Restore.
- **Built-in GitHub Release Auto-Updater**: Automatically checks for new releases, notifies the user (toggleable in Settings, ON by default), and downloads & launches passive `/P /UPDATE` upgrades.

## Downloads
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.0_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.0_x64_en-US.msi`
