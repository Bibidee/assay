# APK verification (hardening pass 2026-12-12; built from source commit e411e08, later commits are docs/evidence only)
| APK | package | SHA-256 | signer cert SHA-256 |
|---|---|---|---|
| assay-0.1.0.apk (production, mainnet) | app.assay.seeker | 7f0792710c3d92221c31d7791f9b59df0674d47995df5ab210f763288629a6d9 | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 |
| assay-judge-0.1.0.apk (judge, devnet) | app.assay.seeker.judge | bafa38f89023085b9bb5bb66aaca180e190b0da33a2a09017d4a2214681cb9fe | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 |

Signing certificates are identical to the previous build. apksigner v2 verifies; arm64-v8a only; minSdk 24; permissions: camera, internet, NFC, vibrate, notifications, boot, FCM (plus launcher-badge permissions from the notifications library); embedded API URLs: production `assay-api.assay-seeker.workers.dev`, judge `assay-api-judge.assay-seeker.workers.dev`; AssayWidget native module present; secret scan of unpacked APKs clean. Not verified: installation or execution on any device.
