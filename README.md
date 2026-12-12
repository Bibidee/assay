# ASSAY

**Know before you sign.** ASSAY is a native Android financial app for Solana Seeker. Every swap, payment and deposit is reduced to one
reviewable record, the **ASSAY Decision Envelope**, before your wallet is asked to sign:

> independent **CoinGecko** market evidence + your versioned policy + an executable **Jupiter** quote + the exact transaction message (SHA-256 digest) + your wallet's authorization + an outcome verified from **chain data**.

Built for the CoinGecko × Superteam Long Tail "Seeker Mobile Apps" track. No custody, no custom on-chain program, no runtime AI: your keys stay in your wallet (Mobile Wallet Adapter / Seed Vault).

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
both Workers deployed with D1 and cron, signed APKs. **Not verified on a physical device**: MWA connect/sign, camera scan, TalkBack (no emulator/KVM was available). No mainnet transaction has been executed by this project. Browser previews in `evidence/ui-preview` are fixtures, not device evidence.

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
APK links appear on the GitHub Releases page (`https://github.com/Bibidee/assay/releases`) after the owner publishes `v0.1.0` (see `docs/OWNER_BLOCKERS.md`). Verify with `sha256sum -c SHA256SUMS`:
- `assay-0.1.1.apk` (mainnet) `71677d7d995851481f7e13418f5b5097860a22290398c5691fb7de459517a2bc`
- `assay-judge-0.1.1.apk` (devnet) `f0351d8e7e82afff8e7beaeaf90fed5d5c9bd966363a76d1c5714d1fc6e98a1b`
Judge guide: `docs/JUDGE_GUIDE.md`. Device checklists: `docs/DEVICE_CHECKLISTS.md`.
