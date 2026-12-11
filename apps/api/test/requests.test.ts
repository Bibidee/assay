import { describe, expect, it } from 'vitest';
import { makeDb } from './d1shim.js';
import { createRequest, requestStatus, publicReceipt } from '../src/requests.js';
import { createGroup, getGroup, recordRoundupFor } from '../src/groups.js';

const MERCHANT = '4Nd1mYQq3PgGk8bLwTz2VxHcRu7JsE9fAoKtDiXnB5Wc';
const PAYER = '7AsusUMVLp3xCmzfKL91bcL7tDhqNZFHwb3heYmt2nVr';
const mk = () => { const { DB, raw } = makeDb(); const env: any = { DB, APP_ENV: 'production', NETWORK: 'mainnet', FLAG_PAY: 'on' }; const s: any = { address: MERCHANT, network: 'mainnet' }; return { env, s, raw }; };

/** Fake chain: one signature that moved `lamports` to the merchant, containing `keys`, at `blockTime`. */
const chain = (opts: { reference: string; lamports: number; blockTime: number; includeRef?: boolean; status?: string }) => ({
  rpc: {
    async call(method: string) {
      if (method === 'getSignaturesForAddress') return [{ signature: 'SIG1', err: null }];
      if (method === 'getSignatureStatuses') return { value: [{ confirmationStatus: opts.status ?? 'finalized', err: null }] };
      if (method === 'getTransaction') return { slot: 1, blockTime: opts.blockTime, transaction: { message: { accountKeys: [PAYER, MERCHANT, ...(opts.includeRef === false ? [] : [opts.reference])] } }, meta: { err: null, fee: 5000, preBalances: [10_000_000, 1_000_000, 0], postBalances: [10_000_000 - opts.lamports - 5000, 1_000_000 + opts.lamports, 0], preTokenBalances: [], postTokenBalances: [] } };
      throw new Error('unexpected ' + method);
    },
  },
}) as any;
const reqRow = (raw: any, id: string) => raw.prepare('SELECT status,reference,expires_at FROM payment_requests WHERE id=?').get(id);

describe('regression: merchant request settlement', () => {
  it('SOL payment with exact amount, reference, in time → paid, receipt public, link per network', async () => {
    const { env, s, raw } = mk(); const r = await createRequest(env, {} as any, s, { mint: 'SOL', units: '50000000' });
    expect(r.link.startsWith('assay://pay/')).toBe(true); expect((r as any).httpsLink).toBeUndefined();
    const ref = reqRow(raw, r.id);
    const st = await requestStatus(env, chain({ reference: ref.reference, lamports: 50_000_000, blockTime: Math.floor(Date.now() / 1000) }), s, r.id);
    expect(st.status).toBe('paid');
    expect((await publicReceipt(env, 'SIG1')).explorer).toContain('explorer.solana.com');
  });
  it('payment landing after expiry is never marked paid', async () => {
    const { env, s, raw } = mk(); const r = await createRequest(env, {} as any, s, { mint: 'SOL', units: '50000000' });
    const ref = reqRow(raw, r.id); raw.prepare('UPDATE payment_requests SET expires_at=? WHERE id=?').run(Date.now() - 600_000, r.id);
    const st = await requestStatus(env, chain({ reference: ref.reference, lamports: 50_000_000, blockTime: Math.floor(Date.now() / 1000) }), s, r.id);
    expect(st.status).toBe('expired'); expect((st as any).exception).toBe('PAID_AFTER_EXPIRY');
  });
  it('wrong amount or missing reference is an exception, not paid', async () => {
    const { env, s, raw } = mk(); const r = await createRequest(env, {} as any, s, { mint: 'SOL', units: '50000000' });
    const ref = reqRow(raw, r.id).reference; const now = Math.floor(Date.now() / 1000);
    expect((await requestStatus(env, chain({ reference: ref, lamports: 49_999_999, blockTime: now }), s, r.id)).status).toBe('waiting');
    expect((await requestStatus(env, chain({ reference: ref, lamports: 50_000_000, blockTime: now, includeRef: false }), s, r.id)).status).toBe('waiting');
    expect(reqRow(raw, r.id).status).toBe('open');
  });
  it('bill split: exact shares, paid share syncs from chain, group totals follow', async () => {
    const { env, s, raw } = mk();
    const g = await createGroup(env, {} as any, s, { title: 'Dinner', mint: 'SOL', totalUnits: '100000001', members: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] });
    expect(g.shares.map((x: any) => BigInt(x.units)).reduce((a: bigint, b: bigint) => a + b, 0n)).toBe(100000001n);
    const first = g.shares[0]; const ref = reqRow(raw, first.requestId).reference;
    const v = await getGroup(env, chain({ reference: ref, lamports: Number(first.units), blockTime: Math.floor(Date.now() / 1000) }), s, g.id);
    expect(v.shares.find((x: any) => x.shareId === first.shareId).status).toBe('paid');
    expect(BigInt(v.paidUnits)).toBe(BigInt(first.units));
    expect(raw.prepare("SELECT status FROM group_shares WHERE id=?").get(first.shareId).status).toBe('paid');
  });
  it('round-ups only come from confirmed, verified USDC payments and never double count', async () => {
    const { env, s, raw } = mk(); const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const intent = { id: 'i1', operation: 'pay-direct', amountUnits: '4250000', input: { mint: USDC, decimals: 6 } };
    raw.prepare("INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,phase,created_at) VALUES ('i1',2,'mainnet',?,'pay-direct','{}',?, 'd','prepared',1)").run(MERCHANT, JSON.stringify({ intent }));
    raw.prepare("INSERT INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at) VALUES ('a1','i1',2,'mainnet','SIGX','submitted',1,1)").run();
    await expect(recordRoundupFor(env, s, 'SIGX')).rejects.toMatchObject({ code: 'NOT_VERIFIED' });
    raw.prepare("UPDATE attempts SET state='finalized' WHERE id='a1'").run();
    // Finalized on chain but no persisted verified verdict: still no round-up (confirmation alone never creates one).
    raw.prepare("INSERT INTO tx_receipts (id,network,signature,finality,deltas,created_at,address,verified) VALUES ('r1','mainnet','SIGX','finalized','[]',1,?,0)").run(MERCHANT);
    await expect(recordRoundupFor(env, s, 'SIGX')).rejects.toMatchObject({ code: 'NOT_VERIFIED' });
    raw.prepare("UPDATE tx_receipts SET verified=1 WHERE id='r1'").run();
    const a = await recordRoundupFor(env, s, 'SIGX'); expect(a).toMatchObject({ recorded: true, suggestionUnits: '750000' });
    expect(await recordRoundupFor(env, s, 'SIGX')).toMatchObject({ recorded: false, duplicate: true });
  });
});
