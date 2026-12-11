# Evidence index

All results are reproducible from this repo; every item is labelled with its network. Nothing here is a mainnet confirmation.

| What | How to reproduce | Network | Result |
|---|---|---|---|
| Decision engine (30 tests) and transaction safety (13 tests) | `npx vitest run` | none (fixtures) | 43/43 pass |
| Spike C: swap + atomic exact USDC settlement | `tests/fork/spike-swap-pay.ts` against Surfpool | **private mainnet fork** | evidence/fork/spike-swap-pay.json |
| Worker end-to-end (auth, inspect, swap, any-token pay, merchant verification, tamper/replay/idempotency, Earn deposit) | start Surfpool, `wrangler dev --env test`, `node tests/fork/upstream-forwarder.mjs`, `tsx tests/fork/e2e-api.ts` | **private mainnet fork** | evidence/fork/e2e-api.json |
| Secret scan | `node scripts/secret-scan.mjs` | — | clean on tracked files |
| App bundle | `cd apps/mobile && npx expo export --platform android` | — | Hermes bundle builds; `tsc --noEmit` clean |

## Limitations
- Fork execution is not proof of real network landing or future liquidity. Earn positions API reads live mainnet, so fork positions are verified by token deltas only.
- Wallet signing in e2e is a headless local keypair: it proves API semantics, **not** native MWA.
- No installed-APK screenshots/video exist yet (no emulator or device available in this environment).
- No mainnet transaction has been executed by this project.
