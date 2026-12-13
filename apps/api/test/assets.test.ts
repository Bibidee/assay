import { beforeEach, describe, expect, it } from 'vitest';
import { assetMeta, safeImageUrl, _clearAssetCacheForTests } from '../src/assets.js';
import { _clearMemoForTests } from '../src/services.js';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', WSOL = 'So11111111111111111111111111111111111111112', JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
let calls: string[][] = [];
const cl = (rows: any[]) => ({ cg: { tokensMulti: async (m: string[]) => { calls.push(m); return { tokens: rows.filter((r) => m.includes(r.mint)), meta: {} }; } } }) as any;
const rows = [{ mint: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6, imageUrl: 'https://coin-images.coingecko.com/u.png' }, { mint: WSOL, symbol: 'SOL', name: 'Wrapped SOL', decimals: 9, imageUrl: 'https://coin-images.coingecko.com/s.jpg' }, { mint: JUP, symbol: 'JUP', name: 'Jupiter', decimals: 6, imageUrl: 'http://insecure.example/j.png' }];
beforeEach(() => { calls = []; _clearAssetCacheForTests(); _clearMemoForTests(); });

describe('asset metadata', () => {
  it('resolves exact mints in ONE batched provider call, serves repeats from cache, and maps native SOL', async () => {
    const env = { NETWORK: 'mainnet' } as any;
    const r = await assetMeta(env, cl(rows), [USDC, 'SOL', JUP]);
    expect(calls).toHaveLength(1);
    expect(r.assets[USDC]).toMatchObject({ symbol: 'USDC', decimals: 6, source: 'coingecko' });
    expect(r.assets['SOL']).toMatchObject({ symbol: 'SOL', name: 'Solana', decimals: 9, source: 'native', imageUrl: 'https://coin-images.coingecko.com/s.jpg' });
    expect(r.assets[JUP]!.imageUrl).toBeNull(); // http image is rejected, initials fallback
    await assetMeta(env, cl(rows), [USDC, 'SOL']);
    expect(calls).toHaveLength(1);
  });
  it('rejects non-addresses; an unknown mint is unavailable, never guessed from a symbol; devnet describes only native SOL', async () => {
    await expect(assetMeta({ NETWORK: 'mainnet' } as any, cl(rows), ['USDC'])).rejects.toMatchObject({ code: 'BAD_MINT' });
    const r = await assetMeta({ NETWORK: 'mainnet' } as any, cl([]), [USDC]);
    expect(r.assets[USDC]).toMatchObject({ symbol: null, source: 'unavailable' });
    const d = await assetMeta({ NETWORK: 'devnet' } as any, cl(rows), [USDC, 'SOL']);
    expect(calls.length).toBe(1); expect(d.assets[USDC]!.source).toBe('unavailable'); expect(d.assets['SOL']!.symbol).toBe('SOL');
  });
  it('validates image URLs', () => { expect(safeImageUrl('https://a.b/c.png')).toBeTruthy(); for (const u of ['http://a.b/c.png', 'javascript:alert(1)', 'data:image/png;base64,AA', 'https://u:p@a.b/c', 'x'.repeat(600), 5]) expect(safeImageUrl(u)).toBeNull(); });
});
