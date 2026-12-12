import { describe, expect, it } from 'vitest';
import { buildActivity, portfolioInsights } from '../src/wallet-intel.js';

describe('wallet activity categories', () => {
  it('lists each signature once; ASSAY-verified beats indexed swap beats transfer', () => {
    const rows = buildActivity({
      verified: new Map([['S1', { time: '2026-12-12T10:00:00Z', summary: 'v' }]]),
      trades: [{ txHash: 'S1', blockTime: '2026-12-12T10:00:00Z', fromToken: 'a', toToken: 'b', kind: 'buy', volumeUsd: 5 }, { txHash: 'S2', blockTime: '2026-12-12T11:00:00Z', fromToken: 'a', toToken: 'b', kind: 'buy', volumeUsd: 7 }],
      transfers: [{ txHash: 'S2', direction: 'out', tokenAddress: 'a', amount: '1', blockTime: '2026-12-12T11:00:00Z', usd: 1 }, { txHash: 'S3', direction: 'in', tokenAddress: 'a', amount: '2', blockTime: '2026-12-12T09:00:00Z', usd: null }],
    });
    expect(rows.map((r) => [r.signature, r.category])).toEqual([['S2', 'indexed-swap'], ['S1', 'assay-verified'], ['S3', 'indexed-transfer']]);
  });
});
describe('portfolio insights', () => {
  it('never counts an unpriced holding as zero and says the total is a lower bound', () => {
    const r = portfolioInsights([{ mint: 'A', valueUsd: 100 }, { mint: 'B', valueUsd: null }], new Map(), null);
    expect(r.complete).toBe(false); expect(r.unpricedCount).toBe(1); expect(r.totalKnownUsd).toBe(100);
    expect(r.insights.some((i) => i.id === 'partial-pricing')).toBe(true);
  });
  it('flags concentration and thin liquidity only from data', () => {
    const r = portfolioInsights([{ mint: 'A', valueUsd: 900 }, { mint: 'B', valueUsd: 100 }], new Map([['A', 10_000], ['B', null]]), null);
    expect(r.insights.map((i) => i.id).sort()).toEqual(['concentration', 'thin-liquidity']);
    const none = portfolioInsights([{ mint: 'A', valueUsd: 10 }], new Map([['A', 1e9]]), null);
    expect(none.insights).toEqual([]);
  });
  it('empty portfolio has no invented observations', () => {
    expect(portfolioInsights([], new Map(), null)).toMatchObject({ totalKnownUsd: 0, complete: true, insights: [] });
  });
});
