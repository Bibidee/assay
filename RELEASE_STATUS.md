# Release status ledger (honest state, 2026-12-11)

Legend: impl = code exists · test = automated test evidence · live = deployed and reachable · — = no

| Gate / feature | impl | test | live | Blocker / next action |
|---|---|---|---|---|
| G0 eligibility/separation | yes | n/a | n/a | Organizer ruling on shared CoinGecko key unresolved (owner) |
| G1 native wallet (MWA connect/sign/reject/resume) | yes (sign-in + sign-tx wired) | **no device run** | no | No KVM here: needs a physical device/emulator host |
| G2 intelligence (CoinGecko evidence, ablation, policy) | yes | 30 unit + e2e on fork | no | 20–30 mint sampling; deploy |
| G2 RWA mapping | yes | endpoint verified | no | RWA swap on fork untested |
| G3 swap / direct / atomic any-token pay | yes | fork spike + e2e | no | mainnet simulation of prepared message; deploy |
| G3 merchant terminal + QR | yes | e2e API on fork | no | two-client device QR test |
| G4 camera scan / share target / widget / push / NFC | camera + link parsing only | no | no | share target, widget, FCM (needs Firebase access), NFC hardware: **not done** |
| G5 Earn deposit | yes | fork e2e | no | withdraw round trip untested |
| G5 RWA execution | no | no | no | not started |
| G6 security/ops (adversarial tests, APK secret scan, quotas) | partial | 43 unit tests incl. adversarial decoder | no | APK scan after release build; measure CPU/D1 after deploy |
| UI/UX (design system, brand, 13 screens, light/dark) | yes | web-preview renders (evidence/ui-preview), no device | in APKs | on-device visual QA, TalkBack, font scaling |
| Watch rules + inbox | yes | no e2e | no | cron on deployed Worker |
| Groups / roundups | engine + schema only | unit | no | no UI/API wiring |
| G7 advanced (NFC, IME, credit, leverage, privacy, telecom) | no | no | no | gated; not claimed |
| Worker deploy (prod/judge) | yes | deployed-Worker smoke (evidence/deployed) | **yes**: assay-api / assay-api-judge on workers.dev | measure CPU/D1 under load; FCM not configured |
| Signed APKs (prod + judge) | yes | apksigner verify + APK secret scan | built, not yet released | on-device install untested; see evidence/release |
| dApp Store | prep docs only | — | **no** | see docs/DAPP_STORE.md |
