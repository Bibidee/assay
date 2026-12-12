# APK verification (0.1.1, versionCode 2; built from source at 04530dd plus docs-only commits)
| APK | package | SHA-256 | signer cert SHA-256 |
|---|---|---|---|
| assay-0.1.1.apk (production, mainnet) | app.assay.seeker | 71677d7d995851481f7e13418f5b5097860a22290398c5691fb7de459517a2bc | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 |
| assay-judge-0.1.1.apk (judge, devnet) | app.assay.seeker.judge | f0351d8e7e82afff8e7beaeaf90fed5d5c9bd966363a76d1c5714d1fc6e98a1b | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 |

Signing certificates unchanged. apksigner v2 verifies; arm64-v8a; versionCode 2; embedded API URLs correct; secret scan of unpacked APKs clean. Superseded: 0.1.0 builds (they crash on every tab press, see evidence/device/tab-crash-emulator.md). Not verified: installation on the Tecno phone or any physical device.

## v0.1.2 (versionCode 3), verified 2026-12-12
| APK | SHA-256 | Signer cert SHA-256 (unchanged from 0.1.1) | Package | ABI | API URL embedded |
|---|---|---|---|---|---|
| assay-0.1.2.apk | 78463e196894ded55128350a1c31049d8bc9e9ca293c33a3b689efe4a6fc4c0e | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | app.assay.seeker | arm64-v8a | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.2.apk | f97d6932de31619cbc9b680d3d9ee1a0f7918575b0c18dc16411405495284266 | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 | app.assay.seeker.judge | arm64-v8a | https://assay-api-judge.assay-seeker.workers.dev |
`apksigner verify` passed (v2); secret scan of the unpacked APKs clean; permissions unchanged (camera, internet, NFC, vibrate, boot, notifications, network state, wake lock, FCM). Deployed Workers: judge `f586fa83-826c-4f36-9a99-f970cae97cbe`, production `fbea6d16-2baf-43f8-89ef-fd7ce613de9b` (migration 0007 applied to both D1 databases; existing rows preserved).
