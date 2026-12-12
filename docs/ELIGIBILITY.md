# Eligibility and provider terms

- **Repository**: independent (`Bibidee/assay`); separate package IDs (`app.assay.seeker`, `app.assay.seeker.judge`), Worker, D1 databases and signing keys.
- **TALLY**: not modified. TALLY was read (read-only) for transaction-lifecycle lessons only; no TALLY source, product experience, planner, auth or web architecture was copied or imported (see PROVENANCE.md and TRANSACTION_INTEGRITY.md). Its D1 database was left untouched.
- **API keys**: the CoinGecko, Jupiter and Helius keys were supplied by the owner for this project and are stored only as Worker secrets / gitignored local files. The owner has confirmed that TALLY and ASSAY may share the same CoinGecko Analyst key. ASSAY keeps independent infrastructure, usage accounting, rate limiting and caching, and no second promotional key is requested.
- **CoinGecko plan**: key reports plan "Other", 500 requests/min, 500,000 monthly credits. Analyst access is promotional and ends 31 December; coverage degrades after that (see OPERATIONS.md).
- **Regional access**: no VPN or region spoofing was used or is supported.
- **Submission window**: target 14 Dec, buffer 15 Dec; verify the listing for the exact cutoff.

## Official listing review (2026-12-12)
The listing at https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data/ could **not** be retrieved: `superteam.fun` does not resolve from the build environment (DNS failure; host not on the network allowlist). Its deadline, deliverables, judging criteria and rules are therefore **unverified by the builder**. The owner must read the listing and confirm: exact deadline, required deliverables (repository, APK, demo, screenshots), template/CoinGecko/Solana Mobile requirements and dApp Store requirements. README and store assets were prepared against the brief's description of those requirements only.
