# FungChord Desktop & Android v0.1.8

Release **v0.1.8** fixes Android in-place updates, keeping the FungChord
name and logo and the lightweight Rust rewrite goal (installer stays
around 6 MB, far below the 100 MB target).

## What's New in v0.1.8
- **Android updates without uninstalling**: releases up to v0.1.7 each
  generated a fresh signing keystore in CI, so every APK had a different
  signature and Android refused to update over an installed copy. CI now
  signs with one permanent keystore stored in GitHub Secrets (and fails
  instead of ever generating an ephemeral key again). See
  `docs/ANDROID_SIGNING.md`.
- **One last uninstall**: because the old APKs were signed with throwaway
  keys, installing v0.1.8 over v0.1.7 or older still needs one uninstall.
  Every release after v0.1.8 updates in place.
- **Pinned versionCode**: `bundle.android.versionCode` is locked to the
  semver-derived value (v0.1.8 → 1008) and CI verifies it always rises.

## Downloads
- **Android ARM64 APK**: `FungChord_0.1.8_android_arm64.apk`
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.8_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.8_x64_en-US.msi`
