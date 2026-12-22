# FungChord Desktop & Android v0.1.7

Release **v0.1.7** aligns the update system with the original BitChord (kushagrasinghx/BitChord), keeping the FungChord name and logo and the lightweight Rust rewrite goal (installer stays around 6 MB, far below the 100 MB target).

## What's New in v0.1.7
- **Software Update dialog**: the once-per-launch update notice is now the original's frosted alert (270px card, 14px corner, hairline stacked actions) with the release's What's New notes, Download Now / Remind Me Later, a hairline progress fill while downloading, and Cancel.
- **Verified downloads**: the update asset's size and GitHub-published SHA-256 digest are checked before the installer ever sees the file; a failed check deletes the download.
- **Resumable downloads**: update bytes land in a `.part` file and an interrupted download resumes with an HTTP Range request instead of starting over.
- **Android in-app install**: the downloaded APK is handed to the system package installer from inside the app (with the install-unknown-apps permission declared), instead of only downloading. Windows keeps the passive NSIS/MSI update flow.
- Updates are checked once per launch against GitHub Releases of dapaaa07/FungChord; notification and auto-install toggles remain in Settings.

## Downloads
- **Android ARM64 APK**: `FungChord_0.1.7_android_arm64.apk`
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.7_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.7_x64_en-US.msi`
