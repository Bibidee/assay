# APK verification (2026-12-11)
Source commit: b47e228 (plus this evidence commit; no apps/mobile changes after b47e228). Built with Firebase client config (public by design) from /root/.assay-secrets/firebase.
e67f9a784ebfdbe3e1d2445a5672eced9cacf8a6ec1c36f7f140736c85136bd5  assay-0.1.0.apk
569d1744ea83eae32e368b69587d0fc074c3379a0d8eb764f7c2affae40d9828  assay-judge-0.1.0.apk

| | production | judge |
|---|---|---|
| package | app.assay.seeker | app.assay.seeker.judge |
| API | assay-api.assay-seeker.workers.dev | assay-api-judge.assay-seeker.workers.dev |
| signer cert SHA-256 | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 |
apksigner verify: pass (v2). Permissions: CAMERA, INTERNET, NFC, VIBRATE, POST_NOTIFICATIONS, ACCESS_NETWORK_STATE, WAKE_LOCK, RECEIVE_BOOT_COMPLETED, c2dm RECEIVE (+ library badge permissions from expo-notifications). NFC feature not required.
Scan of unpacked APKs: no service-account private key, no provider keys, no mock host. Matches for "BEGIN PRIVATE"/"private_key" are library string constants. The embedded Firebase API key (AIza…) is the client key, public by design.
Not verified: install/launch on any device, MWA, push delivery, NFC, widget, share target.
