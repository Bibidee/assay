# ASSAY

> ## Download
> **Releases:** https://github.com/Bibidee/assay/releases (tag `v0.1.6`; the owner publishes the release page, see status in [RELEASE_STATUS.md](RELEASE_STATUS.md))
>
> | APK | Network | Package | SHA-256 |
> |---|---|---|---|
> | **`assay-0.1.6.apk`** (production, dApp Store candidate) | Solana mainnet | `app.assay.seeker` | `dfa9c8695c244c55f73f8ea82f7a5348f6d27600707de0614534972d7c51f995` |
> | **`assay-judge-0.1.6.apk`** (judge test build, free) | Solana devnet | `app.assay.seeker.judge` | `329be596c40d2899ac07786f45735538418f1e4d3f6a5c2bc186ab6352d5d78c` |
>
> **Direct APK links (available now, branch `apk-dist-v0.1.6`):** [assay-0.1.6.apk](https://raw.githubusercontent.com/Bibidee/assay/apk-dist-v0.1.6/assay-0.1.6.apk) · [assay-judge-0.1.6.apk](https://raw.githubusercontent.com/Bibidee/assay/apk-dist-v0.1.6/assay-judge-0.1.6.apk) · [branch](https://github.com/Bibidee/assay/tree/apk-dist-v0.1.6). The formal GitHub Release will follow.
>
> Verify: `sha256sum assay-*.apk` against `SHA256SUMS`. Signing cert SHA-256: production `5770...5300`, judge `49ad...b0a7` (full values in [evidence/release/apk-verification.md](evidence/release/apk-verification.md)).
> **Public website:** https://assay-api.assay-seeker.workers.dev/ ([privacy](https://assay-api.assay-seeker.workers.dev/privacy), [terms](https://assay-api.assay-seeker.workers.dev/terms), [support](https://assay-api.assay-seeker.workers.dev/support)).
> **Solana dApp Store:** prepared, **not submitted, not approved** ([docs/DAPP_STORE.md](docs/DAPP_STORE.md)).

**Know before you sign.** ASSAY is a native Android financial app for Solana Seeker. Every swap, payment and deposit is reduced to one
reviewable record, the **ASSAY Decision Envelope**, before your wallet is asked to sign:

> independent **CoinGecko** market evidence + your versioned policy + an executable **Jupiter** quote + the exact transaction message (SHA-256 digest) + your wallet's authorization + an outcome verified from **chain data**.

Built for the CoinGecko × Superteam Long Tail "Seeker Mobile Apps" track. No custody, no custom on-chain program, no runtime AI: your keys stay in your wallet (Mobile Wallet Adapter / Seed Vault).

## Screenshots (production v0.1.6, Android phone, Solana mainnet, read-only)
| Discover (CoinGecko trending) | Verdict and CoinGecko counterfactual | Executable Jupiter quote | On-chain state wins |
|---|---|---|---|
| <img src="docs/screenshots/01-explore-trending-coingecko.jpg" width="200"> | <img src="docs/screenshots/02-verdict-counterfactual.jpg" width="200"> | <img src="docs/screenshots/03-executable-quote.jpg" width="200"> | <img src="docs/screenshots/04-onchain-state-wins.jpg" width="200"> |

Frames from an owner screen recording of the production build on 15 Dec 2026. Nothing was signed or executed in the recording; see [evidence/device/mainnet-readonly-0.1.6.md](evidence/device/mainnet-readonly-0.1.6.md).

## Submission summary (CoinGecko × Superteam Long Tail "Seeker Mobile Apps")
**Template provenance.** The app shell started from Solana Mobile's `templates/mobile/expo-kit-wallet`, pinned at upstream commit
[`44efac78c3391a896c84e4521917995bc7f057cf`](https://github.com/solana-mobile/templates/tree/44efac78c3391a896c84e4521917995bc7f057cf/mobile/expo-kit-wallet).
It was **copied directly** into `apps/mobile` rather than scaffolded with `npx solana-mobile@latest create`, because the scaffolding CLI downloads its template from
`api.github.com`, which the build sandbox's network policy blocked (HTTP 403). Local edits to the template are listed in [docs/PROVENANCE.md](docs/PROVENANCE.md).

**How CoinGecko drives ASSAY.** CoinGecko is the independent evidence behind every decision, not a price ticker. Prices, pool liquidity, volume, buy/sell counts, holder
concentration, security fields and RWA issuer mappings feed the deterministic decision engine; the ablation in `evidence/coingecko/` shows the decision changes for 12 of 30
real mints without it. v0.1.2 adds, on the token inspection screen: top-20 holders with recognised-pool adjustment, CoinGecko-attributed developer exposure verified against Solana RPC,
recent developer sales from CoinGecko trade data, deterministic movement context, an OHLCV price chart, and, on the wallet screen, CoinGecko wallet trades/transfers kept separate from
ASSAY-verified activity. All of it carries provenance and freshness; unknown is never shown as zero or safe. Attribution: "Data provided by CoinGecko".

**How Solana Mobile and native capabilities are used.** Mobile Wallet Adapter (authorize + Sign-In-With-Solana in one wallet interaction, with a fallback), the user's wallet/Seed Vault for
all signing (no custody), Seeker Genesis Token and primary `.skr` name indicators via the official `@solana-mobile/skr-genesis-token` and `@solana-mobile/skr-domain` libraries (on-chain wallet facts;
not proof of a physical Seeker), camera QR scanning (payment requests and token-address QR codes), NFC payment tags, push alerts, and a home-screen widget.

**Local-currency checkout.** Merchants can price in NGN, USD, EUR, GBP, KES or USDC. The server converts with CoinGecko's USDC rate in fixed-point arithmetic, the merchant reviews rate / observation time / settlement amount, and the amount and rate evidence are locked in the request. A moved rate is refused, never silently repriced. Payers and receipts show the original fiat amount and the real settlement asset; USDC settlement is a token payment, not a bank deposit. Details: [docs/DESIGN_NOTES.md](docs/DESIGN_NOTES.md).

**One-phone judge test.** In the judge APK, Merchant → *Judge test lab* → create a devnet test request (throw-away recipient, test SOL) → *Open it as the payer* → inspect the Decision Envelope → approve in your wallet → watch independent verification. Nothing is paid without wallet approval.

**Setup.** `cp .env.example` is a template of placeholders only (never commit real values). Local API: put provider keys in `apps/api/.dev.vars`, then `npm ci && npm run typecheck && npx vitest run`.
Mobile: `cd apps/mobile && npm ci --legacy-peer-deps && npx expo prebuild -p android && cd android && ./gradlew assembleRelease` (JDK 17, Android SDK 35+, see [docs/PROVENANCE.md](docs/PROVENANCE.md)).

**Try it free (judge APK, devnet).** Install `assay-judge-0.1.6.apk`, set your wallet to **devnet**, fund it with free devnet SOL from the official Solana devnet faucet
(the owner should confirm the current faucet URL; it could not be verified from the build environment), connect, inspect any token (real CoinGecko data), create and pay a SOL request. Details: [docs/JUDGE_GUIDE.md](docs/JUDGE_GUIDE.md).

**Releases.** See the Download box above. If the Releases page is empty, the owner has not yet published tag `v0.1.6`; the signed APK hashes are then the only release claim. dApp Store: prepared in [docs/DAPP_STORE.md](docs/DAPP_STORE.md), publication and approval are **not** claimed.

**Reproducible evidence.** Tests: `npx vitest run`. Fork end-to-end: see "Develop". CoinGecko ablation: `evidence/coingecko/`. Design notes: [docs/DESIGN_NOTES.md](docs/DESIGN_NOTES.md).
Evidence is labelled by environment (unit / Surfpool fork / devnet / mainnet simulation / emulator / physical device) in [EVIDENCE.md](EVIDENCE.md). Genuine screenshots from the production build on a physical Android phone are in [docs/screenshots](docs/screenshots) (read-only recording, see [evidence/device/mainnet-readonly-0.1.6.md](evidence/device/mainnet-readonly-0.1.6.md)); the UI previews in
`evidence/ui-preview` are fixtures, not device captures.

## What it does
| Flow | How it is protected |
|---|---|
| **Protected swap** | Fresh quote and blockhash at prepare time; CoinGecko price gap, liquidity, concentration and age are checked; the exact message is decoded, validated and simulated; you see the refreshed quote and costs **before** the wallet opens. |
| **Pay with any token** | Swap + exact `TransferChecked` + reference in **one atomic message**; the merchant gets exactly the requested amount or nothing happens. |
| **Direct SOL / SPL payment** | Exact amount, recipient and reference; verified against the chain, not against the app. |
| **Merchant terminal & QR** | Locked-term request with a unique reference; "paid" only after exact recipient delta, reference, finality and expiry are verified from chain data. |
| **Split a bill / round-ups** | Exact integer shares (remainders distributed deterministically), each its own verified request. Round-up suggestions derive only from verified payments and never move money by themselves. |
| **Earn (Jupiter Lend)** | Deposit and withdraw built from approved program instructions bound to your signer. Deposits are refused when independent evidence is missing. |
| **RWA discovery** | CoinGecko issuer → verified Solana mint mapping; a token is not ownership of the underlying instrument. |
| **Watch rules & alerts** | Bounded server cron; alerts are observed crossings, not guarantees. |

### Rules that cannot be overridden
Hard chain-safety rules (wrong network, unknown programs, approvals/delegation, authority changes, expired quotes, message tampering) block. Missing
evidence is **unknown, never "safe"**; acknowledgements can never turn `unknown` into `eligible` and never override a block-mode premium limit.
A confirmed transaction is shown as *verified* only if reconciliation finds no deviation from the reviewed bounds.

## Why CoinGecko is indispensable (measured, not claimed)
`evidence/coingecko/` re-runs the real decision engine on 30 live Solana mints with and without CoinGecko evidence. With CoinGecko: 5 eligible, 7 review, 1 blocked, 17 unknown.
Without: 0 eligible, 0 review, 1 blocked, 29 unknown. The decision changed for 12 of 30; for the other 18 CoinGecko did **not** change the outcome (17 stay `unknown` because holder data or a route is missing). The report includes those cases.

## Status at a glance
Read [RELEASE_STATUS.md](RELEASE_STATUS.md) for the per-requirement ledger. Verified: unit/contract/adversarial tests, Surfpool end-to-end on a private mainnet fork (swap, atomic pay, SOL/USDC payments, Earn deposit + withdraw, bill split),
both Workers deployed with D1 and cron, signed APKs. **Physical device**: the owner has tested the 0.1.3 and 0.1.4 builds on a phone with Phantom on devnet (`evidence/device/physical-0.1.3.md`, `physical-0.1.4.md`, with independently re-read devnet transactions); v0.1.6 has not been run on a device by the builder; the owner's read-only recording of the production 0.1.6 build on a phone is summarised in `evidence/device/mainnet-readonly-0.1.6.md` (no signing or execution shown). TalkBack and Seeker hardware are not verified. No mainnet transaction has been executed by this project. Browser previews in `evidence/ui-preview` are fixtures, not device evidence.

## Architecture
```
apps/mobile            Expo/React Native, Mobile Wallet Adapter, BigInt amounts, on-device digest recheck
apps/api               Cloudflare Worker + D1: auth, market, intents, requests, groups, earn, watch cron
packages/decision      deterministic fixed-point evaluation, envelope lifecycle, CoinGecko ablation
packages/contracts     shared API response contracts + validators (used by contract tests and preview fixtures)
packages/adapters      CoinGecko Pro, Jupiter, allowlisted RPC
packages/transactions  compose, decode, validate, simulate, reconcile, verify payments
migrations/            D1 schema (0002 adds the one-live-attempt-per-intent guard)
tests/                 fork e2e (Surfpool), CoinGecko ablation, UI preview harness
```
Security design: [docs/SECURITY.md](docs/SECURITY.md). Operations and quotas: [docs/OPERATIONS.md](docs/OPERATIONS.md). Release process: [docs/RELEASE.md](docs/RELEASE.md).

## Builds and backends
- **Production** `app.assay.seeker` → https://assay-api.assay-seeker.workers.dev (Solana mainnet; funded users pay their own fees).
- **Judge** `app.assay.seeker.judge` → https://assay-api-judge.assay-seeker.workers.dev (devnet, test assets only; swap/Earn/RWA off because devnet has no matching liquidity/Lend).

## Develop
```
npm ci
npm run typecheck && npm test && npm run secret-scan
cd apps/mobile && npm ci --legacy-peer-deps && npx tsc --noEmit && npx eslint src --quiet
```
Fork e2e: start Surfpool (mainnet fork), `wrangler dev --env test`, `node tests/fork/upstream-forwarder.mjs`, then `npx tsx tests/fork/e2e-api.ts` and `e2e-extra.ts`. Keys live in Worker secrets / gitignored `.dev.vars` only (see `.env.example`).

Market data: [CoinGecko](https://www.coingecko.com/). Licence: MIT. Privacy: [docs/PRIVACY.md](docs/PRIVACY.md). Terms: [docs/TERMS.md](docs/TERMS.md).

## Downloads
APK links appear on the GitHub Releases page (`https://github.com/Bibidee/assay/releases`) after the owner publishes `v0.1.5` (see `docs/OWNER_BLOCKERS.md`). Verify with `sha256sum -c SHA256SUMS`:
- `assay-0.1.6.apk` (mainnet) `dfa9c8695c244c55f73f8ea82f7a5348f6d27600707de0614534972d7c51f995`
- `assay-judge-0.1.6.apk` (devnet) `329be596c40d2899ac07786f45735538418f1e4d3f6a5c2bc186ab6352d5d78c`
Submission package (quick-start, CoinGecko/Solana explanation, evidence manifest, demo walkthrough, known limitations): [docs/SUBMISSION.md](docs/SUBMISSION.md). Judge guide: `docs/JUDGE_GUIDE.md`. Device checklists: `docs/DEVICE_CHECKLISTS.md`.


## CoinGecko access and graceful degradation
The CoinGecko Analyst access used during development is promotional and ends **31 December 2026** (see [EVIDENCE.md](EVIDENCE.md)). When it lapses or a provider call fails, ASSAY does not guess:
missing evidence becomes **unknown** (never "safe"), decisions degrade to unknown/blocked with the reason shown, metadata falls back to initials and is retryable, provider failures return
retryable/unavailable states, short TTL caches absorb bursts, and the Workers, cron checks and push remain independent of one another. Operations and judging-period monitoring: [docs/OPERATIONS.md](docs/OPERATIONS.md).
