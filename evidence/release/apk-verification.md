# APK verification (0.1.1, versionCode 2; built from source at 04530dd plus docs-only commits)
| APK | package | SHA-256 | signer cert SHA-256 |
|---|---|---|---|
| assay-0.1.1.apk (production, mainnet) | app.assay.seeker | 71677d7d995851481f7e13418f5b5097860a22290398c5691fb7de459517a2bc | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 |
| assay-judge-0.1.1.apk (judge, devnet) | app.assay.seeker.judge | f0351d8e7e82afff8e7beaeaf90fed5d5c9bd966363a76d1c5714d1fc6e98a1b | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 |

Signing certificates unchanged. apksigner v2 verifies; arm64-v8a; versionCode 2; embedded API URLs correct; secret scan of unpacked APKs clean. Superseded: 0.1.0 builds (they crash on every tab press, see evidence/device/tab-crash-emulator.md). Not verified: installation on the Tecno phone or any physical device.

## v0.1.2 (versionCode 3), verified 2026-12-12
| APK | SHA-256 | Signer cert SHA-256 (unchanged from 0.1.1) | Package | ABI | API URL embedded |
|---|---|---|---|---|---|
| assay-0.1.2.apk | 2e8e2756f7e61cab047aaf0b3b7f9f405bc5bf97e54c3a0a70025c138c58e91c | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | app.assay.seeker | arm64-v8a | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.2.apk | c15b219d67b4619c8268acb53d8b069a0f563c08d1e3648f9e05a7e914bee644 | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 | app.assay.seeker.judge | arm64-v8a | https://assay-api-judge.assay-seeker.workers.dev |
`apksigner verify` passed (v2); secret scan of the unpacked APKs clean; permissions unchanged (camera, internet, NFC, vibrate, boot, notifications, network state, wake lock, FCM). Deployed Workers: judge `8b86e4c9-98d0-492f-887d-8b63edae0278`, production `c855d109-a3eb-4be0-8ba3-d8c3585b8a7e`.
