# Production v0.1.6 on a physical Android phone: read-only screen recording (15 Dec 2026)

**Class:** owner observation (screen recording), read-only. **Not** an execution test.

The owner recorded the production build (`app.assay.seeker`, mainnet) on an Android phone (model not recorded) on 15 Dec 2026
(timestamps in the app: 4:45 to 4:47 PM local, "observed 15:46:31 UTC" in evidence cards). The recording runs about 142 seconds.

## What the recording shows
- Diagnostics screen: version `0.1.6`, build `production`, network `mainnet`, session `signed-in`, backend `assay-api 0.1.6`, rpc/jupiter/coingecko calls with 0 errors. Push (FCM) is shown as `configured`; the app itself states that push delivery on a physical device has not been verified.
- Explore: CoinGecko trending pools (TWO / SOL, GEN / SOL, BROK / WBTC, SKYNET / ANTHRP).
- Inspect TWO: five evidence checks (5 of 5 passed), price history, top-10 holders (16.95%), developer exposure (0.03% of supply, verified on-chain), top pools.
- Trade tab for 0.1 SOL to TWO: verdict "Looks sound" (13 passed, 0 failed, 1 unknown, 2 n/a) with the counterfactual "Without CoinGecko's independent data: This would be: Not enough evidence"; executable quote (pay at most 0.1 SOL, expect 989.231522 TWO, minimum 984.285365 TWO, price impact 0.61%); "Prepare for signing" is visible. The recording does **not** go on to sign.
- Earn markets (variable rates) and a JupUSD deposit form that reports "Wallet holds 0 units: deposit needs 10000000. No auto-funding" (nothing deposited).
- Real-world assets: issuer list and the PreStocks issuer. Inspect ANDURL (Anduril PreStocks): 2 failed, 0 unknown, 3 passed; identity fails on blocked Token-2022 extensions; the security card states that CoinGecko and the on-chain mint disagree and that the on-chain state is authoritative. The recording does not open the OPENAI PreStocks token.
- Scan screen: camera permission prompt and live viewfinder; merchant terminal creating a payment request for 2000 NGN = 1.459346 USDC with a QR code in state "Waiting for payment" (nothing paid); split-a-bill shares; Watch and alerts; Policy; the home-screen widget toggle in More.

## What it does not show
No wallet approval, no signed or executed transaction, no payment, no deposit, no push notification received, no widget on a launcher, no Seeker hardware, no TalkBack. Those remain unverified for v0.1.6 (see `RELEASE_STATUS.md`).

Screenshots taken from the recording: `docs/screenshots/`.
