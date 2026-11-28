#!/usr/bin/env bash
# Run locally on a trusted owner device; never paste private credentials into chat.
set -euo pipefail
umask 077
for cmd in gh keytool sha256sum base64; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 1; }; done
repo=MahirNFT/Sako
dir="$HOME/.sako-signing"
mkdir -p "$dir"
chmod 700 "$dir"
key="$dir/sako-release.p12"
if [[ -L "$key" ]]; then echo 'Refusing symbolic-link keystore'; exit 1; fi
gh auth status
echo "Signing repository: $repo"
echo "Backup location: $dir (private local storage)"
read -r -p 'Continue with this repository? [yes/no] ' proceed
[[ "$proceed" == yes ]] || exit 1
if [[ -f "$key" ]]; then
  echo 'Existing signing key found. It will be reused, never overwritten.'
  read -r -s -p 'Existing keystore password: ' SAKO_SIGNING_PASSWORD; echo
else
  echo 'Create a strong password and save it in your password manager.'
  read -r -s -p 'New keystore password (16+ characters): ' SAKO_SIGNING_PASSWORD; echo
  [[ "${#SAKO_SIGNING_PASSWORD}" -ge 16 ]] || { echo 'Password is too short'; exit 1; }
  read -r -s -p 'Repeat password: ' confirm; echo
  [[ "$SAKO_SIGNING_PASSWORD" == "$confirm" ]] || { echo 'Passwords do not match'; exit 1; }
  unset confirm
fi
export SAKO_SIGNING_PASSWORD
trap 'unset SAKO_SIGNING_PASSWORD' EXIT
if [[ ! -f "$key" ]]; then
 keytool -genkeypair -alias sako -keyalg RSA -keysize 3072 -validity 10000 -storetype PKCS12 -keystore "$key" -storepass:env SAKO_SIGNING_PASSWORD -keypass:env SAKO_SIGNING_PASSWORD -dname "CN=SAKO Android Release"
 chmod 600 "$key"
fi
fingerprint="$(keytool -exportcert -alias sako -keystore "$key" -storetype PKCS12 -storepass:env SAKO_SIGNING_PASSWORD | sha256sum | awk '{print $1}')"
[[ "$fingerprint" =~ ^[a-f0-9]{64}$ ]] || { echo 'Certificate verification failed'; exit 1; }
# Refuse accidental rotation if the local public fingerprint has already been enrolled.
if [[ -f "$dir/certificate.sha256" ]] && [[ "$(cat "$dir/certificate.sha256")" != "$fingerprint" ]]; then echo 'Local signing certificate changed; stop and investigate'; exit 1; fi
printf '%s\n' "$fingerprint" > "$dir/certificate.sha256"
echo 'Keep a separate encrypted offline backup of the keystore and password before distributing releases.'
read -r -p 'Type upload to store signing credentials in GitHub Actions: ' approve
[[ "$approve" == upload ]] || exit 1
base64 -w 0 "$key" | gh secret set SAKO_SIGNING_KEYSTORE_B64 --repo "$repo"
printf '%s' "$SAKO_SIGNING_PASSWORD" | gh secret set SAKO_SIGNING_PASSWORD --repo "$repo"
printf '%s' "$fingerprint" | gh secret set SAKO_SIGNING_CERT_SHA256 --repo "$repo"
echo 'Signing secrets installed. Rerun the SAKO Android Signed Release workflow.'
echo 'Never delete your local keystore or lose its password.'
