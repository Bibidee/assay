# Security model

**Custody**: none. The Worker holds no signing key; every transaction is signed by the user's wallet. No unlimited delegation or token approval is ever composed.

**Message integrity**: the Worker composes its own v0 message, decodes it, validates every instruction against an allowlist (programs, mints, expected settlement, SOL ceiling, compute-price cap), simulates the exact bytes and binds the SHA-256 digest into the envelope. On submit the signed message is re-hashed: exact reviewed bytes pass; a wallet-modified message passes only if its immutable financial core, blockhash and fee payer are unchanged and every addition is a bounded read-only Lighthouse assertion, then it is re-simulated byte-for-byte before broadcast (see `docs/TRANSACTION_INTEGRITY.md`). Anything else stops the send before broadcast.

**Duplicate execution**: `attempts` has a partial unique index (`migrations/0002`): at most one live attempt per intent regardless of revision. A new prepare supersedes older revisions (they are no longer signable). If an attempt's outcome is unknown, re-prepare is refused until the signature is absent from chain **and** the blockhash has expired. Earn additionally refuses a second live Earn attempt per wallet within 2 minutes. Retries of the same signed bytes are idempotent.

**Decision rules**: hard rules (`kind: hard`) block or yield `unknown`. Soft rules warn and need explicit acknowledgement. `unknown` evidence and block-mode premium limits cannot be acknowledged away. Earn deposits require `eligible`.

**Re-approval**: prepare re-evaluates with fresh evidence and quote. If status, risk reasons, quote bounds (>0.5%) or premium (>25 bps) changed from what the user reviewed, the server returns `REVIEW_CHANGED` with the refreshed terms and does not prepare; the app shows them and requires renewed approval.

**Payment verification**: exact recipient delta in the settlement mint (SOL via lamport delta through the same verifier), unique reference present, finality threshold met, block time not after request expiry. Anything else is recorded as an exception, never "paid". Receipts link to an explorer only for mainnet/devnet; forks have none.

**Reconciliation**: status endpoints read chain data and persist an authoritative verdict (`tx_receipts.verified`, distinct from confirmation; finality never regresses; deviations become `exceptions`). Earn is verified by exact asset/share movements, share-mint identity, rate band and (for full redemption) zero remaining shares. A confirmed transaction with a deviation returns `verified: false` and the app shows "Confirmed, NOT verified". Round-ups and the activity list use verified receipts only.

**Backend surface**: Ed25519 single-use sign-in challenges, HMAC sessions with D1 revocation, per-user and per-IP rate limits, allowlisted RPC methods only, no raw RPC or arbitrary-upstream proxy, provider keys only as Worker secrets.

**Amounts**: BigInt/fixed-point end to end (shared engine on server and device). The mobile app has no floating-point money conversions (`assay/amount.ts`).

**Secrets**: never in Git, APKs, logs or evidence; `scripts/secret-scan.mjs` runs in CI and over unpacked APKs before release. Release keystores are outside the repository; CI has no signing material.

## Durable guards (2026-12-12)
- Earn: one unresolved attempt per wallet+network, enforced by a unique index (`attempts`, migration 0006). Time never releases it; only chain evidence (failed status, confirmed/finalized result, or block height beyond the persisted blockhash lifetime) does. Confirmed-but-mismatched attempts are never retryable.
- Merchant requests are rechecked atomically at submit (recipient, network, asset, amount, reference, expiry, status). Extra verified payments are recorded as `DUPLICATE_PAYMENT` exceptions; externally settled payments are preserved.
- Simulations assert exact recipient settlement, min output, max input, share movements, fees, rent and protected pre-existing balances; missing evidence fails closed. Wallet-modified bytes get the same assertions before broadcast.
- Public receipts come from a filtered `public_receipts` projection (recipient settlement only; no payer data).
- Mobile: a recovery record bound to wallet, network, intent and revision is saved before any network call and cleared only on a terminal verified/failed result.
