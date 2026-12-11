-- One row per (network, token); one delivery record per (alert, device) so a duplicate cron/retry can never notify twice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_device_token ON devices(network, fcm_token);
CREATE TABLE IF NOT EXISTS push_log (alert_id TEXT NOT NULL, device_id TEXT NOT NULL, status TEXT NOT NULL, detail TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (alert_id, device_id));
