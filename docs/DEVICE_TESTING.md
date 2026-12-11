# Physical-device test checklist

Nothing below has been run on hardware. Browser fixtures and the Surfpool fork are NOT device evidence. Record each result (pass/fail, device model, Android version, APK SHA-256) in `evidence/device/`.

## A. Any Android phone (API 29+, MWA-capable wallet installed, e.g. Phantom/Solflare)
1. Install the judge APK (`app.assay.seeker.judge`, devnet); launch; cold start under 5 s; no crash.
2. MWA connect + authorize; kill wallet mid-flow and retry; revoke authorization in wallet and reconnect.
3. Swap/pay review: refreshed review shows before signing; sign; reject; wallet closed during signing -> session recovery.
4. `REVIEW_CHANGED`: wait on the review screen until terms move, confirm "Approve refreshed terms" is required.
5. Kill the app after signing, before the response -> relaunch resumes (same signed bytes, no double send).
6. Confirmed-but-not-verified pill never shown for a normal payment; shown only on deviation.
7. Native QR: show request QR on phone A, scan with phone B; pay; phone A shows paid from chain.
8. Two-client merchant payment (A creates request, B pays), duplicate payment attempt refused.
9. Bill split: share links, paid share syncs, round-up suggestion appears only after verified USDC payment.
10. Notifications: enable alerts (permission prompt, token registration), create a price alert, wait for cron (<=10 min), receive push, tap -> opens token screen; disable alerts -> no further push; reinstall/token refresh -> re-registration.
11. Deep links `assay-judge://pay/<id>`, `assay-judge://token/<mint>` from adb: `adb shell am start -a android.intent.action.VIEW -d <uri>`; wrong-network link refused.
12. Share target: share text containing a request id from another app.
13. Launcher widget: add, tap Scan and Request buttons.
14. Accessibility: TalkBack through connect, review, sign; font scale 1.3x and 2.0x (text capped at 1.6x); contrast; touch targets.
15. App termination and process death during each state above.
16. Install production APK on mainnet only with funds you accept risking (minimum amounts).

## B. Seeker-specific
1. Seed Vault / MWA via the built-in wallet: connect, sign with device-bound key.
2. Hardware confirmation UI on sign; reject path.
3. NFC: write a tag from Merchant ("Write to NFC tag"), tap-read from Scan; generic NFC on non-Seeker phones too.
4. dApp Store install path (after publisher approval) vs sideload; signature matches submitted APK.
5. Performance on device (cold start, scroll of Discover).
