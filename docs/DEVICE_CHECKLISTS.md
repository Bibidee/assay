# Device acceptance checklists (plain language)

Nothing here has been run on hardware yet. For every run write down: **APK SHA-256** (from `SHA256SUMS`), **device model**, **Android version**, **wallet name + version**, and **every transaction signature**. Save results in `evidence/device/`. Do not reuse another project's signatures.

## 1. Ordinary Android phone (judge APK, devnet, no real money)
1. Install `assay-judge-0.1.0.apk`; open it. It should start in a few seconds without crashing.
2. Tap Connect; approve in your wallet. Then reject once; the app must say nothing was sent.
3. Fund the wallet with devnet SOL (see `docs/JUDGE_GUIDE.md`).
4. Open a token; read the CoinGecko evidence and the decision.
5. Create a merchant request (More > Merchant); pay it from a second phone or wallet. Read the "What your wallet will sign" card before approving.
6. The receipt must change to **Verified on chain**. A status of "Confirmed, verification pending" is not verified.
7. Show the request as a QR and scan it with another phone.
8. Turn on alerts (push), create a price alert, wait up to 10 minutes, tap the notification.
9. Add the home-screen widget; share text containing a request id into ASSAY.
10. Interrupted recovery: sign, then force-close the app before the result. Reopen: the same payment resumes; no second payment is possible.

## 2. Seeker
1. Connect through Seed Vault; sign with the device key; reject once.
2. QR show/scan; NFC write and tap-read.
3. Native widget; push; general smoothness (cold start, scrolling).
4. Same recovery test as above.

## 3. Production mainnet (APK `assay-0.1.0.apk`, small amounts you accept risking)
1. Direct USDC payment, then direct SOL payment to a merchant request. Receipt: Verified.
2. Protected swap (small). Check "you receive at least" before signing.
3. SOL-funded atomic merchant payment: the merchant gets the exact USDC.
4. Earn: deposit; partial withdrawal; full redemption ("Withdraw all"): zero shares remain; Verified.
5. Open the public receipt link: only the merchant side is shown.
If your wallet reports `MESSAGE_CHANGED`/`MESSAGE_REJECTED`, copy the exact text and the wallet version.
