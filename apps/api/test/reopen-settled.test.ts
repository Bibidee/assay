import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { assertRequestPayable } from '../src/intents.js';

const M = '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc';
const intent = (over: any = {}) => ({ operation: 'pay-direct', reference: 'REFX', recipient: M, amountUnits: '10000000', input: { mint: 'SOL' }, ...over }) as any;
const setup = (status: string, expiresIn = 600_000) => {
  const { DB, raw } = makeDb();
  raw.prepare("INSERT INTO payment_requests (id,public_id,network,merchant,recipient,mint,decimals,units,reference,status,finality,expires_at,created_at) VALUES ('r1','p1','mainnet',?,?,'SOL',9,'10000000','REFX',?, 'processed',?,1)").run(M, M, status, Date.now() + expiresIn);
  return { DB } as any;
};
const env = (x: any) => ({ DB: x.DB, NETWORK: 'mainnet', APP_ENV: 'production' }) as any;

describe('reopening a payment request that is already settled, expired or altered', () => {
  it('an open request is payable', async () => { await expect(assertRequestPayable(env(setup('open')), intent())).resolves.toBeUndefined(); });
  it('a request that is already paid cannot be paid again', async () => { await expect(assertRequestPayable(env(setup('paid')), intent())).rejects.toMatchObject({ code: 'REQUEST_NOT_OPEN' }); });
  it('an expired request cannot be paid', async () => { await expect(assertRequestPayable(env(setup('open', -1000)), intent())).rejects.toMatchObject({ code: 'REQUEST_EXPIRED' }); });
  it('a different amount or recipient is rejected', async () => {
    await expect(assertRequestPayable(env(setup('open')), intent({ amountUnits: '20000000' }))).rejects.toMatchObject({ code: 'REQUEST_MISMATCH' });
    await expect(assertRequestPayable(env(setup('open')), intent({ recipient: 'Other1111111111111111111111111111111111111' }))).rejects.toMatchObject({ code: 'REQUEST_MISMATCH' });
  });
});

import { cleanText } from '../src/requests.js';
describe('ported hardening (reviewed against the read-only TALLY reference)', () => {
  it('paying your own request is refused before anything is prepared', async () => {
    await expect(assertRequestPayable(env(setup('open')), intent({ signer: M }))).rejects.toMatchObject({ code: 'SELF_PAYMENT' });
  });
  it('bidi/control characters cannot disguise a payment purpose', () => {
    expect(cleanText('Coffee ‮tnemyap‬​\n  shop')).toBe('Coffee tnemyap shop');
  });
});
