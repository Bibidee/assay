# ASSAY: submission package (v0.1.5)

**ASSAY, "Know before you sign."** A native Android financial OS for Solana Seeker. Its defining mechanism is the **ASSAY Decision Envelope**: independent CoinGecko evidence + a versioned user policy + an executable Jupiter quote + the exact reviewed message digest + MWA wallet authorization + chain-verified outcome. Entry for the CoinGecko × Superteam Long Tail "Seeker Mobile Apps" track.

## 1. Judge quick-start (free, no real funds)
1. Install `assay-judge-0.1.5.apk` (package `app.assay.seeker.judge`, devnet). It can sit beside the production app `app.assay.seeker` on the same phone.
2. Set your wallet (Phantom, Solflare or Seed Vault) to **devnet** and fund it with a little free devnet SOL from the official Solana devnet faucet.
3. Home → connect. One wallet interaction authorises and signs in.
4. Explore → search `SOL`, `USDC`, `TWO` or paste a mint. Open a token: CoinGecko evidence, holders, developer exposure, chart. The judge build labels this "Mainnet reference only": it is mainnet intelligence, not a devnet valuation.
5. Merchant → *Judge test lab* → create a devnet request → *Open it as the payer* → read the Decision Envelope → approve in the wallet → watch ASSAY verify the exact amount, recipient and reference on chain.
6. Watch → add a rule on any token, then *Send a test notification* (a test message, never a market alert).
Full steps: `docs/JUDGE_GUIDE.md`. Production (mainnet) spends real funds only with the wallet owner's own approval; no judge step needs it.

## 2. APKs and checksums
See the Downloads section of `README.md` and `release/v0.1.5/SHA256SUMS`. The owner publishes the GitHub Release; until then the checksums are the only release claim. Both APKs are signed with the certificates recorded in `evidence/release/apk-verification.md` (unchanged since 0.1.0).

## 3. Product description
Seven everyday jobs, each protected by the same evidence-before-signature flow: protected swap, pay with any token (swap + exact transfer + reference in one atomic message), direct SOL/SPL payment, merchant terminal and QR with local-currency pricing, bill split and round-ups, Earn (Jupiter Lend), RWA discovery (xStocks / PreStocks mappings), and watch rules with push alerts. A *Policy* screen holds the user's limits. Hard chain-safety rules (wrong network, unknown programs, approvals/delegation, authority changes, expired quotes, message tampering, blocked Token-2022 extensions) always block; missing evidence is "unknown", never "safe".

## 4. How CoinGecko is used (and why it is not a footer)
CoinGecko Pro supplies the independent evidence the decision depends on: reference prices, pool liquidity, 24h volume, buy/sell counts, pool age, top holders, security observations, token metadata and logos by exact mint, OHLCV candles, token trades, wallet trades/transfers, fiat exchange rates for local-currency checkout, and RWA issuer → Solana mint mappings. Three kinds of data are never blended: **CoinGecko reference prices** (what the market says), **Jupiter executable quotes** (what you can actually do now) and **Solana transaction evidence** (what happened on chain). Every observation carries source, endpoint and time; every figure states its scope (largest pool vs. all listed pools). `evidence/coingecko/` re-runs the decision engine on 30 live mints with and without CoinGecko: the decision changes for 12 of 30.

## 5. How Solana is used
Mobile Wallet Adapter (single-session authorize + Sign-In-With-Solana), wallet-owned signing, Jupiter quotes and instructions validated against allow-listed programs, atomic message construction with a reference key, simulation before the wallet opens, message-digest binding with tolerated wallet-injected guard/priority-fee instructions only, confirmation and reconciliation from `getTransaction` data, Jupiter Lend for Earn, Seeker Genesis Token / `.skr` indicators (on-chain facts, not proof of hardware). There is no custom on-chain program.

## 6. Native mobile capabilities
Camera QR scanning (payment requests and token addresses), app links and `assay://` deep links with network guards, push notifications (Firebase Cloud Messaging), a home-screen widget, secure session storage, share sheet for receipts, NFC tag reading for payment requests (not claimed as device-verified).

## 7. Architecture
See `README.md` (Architecture). Two Cloudflare Workers + D1 databases (production = mainnet, judge = devnet) share one codebase; the `NETWORK` binding scopes every session, request, rule, device, receipt and cache key. `docs/SECURITY.md`, `docs/TRANSACTION_INTEGRITY.md`, `docs/WALLET_IDENTITY.md`, `docs/OPERATIONS.md`. Free-tier operation, no paid dependency.

## 8. Reproduction
```
npm ci
npm run typecheck && npx vitest run && node scripts/secret-scan.mjs
cd apps/mobile && npm ci --legacy-peer-deps && npx tsc --noEmit && npx eslint src --quiet
```
Fork end-to-end (private mainnet fork, no real funds): see README "Develop". Builds: `docs/RELEASE.md`.

## 9. Evidence manifest (every claim and its class)
| Claim | Evidence | Class |
|---|---|---|
| Decision logic, checks, security reconciliation, search, isolation, watch, payments guards | `npx vitest run` (CI) | automated tests |
| Swap, atomic pay, Earn deposit/withdraw semantics | `evidence/fork/` | private mainnet fork (never a mainnet confirmation) |
| Jupiter Lend withdraw on live state | `evidence/mainnet/earn-sim.json` | mainnet simulation, nothing sent |
| CoinGecko necessity | `evidence/coingecko/` | live reads |
| Devnet payments on a physical phone | `evidence/device/physical-0.1.3.md`, `physical-0.1.4.md` | owner observation + independently re-read finalized devnet transactions |
| Worker CPU / latency | `evidence/perf/` | live Cloudflare analytics |
| APK identity | `evidence/release/` | local verification |
Explorer references (devnet): signatures in the two `physical-*.md` files, each linkable with `?cluster=devnet`.

## 10. Demo recording walkthrough
1. Open Explore, search "USDC": canonical USDC is first, an impersonator with the same ticker is shown below it and counted.
2. Open a token (e.g. TWO): show CoinGecko evidence cards, scope-labelled liquidity/volume, holders ("8 of 20 returned") and developer exposure.
3. Start a payment (Merchant → Judge test lab). **Pause on the Decision Envelope before the wallet opens**: independent CoinGecko evidence, policy verdict, the exact cost breakdown (principal, network fee, priority fee, rent, maximum debit).
4. Approve in the wallet, then show ASSAY verifying exact amount, recipient and reference, and open the receipt on Solana Explorer.
5. Close with Watch: a rule, the test notification, and the inbox.

## 11. Known limitations (accurate as of release)
- The owner publishes the GitHub Release (the session may not create it). dApp Store publication is not done and not claimed.
- Android runtime checks of v0.1.5 could not be run by the builder (no device, ARM APKs, no KVM). v0.1.5's mobile changes are verified by typecheck/lint/tests and builds, not on a phone. The owner's physical-device evidence covers 0.1.3/0.1.4 on devnet only.
- No mainnet transaction has been executed by this project; funded mainnet acceptance is an owner action.
- Phantom may show its own yellow new-domain warning; ASSAY does not and cannot suppress it.
- Market-triggered push delivery has not been verified on a device; a test push delivered on the judge build in the owner's 0.1.3 run.
- CoinGecko does not currently publish issuer logos for some RWA issuers (e.g. PreStocks); ASSAY shows initials rather than invent one. Token logos resolve by exact mint.
- TALLY-style frozen-account, first-time-recipient and large-amount warnings are not ported (see `docs/TALLY_AUDIT.md`).
- Seeker hardware and NFC are not verified.
