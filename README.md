# ASSAY

A native Android financial operating system for Solana Seeker, built for the CoinGecko × Superteam Long Tail "Seeker Mobile Apps" track.

**The ASSAY Decision Envelope**: every swap, payment or deposit binds independent CoinGecko observations, a versioned user policy, an executable
Jupiter quote, the exact reviewed transaction message (SHA-256 digest), your wallet's authorization, and an outcome verified from chain data.
Hard chain-safety rules cannot be overridden; soft market policies produce warnings you must acknowledge. Missing evidence is `unknown`, never "safe".

> **Honest status**: see [RELEASE_STATUS.md](RELEASE_STATUS.md). Backend, decision engine, transaction safety and the app UI are implemented and tested
> (unit tests + private mainnet-fork end-to-end). **Not yet verified**: native MWA on a device/emulator, share target, widget, FCM push, NFC, and a deployed Worker.
> No mainnet transaction has been executed by this project.

## Look and feel
Original visual system (ink navy, glacier, mineral blue, amber; light and dark), a hallmark brand mark, and a decision "verdict" view that shows the result, the cost, every check, and what the decision would have been without CoinGecko. See [evidence/ui-preview](evidence/ui-preview/README.md) (web-preview renders with fixture data, not device screenshots).

## Architecture
```
apps/mobile     Expo/RN (Solana Mobile template) + MWA; screens: Home, Explore/Inspect, Scan, Wallet, Merchant, Earn, RWA, Policy, Watch, Diagnostics
apps/api        Cloudflare Worker + D1: auth, market, intents, merchant requests, earn, watch cron
packages/decision      deterministic BigInt/fixed-point evaluation, envelope lifecycle, CoinGecko ablation (shared with the app)
packages/adapters      CoinGecko Pro, Jupiter (Swap V2 build, Lend Earn), allowlisted RPC
packages/transactions  compose (own v0 message), decode, validate, simulate, reconcile
migrations      D1 schema   tests/fork   Surfpool harness + e2e   evidence/  sanitized results
```
Flows: protected swap · direct SPL/SOL pay · atomic any-token pay (swap + exact `TransferChecked` + reference in one message) · merchant terminal with local QR and chain-verified "paid" ·
Jupiter Lend Earn deposit/withdraw · CoinGecko RWA issuer→Solana mint mapping · watch rules/alerts · policy editor · diagnostics.

Security highlights: single-use Ed25519 sign-in challenges, HMAC sessions with D1 revocation, no backend keys, no raw RPC/upstream proxy, pre-sign decode that rejects unknown programs / approvals / authority changes / extra signers / fee bloat,
on-device digest recheck before and after the wallet signs, idempotent submission, payment verified only by exact recipient delta + reference + success.

## Develop
```
npm install
npx vitest run                 # 43 tests
node scripts/secret-scan.mjs
cd apps/api && cp ../../.env.example .dev.vars   # fill keys locally (gitignored)
```
Fork e2e: start Surfpool (mainnet fork), `wrangler dev --env test`, `NODE_USE_ENV_PROXY=1 node tests/fork/upstream-forwarder.mjs`, `npx tsx tests/fork/e2e-api.ts`.
Mobile: `cd apps/mobile && npm install --legacy-peer-deps`, `APP_ENV=judge API_BASE_URL=https://… npx expo prebuild -p android`, build with JDK 17. Release signing: docs/OPERATIONS.md.

## Builds
- **Production** (`app.assay.seeker`): mainnet Worker, all validated flows enabled.
- **Judge** (`app.assay.seeker.judge`): devnet Worker; swap/Earn/RWA disabled (no devnet Jupiter/Lend parity); sign-in, evidence, direct payments, merchant terminal.

Data: [CoinGecko](https://www.coingecko.com/). Docs: [OPERATIONS](docs/OPERATIONS.md) · [PROVENANCE](docs/PROVENANCE.md) · [ELIGIBILITY](docs/ELIGIBILITY.md) · [PRIVACY](docs/PRIVACY.md) · [TERMS](docs/TERMS.md) · [DAPP_STORE](docs/DAPP_STORE.md) · [FEASIBILITY](FEASIBILITY.md) · [EVIDENCE](EVIDENCE.md).
