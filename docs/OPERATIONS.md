# Operations

## Environments
| Env | Worker | D1 | Network | Flags |
|---|---|---|---|---|
| production | `assay-api` | `assay-prod` cc18fed8-6066-4115-9005-d2d749333d18 | mainnet | swap/pay/earn/rwa on |
| judge | `assay-api-judge` | `assay-judge` ac598a24-f6e4-459a-81db-8fe9a17bad1a | devnet | swap/earn/rwa off |
| test | local only | local | private Surfpool fork | test hooks (never deployed) |

## Secrets (Worker secrets, never in Git)
`COINGECKO_API_KEY`, `JUPITER_API_KEY`, `HELIUS_API_KEY`, `SESSION_SIGNING_SECRET` (independent random per env), optional FCM credentials.
```
cd apps/api
npx wrangler secret put COINGECKO_API_KEY --env production   # repeat per secret and for --env judge
npx wrangler d1 migrations apply assay-prod --remote --env production
npx wrangler deploy --env production
```
Inspect the target database before applying migrations. The existing `tally` D1 database must never be touched.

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
