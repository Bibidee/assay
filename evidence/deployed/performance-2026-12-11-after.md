# Worker CPU after the D1 evidence cache (production, 2026-12-11, 24 requests/class)
Source: Cloudflare GraphQL per-minute analytics (CPU ms p50/p90/p99). Baseline in `performance-2026-12-11.md`.

| class | before p50/p90/p99 | after p50/p90/p99 |
|---|---|---|
| health | 0.8 / 1.2 / 2.7 | 0.8 / 1.1 / 4.9 |
| discover | 2.5 / 3.3 / 3.7 | 2.5 / 3.7 / 6.8 |
| inspect_token | 5.2 / 6.2 / 9.2 | 6.2 / 9.1 / 14.8 |
| wallet_view | 4.6 / 6.5 / 11.1 | 2.9 / 3.9 / 7.7 |
| intent_swap_evaluate | 13.3 / 19.0 / 38.9 | 17.7 / 26.3 / 52.7 |
| policies | 2.2 / 3.7 / 5.1 | 2.8 / 3.6 / 6.9 |

Conclusion (honest): the cache did NOT bring `intent_swap_evaluate` under the 10 ms free-plan CPU limit; it measured worse in this sample (cold mints, first-request D1 warm query, small sample). Pure compute (decision engine ~0.03 ms, digest 0.34 ms) is not the cost; cost is subrequest/JSON/TLS overhead of provider calls (160+ subrequests/24 requests). Safety checks were not weakened. Remaining option needing owner input: Workers Paid plan (not purchased; zero-budget rule), or reduce provider fan-out further. Production on the free plan may therefore return error 1102 for evaluate under load; unresolved.
