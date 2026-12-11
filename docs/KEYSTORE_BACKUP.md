# Signing-key backup (owner action)
Keystores live in `/root/.assay-secrets/` of the build container (ephemeral!): `release.keystore`, `judge.keystore`, `signing.env`. Losing the release key means you can never update the published app.
1. From a session shell: `tar czf - -C /root/.assay-secrets release.keystore judge.keystore signing.env | gpg --symmetric --cipher-algo AES256 -o assay-keys.tgz.gpg` (choose a passphrase you store in a password manager).
2. Copy `assay-keys.tgz.gpg` to two offline places (encrypted USB + password-manager attachment). Never Git, chat or cloud drive unencrypted.
3. Verify: decrypt, then `keytool -list -keystore release.keystore` and compare the SHA-256 cert fingerprint with `evidence/release/apk-verification.md`.
4. Same procedure for `/root/.assay-secrets/firebase/` (google-services + FCM service-account key); the FCM key can be rotated in Google Cloud IAM.
