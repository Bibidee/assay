import { describe, expect, it } from 'vitest';
import { discover } from '../src/market.js';
import { providerImage, _clearAssetCacheForTests } from '../src/assets.js';

const M1 = 'LMFzmYL6y1FX8HsEmZ6yNKNzercBmtmpg2ZoLwuUboU', M2 = 'NV2RYH954Cv8Aa1jgq2AXePbgXopAWUJkF2MVn3bVYr';
const M3 = 'FAILFAILFAILFAILFAILFAILFAILFAILFAILFAILFAIL', M4 = 'FAIL2FAIL2FAIL2FAIL2FAIL2FAIL2FAIL2FAIL2FAIL2FAIL';
const pool = (a: string, base: string) => ({ address: a, name: 'X / SOL', dex: 'raydium', baseMint: base, quoteMint: 'So11111111111111111111111111111111111111112', reserveUsdE18: '1', volume24hUsdE18: '1', change24hBps: 5 });
const mk = (fail = false, a = M1, b = M2) => ({ cg: {
  trendingPools: async () => ({ pools: [pool('P1', a), pool('P2', b)], meta: { fetchedAtMs: 1 } }),
  tokensMulti: async (m: string[]) => { if (fail) throw new Error('429'); return { tokens: m.filter((x) => x === M1 || x === M3).map((x) => ({ mint: x, symbol: 'LMF', name: 'LMF Token', decimals: 6, imageUrl: 'https://coin-images.coingecko.com/a.png' })) }; },
} }) as any;

describe('discovery is enriched with exact-mint metadata (Home and Explore share it)', () => {
  it('rows carry the real image for their mint, and a mint with no image stays imageless (never a ticker guess)', async () => {
    _clearAssetCacheForTests();
    const r = await discover({ NETWORK: 'mainnet', APP_ENV: 'production' } as any, mk(), 'trending-a', 1);
    expect(r.pools[0]).toMatchObject({ symbol: 'LMF', imageUrl: 'https://coin-images.coingecko.com/a.png', metadataRetryable: false });
    expect(r.pools[1]!.imageUrl).toBeNull(); expect(r.pools[1]!.symbol).toBeNull();
    expect(r.referenceOnly).toBe(false);
  });
  it('a provider failure marks rows retryable instead of caching "no image"', async () => {
    _clearAssetCacheForTests();
    const r = await discover({ NETWORK: 'mainnet', APP_ENV: 'production' } as any, mk(true, M3, M4), 'trending-b', 1);
    expect(r.pools.every((p: any) => p.metadataRetryable && p.imageUrl === null)).toBe(true);
  });
  it('the judge feed is labelled mainnet reference-only but still shows logos', async () => {
    _clearAssetCacheForTests();
    const r = await discover({ NETWORK: 'devnet', APP_ENV: 'judge' } as any, mk(), 'trending-c', 1);
    expect(r.referenceOnly).toBe(true); expect(r.referenceNote).toMatch(/Mainnet reference/); expect(r.pools[0]!.imageUrl).toMatch(/^https:/);
  });
  it('issuer images arrive as {thumb, small, large} or a string', () => {
    expect(providerImage({ thumb: 'https://x/t.png', small: 'https://x/s.png', large: 'https://x/l.png' })).toBe('https://x/s.png');
    expect(providerImage('https://x/a.png')).toBe('https://x/a.png');
    expect(providerImage({})).toBeNull(); expect(providerImage('http://insecure/a.png')).toBeNull(); expect(providerImage(null)).toBeNull();
  });
});
