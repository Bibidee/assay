-- v0.1.3: watch rule evaluation diagnostics (when it was last evaluated, and why it could not be).
ALTER TABLE watch_rules ADD COLUMN last_evaluated_at INTEGER;
ALTER TABLE watch_rules ADD COLUMN last_error TEXT;
