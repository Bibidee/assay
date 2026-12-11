import { describe, expect, it } from 'vitest';
import { verifyMovements, type Reconciliation } from '../src/index.js';
import type { Intent } from '@assay/decision';

const U = 'User1111111111111111111111111111111111111'; const USDC = 'USDCmint'; const SH = 'SHAREmint';
const base = { id: 'i', revision: 1, network: 'mainnet', signer: U, policyVersion: 1, createdAtMs: 0 } as any;
const intent = (o: Partial<Intent>): Intent => ({ ...base, input: { mint: USDC, decimals: 6, tokenProgram: 'p', network: 'mainnet' }, amountUnits: '10000000', ...o } as Intent);
const rec = (tokenDeltas: any[], lamportDeltas: Record<string, bigint> = {}): Reconciliation => ({ status: 'finalized', signature: 's', tokenDeltas, lamportDeltas, accountKeys: [], referencesPresent: [], messageDigestSource: 'rpc', feeLamports: 5000n });
const d = (mint: string, delta: bigint) => ({ owner: U, mint, delta, decimals: 6 });

describe('regression: actual asset movements, not confirmation alone', () => {
  it('Earn deposit: exact asset debit and a share credit are required', () => {
    const i = intent({ operation: 'earn-deposit' });
    expect(verifyMovements(i, undefined, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)]), U)).toBeUndefined();
    expect(verifyMovements(i, undefined, rec([d(USDC, -10_000_000n)]), U)).toContain('no share token');
    expect(verifyMovements(i, undefined, rec([d(USDC, -9_000_000n), d(SH, 1n)]), U)).toContain('instead of');
  });
  it('Earn withdraw: asset returned within tolerance and shares debited', () => {
    const i = intent({ operation: 'earn-withdraw', amountUnits: '4000000' });
    expect(verifyMovements(i, undefined, rec([d(USDC, 4_000_000n), d(SH, -3_700_000n)]), U)).toBeUndefined();
    expect(verifyMovements(i, undefined, rec([d(USDC, 1_000_000n), d(SH, -3_700_000n)]), U)).toContain('instead of');
    expect(verifyMovements(i, undefined, rec([d(USDC, 4_000_000n)]), U)).toContain('no share token');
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
