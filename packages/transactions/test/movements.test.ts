import { describe, expect, it } from 'vitest';
import { verifyMovements, type Reconciliation } from '../src/index.js';
import type { Intent } from '@assay/decision';

const U = 'User1111111111111111111111111111111111111'; const USDC = 'USDCmint'; const SH = 'SHAREmint';
const base = { id: 'i', revision: 1, network: 'mainnet', signer: U, policyVersion: 1, createdAtMs: 0 } as any;
const intent = (o: Partial<Intent>): Intent => ({ ...base, input: { mint: USDC, decimals: 6, tokenProgram: 'p', network: 'mainnet' }, amountUnits: '10000000', ...o } as Intent);
const rec = (tokenDeltas: any[], lamportDeltas: Record<string, bigint> = { [U]: -5000n }, postBalances: any[] = []): Reconciliation => ({ status: 'finalized', signature: 's', tokenDeltas, lamportDeltas, postBalances, accountKeys: [], referencesPresent: [], messageDigestSource: 'rpc', feeLamports: 5000n });
const FEES = { maxFeeLamports: '5000', feeCapLamports: '2105000' };
const vm = (i: Intent, e: any, r: Reconciliation, u: string) => verifyMovements(i, { ...FEES, ...(e ?? {}) }, r, u);
const dep = { action: 'deposit' as const, shareMint: SH, rateLo: '900000000', rateHi: '1300000000' };
const d = (mint: string, delta: bigint) => ({ owner: U, mint, delta, decimals: 6 });

