# APK verification (2026-12-11)

| | production | judge |
|---|---|---|
| file | assay-0.1.0.apk | assay-judge-0.1.0.apk |
| package | app.assay.seeker | app.assay.seeker.judge |
| versionName/Code | 0.1.0 / 1 | 0.1.0 / 1 |
| API | https://assay-api.tally-fin-9677b8c0.workers.dev (mainnet) | https://assay-api-judge.tally-fin-9677b8c0.workers.dev (devnet) |
| signing cert | CN=ASSAY release, SHA-256 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 | CN=ASSAY judge, SHA-256 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 |
| apksigner verify | passes (v2) | passes (v2) |
| secret scan of unpacked APK (1294 files each) | clean | clean |

Separate keystores; neither is in Git. Built with JDK 17, arm64-v8a only, release signing injected via environment.
**Not verified**: installation and runtime on a device or emulator (none available here). arm64-v8a only, so no x86 emulator image.
