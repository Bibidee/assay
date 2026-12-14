# Transaction-reliability audit against the TALLY reference (read-only), v0.1.5

Scope: the owner's other project, TALLY (`github.com/Bibidee/tally`), was read **read-only** as a reference for transaction-reliability practice. Nothing in TALLY was modified, no credentials or keys are shared, and **TALLY's mainnet evidence is not ASSAY's evidence**; ASSAY's own evidence is in `EVIDENCE.md` and `evidence/`.

| Area reviewed | TALLY approach | ASSAY state in v0.1.5 | Action |
|---|---|---|---|
| Wallet-injected Lighthouse guard instructions | Allow only read-only assertions, exact account counts, bounded count, no new signer/writable | Same design already present (`packages/transactions/src/guards.ts`) with tests | none needed |
| Core digest vs. wallet priority-fee tweaks | Core digest excludes guards and ComputeBudget; re-validate whole message | Present (`coreDigest`, `matchSigned`); priority headroom is explicit (`WALLET_PRIORITY_HEADROOM_LAMPORTS`) | none needed |
| Exact instruction validation / pre-sign effects | Validator allow-lists programs, checks balance deltas | Present (`validate.ts`, expectations, simulation re-check) | none needed |
| Blockhash freshness and recovery | Retry probe, fresh quote on expiry | Present since 0.1.4 (`expiry.ts`, `BLOCKHASH_EXPIRED`, "Refresh and review", never auto-signs) | tests retained |
| Duplicate-payment prevention | `ALREADY_PAID` and `PAYMENT_IN_FLIGHT` before a new quote | Reference reservation is atomic in SQL; reopening a paid/expired/altered request is refused (`REQUEST_NOT_OPEN`, `REQUEST_EXPIRED`, `REQUEST_MISMATCH`) | **new integration tests** `reopen-settled.test.ts` |
| Self-payment | `SELF_PAYMENT` refused before a quote | Missing | **ported** (`SELF_PAYMENT` in `assertRequestPayable`) |
| Hidden/bidi text in payment text | `cleanText` strips control and bidi-override characters | Missing for the merchant `purpose` | **ported** (`cleanText` in `requests.ts`, tested) |
| Additional distinct payment to a settled invoice | `classifyAdditionalPayment` | Recorded as `DUPLICATE_PAYMENT` exception without overwriting canonical settlement (existing test) | none needed |
| Submission recovery / unknown state | Reconcile before another attempt | Attempt states `unknown/reported` block re-preparation until chain evidence resolves them | tests retained |
| Fee / rent / priority separation | Rent and fee shown separately | Review shows principal, network fee, priority fee, account rent and maximum authorised debit separately | none needed |
| Frozen/restricted token accounts, first-time-recipient and large-amount warnings, request rate limits | Present in TALLY `risk.ts` | Not ported in this cycle: out of scope for a final correction cycle, listed as a known limitation | documented |

Honest limits: this was a code-level review. No TALLY transaction was replayed, and no new mainnet transaction was made for this audit.