describe('regression: actual asset movements, not confirmation alone', () => {
  it('Earn deposit: exact asset debit and a share credit are required', () => {
    const i = intent({ operation: 'earn-deposit' }); const e = { earn: dep };
    expect(vm(i, e, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)]), U)).toBeUndefined();
    expect(vm(i, e, rec([d(USDC, -10_000_000n)]), U)).toContain('no shares');
    expect(vm(i, e, rec([d(USDC, -9_000_000n), d(SH, 1n)]), U)).toContain('instead of');
    expect(vm(i, undefined, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)]), U)).toContain('missing');
    expect(vm(i, e, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n), d('OTHER', -5n)]), U)).toContain('unexpected movement');
    expect(vm(i, e, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)], { [U]: -50_000_000n }), U)).toContain('SOL debit');
    expect(vm(i, e, rec([d(USDC, -10_000_000n), d(SH, 1_000_000n)]), U)).toContain('exchange rate');
    expect(vm(i, { earn: { ...dep, shareMint: 'WRONG' } }, rec([d(USDC, -10_000_000n), d(SH, 9_000_000n)]), U)).toContain('unexpected movement');
  });
  it('Earn withdraw: asset returned within tolerance and shares debited', () => {
    const i = intent({ operation: 'earn-withdraw', amountUnits: '4000000' }); const e = { earn: { ...dep, action: 'withdraw' as const } };
    expect(vm(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_700_000n)]), U)).toBeUndefined();
    expect(vm(i, e, rec([d(USDC, 1_000_000n), d(SH, -3_700_000n)]), U)).toContain('instead of');
    expect(vm(i, e, rec([d(USDC, 4_000_000n)]), U)).toContain('no shares');
  });
  it('Earn full redemption: exact share count burned, none remain, assets paid, rate in band', () => {
    const i = intent({ operation: 'earn-withdraw', amountUnits: '4000000' }); const e = { earn: { ...dep, action: 'redeem' as const, shares: '3700000' } };
    const post = (n: bigint) => [{ owner: U, mint: SH, amount: n }];
    expect(vm(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_700_000n)], { [U]: -5000n }, post(0n)), U)).toBeUndefined();
    expect(vm(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_700_000n)], { [U]: -5000n }, post(5n)), U)).toContain('remain');
    expect(vm(i, e, rec([d(USDC, 4_000_000n), d(SH, -3_000_000n)], { [U]: -5000n }, post(0n)), U)).toContain('instead of the reviewed');
    expect(vm(i, e, rec([d(SH, -3_700_000n)], { [U]: -5000n }, post(0n)), U)).toContain('paid no assets');
    expect(vm(i, e, rec([d(USDC, 40_000_000n), d(SH, -3_700_000n)], { [U]: -5000n }, post(0n)), U)).toContain('exchange rate');
  });
  it('swap / atomic payment: unrelated movements, excessive fee, unauthorized SOL debit and settlement-balance erosion are deviations', () => {
    const i = intent({ operation: 'pay-any-token', output: { mint: 'OUT', decimals: 6, tokenProgram: 'p', network: 'mainnet' } as any });
    const eff = { maxInUnits: '10000000', minOutUnits: '5000000' };
    const ok = [d(USDC, -10_000_000n), d('OUT', 100n)];
    expect(vm(i, eff, rec(ok), U)).toBeUndefined();
    expect(vm(i, eff, rec([...ok, d('SCAM', -1n)]), U)).toContain('unexpected movement');
    expect(verifyMovements(i, { ...FEES, ...eff, maxFeeLamports: '5000' }, { ...rec(ok), feeLamports: 900_000n }, U)).toContain('network fee');
    expect(vm(i, eff, rec(ok, { [U]: -50_000_000n }), U)).toContain('SOL debit');
    expect(vm(i, eff, rec([d(USDC, -10_000_000n), d('OUT', -1n)]), U)).toContain('settlement-token balance decreased');
    expect(verifyMovements(i, eff, rec(ok), U)).toContain('fee bounds');
  });
  it('swap: output below reviewed minimum or input above reviewed maximum is a deviation', () => {
    const i = intent({ operation: 'swap', output: { mint: 'OUT', decimals: 6, tokenProgram: 'p', network: 'mainnet' } as any });
    const eff = { maxInUnits: '10000000', minOutUnits: '5000000' };
    expect(vm(i, eff, rec([d(USDC, -10_000_000n), d('OUT', 5_000_000n)]), U)).toBeUndefined();
    expect(vm(i, eff, rec([d(USDC, -10_000_000n), d('OUT', 4_999_999n)]), U)).toContain('below reviewed minimum');
    expect(vm(i, eff, rec([d(USDC, -10_000_001n), d('OUT', 5_000_000n)]), U)).toContain('exceeds reviewed maximum');
    expect(vm(i, undefined, rec([]), U)).toContain('missing');
  });
  it('SOL-output swap reads the lamport delta (plus fee); unknown is a deviation, never a pass', () => {
    const i = intent({ operation: 'swap', output: { mint: 'SOL', decimals: 9, tokenProgram: 's', network: 'mainnet' } as any });
    const eff = { maxInUnits: '10000000', minOutUnits: '1000000' };
    expect(vm(i, eff, rec([d(USDC, -10_000_000n)], { [U]: 1_000_000n }), U)).toBeUndefined();
    expect(vm(i, eff, rec([d(USDC, -10_000_000n)], { [U]: 100n }), U)).toContain('below reviewed minimum');
    expect(vm(i, eff, rec([d(USDC, -10_000_000n)], {}), U)).toContain('could not be determined');
  });
});

import { readState } from '../src/simulate.js';
describe('readState tolerates RPCs that ignore jsonParsed', () => {
  it('decodes the SPL token amount from base64 account data', async () => {
    const raw = new Uint8Array(165); let v = 123456789n; for (let i = 64; i < 72; i++) { raw[i] = Number(v & 0xffn); v >>= 8n; }
    const b64 = btoa(String.fromCharCode(...raw));
    const rpc = { call: async () => ({ value: [{ lamports: 2039280, owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: [b64, 'base64'] }] }) } as any;
    const s = await readState(rpc, [{ label: 'a', address: 'x' }]);
    expect(s.a!.tokenAmount).toBe(123456789n);
  });
});
