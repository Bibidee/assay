-- One live financial attempt per intent, regardless of revision.
-- A new revision (re-prepare) must never create a second concurrent execution of the same intent.
-- 'failed' and 'expired' attempts are terminal and allow a fresh attempt.
CREATE UNIQUE INDEX IF NOT EXISTS one_live_attempt ON attempts(intent_id) WHERE state IN ('submitting','submitted','reported','unknown','processed','confirmed','finalized');
