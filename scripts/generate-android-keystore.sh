#!/usr/bin/env bash
# Generate the ONE permanent FungChord Android release keystore.
# Run once, back the .jks up safely, then store it in GitHub Secrets as
# ANDROID_KEYSTORE_BASE64 (see docs/ANDROID_SIGNING.md).
# Never commit the generated file.
set -euo pipefail

OUT="${1:-fungchord-release.jks}"
ALIAS="${ANDROID_KEY_ALIAS:-fungchord}"

if [ -e "$OUT" ]; then
  echo "Refusing to overwrite existing $OUT" >&2
  exit 1
fi

keytool -genkeypair -v -keystore "$OUT" \
  -alias "$ALIAS" -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=FungChord, OU=Mobile, O=FungChord, L=Jakarta, ST=ID, C=ID"

echo
echo "Keystore written to $OUT (alias: $ALIAS)"
echo "Back it up, then add these GitHub Actions secrets:"
echo "  ANDROID_KEYSTORE_BASE64   = base64 -w0 $OUT"
echo "  ANDROID_KEYSTORE_PASSWORD = the keystore password you just set"
echo "  ANDROID_KEY_ALIAS         = $ALIAS"
echo "  ANDROID_KEY_PASSWORD      = the key password you just set"
