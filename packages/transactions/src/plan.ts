import { unitsForValueCeil, valueOf, type Quote } from '@assay/decision';

export interface PlanInput<T extends { quote: Quote }> {
  settlementUnits: bigint;
  settlementDecimals: number;
  settlementPriceE18: bigint;
  inDecimals: number;
  inPriceE18: bigint;
  /** safety margin over the reference-derived input, in bps (covers spread + slippage); default 150 */
  initialMarginBps?: number;
  /** hard cap on upstream quotes (quota discipline) */
  maxQuotes?: number;
  /** user's spendable balance of the input token (fee reserve already removed) */
  spendableInUnits: bigint;
  fetchBuild: (inAmount: bigint) => Promise<T>;
}

export interface PlanResult<T extends { quote: Quote }> { ok: boolean; reason?: string; chosen?: T; attempts: Array<{ inAmount: string; minOut: string; outAmount: string }> }

/**
 * Jupiter exposes ExactIn only. Find the smallest input whose GUARANTEED minimum output covers the exact settlement:
 *   1. estimate input from the CoinGecko reference value (+margin), 2. quote, 3. if minOut < settlement scale input by settlement/minOut (+ small pad) and retry,
 *   4. stop after maxQuotes. Never assume exact-out, never top up from pre-existing payer balance.
 */
export async function planAnyTokenPay<T extends { quote: Quote }>(p: PlanInput<T>): Promise<PlanResult<T>> {
  const attempts: PlanResult<T>['attempts'] = [];
  const settleV = valueOf(p.settlementUnits, p.settlementDecimals, p.settlementPriceE18);
  const margin = BigInt(p.initialMarginBps ?? 150);
  let inAmt = (unitsForValueCeil(settleV, p.inDecimals, p.inPriceE18) * (10_000n + margin)) / 10_000n;
  const max = p.maxQuotes ?? 4;
  for (let i = 0; i < max; i++) {
    if (inAmt > p.spendableInUnits) return { ok: false, reason: 'INSUFFICIENT_BALANCE', attempts };
    if (inAmt <= 0n) return { ok: false, reason: 'INVALID_AMOUNT', attempts };
    let r: T;
    try { r = await p.fetchBuild(inAmt); } catch { return { ok: false, reason: 'NO_ROUTE', attempts }; }
    const minOut = BigInt(r.quote.minOutAmount);
    attempts.push({ inAmount: inAmt.toString(), minOut: minOut.toString(), outAmount: r.quote.outAmount });
    if (minOut >= p.settlementUnits) return { ok: true, chosen: r, attempts };
    // scale up proportionally with a 0.3% pad; guarantee strict growth
    let next = (inAmt * p.settlementUnits * 10_030n) / (minOut === 0n ? 1n : minOut) / 10_000n;
    if (next <= inAmt) next = inAmt + (inAmt / 1000n) + 1n;
    inAmt = next;
  }
  return { ok: false, reason: 'QUOTE_SEARCH_EXHAUSTED', attempts };
}
