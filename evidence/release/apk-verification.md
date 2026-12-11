# APK verification (2026-12-11)

Source commit of the app code: `14a2749` (later commits on the branch change docs/evidence only). Built locally with JDK 17, arm64-v8a, `ASSAY_PREVIEW` unset.

| APK | package | SHA-256 | signing cert SHA-256 | backend embedded |
|---|---|---|---|---|
| assay-0.1.0.apk (production) | app.assay.seeker | f4e6463e7aec13f33735da25c665da0b5606a5c3eb9169d1e9c41fef2b79d34b | 577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300 (CN=ASSAY release) | https://assay-api.assay-seeker.workers.dev |
| assay-judge-0.1.0.apk (judge) | app.assay.seeker.judge | db58f4e10528ceb095bcea1b21ee1a4bf58389f5ec255d86fecd94c19bbe6aaa | 49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7 (CN=ASSAY judge) | https://assay-api-judge.assay-seeker.workers.dev |

Checks: `apksigner verify` exit 0 for both; permissions CAMERA, INTERNET, VIBRATE, ACCESS_NETWORK_STATE (plus the app's own dynamic-receiver permission); secret scan clean over 1319 unpacked files each; no `mock.assay.invalid` preview strings; keystores outside Git.
Not verified: installation or behaviour on a device.
