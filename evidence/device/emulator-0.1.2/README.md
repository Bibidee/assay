# v0.1.2 runtime acceptance: Android EMULATOR results (not a physical device)
Environment: Android 34 google_apis x86_64 AVD under software emulation (no KVM, TCG), diagnostic x86_64 build of the v0.1.2 **judge** source (`app.assay.seeker.judge`, versionCode 3). The emulator has **no internet**, so provider and Worker calls fail by design.

| Check | Result | Evidence |
|---|---|---|
| App launches (cold start) | PASS | `home-launch.png` |
| Bottom-tab press does not crash (v0.1.1 regression), Explore tab | PASS, tab rendered, process stayed alive | `explore-offline.png` |
| Provider/network failure handled gracefully | PASS: readable error ("fetch failed … Unable to resolve host"), no crash | `explore-offline.png` |
| Remaining tabs (Wallet, More, Scan), before/after auth | **NOT COMPLETED**: the emulator's system_server became unstable under software emulation (adb `Can't find service: window`, black frames; the first emulator process also crashed). The app process did not crash (pid unchanged, no `ReactNativeJS` errors), but screenshots could not be captured. |
| Wallet connect / sign-in / reject / reconnect | **BLOCKED**: sign-in needs a server nonce from the Worker and the emulator has no internet. The official MWA Fake Wallet was built from source (`solana-mobile/mobile-wallet-adapter` commit `6dd6f876ca97b6a7b0c56f064c0c3b85ced9c3fd`, `fakewallet-v1-debug`) and installed, but not exercised. |
| Token inspection + chart, wallet activity/insights, merchant request, devnet signing/reconciliation, interrupted-submission recovery | **NOT RUN in the emulator** (need network). Covered instead by unit tests, the Surfpool fork end-to-end suite (`evidence/fork/`) and live Worker checks. |
The v0.1.1 emulator reproduction of the tab crash is in `../tab-crash-emulator.md`. No physical-device verification of v0.1.2 has been done.
