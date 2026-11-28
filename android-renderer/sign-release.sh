#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${SAKO_SIGNING_KEYSTORE_B64:?Set SAKO_SIGNING_KEYSTORE_B64 in GitHub Actions secrets}"
: "${SAKO_SIGNING_PASSWORD:?Set SAKO_SIGNING_PASSWORD in GitHub Actions secrets}"
: "${SAKO_SIGNING_CERT_SHA256:?Set SAKO_SIGNING_CERT_SHA256 in GitHub Actions secrets}"
expected="$(printf '%s' "$SAKO_SIGNING_CERT_SHA256" | tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]')"
[[ "$expected" =~ ^[a-f0-9]{64}$ ]] || { echo 'Invalid signing certificate fingerprint'; exit 1; }
work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/sako-signing.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
printf '%s' "$SAKO_SIGNING_KEYSTORE_B64" | base64 -d > "$work/sako.p12"
[[ -s "$work/sako.p12" ]] || { echo 'Invalid signing keystore'; exit 1; }
unset SAKO_SIGNING_KEYSTORE_B64
# Validate the enrolled certificate before signing anything.
actual="$(keytool -exportcert -alias sako -keystore "$work/sako.p12" -storetype PKCS12 -storepass:env SAKO_SIGNING_PASSWORD | sha256sum | awk '{print $1}')"
[[ "$actual" == "$expected" ]] || { echo 'Signing certificate mismatch; refusing release'; exit 1; }
tools="$ANDROID_HOME/build-tools/35.0.0"
unsigned=app/build/outputs/apk/release/app-release-unsigned.apk
[[ -f "$unsigned" ]] || { echo 'Unsigned release APK missing'; exit 1; }
version="$(sed -n "s/.*versionName '\([^']*\)'.*/\1/p" app/build.gradle)"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'Invalid version'; exit 1; }
"$tools/zipalign" -P 16 -f 4 "$unsigned" "$work/aligned.apk"
mkdir -p signed-output
output="signed-output/sako-$version-release.apk"
"$tools/apksigner" sign --ks "$work/sako.p12" --ks-type PKCS12 --ks-key-alias sako --ks-pass env:SAKO_SIGNING_PASSWORD --key-pass env:SAKO_SIGNING_PASSWORD --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --out "$output" "$work/aligned.apk"
unset SAKO_SIGNING_PASSWORD
"$tools/zipalign" -c -P 16 4 "$output"
"$tools/apksigner" verify --verbose --print-certs --min-sdk-version 26 "$output" > "$work/verify.txt"
actual="$(awk -F': ' '/^Signer #1 certificate SHA-256 digest:/{print $2}' "$work/verify.txt" | tr -d '\r' | tr '[:upper:]' '[:lower:]')"
[[ "$actual" == "$expected" ]] || { rm -f "$output"; echo 'APK signer mismatch'; exit 1; }
(cd signed-output && sha256sum "sako-$version-release.apk" > SHA256SUMS && printf '%s\n' "$actual" > SIGNER-SHA256.txt)
echo 'PASS: release APK signature, alignment and enrolled certificate verified.'
