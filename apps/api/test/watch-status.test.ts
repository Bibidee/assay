import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { createRule, ruleStatus } from '../src/watch.js';

const SOL = 'So11111111111111111111111111111111111111112', TYPO = 'So1111111111111111111111111111111111111112';
const ADDR = '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc';
const r = (o: any) => ({ direction: 'above', threshold: '58100000000000000000', last_value: null, last_error: null, last_fired_at: null, armed: 1, ...o });

describe('watch rule honesty', () => {
  it('states exactly why no alert has fired', () => {
    expect(ruleStatus(r({}))).toBe('awaiting-first-evaluation');
    expect(ruleStatus(r({ last_value: '58216706219397918438' }))).toBe('condition-already-met'); // above 58.10 while price is 58.2167: needs a NEW crossing
    expect(ruleStatus(r({ last_value: '57000000000000000000' }))).toBe('watching');
    expect(ruleStatus(r({ direction: 'below', threshold: '58000000000000000000', last_value: '58216706219397918438' }))).toBe('watching');
    expect(ruleStatus(r({ last_error: 'NO_DATA' }))).toBe('no-data');
    expect(ruleStatus(r({ last_value: '59000000000000000000', armed: 0, last_fired_at: 1 }))).toBe('fired');
  });
  it('refuses a rule on an address CoinGecko has no price for (the mistyped-mint case) and accepts a real one', async () => {
    const { DB } = makeDb(); const env = { DB, NETWORK: 'devnet' } as any; const s = { address: ADDR, network: 'devnet' } as any;
    const c = { cg: { tokenPrices: async (m: string[]) => ({ prices: m[0] === SOL ? [{ mint: SOL, priceE18: '58216706219397918438' }] : [], liquidity: [], missing: m }) } } as any;
    await expect(createRule(env, c, s, { mint: TYPO, metric: 'price_usd', direction: 'above', threshold: '58.1' })).rejects.toMatchObject({ code: 'NO_PRICE_DATA' });
    const ok: any = await createRule(env, c, s, { mint: SOL, metric: 'price_usd', direction: 'above', threshold: '58.1' });
    expect(ok.currentValue).toBe('58216706219397918438');
    await expect(createRule(env, { cg: { tokenPrices: async () => { throw new Error('429'); } } } as any, s, { mint: SOL, metric: 'price_usd', direction: 'above', threshold: '60' })).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
  });
});
