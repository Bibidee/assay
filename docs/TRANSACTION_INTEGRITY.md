# Transaction integrity: wallet-modified messages, verdicts and Earn accounting

## Why this exists
Mobile wallets may legitimately rewrite a message before signing: they add read-only **Lighthouse** assertion instructions (account-state guards) and may tune compute-budget instructions. A byte-for-byte digest check rejects those wallets even though nothing financial changed. Silent acceptance would be worse: a wallet-modified or substituted message could move funds. ASSAY therefore keeps **three separate anchors** per intent and a bounded, explicit rule for what may differ.

| Anchor | Where | Meaning |
|---|---|---|
| Reviewed message digest | `intents.message_digest` | SHA-256 of the exact message the user reviewed (and the envelope binds) |
| Reviewed **core** digest | `intents.core_digest` (migration 0005) | Fee payer + every non-guard, non-compute-budget instruction with fully resolved accounts, roles and data, in order. Immutable |
| Accepted signed digest | `attempts.signed_digest`, `attempts.wallet_modified` | SHA-256 of the message actually accepted for broadcast; reconciled against the executed on-chain message |

`intents.blockhash` and `intents.expectations` (the validation expectations used at review) are stored with them so the same rules are re-applied at submit time.

## Acceptance rule (server, `acceptSigned` -> `matchSigned`)
Exact reviewed bytes: accepted. Otherwise accepted **only if all hold**: core digest identical (nothing financial reordered, added, removed or retargeted); same recent blockhash (a changed lifetime needs renewed review); same fee payer and single signer; every extra instruction is a recognised read-only Lighthouse assertion (discriminators 2-17 with the exact account counts from `lighthouse-sdk` 3.0.0; MemoryWrite/MemoryClose and unknown discriminators refused; data <= 1024 bytes; a guard may not add a signer or make writable an account the reviewed instructions do not already write); guard count <= clamp(distinct accounts touched by the reviewed instructions, 8, 32); compute-budget price/limit within validated caps with a total priority-fee cap (default 2,000,000 lamports) and no duplicates; and the whole message passes the same program/mint/amount validation as the reviewed one. Anything else returns 422 (`MESSAGE_CHANGED`, `BLOCKHASH_CHANGED`, `MESSAGE_REJECTED`, ...) and **nothing is sent**.

Before signing, guards are *not* permitted (`GUARD_NOT_ALLOWED`) - ASSAY only composes what it composes. The mobile client keeps cheap absolute checks (same fee payer, one signer, same blockhash) and leaves instruction-level validation to the server.

## Pre-broadcast and send
A wallet-modified message is **re-simulated byte-for-byte** before broadcast; a failed simulation returns `RESIMULATION_FAILED` and nothing is sent. Send/simulate are retried with the **identical bytes** (max 3, short back-off) only for explicitly transient errors (`BlockhashNotFound`, 429/5xx, timeouts, network reset). A different transaction or blockhash is never substituted without renewed authorization. Recovery of an unknown outcome is chain-derived (signature status, blockhash validity), not time-based.

## Persisted verdict
`tx_receipts.verified` is set **only** by `statusOf` after: executed on-chain message equals the accepted signed digest (or, for a reported signature with no recorded digest, passes `matchSigned` against the review), fee payer is the wallet, payment verification (exact recipient settlement, reference, finality) and movement verification all pass. Confirmation alone never sets it. Finality never regresses (`finalized` is kept). A mismatch records an `exceptions` row, rejects a still-`reported` attempt and is never counted. Receipts only store movements of the owner and the recipient; the public merchant receipt only exposes recipient deltas. Round-up suggestions require `verified = 1` for that wallet. `/v1/activity` lists only verified receipts.

## Jupiter Lend (Earn)
`checkLend` binds, per operation: discriminator (`deposit` f223c68952e1f2b6, `withdraw` b712469c946da122, `redeem` b80c569546c461e1 - the Anchor `global:<name>` hashes, asserted in tests), the exact u64 argument (assets for deposit/withdraw, **shares** for redeem), account count (17 / 18), the owner as the only signer, the owner's own asset/share token accounts in the right roles, the asset mint, the **exact share mint** and the token/ATA/system programs. There are no broad exceptions: a lend instruction without a reviewed spec is refused. Protocol PDAs are not pinned (the program enforces them).

`verifyMovements` for Earn checks the exact asset delta, the exact share-mint movement, that no other mint moved, the SOL debit (<= fee + one token-account rent), an implied exchange-rate band set from the market rate at review (+-2%), and for **full redemption** the exact reviewed share count burned **and zero shares remaining** (from post-token balances). Withdrawals/redemptions stay available when optional market intelligence is unavailable (they are exits, refused only on hard blocks). Deposits still require `eligible` evidence.

After a verified settlement the app refreshes wallet balances, Earn positions and home value now and again at 4/10/20 s (provider indexers lag); wallet value is recomputed from fresh RPC units x the CoinGecko price, never from a stale provider balance row.

## Provenance (TALLY lessons, independently implemented)
The TALLY repository (`Bibidee/tally`, reviewed at `dfc47dfed16e1809efe1f99f0e0a335a5f3f4c2f`) was read **read-only**; it was not modified and none of its source, product experience, planner, auth or web architecture was imported. Lessons used as *requirements*: wallet-injected Lighthouse guards exist and must be tolerated safely; core-vs-full digests; guard-count bound from touched accounts; privilege rule; lend discriminators and full-redemption zero-balance check; rate band; bounded PDA memo. Each was **re-derived and verified independently**: Lighthouse program address, discriminators and account counts from `lighthouse-sdk@3.0.0` (note: `AssertMerkleTreeAccount` takes 3 accounts, where TALLY's table lists 2); Lend layouts from the live Jupiter Lend API (`/lend/v1/earn/*-instructions`, USDC/wSOL/USDT); and a non-broadcast mainnet simulation (`evidence/mainnet/earn-sim.json`). TALLY's mainnet transactions are not ASSAY evidence; ASSAY has executed none.

## What this does not prove
Fork and simulation results are not mainnet confirmations. No physical-wallet (Phantom/Solflare/Seed Vault) signing has been observed by this project, so acceptance of *real* wallet-added guards is validated against synthetic layouts built from the SDK, not captured traffic. Capture one real signed message during device testing (docs/DEVICE_TESTING.md) and add it as a fixture.

## Update 2026-12-12
Reconciliation now requires derived fee bounds (signature + priority fee from the executed message, 1% rounding slack), rejects owner token movements outside the reviewed mints, caps SOL debits, and requires an authoritative verified verdict for Activity, round-ups and summaries. Confirmation, finality and verification remain separate states. Simulation account state is decoded from base64 token layout when an RPC ignores jsonParsed.
