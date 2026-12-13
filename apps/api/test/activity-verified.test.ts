import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { activity } from '../src/wallet-intel.js';

const W = '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc';
const cg = { walletTrades: async () => ({ trades: [] }), walletTransfers: async () => ({ transfers: [] }) } as any;

function seed() {
  const { DB, raw } = makeDb();
  const env = { DB, APP_ENV: 'production', NETWORK: 'mainnet' } as any;
  raw.prepare("INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,phase,created_at) VALUES ('i1',1,'mainnet',?,'pay','{}','{}','d','done',1)").run(W);
  const rcpt = (id: string, sig: string, verified: number, deviation: string | null, intent: string | null, request: string | null) =>
    raw.prepare("INSERT INTO tx_receipts (id,network,signature,finality,deltas,intent_id,request_id,created_at,verified,deviation) VALUES (?,?,?,?,?,?,?,?,?,?)").run(id, 'mainnet', sig, 'finalized', '[]', intent, request, Date.now(), verified, deviation);
  const req = (id: string, status: string) => raw.prepare("INSERT INTO payment_requests (id,public_id,network,merchant,recipient,mint,decimals,units,reference,status,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(id, 'p' + id, 'mainnet', W, W, 'M', 6, '1', 'ref' + id, status, 9e12, 1);
  return { env, rcpt, req };
}
const cats = async (env: any) => ((await activity(env, { cg } as any, W, 1)) as any).rows.map((r: any) => [r.signature, r.category]);

describe('wallet activity only labels authoritatively verified receipts as ASSAY-verified', () => {
  it('verified, deviation-free receipts are labelled', async () => {
    const { env, rcpt } = seed(); rcpt('r1', 'SIG_OK', 1, null, 'i1', null);
    expect(await cats(env)).toContainEqual(['SIG_OK', 'assay-verified']);
  });
  it('unverified and deviating receipts are not labelled', async () => {
    const { env, rcpt } = seed();
    rcpt('r1', 'SIG_UNVERIFIED', 0, null, 'i1', null);
    rcpt('r2', 'SIG_DEVIATED', 1, 'EFFECT_MISMATCH', 'i1', null);
    rcpt('r3', 'SIG_DEVIATED0', 0, 'EFFECT_MISMATCH', 'i1', null);
    expect(await cats(env)).toEqual([]);
  });
  it('merchant-side rows require a verified receipt for a paid request', async () => {
    const { env, rcpt, req } = seed();
    req('q1', 'paid'); req('q2', 'open'); req('q3', 'paid');
    rcpt('r1', 'SIG_PAID', 1, null, null, 'q1');
    rcpt('r2', 'SIG_OPEN', 1, null, null, 'q2');
    rcpt('r3', 'SIG_PAID_UNVERIFIED', 0, null, null, 'q3');
    expect(await cats(env)).toEqual([['SIG_PAID', 'assay-verified']]);
  });
});
