# ASSAY design notes (v0.1.2)

Engineering decisions behind the v0.1.2 refinement: what each does, where it lives, and why. Every CoinGecko endpoint and field named here was checked against the official CoinGecko documentation and live responses on 2026-12-12.

## Wallet sign-in
- **One wallet interaction for connect + sign-in.** Authorization and a Sign-In-With-Solana message are requested in one wallet session using the installed MWA SDK's sign-in payload. The nonce is server-issued, single-use, and bound to domain and network; the message is checked strictly (`apps/api/src/auth.ts`, `siwsChallenge` / `siwsVerify`). Wallets without combined sign-in fall back to the two-step flow. *Benefit:* one approval prompt, no weaker replay surface.

## Token and wallet intelligence (context only; the decision engine is unchanged)
- **Developer exposure from an independent balance read.** The developer address is only CoinGecko's `developer_address`; with none, the panel says Unknown. The developer's token accounts and the mint supply are read directly from Solana RPC (`Rpc.holdingPct`) and reconciled with the provider figure; a gap above one percentage point is shown as a warning. Zero is shown as *verified zero*, and an unavailable reading as *unavailable*.
- **A balance reduction is not a sale.** A developer *sale* is reported only from a CoinGecko trade row where the developer address swapped out of the mint inside the stated window (`devSellEvidence`); transaction hashes are kept; if the provider page may not cover the window, that is stated.
- **Holder concentration with stated coverage.** Raw and adjusted top-10 concentration are both shown. Only the exact provider label `LP`, or an address CoinGecko lists as a pool for the token, is set aside (`classifyHolders`); excluded rows are displayed, and unlabelled accounts stay in the figure.
- **Deterministic movement statements.** `movementStatements` builds text from market numbers without a language model; each statement carries its data basis and none asserts a cause.
- **Chart ranges and caching.** Four ranges (1h/24h/7d/30d) map to CoinGecko `timeframe` + `aggregate` + `limit` and are cached per pool and range with short TTLs (`apps/api/src/intel.ts`). The UI says "window high/low for this range only", never all-time high.
- **Activity is never presented as a complete history.** Wallet Activity shows three disjoint categories: ASSAY-verified (receipts with `verified=1` and no recorded deviation, and, merchant-side, only for paid requests), CoinGecko-indexed activity, and the provider's own PnL estimate. A signature appears once (ASSAY-verified wins over an indexed swap, which wins over its transfers). ASSAY computes no PnL of its own.
- **Provenance everywhere.** Source, fetch time and provider timestamp accompany each figure; unknown is never rendered as zero or safe. Total portfolio value is a lower bound whenever a holding is unpriced and says so. Devnet balances are never mixed with mainnet intelligence.
- **Off the signing path.** Intelligence endpoints are lazy and not on transaction preparation; a provider outage cannot block or alter a decision. Provider reads are time-bounded (9 s).

## Local-currency checkout (`apps/api/src/fx-core.ts`, `fx.ts`)
- **Fixed-point money.** Fiat is parsed from decimal text (max 2 dp), the rate from decimal text, and the settlement is `ceil(fiat / rate)` to 1 micro-USDC with the rounding stated. No floating point.
- **Server-authoritative amount.** The server derives the USDC settlement from CoinGecko's `usd-coin` price in the chosen currency (1 USDC is not assumed to equal 1 USD). The client echoes the amount the merchant reviewed (`expectUnits`); **any** difference from the server's current figure, however small, returns `RATE_MOVED` (409) and the merchant must review and approve again. This applies to single requests and bill splits. An issued request is never repriced.
- **Locked evidence.** Rate, source, observation time and rounding are stored with each request and shown on the payer's screen and verified receipt. Stale (>5 min) or unavailable rates block creation.
- **Bill splits** reconcile exactly: shares sum to the locked settlement total.

## Seeker identity and `.skr` recipients
- Genesis Token status is read from chain through the official libraries; there is no simulation switch. Physical-device verification is not claimed.
- `.skr` names are resolved server-side, shown as an address before locking, and re-resolved at lock time (`RECIPIENT_CHANGED` if ownership moved).

## Completion semantics and haptics
- "Paid" and the success haptic occur only after chain verification of exact amount, recipient and reference; a returned signature alone is never presented as completion (`apps/mobile/src/assay/haptic.ts`).
- Missing evidence is `unknown`, never safe; policy is enforced server-side.

## Interrupted-submission recovery
- A signed transaction record is written before any submission and is never discarded because a later retry returns an error code. Discarding requires authoritative evidence: the server's 404 `NO_ATTEMPT` for the intent (an attempt row is written before any broadcast). Records already acknowledged as submitted are never dropped by an error code (`apps/mobile/src/assay/inflight.ts`).

## Judge test lab
- A single-phone devnet flow with a throw-away recipient nobody controls, so a reviewer can run request → pay → verified receipt on one device.

## Verified endpoints
`/onchain/networks/solana/tokens/{mint}/info`, `/tokens/{mint}/top_holders`, `/tokens/{mint}/trades`, `/wallets/{address}/trades`, `/wallets/{address}/transfers`, `/pools/{pool}/ohlcv/{day|hour|minute}` returned the documented shapes. The wallet PnL and balances calls keep the `/onchain/wallets/{addr}/pnl|balances?networks=solana` form.

## v0.1.3 notes
- **Cost model:** the reviewed maximum SOL debit = principal + signature fee + priority fee + rent of created accounts + a 100,000-lamport wallet allowance. The same bound drives simulation checks; reconciliation rejects an executed priority fee above reviewed + allowance.
- **Checks:** the decision exposes 16 catalogue checks with pass/fail/unknown/n-a and counts; unknown is never safe.
- **Asset metadata:** one batched CoinGecko call per up to 30 mints, cached in-isolate; clients batch for 40 ms.
- **Watch diagnostics:** `kv_cache cron:last` records the last scheduled run; rules carry last evaluation and error; test push is separate from evaluation.
- **Network isolation:** other-build links are refused client-side; unknown requests are 404 per network.

## v0.1.4 notes
- **Blockhash lifecycle:** visibility wait, identical-byte re-simulation (max 4), `BLOCKHASH_EXPIRED` refresh path, late-signature acceptance only for quote-free messages with a live blockhash.
- **Checks:** pass requires evaluated evidence; pool age is advisory.
- **Cron:** rules on a mint are evaluated together; push is attempted only after alert rows commit.
- **Wallet priority-fee allowance:** 100,000 lamports above the reviewed priority fee, enforced at reconciliation.
