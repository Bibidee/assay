import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { gatherEvidence, _clearMemoForTests } from '../src/services.js';

const MINT = 'Mint111111111111111111111111111111111111111';
const fake = (counter: Record<string, number>) => {
  const hit = (n: string) => { counter[n] = (counter[n] ?? 0) + 1; };
  const meta = { fetchedAtMs: Date.now() };
  return { cg: {
    tokenPrices: async () => { hit('prices'); return { prices: [{ kind: 'price', mint: MINT, currency: 'usd', priceE18: '1000000000000000000', source: 'coingecko', endpoint: 'x', fetchedAtMs: Date.now(), expiresAtMs: Date.now() + 120000, coverage: 'full' }], liquidity: [], missing: [], meta }; },
    tokenPools: async () => { hit('pools'); return { pools: [], meta }; },
    tokenInfo: async () => { hit('info'); return { info: null, security: null, holders: null, meta }; },
    topHolders: async () => { hit('holders'); return { holders: null, meta }; },
  }, rpc: { mintFacts: async () => { hit('mint'); return { mint: MINT, tokenProgram: 'p', decimals: 6, mintAuthority: null, freezeAuthority: null, extensions: [] }; } } } as any;
};

describe('evidence cache (shared D1 cache, one query instead of many provider calls)', () => {
  it('a second evaluation in a fresh isolate makes no provider calls but keeps provider timestamps', async () => {
    const { DB } = makeDb(); const env: any = { DB, NETWORK: 'mainnet', APP_ENV: 'production' }; const n: Record<string, number> = {};
    const a = await gatherEvidence(env, fake(n), [MINT], { holders: true });
    expect(Object.values(n).reduce((x, y) => x + y, 0)).toBe(5);
    _clearMemoForTests(); // new isolate
    const b = await gatherEvidence(env, fake(n), [MINT], { holders: true });
    expect(Object.values(n).reduce((x, y) => x + y, 0)).toBe(5); // unchanged
    expect(b.evidence.prices[0]!.fetchedAtMs).toBe(a.evidence.prices[0]!.fetchedAtMs); // original observation time, not "now"
  });
  it('expired cache entries are ignored', async () => {
    const { DB, raw } = makeDb(); const env: any = { DB, NETWORK: 'mainnet', APP_ENV: 'production' }; const n: Record<string, number> = {};
    _clearMemoForTests(); await gatherEvidence(env, fake(n), [MINT], { holders: true });
    raw.prepare('UPDATE kv_cache SET expires_at=1'); raw.exec('UPDATE kv_cache SET expires_at=1'); _clearMemoForTests();
    await gatherEvidence(env, fake(n), [MINT], { holders: true });
    expect(Object.values(n).reduce((x, y) => x + y, 0)).toBe(10);
  });
});
