# Operations

## Environments
| Env | Worker | D1 | Network | Flags |
|---|---|---|---|---|
| production | `assay-api` | `assay-prod` 08d19ae5-6469-4e0f-bdef-5932ec35a693 | mainnet | swap/pay/earn/rwa on |
| judge | `assay-api-judge` | `assay-judge` 219bec20-d1a1-4ece-b0a2-4369781c85e9 | devnet | swap/earn/rwa off |
| test | local only | local | private Surfpool fork | test hooks (never deployed) |

## Secrets (Worker secrets, never in Git)
`COINGECKO_API_KEY`, `JUPITER_API_KEY`, `HELIUS_API_KEY`, `SESSION_SIGNING_SECRET` (independent random per env), `FCM_PROJECT_ID` and `FCM_SERVICE_ACCOUNT_JSON` (set on both Workers; service account `assay-fcm-sender@assay-seeker-fcm`, role `firebasecloudmessaging.admin`; rotate the key in Google Cloud IAM and re-run `wrangler secret put`). Migration 0004 adds `push_log` (dedupe), a device token index and `kv_cache` (shared provider-evidence cache, pruned by the cron).
```
cd apps/api
npx wrangler secret put COINGECKO_API_KEY --env production   # repeat per secret and for --env judge
npx wrangler d1 migrations apply assay-prod --remote --env production
npx wrangler deploy --env production
```
Inspect the target database before applying migrations. Only ASSAY's own D1 databases (`assay-prod`, `assay-judge`) may be migrated; never apply migrations to any other database.

## Budget and quotas
CoinGecko: 500 req/min, 500k credits/month; calls are coalesced (30–300 s caches) and recorded per day in `provider_usage` (shown in /v1/health).
D1/Workers free tier: fixed-window rate limits in D1, bounded cron (alerts evaluate a capped rule set), indexed queries. Measure CPU and D1 rows after deploy and record in EVIDENCE.md.
After Analyst access ends (31 Dec) market coverage degrades: optional polling is paused first, and affected decisions become `unknown`, not `eligible`.

## Incident stops
Per-flow flags (`SWAP`, `PAY`, `EARN`, `RWA`) in wrangler vars fail closed. Disable only the unsafe flow; verification and read paths stay up.
Session revocation: `wallet_sessions` rows can be revoked; rotating `SESSION_SIGNING_SECRET` invalidates all sessions.

## Release signing
Separate keystores for production and judge, stored outside the repo. Build with `ASSAY_KEYSTORE`, `ASSAY_STORE_PASSWORD`, `ASSAY_KEY_ALIAS` set only in the signing job.
Back up keystores offline; loss means the dApp Store identity cannot ship updates.

## Judging-period operation
- Public website and legal pages are served by the Workers (`/`, `/privacy`, `/terms`, `/support`), so they stay up with the API; no separate hosting or paid service.
- Deployed versions at final release: production `b24c4426-03eb-4516-9ef9-b08f538ed149`, judge `bdfdbfc0-da6b-434b-855e-7a712e43dbdb` (v0.1.6 API plus public pages; no schema change, migrations 0001-0008 applied).
- Check: `curl https://assay-api.assay-seeker.workers.dev/v1/health` and the judge equivalent. Cron: production `*/10`, judge `*/15`.
- CoinGecko Analyst access is promotional and ends 31 Dec 2026. Graceful degradation after that: failed/unauthorised provider calls return retryable/unavailable, missing evidence is `unknown` (never safe), decisions become unknown/blocked with reasons, metadata falls back to initials, cached values expire by TTL rather than being shown as fresh. The owner can supply a replacement key with `wrangler secret put COINGECKO_API_KEY`.
- Free-tier limit note: measured p99 CPU on discover exceeds the free 10 ms Worker limit (evidence/perf/v0.1.6-cpu.md); requests exceeding it may fail under load, which the app treats as a retryable error.
