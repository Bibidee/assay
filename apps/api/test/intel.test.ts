import { describe, expect, it } from 'vitest';
import { chart, intel } from '../src/intel.js';
import { _clearMemoForTests } from '../src/services.js';

const MINT = 'So11111111111111111111111111111111111111112';
const DEV = 'Vote111111111111111111111111111111111111111';
const POOL = 'Stake11111111111111111111111111111111111111';
const meta = { fetchedAtMs: Date.now() };
const pool = { address: POOL, dex: 'raydium', baseMint: MINT, quoteMint: 'x', reserveUsdE18: '5000000000000000000000', volume24hUsdE18: '1000000000000000000000', buys24h: 3, sells24h: 2, change1hBps: 120, change24hBps: -350, createdAt: '2026-01-01', baseTokenPriceUsdE18: null, fdvUsdE18: null, volume1hUsdE18: null };
function client(over: any = {}) {
  return {
    cg: {
      tokenPools: async () => ({ pools: [pool], meta }),
      topHoldersN: async () => ({ holders: [{ rank: 1, address: POOL, pctBps: 3000, label: 'LP', valueUsd: 1 }, { rank: 2, address: 'someone', pctBps: 500, label: null, valueUsd: null }], sourceTime: '2026-12-12T00:00:00Z', meta }),
      tokenDeveloper: async () => ({ developerAddress: DEV, developerPct: 4, meta }),
      tokenTrades: async () => ({ trades: [], meta }),
      walletTrades: async () => ({ trades: [], meta }),
      ohlcv: async () => ({ candles: [{ t: 1, o: 1, h: 2, l: 0.5, c: 1.5, v: 10 }, { t: 2, o: NaN, h: 1, l: 1, c: 1, v: 1 }], meta }),
      ...over.cg,
    },
    rpc: { holdingPct: async () => ({ pct: 4.2 }), ...over.rpc },
  } as any;
}
const env: any = { NETWORK: 'mainnet', APP_ENV: 'test' };

describe('market intelligence', () => {
  it('keeps provenance, excludes only recognised LP, flags unattributed developer as unknown', async () => {
    _clearMemoForTests();
    const r: any = await intel(env, client({ cg: { tokenDeveloper: async () => ({ developerAddress: null, developerPct: null, meta }) } }), MINT);
    expect(r.attribution).toBe('Data provided by CoinGecko');
    expect(r.holders.rawTop10Bps).toBe(3500);
    expect(r.holders.adjustedTop10Bps).toBe(500);
    expect(r.developer.status).toBe('unknown');
  });
  it('reports developer holding discrepancy and degrades gracefully when providers fail', async () => {
    _clearMemoForTests();
    const r: any = await intel(env, client({ rpc: { holdingPct: async () => ({ pct: 30 }) }, cg: { walletTrades: async () => { throw new Error('boom'); }, tokenTrades: async () => { throw new Error('x'); } } }), MINT);
    expect(r.developer.status).toBe('attributed');
    expect(r.developer.holding.material).toBe(true);
    expect(r.developer.sales24h.status).toBe('unavailable');
    expect(r.gaps).toContain('trades');
  });
  it('never turns an unreachable provider into zero', async () => {
    _clearMemoForTests();
    const r: any = await intel(env, client({ cg: { topHoldersN: async () => { throw new Error('down'); }, tokenDeveloper: async () => { throw new Error('down'); } } }), MINT);
    expect(r.holders.status).toBe('unavailable');
    expect(r.developer.status).toBe('unavailable');
  });
  it('chart drops malformed candles, rejects bad range, reports no-pool', async () => {
    _clearMemoForTests();
    const ok: any = await chart(env, client(), MINT, '24h');
    expect(ok.status).toBe('ok'); expect(ok.candles).toHaveLength(1);
    await expect(chart(env, client(), MINT, '9y')).rejects.toThrow();
    _clearMemoForTests();
    const np: any = await chart(env, client({ cg: { tokenPools: async () => ({ pools: [], meta }) } }), MINT, '7d');
    expect(np.status).toBe('no-pool');
  });
});
