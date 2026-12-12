-- Durable, atomic execution protection and a filtered public receipt projection.
-- attempts.address / scope: wallet-scoped reservation (scope='earn' => at most ONE unresolved Earn attempt per wallet and network, enforced by the DB at insert).
-- attempts.last_valid_block_height: the persisted blockhash lifetime used to prove an unlanded attempt is dead (never a fixed time window).
-- attempts.verdict: 'verified' | 'mismatch' set from chain evidence; a mismatch is never safely retryable.
ALTER TABLE attempts ADD COLUMN address TEXT;
ALTER TABLE attempts ADD COLUMN scope TEXT;
ALTER TABLE attempts ADD COLUMN last_valid_block_height INTEGER;
ALTER TABLE attempts ADD COLUMN verdict TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS one_unresolved_earn ON attempts(network, address) WHERE scope='earn' AND state IN ('submitting','submitted','reported','unknown','processed');

-- Public merchant receipts: only intended settlement data (recipient deltas), written solely from merchant reconciliation.
CREATE TABLE IF NOT EXISTS public_receipts (
  id TEXT PRIMARY KEY, network TEXT NOT NULL, signature TEXT NOT NULL, request_id TEXT NOT NULL,
  slot INTEGER, finality TEXT NOT NULL, settlement TEXT NOT NULL, created_at INTEGER NOT NULL,
  UNIQUE (network, signature)
);
