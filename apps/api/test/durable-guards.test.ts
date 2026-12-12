import { describe, expect, it } from 'vitest';
import { Keypair, MessageV0, SystemProgram, VersionedTransaction } from '@solana/web3.js';
import { sha256Hex } from '@assay/decision';
import { makeDb } from './d1shim.js';
import { assertNoLiveAttempt, resolveAttempt, submitSigned } from '../src/intents.js';

const payer = Keypair.generate(); const to = Keypair.generate().publicKey;
const s: any = { address: payer.publicKey.toBase58(), network: 'mainnet' };
const mk = (lamports: number) => { const m = MessageV0.compile({ payerKey: payer.publicKey, instructions: [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: to, lamports })], recentBlockhash: Keypair.generate().publicKey.toBase58() }); const tx = new VersionedTransaction(m); tx.sign([payer]); return { b64: Buffer.from(tx.serialize()).toString('base64'), digest: sha256Hex(tx.message.serialize()), sig: Buffer.from(tx.signatures[0]!).toString('hex').slice(0, 8) }; };
const SPEC = { watch: [{ label: 'userSol', address: s.address }], tokens: [], sol: { label: 'userSol', maxDebitExFees: '1000000', minGain: '0' } };
const setup = () => { const { DB, raw } = makeDb(); return { env: { DB, APP_ENV: 'production', NETWORK: 'mainnet' } as any, raw }; };
const addIntent = (raw: any, id: string, digest: string, op: string, reference: string | null = null) => raw.prepare("INSERT INTO intents (id,revision,network,address,operation,body,envelope,envelope_digest,message_digest,expires_at,phase,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(id, 1, 'mainnet', s.address, op, '{}', JSON.stringify({ intent: { id, operation: op, amountUnits: '1000', recipient: to.toBase58(), reference, input: { mint: 'SOL', decimals: 9 } }, expectedEffects: { simSpec: SPEC }, lastValidBlockHeight: 100 }), 'e' + id, digest, Date.now() + 60_000, 'prepared', 1);
type Chain = { status?: any; height?: number; statusErr?: boolean };
const rpc = (chain: Chain = {}, sent: string[] = []) => ({ rpc: { call: async (m: string, p: any[]) => {
  if (m === 'getMultipleAccounts') return { value: (p[0] as string[]).map(() => ({ lamports: 1e10, data: {} })) };
  if (m === 'simulateTransaction') return { value: { err: null, logs: [], unitsConsumed: 1, accounts: ((p[1] as any).accounts.addresses as string[]).map(() => ({ lamports: 1e10, data: {} })) } };
  if (m === 'sendTransaction') { sent.push(p[0]); return 'x'; }
  if (m === 'getSignatureStatuses') { if (chain.statusErr) throw new Error('rpc down'); return { value: [chain.status ?? null] }; }
  if (m === 'getBlockHeight') return chain.height ?? 50;
  throw new Error('unexpected ' + m); } } }) as any;

describe('durable Earn execution protection (wallet + network scoped, chain-resolved)', () => {
  it('two separately prepared Earn intents of one wallet cannot both be unresolved: the DB refuses the second reservation', async () => {
    const { env, raw } = setup(); const a = mk(1000), b = mk(1001); addIntent(raw, 'eA', a.digest, 'earn-deposit'); addIntent(raw, 'eB', b.digest, 'earn-withdraw');
    const sent: string[] = [];
    expect((await submitSigned(env, rpc({}, sent), s, { intentId: 'eA', revision: 1, signedTransaction: a.b64 })).state).toBe('submitted');
    await expect(submitSigned(env, rpc({}, sent), s, { intentId: 'eB', revision: 1, signedTransaction: b.b64 })).rejects.toMatchObject({ code: 'ATTEMPT_IN_FLIGHT' });
    expect(sent.length).toBe(1);
  });
  it('concurrent submissions of separate Earn intents: exactly one is broadcast', async () => {
    const { env, raw } = setup(); const a = mk(1000), b = mk(1001); addIntent(raw, 'eA', a.digest, 'earn-deposit'); addIntent(raw, 'eB', b.digest, 'earn-deposit');
    const sent: string[] = [];
    const rs = await Promise.allSettled([submitSigned(env, rpc({}, sent), s, { intentId: 'eA', revision: 1, signedTransaction: a.b64 }), submitSigned(env, rpc({}, sent), s, { intentId: 'eB', revision: 1, signedTransaction: b.b64 })]);
    expect(rs.filter((r) => r.status === 'fulfilled').length).toBe(1); expect(sent.length).toBe(1);
  });
  it('a different wallet is not blocked (scope is wallet + network)', async () => {
    const { env, raw } = setup(); const a = mk(1000); addIntent(raw, 'eA', a.digest, 'earn-deposit');
    await submitSigned(env, rpc(), s, { intentId: 'eA', revision: 1, signedTransaction: a.b64 });
    expect(raw.prepare("SELECT count(*) c FROM attempts WHERE scope='earn' AND address=?").get(s.address).c).toBe(1);
    expect(raw.prepare("SELECT count(*) c FROM attempts WHERE scope='earn' AND address='someone-else'").get().c).toBe(0);
  });
  it('time alone never releases the reservation: an old unresolved attempt with RPC uncertainty or a still-valid blockhash stays blocked', async () => {
    const { env, raw } = setup(); const a = mk(1000), b = mk(1001); addIntent(raw, 'eA', a.digest, 'earn-deposit'); addIntent(raw, 'eB', b.digest, 'earn-deposit');
    await submitSigned(env, rpc(), s, { intentId: 'eA', revision: 1, signedTransaction: a.b64 });
    raw.prepare('UPDATE attempts SET updated_at=1, created_at=1').run(); // "hours" old
    await expect(submitSigned(env, rpc({ statusErr: true }), s, { intentId: 'eB', revision: 1, signedTransaction: b.b64 })).rejects.toMatchObject({ code: 'ATTEMPT_IN_FLIGHT' });
    await expect(submitSigned(env, rpc({ height: 99 }), s, { intentId: 'eB', revision: 1, signedTransaction: b.b64 })).rejects.toMatchObject({ code: 'ATTEMPT_IN_FLIGHT' });
    await expect(submitSigned(env, rpc({ status: { confirmationStatus: 'processed', err: null } }), s, { intentId: 'eB', revision: 1, signedTransaction: b.b64 })).rejects.toMatchObject({ code: 'ATTEMPT_IN_FLIGHT' });
  });
  it('chain evidence releases it: blockhash expired + absent, landed, or failed', async () => {
    for (const [chain, expectState] of [[{ height: 101 }, 'expired'], [{ status: { confirmationStatus: 'finalized', err: null } }, 'finalized'], [{ status: { confirmationStatus: 'confirmed', err: { InstructionError: [0, 'x'] } } }, 'failed']] as Array<[Chain, string]>) {
      const { env, raw } = setup(); const a = mk(1000), b = mk(1001); addIntent(raw, 'eA', a.digest, 'earn-deposit'); addIntent(raw, 'eB', b.digest, 'earn-deposit');
      await submitSigned(env, rpc(), s, { intentId: 'eA', revision: 1, signedTransaction: a.b64 });
      expect((await submitSigned(env, rpc(chain), s, { intentId: 'eB', revision: 1, signedTransaction: b.b64 })).state).toBe('submitted');
      expect(raw.prepare("SELECT state FROM attempts WHERE intent_id='eA'").get().state).toBe(expectState);
    }
  });
  it('the persisted blockhash lifetime is stored with the attempt', async () => {
    const { env, raw } = setup(); const a = mk(1000); addIntent(raw, 'eA', a.digest, 'earn-deposit');
    await submitSigned(env, rpc(), s, { intentId: 'eA', revision: 1, signedTransaction: a.b64 });
    expect(raw.prepare("SELECT last_valid_block_height h FROM attempts").get().h).toBe(100);
  });
  it('a landed intent can never be prepared again; a confirmed-but-mismatched outcome is never retryable', async () => {
    const { env, raw } = setup(); const a = mk(1000); addIntent(raw, 'eA', a.digest, 'earn-deposit');
    await submitSigned(env, rpc(), s, { intentId: 'eA', revision: 1, signedTransaction: a.b64 });
    await expect(assertNoLiveAttempt(env, rpc({ status: { confirmationStatus: 'finalized', err: null } }), 'eA')).rejects.toMatchObject({ code: 'ATTEMPT_IN_FLIGHT' });
    raw.prepare("UPDATE attempts SET state='confirmed', verdict='mismatch'").run();
    await expect(assertNoLiveAttempt(env, rpc({ height: 10_000 }), 'eA')).rejects.toMatchObject({ code: 'ATTEMPT_IN_FLIGHT' });
    expect(raw.prepare("SELECT state FROM attempts").get().state).toBe('confirmed');
  });
  it('resolveAttempt: a missing signature with unknown lifetime stays blocked', async () => {
    const { env } = setup();
    expect(await resolveAttempt(env, rpc({ height: 1e9 }), { id: 'x', signature: 'S', state: 'submitted', last_valid_block_height: null })).toBe('blocked');
  });
});

describe('merchant request is rechecked atomically at submission', () => {
  const reqRow = (raw: any, status: string, expires: number, units = '1000', recipient = to.toBase58()) => raw.prepare("INSERT INTO payment_requests (id,public_id,network,merchant,recipient,mint,decimals,units,reference,status,created_at,expires_at) VALUES ('r1','p1','mainnet','m',?,?,9,?,'REFERENCEKEY111111111111111111111111111111','"+status+"',1,?)").run(recipient, 'SOL', units, expires);
  const go = async (raw: any, env: any) => { const a = mk(1000); addIntent(raw, 'iA', a.digest, 'pay-direct', 'REFERENCEKEY111111111111111111111111111111'); return submitSigned(env, rpc(), s, { intentId: 'iA', revision: 1, signedTransaction: a.b64 }); };
  it('open + unexpired + matching: allowed', async () => { const { env, raw } = setup(); reqRow(raw, 'open', Date.now() + 600_000); expect((await go(raw, env)).state).toBe('submitted'); });
  it('DB-level atomicity: even if the pre-check were stale (request flipped after it read "open"), the reservation statement itself refuses', async () => {
    const { env, raw } = setup(); reqRow(raw, 'paid', Date.now() + 600_000);
    const realPrepare = env.DB.prepare.bind(env.DB);
    env.DB.prepare = (sql: string) => {
      const st = realPrepare(sql);
      if (sql.startsWith('SELECT status,expires_at,recipient,mint,units FROM payment_requests')) return { bind: () => ({ first: async () => ({ status: 'open', expires_at: Date.now() + 600_000, recipient: to.toBase58(), mint: 'SOL', units: '1000' }) }) } as any;
      return st;
    };
    await expect(go(raw, env)).rejects.toMatchObject({ status: 409 });
    expect(raw.prepare("SELECT count(*) c FROM attempts WHERE reference IS NOT NULL").get().c).toBe(0);
  });
  it('an expired request cannot be reserved even by a stale pre-check', async () => {
    const { env, raw } = setup(); reqRow(raw, 'open', Date.now() - 5000);
    const realPrepare = env.DB.prepare.bind(env.DB);
    env.DB.prepare = (sql: string) => sql.startsWith('SELECT status,expires_at,recipient,mint,units FROM payment_requests') ? ({ bind: () => ({ first: async () => ({ status: 'open', expires_at: Date.now() + 600_000, recipient: to.toBase58(), mint: 'SOL', units: '1000' }) }) } as any) : realPrepare(sql);
    await expect(go(raw, env)).rejects.toMatchObject({ status: 409 });
    expect(raw.prepare("SELECT count(*) c FROM attempts WHERE reference IS NOT NULL").get().c).toBe(0);
  });
  it('request settled meanwhile (stale prepared revision): refused, nothing sent', async () => { const { env, raw } = setup(); reqRow(raw, 'paid', Date.now() + 600_000); await expect(go(raw, env)).rejects.toMatchObject({ code: 'REQUEST_NOT_OPEN' }); expect(raw.prepare('SELECT count(*) c FROM attempts').get().c).toBe(0); });
  it('request expired before submission: refused', async () => { const { env, raw } = setup(); reqRow(raw, 'open', Date.now() - 1000); await expect(go(raw, env)).rejects.toMatchObject({ code: 'REQUEST_EXPIRED' }); });
  it('request amount or recipient differs from the prepared intent: refused', async () => {
    const a = setup(); reqRow(a.raw, 'open', Date.now() + 600_000, '999'); await expect(go(a.raw, a.env)).rejects.toMatchObject({ code: 'REQUEST_MISMATCH' });
    const b = setup(); reqRow(b.raw, 'open', Date.now() + 600_000, '1000', Keypair.generate().publicKey.toBase58()); await expect(go(b.raw, b.env)).rejects.toMatchObject({ code: 'REQUEST_MISMATCH' });
  });
});
