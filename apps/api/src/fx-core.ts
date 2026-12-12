// Fixed-point fiat -> USDC settlement maths. NO floating-point money arithmetic: amounts and rates are parsed from decimal text to BigInt.
import { parseScaled } from '@assay/decision';

export const FIAT = ['USD', 'NGN', 'EUR', 'GBP', 'KES'] as const;
export type Fiat = (typeof FIAT)[number];
export const isFiat = (x: unknown): x is Fiat => typeof x === 'string' && (FIAT as readonly string[]).includes(x);
export const MAX_RATE_AGE_MS = 300_000; // a rate observed more than 5 minutes ago is refused for NEW requests
export const ROUNDING = 'Settlement = ceil(fiat amount / rate) to 1 micro-USDC (0.000001). The merchant is never short-changed by rounding; the payer never pays more than 1 micro-USDC above the exact conversion.';

/** Fiat amount: positive, at most 2 decimals, at most 9 integer digits. Returned as E18. */
export function parseFiat(text: string): bigint {
  if (typeof text !== 'string' || !/^\d{1,9}(\.\d{1,2})?$/.test(text.trim())) throw new Error('BAD_FIAT_AMOUNT');
  const v = parseScaled(text.trim(), 18);
  if (v <= 0n) throw new Error('BAD_FIAT_AMOUNT');
  return v;
}
/** Rate text from the provider (decimal, no exponent) -> E18. Throws on anything that is not a positive decimal. */
export function parseRate(text: string): bigint {
  if (typeof text !== 'string' || !/^\d+(\.\d+)?$/.test(text)) throw new Error('BAD_RATE');
  const v = parseScaled(text, 18);
  if (v <= 0n) throw new Error('BAD_RATE');
  return v;
}
const TEN6 = 1_000_000n;
/** ceil(fiat / rate) in micro-USDC. rateE18 = fiat per 1 USDC. Does NOT assume 1 USDC = 1 USD (USD is converted with the live USDC/USD rate too). */
export function fiatToUsdcUnits(fiatE18: bigint, rateE18: bigint): bigint {
  const num = fiatE18 * TEN6; // fiat(E18) * 1e6 / rate(E18) = micro-USDC
  const q = num / rateE18;
  const units = num % rateE18 === 0n ? q : q + 1n;
  return units < 1n ? 1n : units;
}
/** Fiat value of a settled amount, rounded half-up to 2 decimals, as decimal text. Display only; derived from the locked rate. */
export function usdcUnitsToFiatText(units: bigint, rateE18: bigint): string {
  const cents = (units * rateE18 * 100n + (TEN6 * 10n ** 18n) / 2n) / (TEN6 * 10n ** 18n);
  const s = cents.toString().padStart(3, '0');
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}
/** Devnet judge mapping: 1 USDC-equivalent = 0.001 test SOL, so lamports == micro-USDC. The rate evidence is real; the settlement asset has no monetary value. */
export const JUDGE_MAPPING_NOTE = 'DEVNET TEST SETTLEMENT: 1 USDC-equivalent is mapped to 0.001 test SOL (devnet, no monetary value). The exchange-rate evidence is real CoinGecko data; the settled asset is not.';
export const MAINNET_NOTE = 'Settles in USDC on Solana. This is a token payment, not a fiat bank deposit.';

export type Quote =
  | { status: 'ok'; currency: Fiat; fiatAmount: string; rate: string; rateObservedAt: number; fetchedAt: number; settlementUnits: string; settlementAsset: 'USDC' | 'SOL'; settlementDecimals: number; rounding: string; note: string; source: string }
  | { status: 'stale' | 'unavailable'; currency: Fiat; reason: string };

export function buildQuote(i: { currency: Fiat; fiatAmount: string; rateText: string | null; observedAtMs: number | null; fetchedAtMs: number; judge: boolean }): Quote {
  if (i.rateText == null || i.observedAtMs == null) return { status: 'unavailable', currency: i.currency, reason: 'CoinGecko returned no rate for this currency right now. Nothing was converted.' };
  if (i.fetchedAtMs - i.observedAtMs > MAX_RATE_AGE_MS) return { status: 'stale', currency: i.currency, reason: `The latest CoinGecko rate is ${Math.round((i.fetchedAtMs - i.observedAtMs) / 60000)} minutes old, so no new request can be priced from it.` };
  const rate = parseRate(i.rateText); const units = fiatToUsdcUnits(parseFiat(i.fiatAmount), rate);
  return { status: 'ok', currency: i.currency, fiatAmount: i.fiatAmount, rate: i.rateText, rateObservedAt: i.observedAtMs, fetchedAt: i.fetchedAtMs, settlementUnits: units.toString(), settlementAsset: i.judge ? 'SOL' : 'USDC', settlementDecimals: i.judge ? 9 : 6, rounding: ROUNDING, note: i.judge ? JUDGE_MAPPING_NOTE : MAINNET_NOTE, source: 'CoinGecko /simple/price (usd-coin)' };
}
