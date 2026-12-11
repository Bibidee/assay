import { describe, expect, it } from 'vitest';
import { Keypair, MessageV0, SystemProgram, VersionedTransaction, PublicKey } from '@solana/web3.js';
import { sha256Hex } from '@assay/decision';
import { makeDb } from './d1shim.js';
import { submitSigned, reportSignature, statusOf, prepareIntent } from '../src/intents.js';

const payer = Keypair.generate(); const merchant = Keypair.generate(); const ref = Keypair.generate().publicKey.toBase58();
const s: any = { address: payer.publicKey.toBase58(), network: 'mainnet' };
const mkTx = (lamports: number, sign = true) => {
  const ix = SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: merchant.publicKey, lamports });
  const msg = MessageV0.compile({ payerKey: payer.publicKey, instructions: [ix], recentBlockhash: Keypair.generate().publicKey.toBase58() });
  const tx = new VersionedTransaction(msg); if (sign) tx.sign([payer]);
  return { tx, b64: Buffer.from(tx.serialize()).toString('base64'), digest: sha256Hex(tx.message.serialize()) };
};
const setup = () => { const { DB, raw } = makeDb(); return { env: { DB, APP_ENV: 'production', NETWORK: 'mainnet' } as any, raw }; };
const addIntent = (raw: any, id: string, rev: number, digest: string, reference: string | null, phase = 'prepared', op = 'pay-direct') => raw.prepare("INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,message_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(id, rev, 'mainnet', s.address, op, '{}', JSON.stringify({ intent: { id, operation: op, amountUnits: '1000', recipient: merchant.publicKey.toBase58(), reference, input: { mint: 'SOL', decimals: 9 } }, expectedEffects: {}, lastValidBlockHeight: 100 }), 'env-' + id + rev, digest, Date.now() + 60_000, phase, 1);
const okRpc = (sent: string[] = []) => ({ rpc: { call: async (m: string, p: any[]) => { if (m === 'sendTransaction') { sent.push(p[0]); return 'x'; } throw new Error('unexpected ' + m); } } }) as any;

describe('regression: duplicate payment across separate intents', () => {
  it('a second intent cannot broadcast against a payment reference that already has a live attempt', async () => {
    const { env, raw } = setup(); const a = mkTx(1000); const b = mkTx(1001);
    addIntent(raw, 'iA', 2, a.digest, ref); addIntent(raw, 'iB', 2, b.digest, ref);
    const sent: string[] = [];
    expect((await submitSigned(env, okRpc(sent), s, { intentId: 'iA', revision: 2, signedTransaction: a.b64 })).state).toBe('submitted');
    await expect(submitSigned(env, okRpc(sent), s, { intentId: 'iB', revision: 2, signedTransaction: b.b64 })).rejects.toMatchObject({ code: 'REFERENCE_IN_USE' });
    expect(sent.length).toBe(1);
  });
  it('replaying the same signed bytes for the same intent is an idempotent no-op', async () => {
    const { env, raw } = setup(); const a = mkTx(1000); addIntent(raw, 'iA', 2, a.digest, ref); const sent: string[] = [];
    await submitSigned(env, okRpc(sent), s, { intentId: 'iA', revision: 2, signedTransaction: a.b64 });
    expect(await submitSigned(env, okRpc(sent), s, { intentId: 'iA', revision: 2, signedTransaction: a.b64 })).toMatchObject({ duplicate: true });
  });
  it('a failed attempt frees the reference for a fresh intent', async () => {
    const { env, raw } = setup(); const a = mkTx(1000); const b = mkTx(1001);
    addIntent(raw, 'iA', 2, a.digest, ref); addIntent(raw, 'iB', 2, b.digest, ref);
    await submitSigned(env, okRpc(), s, { intentId: 'iA', revision: 2, signedTransaction: a.b64 });
    raw.prepare("UPDATE attempts SET state='failed' WHERE intent_id='iA'").run();
    expect((await submitSigned(env, okRpc(), s, { intentId: 'iB', revision: 2, signedTransaction: b.b64 })).state).toBe('submitted');
  });
});

describe('regression: reported signatures are verified against the reviewed message', () => {
  const rpcFor = (onChainB64: string, feePayerDelta = -1005000) => ({ rpc: { call: async (m: string, p: any[]) => {
    if (m === 'getSignatureStatuses') return { value: [{ confirmationStatus: 'finalized', err: null }] };
    if (m === 'getTransaction') return { slot: 1, blockTime: 1, transaction: (p[1] as any).encoding === 'base64' ? [onChainB64, 'base64'] : { message: { accountKeys: [s.address, merchant.publicKey.toBase58()] } }, meta: { err: null, fee: 5000, preBalances: [5_000_000, 0], postBalances: [5_000_000 + feePayerDelta, 1_000], preTokenBalances: [], postTokenBalances: [] } };
    throw new Error('unexpected ' + m);
  } } }) as any;
  it('an unrelated on-chain transaction is NOT verified and the reported attempt is rejected', async () => {
    const { env, raw } = setup(); const reviewed = mkTx(1000); const other = mkTx(999_999);
    addIntent(raw, 'iA', 2, reviewed.digest, null);
    await reportSignature(env, rpcFor(other.b64), s, { intentId: 'iA', revision: 2, signature: 'S'.repeat(88) });
    const st = await statusOf(env, rpcFor(other.b64), s, 'iA');
    expect(st.verified).toBe(false); expect(st.deviation).toContain('not the message you reviewed'); expect(st.status).toBe('rejected');
    expect(raw.prepare("SELECT state FROM attempts WHERE intent_id='iA'").get().state).toBe('rejected');
  });
  it('the reviewed message on chain is verified', async () => {
    const { env, raw } = setup(); const reviewed = mkTx(1000);
    addIntent(raw, 'iA', 2, reviewed.digest, null);
    await reportSignature(env, rpcFor(reviewed.b64), s, { intentId: 'iA', revision: 2, signature: 'S'.repeat(88) });
    const st = await statusOf(env, rpcFor(reviewed.b64), s, 'iA');
    expect(st.deviation).toBeUndefined(); expect(st.verified).toBe(true);
  });
});

describe('regression: reviewed digest must match the persisted current revision', () => {
  it('a stale or missing reviewed digest is refused before any evaluation', async () => {
    const { env, raw } = setup(); addIntent(raw, 'iA', 1, 'd', null, 'evaluated');
    await expect(prepareIntent(env, {} as any, s, 'iA', [], 'not-the-digest')).rejects.toMatchObject({ code: 'STALE_REVIEW' });
    await expect(prepareIntent(env, {} as any, s, 'iA', [], undefined)).rejects.toMatchObject({ code: 'STALE_REVIEW' });
  });
});
void PublicKey;
