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

## v0.1.2 additions
`evidence/perf/v0.1.2-cpu.md` (live Worker CPU/latency per endpoint class), `evidence/device/emulator-0.1.2/` (emulator, partial), `evidence/fork/` (re-run on v0.1.2 code), `docs/NETROVERT_REVIEW.md`. Evidence classes remain separate: unit / Surfpool fork / live Worker / emulator / physical (none for 0.1.2).
