-- Digest lineage: reviewed message digest (existing intents.message_digest), immutable reviewed financial core digest, final signed digest.
ALTER TABLE intents ADD COLUMN core_digest TEXT;
ALTER TABLE intents ADD COLUMN blockhash TEXT;
ALTER TABLE intents ADD COLUMN expectations TEXT; -- JSON of the validation expectations used at review (re-applied to wallet-modified messages)
ALTER TABLE attempts ADD COLUMN signed_digest TEXT;
ALTER TABLE attempts ADD COLUMN wallet_modified INTEGER NOT NULL DEFAULT 0;
-- Persisted authoritative financial verdict, distinct from chain confirmation. Confirmation alone never sets verified=1.
ALTER TABLE tx_receipts ADD COLUMN address TEXT;
ALTER TABLE tx_receipts ADD COLUMN operation TEXT;
ALTER TABLE tx_receipts ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tx_receipts ADD COLUMN deviation TEXT;
ALTER TABLE tx_receipts ADD COLUMN block_time INTEGER;
ALTER TABLE tx_receipts ADD COLUMN movements TEXT;
ALTER TABLE tx_receipts ADD COLUMN signed_digest TEXT;
CREATE INDEX idx_receipts_activity ON tx_receipts(network, address, verified, block_time);
