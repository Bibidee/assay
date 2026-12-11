# Release status ledger (2026-12-11)

Legend: **Verified** = automated or live evidence exists in this repo · **Impl** = code present, not independently verified · **Open** = not done. Browser previews are never device evidence.

| Requirement | Status | Evidence / blocker |
|---|---|---|
| Duplicate-execution guard across revisions | Verified | `migrations/0002`, `apps/api/test/attempt-guard.test.ts`, e2e-extra (superseded revision `NOT_PREPARED`, re-prepare `ATTEMPT_IN_FLIGHT`) |
| `unknown`/block-mode not acknowledge-overridable | Verified | decision regression tests |
| Earn refuses unknown/unacknowledged evidence; uses user policy | Verified | code + e2e-extra deposit/withdraw |
| Refreshed decision/quote/costs shown before signing; re-approval on material change | Impl (server logic + UI), UI not run on device | `materialChange()` in `intents.ts`, `flow.tsx`; API behaviour covered by e2e, UI only by typecheck/preview |
| Premium fields and CoinGecko ablation mapping | Verified | `packages/contracts` tests run the real engine and the preview fixtures through shared validators |
| Fork/devnet/mainnet explorer links | Verified | unit test + e2e (fork receipt has no link) |
| Payment expiry, SOL, reference, finality verification | Verified | transaction unit tests + e2e (SOL, USDC, atomic any-token) |
| Confirmed ≠ verified when deviation | Verified (unit + adversarial); live unrelated-signature case never marked verified | `statusOf` compares the on-chain message digest, fee payer and movements; unit tests in `apps/api/test/intents.test.ts`; e2e-extra reports an unrelated signature and it is not verified; UI "Confirmed, NOT verified" Impl |
| Interrupted submission recovery | Impl | in-flight state in SecureStore, status polling, idempotent retry; not exercised on a device |
| BigInt amounts (no float money conversions) | Verified by review + typecheck | `apps/mobile/src/assay/amount.ts` |
| Protected swap, direct SOL/SPL, atomic any-token pay, merchant QR settlement | Verified on **private mainnet fork** | `evidence/fork/e2e-api.json`, `e2e-extra.json` |
| Earn deposit + withdraw round trip | Verified on fork | `evidence/fork/e2e-extra.json` |
| RWA discovery/inspection | Verified (read path, live) | RWA execution through a swap is not separately tested |
| Groups (bill split) and round-up suggestions | Verified API on fork; mobile screen Impl | e2e-extra: shares sum exactly, a paid share syncs from chain, round-up suggestion (0.5 USDC) derived only from a chain-verified USDC payment, second payment of a paid request refused (`REQUEST_NOT_OPEN`) |
| Watch rules, cron, inbox | Impl; cron deployed | price metric only; other metrics are rescheduled, not evaluated |
| CoinGecko 30-mint evaluation and ablation | Verified | `evidence/coingecko/` (includes cases CoinGecko does not change) |
| Worker CPU/D1/latency measurements | Verified (24 requests/class); **target NOT met** | `evidence/deployed/performance-2026-12-11.md` (before) and `-after.md`: `intent_swap_evaluate` p50/p90/p99 17.7/26.3/52.7 ms exceeds the free-plan 10 ms CPU limit even with the D1 evidence cache; other classes 0.8–6.2 ms p50. Owner decision needed (see docs/OWNER_BLOCKERS.md) |
| Both Workers, D1, migrations, secrets, cron, flags | Verified live | `/v1/health`, deployed smoke evidence |
| CI | Verified | `.github/workflows/ci.yml`; green on `7aeb97d` (jobs `verify` and `android-config`, both runs) |
| MWA connect/sign/reject/session recovery | **Open (device)** | no KVM here; needs a physical Seeker/Android device |
| Native camera QR scan | Impl, not device-tested | |
| Share target, launcher widget, NFC | Impl, **not device-tested** | `expo prebuild` manifest check in CI: SEND intent filter, widget receiver, NFC permission (feature not required). Behaviour on hardware unverified; NFC needs hardware/Seeker support |
| Push notifications (FCM) | Impl + provider auth verified; **device delivery unverified** | Firebase project `assay-seeker-fcm` (free plan), both Android apps registered, FCM sender service account, Worker secrets set (production + judge), real FCM OAuth + `validate_only` call returned INVALID_ARGUMENT for a fake token (as expected); unit tests for dedupe, invalid-token revocation, retries |
| Signed production + judge APKs | Built from `b47e228`; signature/permission/secret checks pass | `evidence/release/apk-verification.md`, `SHA256SUMS`; include Firebase client config, NFC, share, widget, notifications |
| GitHub Releases | **Open (owner)** | release creation is not permitted for this automation session |
| Solana dApp Store | **Open (owner)** | not submitted; see `docs/DAPP_STORE.md` |
| Shared CoinGecko key eligibility | **Unresolved** | `docs/ELIGIBILITY.md`; organizer ruling not obtained |
