# Solana dApp Store preparation (v0.1.6, production APK)

Status (2026-12-14): **prepared; not submitted; not approved.** Nothing here claims publication or approval.

## What is ready
| Item | Where / value |
|---|---|
| APK | production `assay-0.1.6.apk`, package `app.assay.seeker`, versionCode 7, SHA-256 `dfa9c8695c244c55f73f8ea82f7a5348f6d27600707de0614534972d7c51f995`, cert SHA-256 `577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300` |
| Listing text | `store/listing.md`, field sheet `store/PORTAL_FIELDS.md` |
| Icon 512×512, banner 1200×600 | `store/assets/` (dimensions verified) |
| Website | https://assay-api.assay-seeker.workers.dev/ (served by the production Worker; no scripts, cookies or third-party requests) |
| Privacy / Terms / Support | `/privacy`, `/terms`, `/support` on the site (sources: `docs/PRIVACY.md`, `docs/TERMS.md`); contact is GitHub Issues, no email |
| License | MIT (repo) |
| Signing | existing release key, unchanged; encrypted backup exists (docs/KEYSTORE_BACKUP.md) |
| No custom on-chain program, no custody, no analytics SDK | |

## Current publishing flow (verified from `@solana-mobile/dapp-store-cli` v1.0.1)
The CLI is portal-backed: the app listing, metadata and screenshots are created in the Solana Mobile publisher portal; the CLI publishes versions:
```
export DAPP_STORE_API_KEY=...        # created in the portal by the owner
dapp-store --apk-url https://github.com/Bibidee/assay/releases/download/v0.1.6/assay-0.1.6.apk \
  --whats-new "<text from store/PORTAL_FIELDS.md>" --keypair <owner publisher keypair>   # `resume --release-id` to continue
```
Limits of this verification: the portal (`publish.solanamobile.com`) and docs host are not reachable from the build sandbox, so portal field names, screenshot counts/sizes and fees were **not** verified against the live portal. Re-check them in the portal before submitting.

## Owner-only steps (unavoidable)
1. Publish GitHub Release `v0.1.6` (the APK URL above must resolve first).
2. Create the publisher portal account and complete any publisher verification it requires.
3. Create the portal API key; supply the publisher wallet keypair/approval (wallet approval of the publisher/app/release mints).
4. Pay any network/storage fees from the owner's wallet (none have been spent; none authorised).
5. Capture ≥4 genuine screenshots on the installed production build (list in `store/PORTAL_FIELDS.md`). Fixture renders in `evidence/ui-preview/` are NOT device screenshots and must not be uploaded as such.
6. Enter listing fields, submit, and wait for review. Approval is Solana Mobile's decision and is **not claimed**.

## Third-party publisher implications
The publisher wallet controls listing and release NFTs and therefore updates; updates must carry the same signing certificate. Never hand over keystores, passwords or publisher credentials; prefer publishing from the owner's own wallet.
