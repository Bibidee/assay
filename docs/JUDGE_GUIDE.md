# Judge guide (devnet APK, no real money)

Package `app.assay.seeker.judge`, backend `https://assay-api-judge.assay-seeker.workers.dev` (devnet).

Flow: install > Connect wallet (MWA) > inspect a token (genuine CoinGecko on-chain data; evidence for each dimension, with and without CoinGecko) > read the decision > create or open a SOL payment request > review "What your wallet will sign" > authorize > the receipt turns **Verified on chain** only after ASSAY re-reads the transaction from devnet RPC.

Funding: set the wallet to devnet and use the official Solana devnet faucet. **Not verified from this build environment** (the host is blocked here); the owner should confirm the current URL (faucet.solana.com) and its limits before sharing. No USDC is needed: devnet requests are in SOL.

Not available on devnet (flag-disabled, shown as "Not on this build"): Jupiter protected swaps, Jupiter Lend (Earn) and RWA, because those protocols are mainnet-only. Their behaviour is shown only by recorded fork/non-broadcast evidence in `evidence/` (fork runs are labelled as forks and have no explorer links; they are never public settlements). The production APK keeps the mainnet capabilities.


## One-phone checkout test (v0.1.6)
1. Connect your wallet (devnet) on Home. 2. Home → Merchant → scroll to **Judge test lab** (orange, "DEVNET · TEST FUNDS") → *Create a devnet test request*. 3. *Open it as the payer*: the review screen shows the evidence and the exact amount; approve in your wallet (needs ~0.011 devnet SOL). 4. The request flips to verified only after ASSAY checks the chain. The recipient is a throw-away address that nobody controls; the test SOL is not recoverable and has no monetary value.
Fiat preview: choose NGN/USD/EUR/GBP/KES in the merchant form to see the real CoinGecko rate and the settlement amount. In this build the settlement asset is **test SOL** (mapping: 1 USDC-equivalent = 0.001 test SOL) and is clearly labelled.
