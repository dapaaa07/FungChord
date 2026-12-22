# FungChord Desktop & Android v0.1.6

Release **v0.1.6** fixes Android playback still failing with `NotSupportedError: Failed to load because no supported source was found` on v0.1.5, and restyles the mobile layout to match the reference design.

## What's New in v0.1.6
- **Upstream stream probing**: format URLs are now probed with a 2-byte Range request before proxy tickets are registered. Guest VISIONOS/ANDROID_VR googlevideo URLs are frequently rejected upstream with HTTP 403 (PO-token/SABR enforcement) even though the player response lists them, and same-client format fallbacks all failed identically. If no format from the first client streams, playback now falls through to the other player clients (IOS, ANDROID_VR, WEB_REMIX, VISIONOS) until one actually streams.
- **Upstream status in errors**: if every probed upstream rejects the stream, the error shown in the dock includes the per-client, per-itag HTTP statuses, and the stream proxy returns an `x-upstream-status` header plus the upstream status in its error body.
- **Mobile layout**: pure black background, white FungChord logo top-left with account avatar top-right, mood chips (Feel good, Energize, Relax, Commute, Workout), Top Picks for You as large horizontal-scroll cards with bottom overlay text, Recents as a simple list, dark rounded floating mini player above a dark pill bottom navigation (Home, Explore, Radio, Library, Search) with the active tab highlighted. Desktop layout is unchanged.
- OAuth device-flow sign-in remains the primary sign-in on every platform; pasting a cookie stays an optional fallback.

## Downloads
- **Android ARM64 APK**: `FungChord_0.1.6_android_arm64.apk`
- **Windows x64 Setup (Recommended)**: `FungChord_0.1.6_x64-setup.exe`
- **Windows x64 MSI**: `FungChord_0.1.6_x64_en-US.msi`
