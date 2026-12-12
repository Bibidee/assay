# Reference review: Sovra (read-only)
Repository `Baheet18/sovra`, commit `9ebe1dfd3eeb0ae3cf888680d1daa5fc6082b0c3`, reviewed 2026-12-12 (read-only clone; **no code, branding or assets imported**). Files studied: `mobile-app/src/app/index.tsx`, `mobile-app/src/app/pay.tsx`, `mobile-app/src/services/seeker.ts`, `mobile-app/src/context/SeekerSessionContext.tsx`, `api-proxy/src/index.ts`.

## What it does well (lessons adopted, re-implemented independently)
- **Local-currency checkout.** The merchant types a familiar amount (it offers NGN/USD/EUR/GBP/KES) and sees the USDC settlement. ASSAY adopted the *experience* with a server-authoritative design: `GET /v1/fx/quote`, `POST /v1/requests {fiat, expectUnits}`.
- **Native feel.** Haptics at amount entry, scan, warnings and result. ASSAY adopted the same moments through `apps/mobile/src/assay/haptic.ts`, with success reserved for chain-verified settlement.
- **Seeker identity.** Reads the Genesis Token via the official library and shows a Seeker state. ASSAY does the same server-side through the official libraries and adds `.skr` recipient resolution.
- **CoinGecko rates through a thin API.** Sovra's proxy exposes `/api/rates` from CoinGecko `simple/price`. ASSAY uses the same genuine CoinGecko source for the USDC rate.

## Weaknesses deliberately NOT adopted
| Sovra practice observed | ASSAY |
|---|---|
| Money shown/computed with JavaScript numbers (`toFixed`, `Number`) | Fixed-point BigInt only (`apps/api/src/fx-core.ts`): fiat parsed from decimal text (max 2 dp), rate parsed from decimal text, `ceil(fiat / rate)` to 1 micro-USDC, rounding stated to the user. Tested for exactness and malformed input. |
| Settlement amount derived on the client | Derived on the server from CoinGecko evidence; the client only echoes the amount the merchant reviewed (`expectUnits`). A moved rate returns `RATE_MOVED` (409) and the merchant must review again; an issued request is never repriced. |
| USDC treated as one dollar | The USDC price in each currency (including USD) comes from CoinGecko's `usd-coin` price; 1 USDC is not assumed to be 1 USD. |
| A demo toggle (`demoSgtEnabled`) can make `isSeekerVerified` true without a token | There is no simulation switch. Genesis Token status is only read from the chain; physical-device verification is stated as **not performed**. |
| Client-side enforcement of risk decisions; missing security data can read as acceptable | Server-enforced policy; missing evidence is `unknown`, never safe; exact message validation, simulation assertions, durable reservation, recovery and independent reconciliation are unchanged. |
| A returned signature can be presented as completion | "Paid" and the success haptic occur only after chain verification of exact amount, recipient and reference. |

## ASSAY additions beyond Sovra
Locked rate evidence (rate, source, observation time, rounding) stored with each request and shown on the payer's screen and the verified receipt; bill splits whose shares reconcile exactly to the locked settlement total; `.skr` names resolved server-side with the official library, shown as an address before locking, re-resolved at lock time (`RECIPIENT_CHANGED` if ownership moved); a single-phone devnet judge test lab with a throw-away recipient that nobody controls; payable-asset list limited to priced tokens with sufficient balance.
