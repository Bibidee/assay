# Production measurements (Cloudflare account analytics + client probe, 2026-12-11)

Source: Cloudflare GraphQL analytics (`workersInvocationsAdaptive`, `d1AnalyticsAdaptiveGroups`), last 24 h, plus 12 requests per endpoint from outside Cloudflare.
Traffic is only the author's own smoke/load tests, so sample sizes are small (49 and 31 requests); percentiles below are indicative, not a production SLO.

| Worker | requests | errors | CPU p50 | CPU p90 | CPU p99 | subrequests |
|---|---|---|---|---|---|---|
| assay-api (mainnet) | 49 | 0 | 2.6 ms | 6.1 ms | 20.2 ms | 26 |
| assay-api-judge (devnet) | 31 | 0 | 2.8 ms | 6.4 ms | 7.8 ms | 7 |

**Free-tier note:** the free Workers plan allows 10 ms CPU per request. The mainnet p99 (20 ms) comes from the heaviest calls (prepare/evidence fan-out), so heavy requests near the limit are a risk under the free plan; D1/subrequest costs are tiny. No paid plan was bought.

D1 (24 h): production 31 read queries / 154 rows read / 88 write queries / 161 rows written; judge 25 / 145 / 83 / 154. Free limits (5M reads, 100k writes per day) are far away.

Client-observed latency (12 requests each, p50 / p95): health 0.29 / 0.70 s (prod), 0.23 / 0.32 s (judge); market discover 0.28 / 0.44 s, 0.26 / 0.32 s; search 0.23 / 0.61 s, 0.21 / 0.32 s.

Provider consumption (health endpoint, today): CoinGecko 10 calls, Jupiter 1, RPC 9 on production. Caching (15 s–5 min) coalesces repeat calls.
Cron `*/10 * * * *` is bounded to 40 due rules per run. Provider failure behaviour is covered by tests: missing CoinGecko evidence yields `unknown`, never a favourable default.
