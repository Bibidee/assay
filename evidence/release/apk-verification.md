# APK verification (final pass, built from source of commit 3f946bc plus this evidence commit)
| APK | package | SHA-256 | signer cert SHA-256 |
|---|---|---|---|
| assay-0.1.0.apk (production, mainnet) | app.assay.seeker | dadd00955ecc6d91d59a1330e4694a5df51de481f4f4014b4bb4630661184916 | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 |
| assay-judge-0.1.0.apk (judge, devnet) | app.assay.seeker.judge | 8b498a1c6cd3c4a81d0a6f7b49d19fc2d8d77beebfc7cff47f82798386c42fe1 | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 |

Signing identities are unchanged from the earlier build (same certificate digests). apksigner v2 verifies; permissions: camera, internet, NFC, vibrate, notifications, boot, FCM; embedded API URLs match each variant; `scripts/secret-scan.mjs` over both unpacked APKs: clean (1338 files); native widget module classes (AssayWidget, setPortfolio) present in dex. The Firebase client key in the APK is the public client key.
