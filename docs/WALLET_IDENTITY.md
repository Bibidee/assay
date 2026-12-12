# Wallet identity (Mobile Wallet Adapter) and Digital Asset Links

**Defect found on a Tecno Spark 10C + Phantom:** Phantom showed "This app's identity could not be verified". Cause in source: `providers.tsx` declared `https://github.com/Bibidee/assay` (not ASSAY-controlled, no association file) while the sign-in challenge declared `assay.app` (not owned).

**Fix (0.1.1):**
- MWA identity `uri` is now the build's own ASSAY-controlled HTTPS origin (the Cloudflare Worker: `https://assay-api.assay-seeker.workers.dev` for production, `https://assay-api-judge.assay-seeker.workers.dev` for judge), `icon: icon.png` served from the same origin.
- Each Worker serves `/.well-known/assetlinks.json` (content-type `application/json`) with `delegate_permission/common.handle_all_urls` for `app.assay.seeker` and `app.assay.seeker.judge`, using the public release-signing certificate SHA-256 fingerprints (identical to `evidence/release/apk-verification.md`).
- The sign-in challenge `Domain:` is now the Worker host that issued it.

**Verified (public HTTP, 2026-12-12):** both Workers return the JSON above and the icon (128x128 PNG). Code: `apps/api/src/identity.ts`, test `apps/api/test/identity.test.ts` (fingerprints equal the signing certificates).

**NOT verified:** that Phantom now accepts the identity and drops the red warning. Phantom decides this itself (it may cache, may require the identity origin to be a registered domain, or apply its own allow-list). This must be re-tested on the physical device; if the warning persists, copy the exact wording and the Phantom version. The warning is never suppressed or bypassed by ASSAY.

## v0.1.2: combined authorize + sign-in
Where the installed Mobile Wallet Adapter SDK (and the wallet) supports Sign-In-With-Solana, ASSAY authorizes and authenticates in **one** wallet interaction:
1. `POST /v1/auth/siws-challenge` returns a SIWS payload (domain = the ASSAY Worker host, statement, URI, version 1, chain id `mainnet`/`devnet`, a random server nonce, issued-at and a 5-minute expiry). The nonce is stored server-side and not bound to an address yet.
2. The app passes the payload to the wallet's `signIn`. The wallet shows domain and statement, authorizes and signs once.
3. `POST /v1/auth/siws-verify` checks the Ed25519 signature over the exact signed bytes, re-parses the message strictly and requires every field to equal what the server issued (domain, address, statement, URI, version, chain id, nonce, issued-at, expiration), and consumes the nonce **atomically once** (replay returns `NONCE_REUSED`).
4. Wallets without combined sign-in (or that reject the payload for a non-user reason) fall back to the v0.1.1 flow: connect, then a separate signed challenge. A user decline is never retried as a second prompt.

Address-bound legacy nonces cannot be used through SIWS and vice versa (tested). Recoverable states shown to the user: cancelled, incompatible wallet, network mismatch, disconnected, expired session. Phantom's own identity warnings are never suppressed; v0.1.1's Digital Asset Links remain published on both Workers (verified live after the v0.1.2 deploy: `app.assay.seeker` and `app.assay.seeker.judge` with certificate fingerprints matching the signed APKs). Whether Phantom's warning disappears for the ASSAY origin is **not verified** (needs a physical-device retest).
