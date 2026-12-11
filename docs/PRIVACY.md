# ASSAY Privacy Policy (draft for owner review)

Effective: on first public release. Controller: the ASSAY publisher (owner to insert legal name and contact before store submission).

**What ASSAY does not do**: hold your keys or funds, sign for you, use advertising IDs, or embed analytics/ad SDKs.

**What the ASSAY server stores** (Cloudflare Worker + D1): your public wallet address; sign-in challenges and session records;
your policy settings; watch rules and alert events; transaction intents, reviewed envelopes, transaction signatures and receipts;
payment requests you create as a merchant; device push token if you enable notifications; short-lived rate-limit counters keyed by IP address.
All of the above is either public on-chain data or data you create inside the app.

**Third parties that receive requests from the ASSAY server**: CoinGecko (market data), Jupiter (quotes, routes, lending instructions),
Helius (Solana RPC), Google Firebase Cloud Messaging (only if you enable push). Your wallet address and the mints you inspect may appear in those requests.
The app itself talks only to the ASSAY server and your wallet.

**Camera**: used only on the Scan screen to read QR codes; images are not stored or uploaded.
**Clipboard**: read only when you tap Paste.
**On-device storage**: session tokens are kept in Android secure storage and removed on sign-out.

**Retention and deletion**: intents/receipts are retained for audit of your own transactions; ask the publisher to delete off-chain records
tied to your address. On-chain data cannot be deleted.

**Not advice**: market data is informational and can be wrong or stale.
