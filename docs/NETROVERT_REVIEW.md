# Reference review: NetrovertHQ repositories (read-only study)

Reviewed on 2026-12-12 as engineering references for the v0.1.2 refinement. Both repositories were cloned read-only. **No code, branding,
interfaces, copy or paid-infrastructure assumptions were imported.** Every endpoint, field and behaviour ASSAY uses was verified independently
against the official CoinGecko documentation and live responses from the CoinGecko Analyst key on 2026-12-12 (see "Independent verification").

| Repository | Commit reviewed | Files studied |
|---|---|---|
| `NetrovertHQ/netro-pocket` | `85a6ccc2143de619c3be2ee45a60b1127125f2f4` (the pinned commit named in the brief; the clone's HEAD on review day was `c4d26eb9ead3826e829ced375badf86e2db4bd6f`) | Android wallet authorization + authentication, `server/pocketx.py`, `server/walletpnl.py` |
| `NetrovertHQ/netro-signal-market-snapshot` | `75d194774459f73e20294a52e591c67ecb2a2d50` | `cgsnap.py`, `cgmove.py`, `devwatch.py`, tests, docs |

## Lessons adopted (re-derived, not copied)
1. **One wallet interaction for connect + sign-in.** netro-pocket runs authorization and a signed message inside a single wallet session.
   ASSAY adopted the *idea* using the installed MWA SDK's sign-in-with-Solana payload, with a **server-issued, single-use, domain- and
   network-bound nonce** and a strict SIWS message check (`apps/api/src/auth.ts`, `siwsChallenge` / `siwsVerify`), plus a fallback to the
   v0.1.1 two-step flow for wallets without combined sign-in.
2. **Developer exposure needs an independent balance read.** `cgsnap.py` cross-checks the provider figure against chain data. ASSAY reads the
   developer's token accounts and the mint supply directly from Solana RPC (`Rpc.holdingPct`), reconciles the two, and flags a discrepancy
   above one percentage point as a display warning. Zero is shown as *verified zero*, unavailable as *unavailable*.
3. **Holder lists should account for liquidity pools, with the coverage limit shown.** ASSAY shows raw and adjusted top-10 concentration and
   states exactly which accounts were set aside and why.
4. **Deterministic movement explanations from numbers.** `cgmove.py` builds text from market data without a language model. ASSAY's
   `movementStatements` does the same, but every statement carries its data basis and none offers a cause.
5. **OHLCV range planning and bounded caching.** ASSAY maps four ranges (1h/24h/7d/30d) to CoinGecko `timeframe` + `aggregate` + `limit`
   combinations and caches per pool and range with short TTLs (`apps/api/src/intel.ts`).
6. **Batched monitoring and bounded transaction parsing.** Reflected in ASSAY's single-call batched token price reads and bounded (5-page) activity pagination.

## Weaknesses deliberately avoided
| Requirement | What the reference does / risks | What ASSAY does |
|---|---|---|
| (1) A balance reduction is not a sale | `devwatch.py` infers selling from balance drops and `cgsnap.py` treats any swap with the token as the input as a sale | ASSAY reports a developer *sale* only from a CoinGecko trade row where the developer address swapped **out of** the mint **inside the stated window** (`devSellEvidence`); the transaction hashes are kept; when the provider page may not cover the window it says so; a balance change alone is never labelled a sale |
| (2) No exclusion on ambiguous labels | pool exclusion by regex over free-text provider labels | only the exact provider label `LP` or an address that CoinGecko itself lists as a pool for the token is set aside (`classifyHolders`); everything else, including unlabelled accounts, stays in the figure; excluded rows are displayed |
| (3) Window high is not all-time high | window maxima can be read as ATH | the UI and API say "window high/low for this range only" and never use the words all-time high |
| (4) Incomplete history is not complete PnL | partial transaction history can look like a full PnL | ASSAY shows ASSAY-verified activity, CoinGecko-indexed activity and the provider's own PnL *estimate* as three separate labelled categories; indexed activity carries a "not a complete history, not a PnL" note; ASSAY computes no PnL of its own |
| (5) No imports | n/a | no source, branding, interfaces or paid infrastructure was imported; ASSAY is free-tier only |
| (6) Independent endpoint verification | n/a | see below |

## ASSAY's independent improvements
- Everything is **provenance-tagged** (source, fetch time, provider timestamp) and unknown is never rendered as zero or safe.
- Developer attribution is *only* CoinGecko's `developer_address`; with none, the panel says Unknown. No heuristics guess a developer.
- The intelligence endpoints are lazy and **not on the transaction-preparation path**; a CoinGecko outage here cannot block or alter a decision.
- Activity categories are **disjoint by signature** (ASSAY-verified wins over an indexed swap, which wins over its transfers); tested.
- Total portfolio value is a lower bound whenever any holding is unpriced, and says so; devnet balances never mix with mainnet intelligence.
- The decision engine is **unchanged**; all of this is context, so the existing CoinGecko ablation result is unchanged (see `evidence/coingecko/`).

## Independent verification (2026-12-12, live, Analyst key)
`/onchain/networks/solana/tokens/{mint}/info` (`developer_address`, `developer_holding_percentage`, `holders`), `/tokens/{mint}/top_holders?holders=20`
(`rank, address, label, amount, percentage, value`, `last_updated_at`), `/tokens/{mint}/trades`, `/wallets/{address}/trades`, `/wallets/{address}/transfers`,
`/pools/{pool}/ohlcv/{day|hour|minute}?aggregate&limit&currency=usd` all returned the documented shapes. `/onchain/networks/solana/wallets/{addr}/pnl`
and `/balances` return 404 at that path; ASSAY's existing `/onchain/wallets/{addr}/pnl|balances?networks=solana` calls were kept.
