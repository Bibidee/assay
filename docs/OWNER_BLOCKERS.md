# Owner-controlled blockers (v0.1.3, updated 2026-12-13)
Everything below needs your identity, hardware, money or decision. Development is frozen at v0.1.3 pending physical-device acceptance.

| # | Blocker | Why it needs you | Exact steps |
|---|---|---|---|
| 1 | **Download and verify the APKs** | Session files only reach you through the chat | Take `assay-0.1.3.apk` (production, mainnet), `assay-judge-0.1.3.apk` (judge, devnet) and `SHA256SUMS`; check with `sha256sum -c SHA256SUMS`. Expected hashes and signing-certificate fingerprints are in `evidence/release/apk-verification.md`. |
| 2 | **GitHub Release v0.1.3** | Release creation is not permitted for the automation session | GitHub > Bibidee/assay > Releases > Draft new release > tag `v0.1.3` on `main` > attach both APKs + `SHA256SUMS` > paste `release/v0.1.3/RELEASE_BODY.md` > publish. |
| 3 | **Signing-key backup** | Keys live only in the build container's `/root/.assay-secrets/` (ephemeral) | Store the encrypted keystore archive delivered with the release in two offline places, keep its passphrase separately, and verify the certificate SHA-256 against `evidence/release/apk-verification.md` (`docs/KEYSTORE_BACKUP.md`). Also keep `/root/.assay-secrets/firebase/` if you want to rebuild push. Losing the production key means no future updates of the same app. |
| 4 | **Physical-device acceptance** | No physical device here; the emulator acceptance was partial | Run `docs/DEVICE_TESTING.md` section A on any Android phone with an MWA wallet (judge APK, devnet) and section B on a Seeker. Record results in `evidence/device/`. Unverified until then: MWA connect/sign/reject/recovery, combined sign-in, camera QR, `.skr` resolution on device, local-currency checkout screens, push delivery, NFC, widget, share target, TalkBack, Phantom warning behaviour. |
| 5 | **Firebase hygiene** | Your Google account owns the Firebase project | Console > Project settings: confirm Spark plan, no billing account linked, Analytics off. Google Cloud > Credentials: restrict the Android API key to packages `app.assay.seeker` and `app.assay.seeker.judge`. Revoke the CLI login when finished. |
| 6 | **CoinGecko** | Your account | Analyst access is promotional and ends 31 December; coverage degrades afterwards (`docs/OPERATIONS.md`). |
| 7 | **Solana dApp Store** | Publisher wallet, SOL for fees, verification | Follow `docs/DAPP_STORE.md`: create publisher, take real device screenshots (needs item 4), host privacy/terms, write `config.yaml` from `store/config.template.yaml`, `dapp-store validate`, then create release and submit. Current requirements and the faucet URL are unverified from this environment. |
| 8 | **Superteam listing** | The listing host was not reachable from the build environment | Confirm deadline, eligibility and submission fields on the official listing (`docs/ELIGIBILITY.md`). |
| 9 | **Worker CPU limit decision** | Money or scope trade-off | Several endpoint percentiles exceed the free plan's 10 ms CPU budget (`evidence/perf/v0.1.3-cpu.md`). Options: accept that heavy evaluations may fail with Cloudflare error 1102 under load; reduce provider fan-out further; or move to Workers Paid (costs money; not done). |
| 10 | **Mainnet acceptance transactions** | A mainnet transaction needs your wallet signature and funds | After device testing on the judge build, run section 0 of `docs/DEVICE_TESTING.md` on the production APK with minimal amounts. ASSAY has executed **no** mainnet transaction. Report any `MESSAGE_CHANGED`/`MESSAGE_REJECTED`. |
| 11 | **Obsolete Cloudflare resources** | A different account with no token available here | In the old account list Workers/D1 named `assay-*`; confirm none is bound to anything you use, then delete them yourself. |

## Known limitations (not owner-controlled)
- No physical-device verification of v0.1.3; emulator acceptance partial (`evidence/device/emulator-0.1.3/README.md`).
- RWA execution was not demonstrated: every candidate token was blocked by hard rules (Token-2022 extensions, freeze/mint authority) or had no price/route.
- Watch rules evaluate price, pool liquidity reserve and 24h move; holder-concentration and premium alerts are not offered.
- Shake-to-scan and SKR balance display are deferred.
- GitHub shows the commits as "Unverified" (no signing key; Bibidee-only attribution is intentional).
