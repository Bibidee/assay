# Evidence index

Every item is labelled with its network. Nothing here is a mainnet confirmation; no mainnet transaction has been executed by this project.

| What | How to reproduce | Network | Result |
|---|---|---|---|
| Unit, contract, adversarial and SQL-guard tests | `npx vitest run` | none | 55 pass (decision 32, transactions 15, API guard 4, contracts 4) |
| Surfpool swap + atomic exact settlement spike | `tests/fork/spike-swap-pay.ts` | private mainnet fork | `evidence/fork/spike-swap-pay.json` |
| Worker e2e: auth, inspect, swap, atomic pay, merchant verification, tamper/replay/idempotency, Earn deposit | `tests/fork/e2e-api.ts` | private mainnet fork | `evidence/fork/e2e-api.json` |
| Worker e2e: revision guard, SOL and USDC direct pay, fork receipts, bill split, Earn deposit + withdraw | `tests/fork/e2e-extra.ts` | private mainnet fork | `evidence/fork/e2e-extra.json` |
| CoinGecko ablation, 30 live mints | `tests/eval/coingecko-ablation.mts` | mainnet reads only | `evidence/coingecko/` |
| Worker CPU / D1 / latency | Cloudflare GraphQL analytics + client probe | production | `evidence/deployed/performance-2026-12-11.md` |
| Deployed smoke tests | `tests/fork/smoke-deployed.ts` | production / devnet | `evidence/deployed/` |
| APK verification (certs, permissions, secret scan) | see `docs/RELEASE.md` | n/a | `evidence/release/` |
| UI previews | `tests/ui/*` | **fixtures, browser only** | `evidence/ui-preview/` (not device evidence) |

## Limitations
- Fork execution is not proof of landing on mainnet or future liquidity. Fork signing uses a headless local keypair: it proves protocol/API semantics, **not** native MWA.
- No installed-device screenshots or video exist (no emulator/device available).
- CoinGecko sample is a point in time; CoinGecko Analyst access is promotional and ends 31 Dec.
