# APK verification (0.1.1, versionCode 2; built from source at 04530dd plus docs-only commits)
| APK | package | SHA-256 | signer cert SHA-256 |
|---|---|---|---|
| assay-0.1.1.apk (production, mainnet) | app.assay.seeker | 71677d7d995851481f7e13418f5b5097860a22290398c5691fb7de459517a2bc | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 |
| assay-judge-0.1.1.apk (judge, devnet) | app.assay.seeker.judge | f0351d8e7e82afff8e7beaeaf90fed5d5c9bd966363a76d1c5714d1fc6e98a1b | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 |

Signing certificates unchanged. apksigner v2 verifies; arm64-v8a; versionCode 2; embedded API URLs correct; secret scan of unpacked APKs clean. Superseded: 0.1.0 builds (they crash on every tab press, see evidence/device/tab-crash-emulator.md). Not verified: installation on the Tecno phone or any physical device.

## v0.1.2 (versionCode 3), verified 2026-12-12
| APK | SHA-256 | Signer cert SHA-256 (unchanged from 0.1.1) | Package | ABI | API URL embedded |
|---|---|---|---|---|---|
| assay-0.1.2.apk | 055ea223a796c7f88148afd2c0b576fecee104fb04cd722d5a345cc9f061e5af | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | app.assay.seeker | arm64-v8a | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.2.apk | 4654d43fdb4378604e31d589779c08add9280d69f3c1bd8d4ab9ba4ee3df94db | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 | app.assay.seeker.judge | arm64-v8a | https://assay-api-judge.assay-seeker.workers.dev |
`apksigner verify` passed (v2); secret scan of the unpacked APKs clean; permissions unchanged (camera, internet, NFC, vibrate, boot, notifications, network state, wake lock, FCM). Deployed Workers: judge `f586fa83-826c-4f36-9a99-f970cae97cbe`, production `fbea6d16-2baf-43f8-89ef-fd7ce613de9b` (migration 0007 applied to both D1 databases; existing rows preserved).

## v0.1.3 (versionCode 4), verified 2026-12-13
| APK | SHA-256 | Signer cert SHA-256 (unchanged) | Package | ABI | API URL embedded |
|---|---|---|---|---|---|
| assay-0.1.3.apk | e18e9b752a2eb74b42ab290b3a630f7cc82f298d6409f9541682a70ebd5f8175 | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | app.assay.seeker | arm64-v8a | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.3.apk | d5630de46156350b9601869ecaa4ef451072cc4f9d324d7d59dd531122c1d8e4 | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 | app.assay.seeker.judge | arm64-v8a | https://assay-api-judge.assay-seeker.workers.dev |
`apksigner verify` passed; secret scan of the unpacked APKs clean. Deployed Workers: judge `1c0fdd7f-63c0-42b6-a9f9-fa8dc2ed34ee`, production `bcceb679-d667-4b9f-8fe2-2f1ac5c13890` (migration 0008 applied to both databases).

## v0.1.4 (versionCode 5), verified 2026-12-13
| APK | SHA-256 | Signer cert SHA-256 (unchanged) | Package | ABI | API URL embedded |
|---|---|---|---|---|---|
| assay-0.1.4.apk | 1789d0e639dc7eb249f1637cf3b7b1f445493462f45ccf52b1cb51460abea055 | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | app.assay.seeker | arm64-v8a | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.4.apk | 6c7346b83db0d4251b2b8f610db11e11e54e2d4281db6046af1d686fae8a600a | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 | app.assay.seeker.judge | arm64-v8a | https://assay-api-judge.assay-seeker.workers.dev |
`apksigner verify` passed; secret scan of the unpacked APKs clean. Deployed Workers: judge `fe210106-0a04-4582-8693-8ca3f7bd2fa7`, production `2025ff83-d066-4262-ba0a-a96218258a7d` (no new migration). Android runtime check: not possible here (the release APKs are arm64-only and the only emulator is x86_64 without KVM); static checks above are what was verified.

## v0.1.5 (versionCode 6), verified 2026-12-14
| APK | SHA-256 | Signer cert SHA-256 (unchanged) | Package | ABI | API URL embedded |
|---|---|---|---|---|---|
| assay-0.1.5.apk | de38440ad5b4439749f09767b109fefee90577f26471acd17987e30380eee5b4 | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | app.assay.seeker | arm64-v8a | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.5.apk | 48e2ab223fc2cb14d86cd4c7362faf529ca0c8982b0e44c4cf197d3863f25cc0 | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 | app.assay.seeker.judge | arm64-v8a | https://assay-api-judge.assay-seeker.workers.dev |
`apksigner verify` passed; versionName 0.1.5; secret scan of the unpacked APKs clean. Deployed Workers: judge `8fd23abc-ebef-49b2-93e7-ad544c7297e3`, production `155bb957-c362-41f4-a507-07888b1eca9f` (no new migration). Not run on a device by the builder.


## v0.1.6 (versionCode 7), verified 2026-12-14
| APK | SHA-256 | Signer cert SHA-256 (unchanged) | Package | ABI | API URL embedded |
|---|---|---|---|---|---|
| assay-0.1.6.apk | dfa9c8695c244c55f73f8ea82f7a5348f6d27600707de0614534972d7c51f995 | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | app.assay.seeker | arm64-v8a | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.6.apk | 329be596c40d2899ac07786f45735538418f1e4d3f6a5c2bc186ab6352d5d78c | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 | app.assay.seeker.judge | arm64-v8a | https://assay-api-judge.assay-seeker.workers.dev |
`apksigner verify` passed; versionName 0.1.6; secret scan clean; the JS bundle contains the v0.1.6 strings (search labels, verdict wording, chart labels, copy control); no preview strings. Workers: judge `bde989d4-0653-47b6-9185-015d6959989b`, production `42a37fd0-53c2-44f4-95ef-d85f242c5fd9` (no migration). Not run on a device by the builder.
