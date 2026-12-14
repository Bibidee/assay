# ASSAY Privacy Policy

Effective: 14 December 2026. Controller: the ASSAY publisher, GitHub account Bibidee. Contact and requests: open an issue at https://github.com/Bibidee/assay/issues (do not post secrets; wallet addresses are public data).

**What ASSAY does not do**: hold your keys or funds, sign for you, use advertising IDs, or embed analytics/ad SDKs.

**What the ASSAY server stores** (Cloudflare Worker + D1): your public wallet address; sign-in challenges and session records;
your policy settings; watch rules and alert events; transaction intents, reviewed envelopes, transaction signatures and receipts;
payment requests you create as a merchant; device push token if you enable notifications; short-lived rate-limit counters keyed by IP address.
All of the above is either public on-chain data or data you create inside the app.

**Third parties that receive requests from the ASSAY server**: CoinGecko (market data), Jupiter (quotes, routes, lending instructions),
Helius (Solana RPC), Google Firebase Cloud Messaging (only if you enable push). The backend runs on Cloudflare Workers and D1 (Cloudflare processes requests and stores the records listed above). Your wallet address and the mints you inspect may appear in those requests.
The app itself talks only to the ASSAY server and your wallet.

**Camera**: used only on the Scan screen to read QR codes; images are not stored or uploaded.
**Clipboard**: read only when you tap Paste.
**On-device storage**: session tokens are kept in Android secure storage and removed on sign-out.

**Retention and deletion**: intents/receipts are retained for audit of your own transactions; open a GitHub issue asking the publisher to delete off-chain records
tied to your address (identify the address; the publisher may ask you to prove control of it with a wallet signature). On-chain data cannot be deleted.

**Not advice**: market data is informational and can be wrong or stale.
