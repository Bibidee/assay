# CoinGecko ablation — 30 live Solana mints

Reproduce: `set -a; . <secrets env>; set +a; NODE_USE_ENV_PROXY=1 npx tsx tests/eval/coingecko-ablation.mts` (writes `ablation.json`).

Method: mints are discovered from CoinGecko's own pools endpoints (10 established, 10 trending, 10 new). For each, the production
decision engine evaluates a **real Jupiter quote** for a 25 USDC → mint swap (a) with all CoinGecko evidence and (b) with every
CoinGecko observation removed (`ablate()`). Nothing is simulated or hand-picked; mints with missing data stay `unknown`.

Run of 2026-12-11 (30 attempted, 30 evaluated):

| | eligible | review | blocked | unknown |
|---|---|---|---|---|
| with CoinGecko | 5 | 7 | 1 | 17 |
| without CoinGecko | 0 | 0 | 1 | 29 |

* The decision **changed** for 12 of 30 mints. Without CoinGecko no swap can reach `eligible` or `review` (the protected flow requires independent market evidence), so those cases collapse to `unknown`.
* The decision was **unchanged** for 18 mints: 17 were `unknown` either way and 1 was `blocked` by hard on-chain rules, not by CoinGecko. **CoinGecko does not rescue these.**
* Why 17 stay `unknown` even with CoinGecko: holder-concentration data unavailable (12 mints), no executable Jupiter quote (8), plus young pools, low liquidity or low activity on the long tail. CoinGecko coverage of brand-new tokens is thin and ASSAY refuses to guess.
* A point-in-time sample; re-running another day yields different mints and counts.

## Coverage investigation, 2026-12-12 (no engine or evidence-collection change)

The 12 mints that showed `CONCENTRATION_UNAVAILABLE` on 2026-12-11 were re-queried live against `/onchain/networks/solana/tokens/{mint}/top_holders` with the same key: all returned HTTP 200; 9 now contain holder rows (1–10 holders) and 3 are still empty. The adapter already batches prices (≤30 mints/request), retries 429/5xx with backoff, and records provider failures as gaps, never zeros. The earlier `unknown` outcomes therefore reflect CoinGecko's indexing lag for brand-new pools, not a mapping or error-handling defect, and no change was made. Because neither the engine nor evidence collection changed, the ablation was not re-run; the 2026-12-11 results above remain the comparable baseline. Hard policies are untouched.
