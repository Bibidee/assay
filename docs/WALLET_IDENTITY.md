# Wallet identity (Mobile Wallet Adapter) and Digital Asset Links

**Defect found on a Tecno Spark 10C + Phantom:** Phantom showed "This app's identity could not be verified". Cause in source: `providers.tsx` declared `https://github.com/Bibidee/assay` (not ASSAY-controlled, no association file) while the sign-in challenge declared `assay.app` (not owned).

**Fix (0.1.1):**
- MWA identity `uri` is now the build's own ASSAY-controlled HTTPS origin (the Cloudflare Worker: `https://assay-api.assay-seeker.workers.dev` for production, `https://assay-api-judge.assay-seeker.workers.dev` for judge), `icon: icon.png` served from the same origin.
- Each Worker serves `/.well-known/assetlinks.json` (content-type `application/json`) with `delegate_permission/common.handle_all_urls` for `app.assay.seeker` and `app.assay.seeker.judge`, using the public release-signing certificate SHA-256 fingerprints (identical to `evidence/release/apk-verification.md`).
- The sign-in challenge `Domain:` is now the Worker host that issued it.

**Verified (public HTTP, 2026-12-12):** both Workers return the JSON above and the icon (128x128 PNG). Code: `apps/api/src/identity.ts`, test `apps/api/test/identity.test.ts` (fingerprints equal the signing certificates).

**NOT verified:** that Phantom now accepts the identity and drops the red warning. Phantom decides this itself (it may cache, may require the identity origin to be a registered domain, or apply its own allow-list). This must be re-tested on the physical device; if the warning persists, copy the exact wording and the Phantom version. The warning is never suppressed or bypassed by ASSAY.
