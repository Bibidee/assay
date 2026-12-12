# Production CPU after final deploy (version 0b012cef, 2026-12-11 21:43-21:48 UTC; superseded by 0169b0bf on 2026-12-12, not re-measured)
Real provider calls against `assay-api` (mainnet build), 24 requests per class, one class per minute, throwaway wallet, no funds, no transactions. All 24/24 non-server-error per class. CPU from Cloudflare GraphQL (`workersInvocationsAdaptive`).

| Class | subrequests (24 req) | CPU p50 / p90 / p99 ms |
|---|---|---|
| health | 0 | 1.8 / 2.6 / 4.3 |
| discover | 15 | 2.9 / 4.4 / 11.2 |
| inspect_token | 107 | 6.5 / 8.9 / 14.9 |
| wallet_view | 144 | 6.9 / 9.5 / 15.1 |
| intent_swap_evaluate | 163 | **9.9 / 15.3 / 34.5** (previous 17.7 / 26.3 / 52.7) |
| policies | 0 | 2.4 / 4.1 / 6.7 |

Result: swap-evaluation median is now just under the free-plan 10 ms CPU limit, but p90/p99 are above it, so the target is **not reliably met** (some heavy evaluations may still be cut off on the free plan; see docs/OWNER_BLOCKERS.md #8). The earlier drop comes from the D1 evidence cache plus the bounded ATA memo (0.157 -> 0.043 ms per derivation). No safeguard or CoinGecko evidence was weakened. No invocation failures observed.
