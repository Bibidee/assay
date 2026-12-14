# Device acceptance checklists (plain language)

Nothing here has been run on hardware yet. For every run write down: **APK SHA-256** (from `SHA256SUMS`), **device model**, **Android version**, **wallet name + version**, and **every transaction signature**. Save results in `evidence/device/`. Do not reuse another project's signatures.

## 1. Ordinary Android phone (judge APK, devnet, no real money)
1. Install `assay-judge-0.1.1.apk`; open it. It should start in a few seconds without crashing.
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

## 0. Retest of the Tecno Spark 10C findings (do this first, with the 0.1.1 judge APK)
Uninstall the old build first. In Phantom: Settings, Developer Settings, turn on Testnet Mode, choose Solana Devnet.
1. Tap each tab: Home, Explore, Scan, Wallet, More, signed out and signed in. Nothing may close the app. If it does, collect logs with `docs/DEVICE_LOGS.md`.
2. Connect: with no wallet installed you should see install guidance; with Phantom and Cake Wallet installed, pick Phantom.
3. Write down EXACTLY what Phantom shows about the app identity (is the red warning gone? what name/domain does it show?) and the Phantom version. Do not tap through a warning you do not trust.
4. Home value: on devnet it must say "No market value", and SOL/Tokens must be real numbers (0 only if the wallet is truly empty).

## v0.1.2 additions (physical device, owner to run)
- [ ] Connect: one wallet prompt (sign-in payload shown with the ASSAY domain); wallets without combined sign-in fall back to two prompts; Cancel shows a recoverable message.
- [ ] Token screen: chart ranges 1H/24H/7D/30D load; holders, developer and movement panels appear after the evidence; airplane mode shows "unavailable", not zero.
- [ ] Wallet tab (mainnet build): observations, "Load recent activity", Seeker card (indicators only).
- [ ] Scan tab: token-address QR opens inspection only; payment QR still opens the payment screen; unrelated QR is rejected.
- [ ] Interrupted submission: force-stop the app after signing, reopen: the unresolved transaction is recovered, not discarded.
- [ ] Phantom: record whether the identity warning still appears (it must not be suppressed).
- [ ] Merchant: switch currency chips (NGN/USD/EUR/GBP/KES); preview shows rate, observed time and settlement; offline or stale rate shows an honest message and disables creation.
- [ ] Create a request, watch the countdown, pay from a second wallet (or the judge test lab); status flips only after verification; success haptic only then.
- [ ] Payer screen shows the original fiat amount, locked rate and the real settlement asset; receipt share text includes both.
- [ ] Split in fiat: shares add up to the locked total.
- [ ] (mainnet) `.skr` recipient: resolve shows an address; unknown names are refused.
- [ ] Haptics: amount chips, scan, warning, wallet approve/reject; device without a motor still works.

## v0.1.4 re-checks (physical device, owner to run)
1. Fresh install, sign out, Connect wallet: count wallet choosers/prompts (target: one chooser, connect + one sign approval at most) in both builds; restart the app: still signed in.
2. Devnet pay: wait ~60 s in the wallet before approving: expect the message to be accepted if the blockhash is still valid, otherwise a clear Refresh-and-review (no Start over needed); approve the refreshed message; verified receipt.
3. AIGx or any token with no executable quote: dependent checks read unknown, not passed.
4. Watch: two rules on one token show identical latest value/time and states; Home badge counts only new alerts and drops after opening Watch.
5. Earn markets, Explore, Wallet, swap/pay review show token logos (initials only when CoinGecko has none).
6. 3-button and gesture navigation: last button on every screen fully visible; open the keyboard in Merchant/Split/Watch forms.

## v0.1.6 re-checks (physical device, owner to run)
1. Explore → search `SOL`, `USDC`, `TWO`, an arbitrary mint: rows show logo, symbol, name, short mint, identity label; no "?" rows; canonical first.
2. Home, Earn, Watch and the inbox show the same logos as Explore; a flaky network recovers logos within a minute.
3. Open Diagnostics, a token, a swap review, a payment review, Earn, Watch, Merchant and an RWA list on both 3-button and gesture navigation: the last item scrolls fully clear of the system bar.
4. Watch → *Send a test notification*: a readable summary appears (no JSON); Diagnostics holds the per-device detail.
5. Token inspection (an RWA token such as OPENAI PreStocks): the security card shows on-chain authority state with the CoinGecko observation beside it; any disagreement is called out.
6. Judge build token page shows the "Mainnet reference only" notice.

## v0.1.6 re-checks (physical device, owner to run)
1. Home → Trending and Explore → Trending/New/Top pools: the same assets show their logos on both; leave and re-enter Home and the list refreshes.
2. Judge build: Explore shows the "Mainnet reference data" notice and still shows logos.
3. Search `USDC`: canonical first; noncanonical rows read "Noncanonical token — verify mint identity."; the full mint is selectable and Copy works.
4. Swap review for a token with an unknown pool age: the verdict card says "Available checks passed. One observation could not be verified." (not "Every applicable check passed").
5. OPENAI PreStocks inspection: Security card shows on-chain authorities present and the CoinGecko disagreement.
6. Safe areas on three-button and gesture navigation, a small screen, with the keyboard open: Earn, Explore, token, swap review, payment review, Diagnostics.
