import { E18, parseScaled } from '@assay/decision';
import { planAnyTokenPay } from '../src/index.js';
export * from '../src/index.js';

export function planAnyTokenPayForTest(fetchBuild: (n: bigint) => Promise<{ quote: any }>, spendable = 10n ** 15n) {
  return planAnyTokenPay({ settlementUnits: 5_000_000n, settlementDecimals: 6, settlementPriceE18: E18, inDecimals: 9, inPriceE18: parseScaled('58.8'), spendableInUnits: spendable, fetchBuild });
}
