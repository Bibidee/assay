# Phantom warnings: investigation and review package

## Status of the investigation (honest)
- **Phantom's official developer guidance could not be read from this session**: `docs.phantom.com` is outside the session's network allow-list. Nothing below is presented as Phantom policy; it is what ASSAY does, and what must be checked against Phantom's pages by the owner (or by allowing that host so the pages can be fetched and this file completed).
- **No `submit.resim_failed` / `RESIMULATION_FAILED` exists in this codebase or any commit.** The only simulation failure code in the API is `SIMULATION_FAILED` at prepare time (`apps/api/src/intents.ts`). Production D1 (`assay-prod`) contains no Earn attempts and no sessions for the tester's wallet, and Cloudflare analytics show no non-cron traffic to `assay-api` after 10:30 UTC on 2026-12-11. The reported deposit, withdrawal and rejection therefore did **not** pass through the deployed Worker in this account, or were produced by a different build. Their logs cannot be inspected here. Please send: the wallet address, the transaction signatures, the exact APK SHA-256 / version, the API base URL shown in Diagnostics, and a timestamp of the rejected attempt.

## What ASSAY transactions look like (facts from the code)
- Nothing is pre-signed by a server. The Worker returns an unsigned v0 message; the user's wallet (MWA) is the only signer and fee payer. No backend key, no delegation, no durable nonce.
- The message is composed and validated server-side against a program allow-list (System, SPL Token/Token-2022, Associated Token, Compute Budget, Jupiter swap, Jupiter Lend Earn), simulated before the wallet sees it, and bound by digest; the on-chain message is re-compared to that digest after execution.
- MWA identity sent to the wallet: name "ASSAY", uri `https://github.com/Bibidee/assay`, icon from the app. **ASSAY owns no domain.** Wallets that rate dApp origins by domain reputation will see a GitHub path, not a registered site. This is the most likely cause of an origin-based red warning and cannot be fixed in code.
- Transactions that create associated token accounts and call several programs (Jupiter swap, Lend deposit/withdraw) are inherently complex for a wallet's simulator; blockhash expiry between prepare and signing, or an account state change between our simulation and the wallet's, produces a divergence (the likely meaning of a re-simulation failure).

## Information Phantom's review will need (collect before submitting)
| Item | Value / source |
|---|---|
| App name, package | ASSAY, `app.assay.seeker` (production), `app.assay.seeker.judge` (devnet) |
| Signing certificate SHA-256 | `577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300` (production) |
| APK SHA-256 | `evidence/release/SHA256SUMS` |
| Source | https://github.com/Bibidee/assay (public) |
| Backend | https://assay-api.assay-seeker.workers.dev (Cloudflare Worker) |
| Programs used | see allow-list above; no custom on-chain program |
| Custody | none; user-controlled signing only |
| Example transactions | the signatures from the production tests, verified with the verifier in `docs/EARN_VERIFICATION.md` |
| Domain | none owned; GitHub repository used as identity URI |

## Do-not list
Never ask users to ignore the warning; never route around the wallet's simulation (no hiding instructions, no sending a different message than the one reviewed); never alter the MWA identity to impersonate another domain.

## Owner actions
1. Allow `docs.phantom.com` (or read Phantom's "domain and transaction warnings"/blocklist-review page yourself) and submit the review request there with the table above.
2. Strongly consider a registered domain with the app's privacy/terms page and `identity.uri` pointing to it; this is a purchase, so it is your decision.
3. Send the signatures and build/version details requested above so the failed attempt can be traced.
