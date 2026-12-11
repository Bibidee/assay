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
| Confirmed ≠ verified when deviation | Impl | `statusOf` returns `verified`; UI shows "Confirmed, NOT verified"; no live deviation case reproduced |
| Interrupted submission recovery | Impl | in-flight state in SecureStore, status polling, idempotent retry; not exercised on a device |
| BigInt amounts (no float money conversions) | Verified by review + typecheck | `apps/mobile/src/assay/amount.ts` |
| Protected swap, direct SOL/SPL, atomic any-token pay, merchant QR settlement | Verified on **private mainnet fork** | `evidence/fork/e2e-api.json`, `e2e-extra.json` |
| Earn deposit + withdraw round trip | Verified on fork | `evidence/fork/e2e-extra.json` |
| RWA discovery/inspection | Verified (read path, live) | RWA execution through a swap is not separately tested |
| Groups (bill split) and round-up suggestions | Verified API on fork; mobile screen Impl | e2e-extra group check; round-up has no live test (needs a verified USDC payment record) |
| Watch rules, cron, inbox | Impl; cron deployed | price metric only; other metrics are rescheduled, not evaluated |
| CoinGecko 30-mint evaluation and ablation | Verified | `evidence/coingecko/` (includes cases CoinGecko does not change) |
| Worker CPU/D1/latency measurements | Verified (small sample) | `evidence/deployed/performance-2026-12-11.md`; mainnet CPU p99 20 ms exceeds the free-plan 10 ms/request limit on heavy calls |
| Both Workers, D1, migrations, secrets, cron, flags | Verified live | `/v1/health`, deployed smoke evidence |
| CI | Impl | `.github/workflows/ci.yml` (typecheck, tests, secret scan, mobile tsc/eslint, secret-free Android config check). Run results are reported in the final handover |
| MWA connect/sign/reject/session recovery | **Open (device)** | no KVM here; needs a physical Seeker/Android device |
| Native camera QR scan | Impl, not device-tested | |
| Share target, launcher widget, NFC | **Open** | not implemented; not needed for any financial flow; no claim is made |
| Push notifications (FCM) | **Open** | server delivery code exists and is wired to alert creation; needs Firebase project + device. See owner actions |
| Signed production + judge APKs | Built, signature/permission/secret checks | `evidence/release/` |
| GitHub Releases | **Open (owner)** | release creation is not permitted for this automation session |
| Solana dApp Store | **Open (owner)** | not submitted; see `docs/DAPP_STORE.md` |
| Shared CoinGecko key eligibility | **Unresolved** | `docs/ELIGIBILITY.md`; organizer ruling not obtained |
