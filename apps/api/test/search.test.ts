import { describe, expect, it } from 'vitest';
import { buildCandidates, matchScore, searchTokens } from '../src/search.js';
import { canonicalBySymbol, canonicalOf } from '../src/canonical.js';
import { _clearMemoForTests } from '../src/services.js';
import { _clearAssetCacheForTests } from '../src/assets.js';

const WSOL = 'So11111111111111111111111111111111111111112', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const FAKE = 'FakeUSDC11111111111111111111111111111111111', TWO = 'TwoTwoTwoTwoTwoTwoTwoTwoTwoTwoTwoTwoTwoTwoT', JUNK = 'JunkJunkJunkJunkJunkJunkJunkJunkJunkJunkJunk';
const img = (s: string) => `https://coin-images.coingecko.com/${s}.png`;
const M = (mint: string, symbol: string, name: string): any => ({ mint, symbol, name, decimals: 6, imageUrl: img(symbol), source: 'coingecko' });
const meta: Record<string, any> = { [WSOL]: M(WSOL, 'SOL', 'Wrapped SOL'), [USDC]: M(USDC, 'USDC', 'USD Coin'), [USDT]: M(USDT, 'USDT', 'Tether USD'), [FAKE]: M(FAKE, 'USDC', 'USD Coin (fake)'), [TWO]: M(TWO, 'TWO', 'Two'), [JUNK]: { mint: JUNK, symbol: null, name: null, decimals: null, imageUrl: null, source: 'unavailable' } };
const pool = (n: string, b: string, q: string, r: string, a = n): any => ({ address: a, name: n, dex: 'raydium', baseMint: b, quoteMint: q, reserveUsdE18: r });

describe('token search', () => {
  it('canonical registry is per network: a mainnet mint is not canonical on devnet and vice versa', () => {
    expect(canonicalOf(USDC, 'mainnet')?.symbol).toBe('USDC'); expect(canonicalOf(USDC, 'devnet')).toBeUndefined();
    expect(canonicalOf('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', 'devnet')?.symbol).toBe('USDC');
    expect(canonicalBySymbol('sol', 'mainnet').map((c) => c.mainnet)).toEqual(expect.arrayContaining([WSOL]));
  });
  it('symbol match scoring: exact beats prefix beats contains; short queries do not match by containment', () => {
    expect(matchScore('usdc', 'USDC', 'x').score).toBeGreaterThan(matchScore('usd', 'USDC', 'x').score);
    expect(matchScore('us', 'XUSDC', 'x').score).toBe(0);
  });
  it('USDC: canonical first, an impersonator with the same symbol is kept, labelled unverified-by-registry and counted', () => {
    const pools = [pool('USDC / SOL', USDC, WSOL, '9000000000000000000000000'), pool('USDC / SOL', FAKE, WSOL, '5000000000000000000000'), pool('JUNK / SOL', JUNK, WSOL, '1')];
    const c = buildCandidates('USDC', 'mainnet', pools, meta, canonicalBySymbol('USDC', 'mainnet'));
    expect(c[0]).toMatchObject({ mint: USDC, identity: 'canonical', symbol: 'USDC' });
    const fake = c.find((x) => x.mint === FAKE)!;
    expect(fake.identity).toBe('provider'); expect(fake.identityNote).toMatch(/not an endorsement/); expect(c.every((x) => x.sameSymbolCount === 2)).toBe(true);
    expect(c.some((x) => x.mint === JUNK)).toBe(false); // unrelated pool token with no metadata does not match the query
  });
  it('SOL: results are SOL tokens, never the unrelated base tokens of SOL-quoted pools', () => {
    const pools = [pool('TWO / SOL', TWO, WSOL, '100'), pool('USDC / SOL', USDC, WSOL, '200')];
    const c = buildCandidates('SOL', 'mainnet', pools, meta, canonicalBySymbol('SOL', 'mainnet'));
    expect(c.every((x) => x.mint === WSOL || x.mint === 'SOL')).toBe(true);
    expect(c.find((x) => x.mint === WSOL)).toMatchObject({ identity: 'canonical' });
  });
  it('a nonexistent query yields no candidates, and unknown metadata is labelled unavailable rather than a question mark', () => {
    expect(buildCandidates('zzzzqq', 'mainnet', [pool('TWO / SOL', TWO, WSOL, '1')], meta, [])).toEqual([]);
    const c = buildCandidates('two', 'mainnet', [pool('TWO / SOL', TWO, WSOL, '1')], { ...meta, [TWO]: { ...meta[TWO], source: 'unavailable', symbol: null, name: null } }, []);
    expect(c).toEqual([]); // no resolvable symbol/name = not matched; exact-mint search is the way to find it
  });
  it('devnet: only the devnet registry is canonical; mainnet pool results are marked reference-only', () => {
    const c = buildCandidates('USDC', 'devnet', [pool('USDC / SOL', USDC, WSOL, '9')], meta, canonicalBySymbol('USDC', 'devnet'));
    expect(c[0]).toMatchObject({ mint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', identity: 'canonical' });
    expect(c.find((x) => x.mint === USDC)).toMatchObject({ identity: 'provider', referenceOnly: true });
  });
  it('rapid different queries do not share cache entries (key includes the normalised query and network)', async () => {
    _clearMemoForTests(); _clearAssetCacheForTests();
    const asked: string[] = [];
    const c = { cg: { searchPools: async (q: string) => { asked.push(q); return { pools: [], meta: {} }; }, tokensMulti: async () => ({ tokens: [], meta: {} }) } } as any;
    const env = { NETWORK: 'mainnet' } as any;
    await Promise.all([searchTokens(env, c, 'SOL'), searchTokens(env, c, 'usdc'), searchTokens(env, c, 'sol')]);
    expect(asked.sort()).toEqual(['SOL', 'usdc']); // 'SOL' and 'sol' share one entry, 'usdc' has its own
  });
  it('exact mint search resolves a canonical mint with its registry identity', async () => {
    _clearMemoForTests(); _clearAssetCacheForTests();
    const c = { cg: { tokenInfo: async () => ({ info: undefined, meta: {} }), tokenPools: async () => ({ pools: [], meta: {} }), tokensMulti: async (m: string[]) => ({ tokens: m.map((x) => ({ mint: x, symbol: 'USDC', name: 'USD Coin', decimals: 6, imageUrl: img('u') })), meta: {} }) } } as any;
    const r = await searchTokens({ NETWORK: 'mainnet' } as any, c, USDC);
    expect(r.candidates[0]).toMatchObject({ mint: USDC, identity: 'canonical', matchedBy: 'mint', symbol: 'USDC' });
  });
});
