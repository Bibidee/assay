import { describe, expect, it } from 'vitest';
import { Keypair, MessageV0, SystemProgram, VersionedTransaction, PublicKey } from '@solana/web3.js';
import { sha256Hex } from '@assay/decision';
import { makeDb } from './d1shim.js';
import { packExp } from '../src/expect.js';
import { coreDigest, decodeMessage, LIGHTHOUSE_PROGRAM, DEFAULT_ALLOWED_PROGRAMS } from '@assay/transactions';
import { TransactionInstruction } from '@solana/web3.js';
import { submitSigned, reportSignature, statusOf, prepareIntent } from '../src/intents.js';

const payer = Keypair.generate(); const merchant = Keypair.generate(); const ref = Keypair.generate().publicKey.toBase58();
const s: any = { address: payer.publicKey.toBase58(), network: 'mainnet' };
const mkTx = (lamports: number, sign = true) => {
  const ix = SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: merchant.publicKey, lamports });
  const msg = MessageV0.compile({ payerKey: payer.publicKey, instructions: [ix], recentBlockhash: Keypair.generate().publicKey.toBase58() });
  const tx = new VersionedTransaction(msg); if (sign) tx.sign([payer]);
  return { tx, b64: Buffer.from(tx.serialize()).toString('base64'), digest: sha256Hex(tx.message.serialize()) };
};
const SPEC = { watch: [{ label: 'userSol', address: s.address }], tokens: [], sol: { label: 'userSol', maxDebitExFees: '1000000', minGain: '0' } };
const baseCalls = (m: string, p: any[], bal = 10_000_000_000) => { if (m === 'getMultipleAccounts') return { value: (p[0] as string[]).map(() => ({ lamports: bal, data: {} })) }; if (m === 'simulateTransaction') return { value: { err: null, logs: [], unitsConsumed: 1, accounts: ((p[1] as any).accounts.addresses as string[]).map(() => ({ lamports: bal, data: {} })) } }; return undefined; };
const setup = () => { const { DB, raw } = makeDb(); return { env: { DB, APP_ENV: 'production', NETWORK: 'mainnet' } as any, raw }; };
const addIntent = (raw: any, id: string, rev: number, digest: string, reference: string | null, phase = 'prepared', op = 'pay-direct') => raw.prepare("INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,message_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(id, rev, 'mainnet', s.address, op, '{}', JSON.stringify({ intent: { id, operation: op, amountUnits: '1000', recipient: merchant.publicKey.toBase58(), reference, input: { mint: 'SOL', decimals: 9 } }, expectedEffects: { simSpec: SPEC }, lastValidBlockHeight: 100 }), 'env-' + id + rev, digest, Date.now() + 60_000, phase, 1);
const okRpc = (sent: string[] = []) => ({ rpc: { call: async (m: string, p: any[]) => { const b = baseCalls(m, p); if (b) return b; if (m === 'sendTransaction') { sent.push(p[0]); return 'x'; } throw new Error('unexpected ' + m); } } }) as any;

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
  const rpcFor = (onChainB64: string, feePayerDelta = -6000) => ({ rpc: { call: async (m: string, p: any[]) => {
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

describe('regression: wallet-modified (Lighthouse-guarded) signed messages', () => {
  const BH = Keypair.generate().publicKey.toBase58();
  const transfer = (to = merchant.publicKey, lamports = 1000) => SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: to, lamports });
  const guardIx = (writable = false, acct = payer.publicKey) => new TransactionInstruction({ programId: new PublicKey(LIGHTHOUSE_PROGRAM), keys: [{ pubkey: acct, isSigner: false, isWritable: writable }], data: Buffer.from([5, 1, 2, 3]) });
  const build = (ixs: TransactionInstruction[], bh = BH) => { const msg = MessageV0.compile({ payerKey: payer.publicKey, instructions: ixs, recentBlockhash: bh }); const tx = new VersionedTransaction(msg); tx.sign([payer]); return { b64: Buffer.from(tx.serialize()).toString('base64'), digest: sha256Hex(tx.message.serialize()) }; };
  const exp = { user: s.address, allowedPrograms: DEFAULT_ALLOWED_PROGRAMS, mints: [], maxSystemTransferLamports: 0n, maxRouteInstructions: 1, maxComputeUnitPriceMicroLamports: 1_000_000n, directSol: { recipient: merchant.publicKey.toBase58(), lamports: 1000n } };
  const seed = (raw: any) => {
    const reviewed = build([transfer()]); addIntent(raw, 'iA', 2, reviewed.digest, null);
    const m = decodeMessage(VersionedTransaction.deserialize(Buffer.from(reviewed.b64, 'base64')).message.serialize(), []);
    raw.prepare("UPDATE intents SET core_digest=?, blockhash=?, expectations=? WHERE id='iA'").run(coreDigest(m), BH, packExp(exp as any));
    return reviewed;
  };
  const rpc = (o: { simErr?: unknown; sendErrs?: string[]; postLamports?: number } = {}) => { const sent: string[] = []; let sims = 0; const errs = [...(o.sendErrs ?? [])]; return { sent, sims: () => sims, c: { rpc: { call: async (m: string, p: any[]) => {
    if (m === 'simulateTransaction') { sims++; return { value: { err: o.simErr ?? null, logs: [], unitsConsumed: 1, accounts: ((p[1] as any).accounts.addresses as string[]).map(() => ({ lamports: o.postLamports ?? 10_000_000_000, data: {} })) } }; }
    if (m === 'getMultipleAccounts') return baseCalls(m, p);
    if (m === 'sendTransaction') { const e = errs.shift(); if (e) throw new Error(e); sent.push(p[0]); return 'x'; }
    throw new Error('unexpected ' + m); } } } as any }; };
  it('accepts read-only wallet guards, re-simulates the exact bytes and records the lineage', async () => {
    const { env, raw } = setup(); const reviewed = seed(raw); const r = rpc(); const signed = build([guardIx(), transfer(), guardIx()]);
    expect((await submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: signed.b64 })).state).toBe('submitted');
    expect(r.sims()).toBe(1); expect(r.sent).toEqual([signed.b64]);
    const a = raw.prepare("SELECT signed_digest, wallet_modified FROM attempts WHERE intent_id='iA'").get();
    expect(a.signed_digest).toBe(signed.digest); expect(a.signed_digest).not.toBe(reviewed.digest); expect(a.wallet_modified).toBe(1);
  });
  it('rejects substitution, privilege escalation and a changed blockhash; nothing is sent', async () => {
    const { env, raw } = setup(); seed(raw); const r = rpc();
    const evil = Keypair.generate().publicKey;
    await expect(submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: build([guardIx(), transfer(evil)]).b64 })).rejects.toMatchObject({ code: 'MESSAGE_CHANGED' });
    await expect(submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: build([transfer(), SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: evil, lamports: 5 })]).b64 })).rejects.toMatchObject({ code: 'MESSAGE_CHANGED' });
    await expect(submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: build([transfer(), guardIx(true, evil)]).b64 })).rejects.toMatchObject({ code: 'MESSAGE_REJECTED' });
    await expect(submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: build([guardIx(), transfer()], Keypair.generate().publicKey.toBase58()).b64 })).rejects.toMatchObject({ code: 'BLOCKHASH_CHANGED' });
    expect(r.sent.length).toBe(0); expect(raw.prepare('SELECT count(*) c FROM attempts').get().c).toBe(0);
  });
  it('a successful simulation with out-of-bounds financial effects is refused (SOL drained beyond fees)', async () => {
    const { env, raw } = setup(); seed(raw); const r = rpc({ postLamports: 9_000_000_000 });
    await expect(submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: build([guardIx(), transfer()]).b64 })).rejects.toMatchObject({ code: 'SIMULATED_EFFECTS_REJECTED' });
    expect(r.sent.length).toBe(0);
  });
  it('an exact reviewed message is also re-asserted against current chain state before broadcast', async () => {
    const { env, raw } = setup(); const reviewed = seed(raw); const r = rpc({ postLamports: 9_000_000_000 });
    await expect(submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: reviewed.b64 })).rejects.toMatchObject({ code: 'SIMULATED_EFFECTS_REJECTED' });
  });
  it('a prepared revision without recorded financial bounds fails closed', async () => {
    const { env, raw } = setup(); const reviewed = seed(raw);
    raw.prepare("UPDATE intents SET envelope=? WHERE id='iA'").run(JSON.stringify({ intent: { id: 'iA', operation: 'pay-direct', amountUnits: '1000', input: { mint: 'SOL', decimals: 9 } }, expectedEffects: {}, lastValidBlockHeight: 100 }));
    await expect(submitSigned(env, rpc().c, s, { intentId: 'iA', revision: 2, signedTransaction: reviewed.b64 })).rejects.toMatchObject({ code: 'NO_EFFECT_BOUNDS' });
  });
  it('a wallet-modified message that fails re-simulation is never broadcast', async () => {
    const { env, raw } = setup(); seed(raw); const r = rpc({ simErr: { InstructionError: [0, 'Custom'] } });
    await expect(submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: build([guardIx(), transfer()]).b64 })).rejects.toMatchObject({ code: 'RESIMULATION_FAILED' });
    expect(r.sent.length).toBe(0);
  });
  it('retries the IDENTICAL bytes only for a transient error; a hard error is not retried', async () => {
    const { env, raw } = setup(); const reviewed = seed(raw); const r = rpc({ sendErrs: ['BlockhashNotFound', 'fetch failed'] });
    expect((await submitSigned(env, r.c, s, { intentId: 'iA', revision: 2, signedTransaction: reviewed.b64 })).state).toBe('submitted');
    expect(r.sent).toEqual([reviewed.b64]);
    const e2 = setup(); const rev2 = seed(e2.raw); const r2 = rpc({ sendErrs: ['custom program error: 0x1'] });
    await expect(submitSigned(e2.env, r2.c, s, { intentId: 'iA', revision: 2, signedTransaction: rev2.b64 })).rejects.toBeTruthy();
    expect(r2.sent.length).toBe(0);
  });
  it('a chain transaction that is the reviewed core plus guards verifies; confirmation alone does not set verified for a stranger', async () => {
    const { env, raw } = setup(); seed(raw); const signed = build([guardIx(), transfer()]);
    const chainRpc = (b64: string) => ({ rpc: { call: async (m: string, p: any[]) => {
      if (m === 'getSignatureStatuses') return { value: [{ confirmationStatus: 'finalized', err: null }] };
      if (m === 'getTransaction') return { slot: 1, blockTime: 5, transaction: (p[1] as any).encoding === 'base64' ? [b64, 'base64'] : { message: { accountKeys: [s.address, merchant.publicKey.toBase58()] } }, meta: { err: null, fee: 5000, preBalances: [10_000_000, 0], postBalances: [9_994_000, 1000], preTokenBalances: [], postTokenBalances: [] } };
      throw new Error('unexpected ' + m); } } }) as any;
    await reportSignature(env, chainRpc(signed.b64), s, { intentId: 'iA', revision: 2, signature: 'S'.repeat(88) });
    const st = await statusOf(env, chainRpc(signed.b64), s, 'iA'); expect(st.deviation).toBeUndefined();
    const rc = raw.prepare("SELECT verified, finality, address, block_time FROM tx_receipts").get(); expect(rc).toMatchObject({ verified: 1, finality: 'finalized', address: s.address, block_time: 5 });
    // later weaker observation must not regress finality
    raw.prepare("UPDATE tx_receipts SET finality='finalized'").run();
    await statusOf(env, { rpc: { call: async (m: string, p: any[]) => (m === 'getSignatureStatuses' ? { value: [{ confirmationStatus: 'confirmed', err: null }] } : chainRpc(signed.b64).rpc.call(m, p)) } } as any, s, 'iA');
    expect(raw.prepare('SELECT finality FROM tx_receipts').get().finality).toBe('finalized');
    // an unrelated chain tx under a different intent is never verified
    const e2 = setup(); const other = build([transfer(merchant.publicKey, 999)]); seed(e2.raw);
    await reportSignature(e2.env, chainRpc(other.b64), s, { intentId: 'iA', revision: 2, signature: 'T'.repeat(88) });
    const st2 = await statusOf(e2.env, chainRpc(other.b64), s, 'iA'); expect(st2.verified).toBe(false);
    expect(e2.raw.prepare("SELECT verified FROM tx_receipts").get().verified).toBe(0);
    expect(e2.raw.prepare("SELECT count(*) c FROM exceptions").get().c).toBe(1);
  });
});
