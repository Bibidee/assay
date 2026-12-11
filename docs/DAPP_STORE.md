# Solana dApp Store preparation

Status: **not submitted, not approved.** Nothing here claims publication.

## Ready
- Signed production APK pipeline (`apps/mobile/plugins/withReleaseSigning.js`, keystore outside Git), package `app.assay.seeker`.
- Privacy policy (docs/PRIVACY.md) and terms (docs/TERMS.md): drafts needing owner legal name/contact; must be hosted at public URLs.
- No custom on-chain program; no custody; no analytics SDK.

## Owner actions required (cannot be done by the builder)
1. Publisher identity: a Solana wallet to be the publisher/authority (owner's own, signs the publisher, app and release NFT mints).
2. Funding: dApp Store mints and storage cost small amounts of SOL (and Arweave/storage credits) from the owner's wallet. No spend was made.
3. Publisher portal account/KYC-style verification if the portal requires it.
4. Listing assets: 512×512 icon, 1200×600 banner, ≥4 genuine screenshots from an installed build (not yet captured: no device here), short/long description.
5. Hosted privacy policy and ToS URLs (the GitHub-rendered pages of `docs/PRIVACY.md` / `docs/TERMS.md` on the public repository work without owning a domain; a registered domain is optional and would also give wallets a verifiable app identity), support email, license URL (MIT, in repo).
6. Final release APK built against the production Worker URL and signed with the release keystore; record its SHA-256.

## Config to add once identity exists
`config.yaml` for `@solana-mobile/dapp-store-cli` with publisher, app (android_package `app.assay.seeker`) and release blocks; `dapp-store validate` then `create release` then `submit` only after the owner authorizes.
