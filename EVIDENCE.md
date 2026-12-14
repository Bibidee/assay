# Evidence index

Every item is labelled with its network. Nothing here is a mainnet confirmation; no mainnet transaction has been executed by this project (the Earn simulation above is read-only simulation).

| What | How to reproduce | Network | Result |
|---|---|---|---|
| Unit, contract, adversarial and SQL-guard tests | `npx vitest run` | none | 100 pass (decision, transactions incl. movements/Lighthouse guards/Lend validation, API attempt/reference/review/wallet-modified-submit/verdict guards, requests, push, evidence cache, contracts, paylink) |
| Surfpool swap + atomic exact settlement spike | `tests/fork/spike-swap-pay.ts` | private mainnet fork | `evidence/fork/spike-swap-pay.json` |
| Worker e2e: auth, inspect, swap, atomic pay, merchant verification, tamper/replay/idempotency, Earn deposit | `tests/fork/e2e-api.ts` | private mainnet fork | `evidence/fork/e2e-api.json` |
| Worker e2e: revision guard, SOL and USDC direct pay, fork receipts, bill split sync, round-up from verified payment, duplicate-request refusal, unrelated-signature not verified, Earn deposit + withdraw | `tests/fork/e2e-extra.ts` | private mainnet fork | `evidence/fork/e2e-extra.json` |
| Non-broadcast MAINNET simulation of Jupiter Lend withdraw/redeem on live state (nothing signed or sent) | `npx tsx scripts/mainnet-sim-earn.mts` | mainnet reads + simulateTransaction | `evidence/mainnet/earn-sim.json` |
| CoinGecko ablation, 30 live mints | `tests/eval/coingecko-ablation.mts` | mainnet reads only | `evidence/coingecko/` |
| Worker CPU / D1 / latency, before and after the D1 evidence cache | Cloudflare GraphQL analytics + `tests/perf/*` | production | `evidence/deployed/performance-2026-12-11.md`, `...-after.md` (target not met) |
| RWA execution attempt | `tests/fork/e2e-rwa.ts` | private mainnet fork | `evidence/fork/e2e-rwa.json`: not executed; every candidate was blocked or unknown by policy |
| FCM provider authentication and invalid-token response | `validate_only` call with the service account | Firebase project | verified; device delivery not verified |
| Deployed smoke tests | `tests/fork/smoke-deployed.ts` | production / devnet | `evidence/deployed/` |
| APK verification (certs, permissions, secret scan) | see `docs/RELEASE.md` | n/a | `evidence/release/` |
| UI previews | `tests/ui/*` | **fixtures, browser only** | `evidence/ui-preview/` (not device evidence) |

## Limitations
- Fork execution is not proof of landing on mainnet or future liquidity. Fork signing uses a headless local keypair: it proves protocol/API semantics, **not** native MWA.
- No installed-device screenshots or video exist (no emulator/device available).
- CoinGecko sample is a point in time; CoinGecko Analyst access is promotional and ends 31 Dec.

## v0.1.6
Deployed-service checks on 14 Dec 2026 (discovery enrichment on both Workers, issuer logos, OPENAI PreStocks security card): `evidence/deployed/v0.1.6-checks.md`. Fixture renders: `evidence/ui-preview/v0.1.6/` (not device captures). CPU: `evidence/perf/v0.1.6-cpu.md`. v0.1.6 has not been run on a device by the builder.

## v0.1.5
Owner's 14 Dec devnet payment, independently re-read: `evidence/device/physical-0.1.4.md` (class: owner observation + chain data). Network isolation, search, security reconciliation, verdict wording, volume/liquidity scope, watch summaries and payment-guard regressions are automated tests (see CI). CPU for search: `evidence/perf/v0.1.5-cpu.md`. TALLY review: `docs/TALLY_AUDIT.md` (reference only; TALLY's evidence is not ASSAY's). v0.1.5 itself has not been run on a device by the builder.

## v0.1.4
Physical-device observations of the 0.1.3 builds and the two finalized devnet payments (re-read from RPC): `evidence/device/physical-0.1.3.md`. CPU: `evidence/perf/v0.1.4-cpu.md`. Fork end-to-end (private mainnet fork, no real funds): API, extra (duplicate execution, reconciliation, unrelated-signature, confirmed-not-verified) and RWA suites pass; these are not mainnet settlements.

## v0.1.3 evidence classes
- Physical-device observations: made by the owner on 13 Dec with the 0.1.2 APKs (sign-in prompts, 0.010005375 SOL devnet payment, Earn refusal, swap simulation failure, token inspection, RWA, watch rules). Not repeated for 0.1.3.
- Public devnet transactions: the owner's devnet payment only.
- Mainnet evaluations: decisions and quotes; never completed transactions. Unpaid merchant requests are not payments.
- Private-fork execution: `evidence/fork/`; never a mainnet confirmation.
- Automated tests: 201 passing (30 files), typecheck, lint, secret scan.
- Remote database inspection on 13 Dec supports the auth and watch root-cause findings in `RELEASE_NOTES.md`.

## v0.1.2 additions
`evidence/perf/v0.1.2-cpu.md` (live Worker CPU/latency per endpoint class), `evidence/device/emulator-0.1.2/` (emulator, partial), `evidence/fork/` (re-run on v0.1.2 code), `docs/DESIGN_NOTES.md`. Evidence classes remain separate: unit / Surfpool fork / live Worker / emulator / physical (none for 0.1.2).
