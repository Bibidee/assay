# Judge guide (devnet APK, no real money)

Package `app.assay.seeker.judge`, backend `https://assay-api-judge.assay-seeker.workers.dev` (devnet).

Flow: install > Connect wallet (MWA) > inspect a token (genuine CoinGecko on-chain data; evidence for each dimension, with and without CoinGecko) > read the decision > create or open a SOL payment request > review "What your wallet will sign" > authorize > the receipt turns **Verified on chain** only after ASSAY re-reads the transaction from devnet RPC.

Funding: set the wallet to devnet and use the official Solana devnet faucet. **Not verified from this build environment** (the host is blocked here); the owner should confirm the current URL (faucet.solana.com) and its limits before sharing. No USDC is needed: devnet requests are in SOL.

Not available on devnet (flag-disabled, shown as "Not on this build"): Jupiter protected swaps, Jupiter Lend (Earn) and RWA, because those protocols are mainnet-only. Their behaviour is shown only by recorded fork/non-broadcast evidence in `evidence/` (fork runs are labelled as forks and have no explorer links; they are never public settlements). The production APK keeps the mainnet capabilities.
