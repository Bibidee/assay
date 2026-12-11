# Provenance and pinned toolchain

## Scaffold
The track asks for `npx solana-mobile@latest create`. In this build environment the CLI could not run: it downloads a
template tarball from `api.github.com`, which the sandbox network policy denied (HTTP 403). The same template source was
therefore cloned (read access) from `solana-mobile/templates` and `templates/mobile/expo-kit-wallet` was copied to `apps/mobile`.

- Template repo: https://github.com/solana-mobile/templates
- Commit: `44efac78c3391a896c84e4521917995bc7f057cf`
- Local edits: `app.config.js` replaces `app.json` (production/judge identities); template screens, cluster/tools/settings
  features removed and replaced by ASSAY screens; added expo-camera, expo-secure-store, expo-clipboard, qrcode-generator;
  Metro resolver for the shared decision package.

## Toolchain
Node 22.23.5 · Expo ~58.0.20 · React Native 0.88.0 · Solana Kit ^8.5 · JDK 17 (required by the RN Gradle plugin; JDK 21 fails) ·
Android SDK platforms 35/36/37, build-tools 35/36, NDK 27.1.12297006 · Surfpool 1.10.0 · Wrangler as pinned in apps/api.
Lockfiles are committed.

## Reference review of TALLY (read-only)
`Bibidee/tally` at `dfc47dfed16e1809efe1f99f0e0a335a5f3f4c2f` was reviewed read-only for transaction-lifecycle lessons (wallet-injected Lighthouse guards, core-vs-full digests, Lend share accounting, bounded PDA cache). TALLY was not modified; no source was copied. Behaviour was re-derived from `lighthouse-sdk@3.0.0` and the live Jupiter Lend API. Details: `docs/TRANSACTION_INTEGRITY.md`.
