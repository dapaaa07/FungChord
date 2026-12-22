# Android release signing (permanent keystore)

Android only updates an installed app in place when the new APK has the
**same package name** (`com.music.fungchord.rust`), a **higher
versionCode**, and the **same signing certificate** as the installed one.

Releases up to v0.1.7 generated a brand-new keystore on every CI run
(`keytool -genkeypair` inside the workflow), so every APK was signed with a
different key. Android therefore refused in-place updates ("package
conflicts with an existing package") and users had to uninstall first.

From v0.1.8 on, CI signs with one permanent keystore that lives only in
GitHub Secrets. The workflow fails loudly if the secrets are missing; it
never falls back to an ephemeral key again.

## One-time setup (repository owner)

1. Generate the permanent keystore once, on your own machine, and back it
   up somewhere safe (password manager / offline copy). Losing it means
   users must uninstall once more, so treat it like a release credential:

   ```sh
   keytool -genkeypair -v -keystore fungchord-release.jks \
     -alias fungchord -keyalg RSA -keysize 4096 -validity 10000 \
     -dname "CN=FungChord, OU=Mobile, O=FungChord, L=Jakarta, ST=ID, C=ID"
   ```

   Or run `scripts/generate-android-keystore.sh`, which does the same and
   prints the base64 form.

2. In GitHub: repository **Settings → Secrets and variables → Actions →
   New repository secret**, add four secrets:

   | Secret | Value |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | `base64 -w0 fungchord-release.jks` output |
   | `ANDROID_KEYSTORE_PASSWORD` | keystore password |
   | `ANDROID_KEY_ALIAS` | `fungchord` |
   | `ANDROID_KEY_PASSWORD` | key password |

3. Never commit the `.jks` file or its passwords to the repository.

## versionCode

`bundle.android.versionCode` in `src-tauri/tauri.conf.json` is pinned to
the semver-derived value `major*1000000 + minor*1000 + patch`
(v0.1.8 → 1008). Bump it together with the version on every release; CI
fails if they disagree.

## What existing users see

APKs up to v0.1.7 were each signed with a different throwaway key, so
installing v0.1.8 over them still requires **one last uninstall**. Every
release after that is signed with the permanent keystore and updates in
place, no uninstall needed.
