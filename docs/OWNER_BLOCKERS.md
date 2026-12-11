# Owner-controlled blockers (consolidated, 2026-12-11)
Everything below needs your identity, hardware, money or decision.

| # | Blocker | Why it needs you | Exact steps |
|---|---|---|---|
| 1 | **Download the APKs** | Session files only reach you through the chat | Take `assay-0.1.0.apk` (production, mainnet), `assay-judge-0.1.0.apk` (judge, devnet) and `SHA256SUMS` from the files sent earlier; check with `sha256sum -c SHA256SUMS`. Expected hashes are in `evidence/release/apk-verification.md`. |
| 2 | **GitHub Release** | Release creation is not permitted for the automation session | GitHub > Bibidee/assay > Releases > Draft new release > tag `v0.1.0` on `main` > attach both APKs + `SHA256SUMS` > paste `RELEASE_NOTES.md` > publish. |
| 3 | **Signing-key backup** (urgent: the build container is ephemeral) | Keys live only in `/root/.assay-secrets/` | Follow `docs/KEYSTORE_BACKUP.md` (gpg-encrypt, two offline copies, verify the certificate SHA-256 against `evidence/release/apk-verification.md`). Also back up `/root/.assay-secrets/firebase/`. Losing the production key means no future updates of the same app. |
| 4 | **Physical-device testing** | No KVM/emulator here; an x86_64 emulator cannot run the arm64 APKs | Run `docs/DEVICE_TESTING.md` section A on any Android phone with an MWA wallet (judge APK, devnet) and section B on a Seeker. Record results in `evidence/device/`. Unverified until then: MWA connect/sign/reject/recovery, camera QR, push delivery, NFC, widget, share target, TalkBack. |
| 5 | **Firebase hygiene** | Your Google account owns the project `assay-seeker-fcm` | Console > Project settings: confirm Spark plan, no billing account linked, Analytics off. Google Cloud > Credentials: restrict the Android API key to packages `app.assay.seeker` and `app.assay.seeker.judge`. Revoke the CLI login when finished: `gcloud auth revoke <your Google account>`. |
| 6 | **CoinGecko** | Your account and the organizers' ruling | Claim Analyst access by 12 Dec 23:59 UTC. Ask the organizers whether the shared Pro key may be used by judges' builds (`docs/ELIGIBILITY.md`); if not, judges supply their own key. |
| 7 | **Solana dApp Store** | Publisher wallet, SOL for fees, verification | Follow `docs/DAPP_STORE.md`: create publisher, take 4+ real device screenshots (needs item 4), host privacy/terms (GitHub pages are acceptable), write `config.yaml`, `dapp-store validate`, then create release and submit. |
| 8 | **Worker CPU limit decision** | Money or scope trade-off | `intent_swap_evaluate` now measures p50 9.9 / p90 15.3 / p99 34.5 ms CPU against the free plan's 10 ms (`evidence/deployed/performance-2026-12-11-final.md`). Options: accept that heavy evaluations may fail with Cloudflare error 1102 under load; reduce provider fan-out further (engineering, gains uncertain); or move to Workers Paid (costs money; not done). |
| 10 | **Mainnet acceptance transactions** | A mainnet transaction needs your wallet signature and funds | After device testing on the judge build, run section 0 of `docs/DEVICE_TESTING.md` on the production APK with minimal amounts (direct USDC/SOL, atomic payment, swap, Earn deposit / partial / full redemption). ASSAY has executed **no** mainnet transaction; none of TALLY's counts as ASSAY evidence. Report any `MESSAGE_CHANGED`/`MESSAGE_REJECTED`. |
| 9 | **Obsolete Cloudflare resources** | Different account with no token available here | In the old account list Workers/D1 named `assay-*`; confirm none is bound to anything you use, then delete them yourself. TALLY resources must not be touched. |

## Known defects (not owner-controlled)
- Swap evaluation CPU above the free-plan limit (see 8).
- RWA execution was not demonstrated: every candidate token was blocked by hard rules (Token-2022 extensions, freeze/mint authority) or had no price/route.
- Watch rules evaluate price, pool liquidity reserve and 24h move; holder-concentration and premium alerts are not offered.
- GitHub shows the commits as "Unverified" (no signing key; Bibidee-only attribution is intentional).
