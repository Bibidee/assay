import { describe, expect, it } from 'vitest';
import { checkFunds, type Funds } from '../../apps/mobile/src/assay/fundscheck';

const fmt = (u: bigint, d: number) => (Number(u) / 10 ** d).toString();
const f = (sol: bigint | null, tokens: Record<string, bigint> = {}, loaded = true): Funds => ({ sol, loaded, tokens: new Map(Object.entries(tokens).map(([k, v]) => [k, { units: v, decimals: 6 }])) });

describe('funds pre-check (never blocks on unknown balances, always on known shortfalls)', () => {
  it('unknown balances do not block', () => { expect(checkFunds(f(null, {}, false), { mint: 'M', units: 5n, symbol: 'X', decimals: 6 }, fmt)).toEqual({ ok: true, known: false }); });
  it('insufficient token balance is reported as an asset shortfall', () => {
    const v = checkFunds(f(1_000_000_000n, { M: 4n }), { mint: 'M', units: 5n, symbol: 'X', decimals: 6 }, fmt);
    expect(v).toMatchObject({ ok: false, kind: 'asset' });
  });
  it('enough token but no SOL for fees is a SOL shortfall (the InvalidAccountForFee case)', () => {
    expect(checkFunds(f(0n, { M: 10n }), { mint: 'M', units: 5n, symbol: 'X', decimals: 6 }, fmt)).toMatchObject({ ok: false, kind: 'sol' });
  });
  it('SOL spends need the amount plus fees; account creation adds rent', () => {
    expect(checkFunds(f(10_000_000n), { mint: 'SOL', units: 10_000_000n, symbol: 'SOL', decimals: 9 }, fmt)).toMatchObject({ ok: false, kind: 'sol' });
    expect(checkFunds(f(20_000_000n), { mint: 'SOL', units: 10_000_000n, symbol: 'SOL', decimals: 9 }, fmt)).toEqual({ ok: true, known: true });
    expect(checkFunds(f(4_000_000n, { M: 10n }), { mint: 'M', units: 5n, symbol: 'X', decimals: 6, createsAccount: true }, fmt)).toMatchObject({ ok: false, kind: 'sol' });
  });
});
