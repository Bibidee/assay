import { describe, expect, it } from 'vitest';
import { verifyMovements, type Reconciliation } from '../src/index.js';
import type { Intent } from '@assay/decision';

const U = 'User1111111111111111111111111111111111111'; const USDC = 'USDCmint'; const SH = 'SHAREmint';
const base = { id: 'i', revision: 1, network: 'mainnet', signer: U, policyVersion: 1, createdAtMs: 0 } as any;
const intent = (o: Partial<Intent>): Intent => ({ ...base, input: { mint: USDC, decimals: 6, tokenProgram: 'p', network: 'mainnet' }, amountUnits: '10000000', ...o } as Intent);
const rec = (tokenDeltas: any[], lamportDeltas: Record<string, bigint> = {}, postBalances: any[] = []): Reconciliation => ({ status: 'finalized', signature: 's', tokenDeltas, lamportDeltas, postBalances, accountKeys: [], referencesPresent: [], messageDigestSource: 'rpc', feeLamports: 5000n });
const dep = { action: 'deposit' as const, shareMint: SH, rateLo: '900000000', rateHi: '1300000000' };
const d = (mint: string, delta: bigint) => ({ owner: U, mint, delta, decimals: 6 });

describe('regression: actual asset movements, not confirmation alone', () => {
  it('Earn deposit: exact asset debit and a share credit are required', () => {
    const i = intent({ operation: 'earn-deposit' }); const e = { earn: dep };
    expect(verifyMovements(i, e, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)]), U)).toBeUndefined();
    expect(verifyMovements(i, e, rec([d(USDC, -10_000_000n)]), U)).toContain('no shares');
    expect(verifyMovements(i, e, rec([d(USDC, -9_000_000n), d(SH, 1n)]), U)).toContain('instead of');
    expect(verifyMovements(i, undefined, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)]), U)).toContain('missing');
    expect(verifyMovements(i, e, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n), d('OTHER', -5n)]), U)).toContain('unexpected movement');
    expect(verifyMovements(i, e, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)], { [U]: -50_000_000n }), U)).toContain('SOL debit');
    expect(verifyMovements(i, e, rec([d(USDC, -10_000_000n), d(SH, 1_000_000n)]), U)).toContain('exchange rate');
    expect(verifyMovements(i, { earn: { ...dep, shareMint: 'WRONG' } }, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)]), U)).toContain('unexpected movement');
  });
  it('Earn withdraw: asset returned within tolerance and shares debited', () => {
    const i = intent({ operation: 'earn-withdraw', amountUnits: '4000000' }); const e = { earn: { ...dep, action: 'withdraw' as const } };
    expect(verifyMovements(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_700_000n)]), U)).toBeUndefined();
    expect(verifyMovements(i, e, rec([d(USDC, 1_000_000n), d(SH, -3_700_000n)]), U)).toContain('instead of');
    expect(verifyMovements(i, e, rec([d(USDC, 4_000_000n)]), U)).toContain('no shares');
  });
  it('Earn full redemption: exact share count burned, none remain, assets paid, rate in band', () => {
    const i = intent({ operation: 'earn-withdraw', amountUnits: '4000000' }); const e = { earn: { ...dep, action: 'redeem' as const, shares: '3700000' } };
    const post = (n: bigint) => [{ owner: U, mint: SH, amount: n }];
    expect(verifyMovements(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_700_000n)], {}, post(0n)), U)).toBeUndefined();
    expect(verifyMovements(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_700_000n)], {}, post(5n)), U)).toContain('remain');
    expect(verifyMovements(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_000_000n)], {}, post(0n)), U)).toContain('instead of the reviewed');
    expect(verifyMovements(i, e, rec([d(SH, -3_700_000n)], {}, post(0n)), U)).toContain('paid no assets');
    expect(verifyMovements(i, e, rec([d(USDC, 40_000_000n), d(SH, -3_700_000n)], {}, post(0n)), U)).toContain('exchange rate');
  });
  it('swap: output below reviewed minimum or input above reviewed maximum is a deviation', () => {
    const i = intent({ operation: 'swap', output: { mint: 'OUT', decimals: 6, tokenProgram: 'p', network: 'mainnet' } as any });
    const eff = { maxInUnits: '10000000', minOutUnits: '5000000' };
    expect(verifyMovements(i, eff, rec([d(USDC, -10_000_000n), d('OUT', 5_000_000n)]), U)).toBeUndefined();
    expect(verifyMovements(i, eff, rec([d(USDC, -10_000_000n), d('OUT', 4_999_999n)]), U)).toContain('below reviewed minimum');
    expect(verifyMovements(i, eff, rec([d(USDC, -10_000_001n), d('OUT', 5_000_000n)]), U)).toContain('exceeds reviewed maximum');
    expect(verifyMovements(i, undefined, rec([]), U)).toContain('missing');
  });
  it('SOL-output swap reads the lamport delta (plus fee); unknown is a deviation, never a pass', () => {
    const i = intent({ operation: 'swap', output: { mint: 'SOL', decimals: 9, tokenProgram: 's', network: 'mainnet' } as any });
    const eff = { maxInUnits: '10000000', minOutUnits: '1000000' };
    expect(verifyMovements(i, eff, rec([d(USDC, -10_000_000n)], { [U]: 1_000_000n }), U)).toBeUndefined();
    expect(verifyMovements(i, eff, rec([d(USDC, -10_000_000n)], { [U]: 100n }), U)).toContain('below reviewed minimum');
    expect(verifyMovements(i, eff, rec([d(USDC, -10_000_000n)]), U)).toContain('could not be determined');
  });
});
