import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { issue, authenticate } from '../src/auth.js';
import { createRequest, publicRequest, requestStatus } from '../src/requests.js';
import { createRule, listRules, registerDevice, inbox } from '../src/watch.js';
import { canonicalOf } from '../src/canonical.js';

const ADDR = '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc';
const SOL = 'So11111111111111111111111111111111111111112';
// One shared database, two deployments: this is the worst case for leakage. Neither deployment may see, accept or act on the other's rows.
const both = () => {
  const { DB, raw } = makeDb();
  const prod: any = { DB, APP_ENV: 'production', NETWORK: 'mainnet', FLAG_PAY: 'on', SESSION_SIGNING_SECRET: 'x'.repeat(40) };
  const judge: any = { DB, APP_ENV: 'judge', NETWORK: 'devnet', FLAG_PAY: 'on', SESSION_SIGNING_SECRET: 'x'.repeat(40) };
  return { prod, judge, raw, DB };
};
const req = (tok: string) => new Request('https://x/v1/me', { headers: { authorization: `Bearer ${tok}` } });

describe('network isolation (mainnet production vs devnet judge)', () => {
  it('a session issued by one network is rejected by the other, even with the same signing secret', async () => {
    const { prod, judge } = both();
    const j = await issue(judge, ADDR); const p = await issue(prod, ADDR);
    await expect(authenticate(prod, req(j.accessToken))).rejects.toMatchObject({ code: 'WRONG_NETWORK' });
    await expect(authenticate(judge, req(p.accessToken))).rejects.toMatchObject({ code: 'WRONG_NETWORK' });
    expect((await authenticate(prod, req(p.accessToken))).network).toBe('mainnet');
  });
  it('production never accepts a devnet payment request, and the judge never accepts a mainnet one (public view and merchant status)', async () => {
    const { prod, judge } = both();
    const sj: any = { address: ADDR, network: 'devnet' }, sp: any = { address: ADDR, network: 'mainnet' };
    const rj = await createRequest(judge, {} as any, sj, { mint: 'SOL', units: '10000000' });
    const rp = await createRequest(prod, {} as any, sp, { mint: 'SOL', units: '10000000' });
    await expect(publicRequest(prod, rj.publicId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(publicRequest(judge, rp.publicId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await publicRequest(judge, rj.publicId)).network).toBe('devnet');
    await expect(requestStatus(prod, { rpc: { call: async () => { throw new Error('must not reach RPC'); } } } as any, sp, rj.id)).rejects.toBeTruthy();
  });
  it('watch rules, devices and alerts of one network are invisible to the other', async () => {
    const { prod, judge } = both();
    const sj: any = { address: ADDR, network: 'devnet' }, sp: any = { address: ADDR, network: 'mainnet' };
    const cg: any = { cg: { tokenPrices: async () => ({ prices: [{ mint: SOL, priceE18: '1000000000000000000' }], liquidity: [], missing: [] }) } };
    await createRule(judge, cg, sj, { mint: SOL, metric: 'price_usd', direction: 'above', threshold: '5' });
    await registerDevice(judge, sj, { fcmToken: 'tok-judge', consent: true });
    expect((await listRules(prod, sp)).rules).toHaveLength(0);
    expect((await listRules(prod, sp)).pushDevices).toBe(0);
    expect((await listRules(judge, sj)).rules).toHaveLength(1);
    expect((await listRules(judge, sj)).pushDevices).toBe(1);
    expect((await inbox(prod, sp)).alerts).toHaveLength(0);
  });
  it('canonical mint identities are per network and never cross-resolved', () => {
    expect(canonicalOf('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'devnet')).toBeUndefined();
    expect(canonicalOf('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', 'mainnet')).toBeUndefined();
    expect(canonicalOf('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'devnet')).toBeUndefined();
  });
});
