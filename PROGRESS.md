# Progress

Done: monorepo; decision engine (BigInt, ablation, non-overridable safety rules); adapters; transaction compose/decode/validate/simulate/reconcile/verify; shared API contracts and contract tests;
Worker (auth, market, intents with revision guard and re-approval, requests, groups, round-ups, earn, watch cron, FCM sender); mobile app (approved editorial UI, refreshed pre-sign review, recovery, BigInt amounts, bill split);
Surfpool end-to-end on a private mainnet fork; 30-mint CoinGecko ablation; deployed production (mainnet) and judge (devnet) Workers with D1; signed APKs; CI workflow.

Also done: Firebase/FCM project and Worker credentials, share target / launcher widget / NFC (implemented, unverified on hardware), D1 evidence cache, on-chain digest verification, review-digest gate, per-reference and duplicate-payment guards, movement verification, CI green.

Open (owner-controlled): device verification (MWA, camera, TalkBack, push delivery, NFC), GitHub Release upload, signing-key backup, dApp Store submission, CoinGecko shared-key ruling, CPU-limit decision. See RELEASE_STATUS.md and docs/OWNER_BLOCKERS.md.
