-- A payment reference (merchant request) can have at most one live attempt across ALL intents.
ALTER TABLE attempts ADD COLUMN reference TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS one_live_reference ON attempts(network, reference) WHERE reference IS NOT NULL AND state IN ('submitting','submitted','reported','unknown','processed','confirmed','finalized');
