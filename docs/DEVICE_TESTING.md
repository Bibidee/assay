# Physical-device test checklist

Nothing below has been run on hardware. Browser fixtures and the Surfpool fork are NOT device evidence. Record each result (pass/fail, device model, Android version, APK SHA-256) in `evidence/device/`.

## 0. Owner acceptance checklist (physical Android/Seeker + MWA wallet) - the minimum to claim device verification
Use the judge APK for 1, 10-12 where devnet suffices; the production APK only with amounts you accept risking. Record signature, device, Android version, APK SHA-256 in `evidence/device/`. ASSAY must produce its own mainnet evidence; do not reuse any other project's signatures.
1. Wallet connect + authorize (MWA); disconnect/revoke and reconnect.
2. Direct USDC payment to a merchant request; merchant screen turns "paid" from chain data; receipt shows verified.
3. Direct SOL payment.
4. SOL-funded atomic USDC payment (any-token merchant settlement): recipient receives the exact USDC, no leftover unexpected movements.
5. Standalone protected swap.
6. Earn deposit (small amount); position and wallet balance refresh without manual reload.
7. Earn partial withdrawal.
8. Earn full redemption ("Withdraw all"): zero shares remain; the verdict says verified.
9. Independently verified merchant receipt (open the public receipt link: only recipient settlement is shown).
10. Wallet rejection / safe cancellation at the signing prompt; nothing sent; retry works.
11. Interrupted submission: kill the app after signing, relaunch, status resolves; no double send.
12. Push, QR scan, NFC tap, widget (including the opt-in portfolio line in More), share target.
Also, **in steps 2 and 6 note `walletModified`, `reviewedDigest` and `signedDigest` from `GET /v1/transactions/<intentId>`** (they differ when the wallet added guards); the on-chain transaction signature lets the maintainer fetch the real signed message to add a genuine wallet-added Lighthouse layout as a regression fixture. If your wallet shows `MESSAGE_CHANGED`/`MESSAGE_REJECTED`, copy the exact error and the wallet name/version.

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
