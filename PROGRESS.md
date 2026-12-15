# Progress

Done: monorepo; decision engine (BigInt, ablation, non-overridable safety rules); adapters; transaction compose/decode/validate/simulate/reconcile/verify; shared API contracts and contract tests;
Worker (auth, market, intents with revision guard and re-approval, requests, groups, round-ups, earn, watch cron, FCM sender); mobile app (approved editorial UI, refreshed pre-sign review, recovery, BigInt amounts, bill split);
Surfpool end-to-end on a private mainnet fork; 30-mint CoinGecko ablation; deployed production (mainnet) and judge (devnet) Workers with D1; signed APKs; CI workflow.

Also done: Firebase/FCM project and Worker credentials, share target / launcher widget / NFC (implemented, unverified on hardware), D1 evidence cache, on-chain digest verification, review-digest gate, per-reference and duplicate-payment guards, movement verification, CI green.

Open (owner-controlled): device verification (MWA, camera, TalkBack, push delivery, NFC), GitHub Release upload, signing-key backup, dApp Store submission, CPU-limit decision. See RELEASE_STATUS.md and docs/OWNER_BLOCKERS.md.

Final pass: wallet-guard-compatible signed-message acceptance with immutable core digest, re-simulation, identical-byte transient retries, persisted verified verdicts, strict Jupiter Lend validation and accounting, Earn full redemption, post-settlement refresh, opt-in portfolio widget, liquidity/24h-move alerts, bounded ATA memo. See docs/TRANSACTION_INTEGRITY.md.

2026-12-12 acceptance pass: durable guards, simulation assertions, filtered receipts, recovery records, migration 0006, Workers and APKs redeployed/rebuilt. See RELEASE_STATUS.md.

v0.1.6 (2026-12-14): final correction cycle (enriched discovery metadata, issuer logos, verdict sentence, search presentation, safe-area fallback). Submission freeze.
v0.1.5 (2026-12-14): final acceptance corrections (token search, metadata consistency, security-fact reconciliation, verdict wording, market-intel scopes, watch summaries, safe area, isolation tests, payment-reliability review). Feature freeze.
v0.1.4 (2026-12-13): final corrective release after physical-device testing of 0.1.3 (single-session sign-in, blockhash recovery, evidence consistency, watch consistency, logos, insets). Feature freeze.
v0.1.3 (2026-12-13): corrective release after physical-device testing (sign-in fallback, reviewed spend limits, balance-aware flows, evidence accuracy, logos, RWA navigation, insets, watch diagnostics, network isolation). Development frozen after this release.
v0.1.2 (2026-12-12): financial hardening (atomic reservation, recovery), combined SIWS sign-in, CoinGecko token + wallet intelligence, token QR, Seeker indicators, docs and store drafts; see RELEASE_NOTES.md. Feature development frozen after this release.
