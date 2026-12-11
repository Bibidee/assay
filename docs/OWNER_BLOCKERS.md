# Owner actions (consolidated)
1. **Download APKs** (`assay-0.1.0.apk`, `assay-judge-0.1.0.apk`, SHA256SUMS) from the session files; publish a GitHub release manually (release creation is not permitted from the session): tag `v0.1.0`, attach APKs + SHA256SUMS, notes in `RELEASE_NOTES.md`.
2. **Back up signing keys** (`docs/KEYSTORE_BACKUP.md`) before the container is reclaimed. Also back up `/root/.assay-secrets/firebase/`.
3. **Physical devices**: run `docs/DEVICE_TESTING.md` on an ordinary Android and a Seeker. Push delivery, MWA, NFC, widget, share, TalkBack are all unverified until then.
4. **Firebase**: project `assay-seeker-fcm` (free plan, no billing/analytics) created, both Android apps registered, FCM sender service account created, Worker secrets set, FCM auth + invalid-token response verified. Optional: restrict the Android API key to the two packages + SHA-1 in Google Cloud Console; revoke the OAuth login (`gcloud auth revoke`) when done.
5. **CoinGecko**: claim Analyst access by 12 Dec 23:59 UTC; confirm shared-key eligibility for judges.
6. **dApp Store**: publisher identity, signing, fees, listing (see docs/DAPP_STORE.md). No owned domain: privacy/terms hosted on GitHub.
7. **Worker CPU**: `intent_swap_evaluate` exceeds the 10 ms free-plan CPU limit (p50 ~18 ms). Decision needed: accept risk, or upgrade (costs money; not done).
8. **Obsolete Cloudflare resources** (4 leftovers in old account b31f45c5…): not touched; no token for that account. Delete only after you confirm identity/dependencies. TALLY untouched.
