# Physical-device observations, v0.1.4 judge build (Tecno Spark 10C, Phantom), 14 Dec 2026

Evidence classes used in this file (they are never mixed):
- **Owner observation**: what the owner reported seeing on their own phone. Not reproduced by the builder.
- **Independently verified chain data**: re-read by the builder from public devnet RPC (`getTransaction`, finalized) after the fact.
- **Automated tests / simulations**: listed elsewhere (`EVIDENCE.md`, CI). Not device evidence.

## Owner observation (14 Dec 2026, v0.1.4 judge build)
The owner completed a devnet payment through the judge build and reported: sign-in in a single wallet session; payment review; wallet approval; app reconciliation showing exact amount, recipient and reference matched; recipient credit 0.01 SOL; sender debit 0.010005375 SOL (cost 0.000005375 SOL); remaining sender balance 4.969983875 SOL.

## Independently verified devnet transaction
| Field | Value |
|---|---|
| Signature | `axkKE83rYZty2wvqzJZZmFZJA32qq9jyyJD4HuMeKmVsE3sUAkD478f9tUn8b8cuS4SAV2BSoTDF2qwNoXVBjJt` |
| Block time | 2026-12-14 13:24:42 UTC, slot 532995837, finalized, `err: null` |
| Fee | 5,375 lamports (base fee plus the wallet's priority fee; the transaction includes a ComputeBudget instruction) |
| Payer `5qshCQ2G9PrDkS6eLbfaNsGcBGgjNXR9XVZeijZiFhRi` | −10,005,375 lamports; post-balance 4,969,983,875 lamports = 4.969983875 SOL |
| Recipient `GWTvRAzz6Xk68EYQPNFteNpmnjhy2bW62XomDnRRaSU8` | +10,000,000 lamports (0.01 SOL) |
| Reference key | `3JosUebqm7UEq1s4nBYX21SauhXRUuqSJesrwQ2mCsQT` present in the account keys |

The chain data matches the owner's described amounts exactly. Explorer: `https://explorer.solana.com/tx/axkKE83rYZty2wvqzJZZmFZJA32qq9jyyJD4HuMeKmVsE3sUAkD478f9tUn8b8cuS4SAV2BSoTDF2qwNoXVBjJt?cluster=devnet`

## A second devnet payment found during verification
`3xygorCot7nAro5skeJWvtuSfvLor39JzXQHtLTCkzcwvU5e3mAmN4LKVMqmw1rU2mvmJNoyZ8yg21arFbwpqJus` (2026-12-14 13:26:39 UTC, slot 532996325): fee 5,375; payer −10,005,375 (post-balance 4,959,978,500); recipient `2JDAx9Q7tysakBN7qwmWMCisCAwnyrMi9Rnaxt9cqBKL` +10,000,000. It was not described by the owner; it is recorded as a verified devnet payment only, with no claim about how it was initiated.

## Earlier valid evidence (unchanged)
The 13 Dec 2026 transactions in `physical-0.1.3.md` remain valid historical evidence and are not superseded.

## Not claimed
Mainnet execution on a device, delivery of a market-triggered push notification, Seeker hardware, NFC, dApp Store publication, and removal of the wallet's new-domain warning have not been verified.
