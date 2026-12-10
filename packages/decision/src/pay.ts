import { BPS, absBig, maxBig, parseUnits, ratioBps, valueOf } from './fixed.js';
import type { Premium } from './types.js';

export interface PayCostInput {
  /** payer's committed input (max debit) in input base units */
  maxInUnits: bigint;
  inDecimals: number;
  inPriceE18: bigint;
  /** agreed settlement units (output mint base units) */
  settlementUnits: bigint;
  outDecimals: number;
  outPriceE18: bigint;
  /** expected / guaranteed-minimum swap output in output base units */
  expectedOutUnits: bigint;
  minOutUnits: bigint;
  /** separately payable fees (rent/network) as reference value; never part of in/out */
  separateFeesV18?: bigint;
}

/**
 * Spec §22: Gross committed cost = reference value of max payer debit + separately payable fees.
 * Net payment cost = gross − reference value of retained swap surplus. premium = (net − settlement ref) / settlement ref.
 * Expected uses quote output; worst case uses minimum output. Surplus never negative: if minOut < settlement the route is infeasible.
 */
export function payPremium(i: PayCostInput): Premium {
  if (i.minOutUnits < i.settlementUnits) throw new Error('minimum output does not cover settlement');
  const fees = i.separateFeesV18 ?? 0n;
  const settlementV18 = valueOf(i.settlementUnits, i.outDecimals, i.outPriceE18);
  if (settlementV18 === 0n) throw new Error('settlement reference value is zero');
  const grossCommittedV18 = valueOf(i.maxInUnits, i.inDecimals, i.inPriceE18) + fees;
  const expectedSurplus = maxBig(i.expectedOutUnits - i.settlementUnits, 0n);
  const minSurplus = i.minOutUnits - i.settlementUnits;
  const expSurplusV18 = valueOf(expectedSurplus, i.outDecimals, i.outPriceE18);
  const minSurplusV18 = valueOf(minSurplus, i.outDecimals, i.outPriceE18);
  const expectedNet = grossCommittedV18 - expSurplusV18;
  const worstNet = grossCommittedV18 - minSurplusV18;
  return {
    grossCommittedV18: grossCommittedV18.toString(),
    settlementV18: settlementV18.toString(),
    grossPremiumBps: Number(ratioBps(grossCommittedV18 - settlementV18, settlementV18)),
    expectedNetCostV18: expectedNet.toString(),
    expectedPremiumBps: Number(ratioBps(expectedNet - settlementV18, settlementV18)),
    worstCaseNetCostV18: worstNet.toString(),
    worstCasePremiumBps: Number(ratioBps(worstNet - settlementV18, settlementV18)),
    expectedSurplusUnits: expectedSurplus.toString(),
    minSurplusUnits: minSurplus.toString(),
  };
}

/** Quote gap per spec: reference input value minus reference output value, as bps of reference input. Signed. */
export function quoteGapBps(inUnits: bigint, inDecimals: number, inPriceE18: bigint, outUnits: bigint, outDecimals: number, outPriceE18: bigint): number {
  const refIn = valueOf(inUnits, inDecimals, inPriceE18);
  const refOut = valueOf(outUnits, outDecimals, outPriceE18);
  if (refIn === 0n) throw new Error('reference input value is zero');
  return Number(ratioBps(refIn - refOut, refIn));
}

/** Minimum output given expected output and slippage (rounded down — conservative). */
export function minOutFor(expectedOut: bigint, slippageBps: number): bigint {
  if (slippageBps < 0 || slippageBps > 10_000) throw new Error('invalid slippage');
  return (expectedOut * (BPS - BigInt(slippageBps))) / BPS;
}

export { absBig, parseUnits };
