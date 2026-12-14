# Release status ledger (2026-12-12, acceptance pass)

Legend: **Verified** = automated or live evidence exists in this repo · **Impl** = code present, not independently verified · **Open** = not done. Browser previews are never device evidence.

| Requirement | Status | Evidence / blocker |
|---|---|---|
| Wallet-modified (Lighthouse-guarded) signed messages accepted safely; substitution/privilege escalation/blockhash change/unsafe priority fee refused; exact-bytes re-simulation and identical-byte transient retries | Verified (offline adversarial tests + fork e2e); **real wallet-added layouts not yet observed on a device** | `docs/TRANSACTION_INTEGRITY.md`, `packages/transactions/test/integrity.test.ts`, `apps/api/test/intents.test.ts`, `evidence/fork/e2e-api.json` (instruction substitution and blockhash tamper rejected pre-broadcast) |
| Persisted verified verdict (confirmation != verified), no finality regression, exceptions, verified-only round-ups and activity | Verified (offline + fork) | migration `0005_verdict.sql`, `statusOf`, tests |
| Earn: operation-specific Lend validation; exact asset/share accounting; deposit, partial withdrawal, **full redemption (zero shares remain)** | Verified on fork; mainnet **simulation only** (non-broadcast) | `evidence/fork/e2e-extra.json`; `evidence/mainnet/earn-sim.json` (withdraw/redeem on live mainnet state validate and simulate; the largest jlUSDC holder's full redeem hits protocol liquidity error 6013, i.e. exits depend on liquidity). **No ASSAY mainnet Earn transaction has been executed** |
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
| Watch rules, cron, inbox | Impl; cron deployed | metrics: price, pool liquidity reserve, absolute 24h move (one batched CoinGecko call); holder-concentration/premium alerts are not offered (need per-token calls) |
| CoinGecko 30-mint evaluation and ablation | Verified | `evidence/coingecko/` (includes cases CoinGecko does not change) |
| Provider/CPU efficiency review | Done where relevant | bounded ATA/PDA memo (0.157 -> 0.043 ms hot, `evidence/deployed/perf-ata-memo.txt`); D1 evidence cache (earlier); request coalescing and provider fan-out already batched (30-mint price calls, single wallet-balance call). Swap evaluation CPU stays above the free-plan limit |
| Worker CPU/D1/latency measurements | Verified (24 requests/class); **target NOT met** | `evidence/deployed/performance-2026-12-11.md` (before) and `-after.md`: `intent_swap_evaluate` p50/p90/p99 17.7/26.3/52.7 ms before and 9.9/15.3/34.5 ms after the final deploy (`performance-2026-12-11-final.md`): median under, tails over the free-plan 10 ms CPU limit; other classes 0.8–6.2 ms p50. Owner decision needed (see docs/OWNER_BLOCKERS.md) |
| Both Workers, D1, migrations, secrets, cron, flags | Verified live | `/v1/health`, deployed smoke evidence |
| CI | Verified | `.github/workflows/ci.yml`; green on `7aeb97d` (jobs `verify` and `android-config`, both runs) |
| MWA connect/sign/reject/session recovery | **Open (device)** | no KVM here; needs a physical Seeker/Android device |
| Native camera QR scan | Impl, not device-tested | |
| Portfolio widget | Impl (opt-in, default off; native module + widget text line), compile-verified by the APK build; **not device-tested** | `apps/mobile/modules/assay-widget`, More > Home-screen widget |
| Share target, launcher shortcuts widget, NFC | Impl, **not device-tested** | `expo prebuild` manifest check in CI: SEND intent filter, widget receiver, NFC permission (feature not required). Behaviour on hardware unverified; NFC needs hardware/Seeker support |
| Push notifications (FCM) | Impl + provider auth verified; **device delivery unverified** | Firebase project `assay-seeker-fcm` (free plan), both Android apps registered, FCM sender service account, Worker secrets set (production + judge), real FCM OAuth + `validate_only` call returned INVALID_ARGUMENT for a fake token (as expected); unit tests for dedupe, invalid-token revocation, retries |
| Signed production + judge APKs | Rebuilt in the final pass (`evidence/release/apk-verification.md`); signature/permission/secret checks pass | `evidence/release/apk-verification.md`, `SHA256SUMS`; include Firebase client config, NFC, share, widget, notifications |
| GitHub Releases | **Open (owner)** | release creation is not permitted for this automation session |
| Solana dApp Store | **Open (owner)** | not submitted; see `docs/DAPP_STORE.md` |

## Acceptance pass 2026-12-12 (additions)
| Requirement | Status | Evidence |
|---|---|---|
| Earn durable chain-resolved reservation (wallet+network unique index, persisted blockhash lifetime, no time-based release) | Verified (unit, D1 shim) + fork e2e | migration `0006`, `apps/api/test/durable-guards.test.ts` |
| Merchant atomic recheck at submit; duplicate-payment exceptions | Verified (unit) | `durable-guards.test.ts`, `requests.test.ts` |
| Simulation effect assertions; strict reconciliation (fees, unrelated movements, SOL debits) | Verified (unit + fork e2e: swap, atomic pay, direct SOL/USDC, Earn deposit/partial/full, RWA path) | `simcheck.ts`, `movements.test.ts` |
| Filtered public receipts | Verified (unit) | `public_receipts`, `requests.test.ts` |
| Mobile durable recovery records | Impl + unit-tested logic; **not device-tested** | `inflight.ts`, `tests/unit/inflight.test.ts` |
| CoinGecko coverage investigation | Done: no defect found; no change | `evidence/coingecko/README.md` |
| Generated build output untracked; credential-exposure scan of history | Done; no exposure found | `.gitignore`, secret scan |
| Workers redeployed, migration 0006 applied | Verified live | production `0169b0bf-5f3d-46f4-90b2-0de682b6e297`, judge `4f9b2270-9450-42c8-8e24-2c3e270c9bbf`; prod 6 users / 75 intents unchanged |
| APKs rebuilt | Verified (signature, certs unchanged) | `evidence/release/apk-verification.md` |
| Non-broadcast mainnet Earn simulation rerun | Verified (simulation only) | `scripts/mainnet-sim-earn.mts` |
| Performance after this pass | **Not re-measured** (load run was interrupted); added cost is one extra account read per prepare/submit | previous numbers in `evidence/deployed/performance-2026-12-11-final.md` |
| dApp Store requirements / devnet faucet URLs | **Not verified** (hosts blocked from this environment) | `docs/DAPP_STORE.md`, `docs/JUDGE_GUIDE.md` |

## Physical-device findings pass 2026-12-12 (Tecno Spark 10C)
| Item | Status | Evidence |
|---|---|---|
| Tab-press crash | Root cause found and reproduced on an emulator (x86_64 build of the same JS); fixed; emulator retest: all five tabs no longer crash. **Not yet retested on the Tecno phone.** | `evidence/device/tab-crash-emulator.md`, `tests/unit/tabbar-regression.test.ts` |
| Route error boundaries, contained-error guard | Impl (boundary and guard unit-untested; guard visible in Diagnostics) | `errorview.tsx`, `crashguard.ts` |
| MWA identity / Digital Asset Links | Served and content-verified over public HTTPS; **Phantom warning resolution unverified (device)** | `docs/WALLET_IDENTITY.md`, `apps/api/test/identity.test.ts` |
| Wallet connection guidance; valuation states | Verified (unit) / UI emulator-rendered only | `walletErrors.test.ts`, `identity.test.ts` |
| Workers redeployed | judge `ae09d72a-932a-47f7-9192-a188c11fe5e7`, production `19a00276-28dd-4758-9aaa-f29a16220479` | live |
| APKs 0.1.1 (2) | rebuilt, signatures/certs unchanged | `evidence/release/apk-verification.md` |


## v0.1.2 refinement pass 2026-12-12
| Area | Status | Environment of evidence |
|---|---|---|
| Atomic merchant reservation, recovery safety, legacy receipts | Implemented + regression tests | unit/DB tests (apps/api), Surfpool fork e2e re-run (e2e-api, e2e-rwa pass; e2e-extra passes with a USDT output mint, the JUP route failed fork simulation today: custom error 5464, unrelated route-state issue) |
| Combined authorize + SIWS sign-in | Server verification tested; **not yet exercised with a real wallet** | unit tests; live challenge endpoint on both Workers |
| Token holders / developer / movement / chart | Implemented; live endpoint verified against CoinGecko + Solana RPC | live production Worker (JUP: 20 holders, developer verified zero on-chain) |
| Wallet activity + insights | Implemented; live adapters verified | unit tests; live CoinGecko adapter call; Worker returns not-applicable on devnet |
| Token-address QR | Implemented; parser tested | unit tests; **camera not exercised** (no device) |
| Seeker SGT / .skr | Implemented read-only; live check of a known SGT holder returned `held: true` | live production Worker |
| SKR balance, staking/rewards | **Deferred / out of scope** | n/a |
| Emulator acceptance | Partial (launch, Home, Explore tab, offline error) | `evidence/device/emulator-0.1.2/` |
| Physical device | **Not verified** | n/a |
| Full suite | 162 tests passing, typecheck, mobile tsc+eslint, secret scan clean | CI/local |
| Fiat checkout (NGN/USD/EUR/GBP/KES) | Implemented; unit + DB tests; Surfpool fork e2e with LIVE CoinGecko rate (quote, lock, pay, verify, receipt fiat); live production quote verified | unit / fork / live Worker |
| `.skr` recipient | Implemented (server resolve + bind + re-resolve); live resolve of a known name verified | live Worker; not exercised in the app on a device |
| Judge one-phone test lab | Implemented; fork e2e pays a throw-away recipient from one wallet and verifies from chain | fork; not yet on a device |
| Haptics, RWA labels in wallet, pay-with-token list | Implemented; UI not exercised on a device | type-check/lint only |
| Shake-to-scan | **Deferred** (battery/accidental-activation risk) | n/a |

## v0.1.3 corrective release 2026-12-13
See `RELEASE_NOTES.md`. Workers redeployed (judge `1c0fdd7f-63c0-42b6-a9f9-fa8dc2ed34ee`, production `bcceb679-d667-4b9f-8fe2-2f1ac5c13890`); migration 0008 applied to both databases. Not verified: 0.1.3 on a physical device, push delivery, Phantom acceptance, dApp Store. Development is frozen.

## v0.1.4 final corrective release 2026-12-13
See `RELEASE_NOTES.md`. Workers redeployed (judge `fe210106-0a04-4582-8693-8ca3f7bd2fa7`, production `2025ff83-d066-4262-ba0a-a96218258a7d`); no new migration. Still unverified on a device: the single-session sign-in prompt count, Refresh-and-review recovery, a market-triggered push. Unverified externally: Phantom domain reputation, dApp Store. Feature freeze.

## v0.1.5 final acceptance corrections 2026-12-14
Corrections, root causes and tests: `RELEASE_NOTES.md`. Deployments: judge Worker version `8fd23abc-ebef-49b2-93e7-ad544c7297e3`, production Worker version `155bb957-c362-41f4-a507-07888b1eca9f` (no new migration; 0001–0008 already applied to both D1 databases). APK hashes: `release/v0.1.5/SHA256SUMS`. Not verified: v0.1.5 on a physical device, mainnet execution, market-triggered push delivery, Phantom's new-domain warning, dApp Store publication. The GitHub Release must be published by the owner.

## v0.1.6 final correction cycle 2026-12-14
Corrections and root causes: `RELEASE_NOTES.md`. Workers: judge `bde989d4-0653-47b6-9185-015d6959989b`, production `42a37fd0-53c2-44f4-95ef-d85f242c5fd9` (no migration). APKs: `release/v0.1.6/SHA256SUMS`. Not verified: v0.1.6 on a physical device (safe areas, logos, verdict card), mainnet execution, market-triggered push, Phantom's warning, dApp Store. The owner publishes the GitHub Release.

## Final release addendum (2026-12-14)
- APKs v0.1.6 were built from commit `1d00b30` (apps/mobile identical afterwards). Later commits add only the public website/privacy/terms pages served by the Workers, docs and store prep.
- Deployed Workers after that: production `b24c4426-03eb-4516-9ef9-b08f538ed149`, judge `bdfdbfc0-da6b-434b-855e-7a712e43dbdb`.
- GitHub Release: NOT published (owner action). dApp Store: prepared, not submitted, not approved.
- Signing-key backup `assay-signing-keys-backup.tar.gpg` re-verified: decrypts, keystores byte-identical to the live ones.
