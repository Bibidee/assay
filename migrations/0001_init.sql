-- ASSAY D1 schema v1. All base units are decimal strings. Times are epoch ms (UTC). Network column separates mainnet/devnet/fork namespaces.
CREATE TABLE users (address TEXT NOT NULL, network TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (address, network));
CREATE TABLE auth_nonces (nonce TEXT PRIMARY KEY, address TEXT NOT NULL, network TEXT NOT NULL, message TEXT NOT NULL, expires_at INTEGER NOT NULL, consumed INTEGER NOT NULL DEFAULT 0);
CREATE INDEX idx_nonce_exp ON auth_nonces(expires_at);
CREATE TABLE wallet_sessions (id TEXT PRIMARY KEY, address TEXT NOT NULL, network TEXT NOT NULL, refresh_hash TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE INDEX idx_sess_addr ON wallet_sessions(address, network);
CREATE TABLE devices (id TEXT PRIMARY KEY, address TEXT NOT NULL, network TEXT NOT NULL, fcm_token TEXT NOT NULL, consent INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE INDEX idx_dev_addr ON devices(address, network);

CREATE TABLE market_observations (id INTEGER PRIMARY KEY AUTOINCREMENT, network TEXT NOT NULL, kind TEXT NOT NULL, mint TEXT NOT NULL, digest TEXT NOT NULL, payload TEXT NOT NULL, source TEXT NOT NULL, fetched_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX idx_obs_mint ON market_observations(mint, kind, fetched_at);
CREATE INDEX idx_obs_exp ON market_observations(expires_at);
CREATE TABLE inspections (id TEXT PRIMARY KEY, network TEXT NOT NULL, mint TEXT NOT NULL, status TEXT NOT NULL, decision TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX idx_insp_mint ON inspections(mint, created_at);

CREATE TABLE policies (address TEXT NOT NULL, network TEXT NOT NULL, version INTEGER NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (address, network, version));
CREATE TABLE watch_rules (id TEXT PRIMARY KEY, address TEXT NOT NULL, network TEXT NOT NULL, mint TEXT NOT NULL, metric TEXT NOT NULL, direction TEXT NOT NULL, threshold TEXT NOT NULL, cooldown_ms INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, armed INTEGER NOT NULL DEFAULT 1, last_value TEXT, last_fired_at INTEGER, next_due_at INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, UNIQUE (address, network, mint, metric, direction, threshold));
CREATE INDEX idx_watch_due ON watch_rules(enabled, next_due_at);
CREATE TABLE alert_events (id TEXT PRIMARY KEY, rule_id TEXT NOT NULL, address TEXT NOT NULL, network TEXT NOT NULL, mint TEXT NOT NULL, value TEXT NOT NULL, prev_value TEXT NOT NULL, observed_at INTEGER NOT NULL, delivery TEXT NOT NULL DEFAULT 'inbox', read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX idx_alert_addr ON alert_events(address, network, observed_at);

CREATE TABLE intents (id TEXT NOT NULL, revision INTEGER NOT NULL, network TEXT NOT NULL, address TEXT NOT NULL, operation TEXT NOT NULL, body TEXT NOT NULL, envelope TEXT NOT NULL, envelope_digest TEXT NOT NULL, message_digest TEXT, expires_at INTEGER, phase TEXT NOT NULL, idempotency_key TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (id, revision));
CREATE UNIQUE INDEX idx_intent_idem ON intents(address, network, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE TABLE attempts (id TEXT PRIMARY KEY, intent_id TEXT NOT NULL, revision INTEGER NOT NULL, network TEXT NOT NULL, signature TEXT, state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (intent_id, revision));
CREATE UNIQUE INDEX idx_attempt_sig ON attempts(network, signature) WHERE signature IS NOT NULL;

CREATE TABLE payment_requests (id TEXT PRIMARY KEY, public_id TEXT NOT NULL UNIQUE, network TEXT NOT NULL, merchant TEXT NOT NULL, recipient TEXT NOT NULL, mint TEXT NOT NULL, decimals INTEGER NOT NULL, units TEXT NOT NULL, reference TEXT NOT NULL, ref_currency TEXT, ref_amount TEXT, purpose TEXT, status TEXT NOT NULL, finality TEXT NOT NULL DEFAULT 'confirmed', locked_policy TEXT, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, paid_signature TEXT, UNIQUE (network, reference));
CREATE INDEX idx_req_merchant ON payment_requests(merchant, network, created_at);
CREATE TABLE group_members (group_id TEXT NOT NULL, member TEXT NOT NULL, label TEXT, PRIMARY KEY (group_id, member));
CREATE TABLE groups (id TEXT PRIMARY KEY, network TEXT NOT NULL, owner TEXT NOT NULL, title TEXT NOT NULL, mint TEXT NOT NULL, total_units TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE group_shares (id TEXT PRIMARY KEY, group_id TEXT NOT NULL, member TEXT NOT NULL, units TEXT NOT NULL, request_id TEXT, status TEXT NOT NULL DEFAULT 'open', version INTEGER NOT NULL DEFAULT 1);
CREATE INDEX idx_share_group ON group_shares(group_id);

CREATE TABLE tx_receipts (id TEXT PRIMARY KEY, network TEXT NOT NULL, signature TEXT NOT NULL, slot INTEGER, finality TEXT NOT NULL, fee_lamports TEXT, deltas TEXT NOT NULL, intent_id TEXT, request_id TEXT, public INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, UNIQUE (network, signature));
CREATE TABLE exceptions (id INTEGER PRIMARY KEY AUTOINCREMENT, network TEXT NOT NULL, request_id TEXT, signature TEXT, reason TEXT NOT NULL, detail TEXT, created_at INTEGER NOT NULL);
CREATE TABLE roundup_events (source_key TEXT PRIMARY KEY, address TEXT NOT NULL, network TEXT NOT NULL, suggestion_units TEXT NOT NULL, batch_id TEXT, created_at INTEGER NOT NULL);
CREATE TABLE savings_batches (id TEXT PRIMARY KEY, address TEXT NOT NULL, network TEXT NOT NULL, total_units TEXT NOT NULL, signature TEXT, state TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE audit_events (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, detail TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE provider_usage (day TEXT NOT NULL, provider TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, provider));
CREATE TABLE rate_limits (k TEXT PRIMARY KEY, window_start INTEGER NOT NULL, n INTEGER NOT NULL);
