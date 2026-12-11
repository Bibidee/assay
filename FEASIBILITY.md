# Feasibility spikes (ASSAY-specific; all results from this build, dates 2026-12-10/11)

| Spike | Command / method | Outcome | Evidence |
|---|---|---|---|
| A. Native release path | Gradle `assembleDebug` of the template; then ASSAY `assembleRelease` | Template debug APK **built** (BUILD SUCCESSFUL, 6m35s, JDK 17). **No emulator/device run**: the container has no KVM, so MWA connect/sign/reject/resume and Fake Wallet are **NOT verified on a device**. | this file; /tmp logs not retained |
| B. CoinGecko | 16 Pro-API endpoints with the supplied key | 14/16 OK. Fixed: wallet balances need `networks=`. `/onchain/networks/solana/wallets/...` is 404 (not used). RWA: `/rwas/{id}` has no mint field; mapping via `/rwas/issuers/{id}` → `tokens[].platforms.solana`. Key plan "Other", 500/min, 500k credits/mo. The 30-mint sampling is done (evidence/coingecko/). | adapters tests |
| C. Transactions | `tests/fork/spike-swap-pay.ts` on Surfpool 1.10.0 (mainnet fork via Helius) | **PASS**: 1 SOL→USDC swap (expected 58,156,376, min 57,865,595, actual 58,101,744 base units, fee 11,814 lamports); atomic any-token pay of exactly 5.000000 USDC to a merchant with reference; tampered extra transfer rejected (`TRANSFER_UNEXPECTED`); replay rejected by chain. Fork execution, not mainnet. | evidence/fork/spike-swap-pay.json (+ kept failed attempt 1) |
| D. Earn / RWA | Jupiter Lend instructions through the Worker on the fork | Earn **deposit** prepared, signed, executed on fork; asset debit and share credit reconciled. Share-token ATA must exist (we create it idempotently). Withdraw round trip **passed on the fork** (evidence/fork/e2e-extra.json). RWA execution through a swap: not tested. RWA issuer→Solana mint mapping works (Ondo). | evidence/fork/e2e-api.json |
| E. Native surfaces | — | Camera scan screen, paste/deep-link parsing implemented in JS. **Share target, launcher widget, NFC: not implemented (not required by any financial flow). FCM: sender implemented server-side; client/Firebase project pending owner Google authorization.** | — |
| F. Budget/eligibility | Header/usage inspection | Quotas recorded above. Worker CPU / D1 / latency measured (evidence/deployed/performance-2026-12-11.md). Organizer ruling on shared keys: unresolved (docs/ELIGIBILITY.md). | — |

Environment limits discovered: no KVM; outbound allowlist (workerd cannot resolve DNS, so local Worker tests use a Node forwarder with `NODE_USE_ENV_PROXY=1`);
Surfpool returns `simulateTransaction accounts: null` (post-state unavailable on the fork, so fork verification uses real execution plus chain reconciliation);
Surfpool caches accounts lazily so quotes drift (restart for fresh state).
