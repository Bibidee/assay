# Solana dApp Store preparation

Status: **not submitted, not approved.** Nothing here claims publication.

## Ready
- v0.1.2 draft assets in `store/`: `listing.md` (descriptions), `assets/icon-512.png`, `assets/banner-1200x600.png` (generated from the app icon; the owner may replace), `config.template.yaml` (identity fields are placeholders; layout unverified because the official docs host is blocked here). No screenshots: genuine device captures are an owner action.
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

## Verification status (2026-12-12)
The official docs host (docs.solanamobile.com) is not reachable from the build environment, so **current requirements, CLI version and asset sizes were NOT re-verified**; the sizes above come from earlier knowledge and must be checked against the official docs before submission (`@solana-mobile/dapp-store-cli`, `validate`).

## Third-party publisher implications
If anyone other than the owner publishes ASSAY: the publisher wallet controls the listing and release NFTs, so it controls updates; the APK must be signed by the app signing key and updates must carry the same certificate. Never hand over `release.keystore`, its passwords or publisher credentials; give a publisher only the signed APK and metadata. Prefer publishing from the owner's own wallet.

## Publisher-controlled actions remaining
Publisher wallet and funding, publisher account, real device screenshots, hosted privacy/terms URLs, support contact, `config.yaml` with owner identity, `validate`, `create release`, `submit`.
