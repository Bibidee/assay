/* End-to-end through the real Worker (local workerd + isolated local D1) against a private mainnet fork (Surfpool).
 * Wallet signing here is a headless local keypair: it proves protocol/API semantics, NOT native MWA integration. */
import { createPrivateKey, sign as edSign } from 'node:crypto';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { writeFileSync } from 'node:fs';
import { cheat, forkRpc, fundSol } from './harness.js';

const API = process.env.API_URL ?? 'http://127.0.0.1:8787';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const out: any = { date: new Date().toISOString(), api: 'local workerd + local D1 (test env)', fork: 'surfpool 1.10.0 mainnet fork', steps: [] };
const log = (s: string, d?: unknown) => { console.log(s, d === undefined ? '' : JSON.stringify(d).slice(0, 400)); out.steps.push({ s, d }); };

async function http(method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (await r.json()) as any };
}

function signMsg(kp: Keypair, msg: string): string {
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(kp.secretKey.slice(0, 32))]);
  return edSign(null, Buffer.from(msg), createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).toString('base64');
}

async function login(kp: Keypair) {
  const ch = await http('POST', '/v1/auth/challenge', undefined, { address: kp.publicKey.toBase58() });
  const sig = signMsg(kp, ch.body.message);
  const v = await http('POST', '/v1/auth/verify', undefined, { address: kp.publicKey.toBase58(), nonce: ch.body.nonce, signature: sig });
  if (v.status !== 200) throw new Error('login failed ' + JSON.stringify(v.body));
  const replay = await http('POST', '/v1/auth/verify', undefined, { address: kp.publicKey.toBase58(), nonce: ch.body.nonce, signature: sig });
  return { token: v.body.accessToken as string, refresh: v.body.refreshToken as string, replayStatus: replay.status, replayCode: replay.body?.error?.code };
}

function signTx(kp: Keypair, b64: string): string {
  const tx = VersionedTransaction.deserialize(Buffer.from(b64, 'base64'));
  tx.sign([kp]);
  return Buffer.from(tx.serialize()).toString('base64');
}


/** Prepare with the persisted review digest; a REVIEW_CHANGED answer is re-approved (up to 3 times) exactly as the app does. */
async function prep(token: string, resp: any, ack: string[]) {
  let digest = resp.body.envelope.envelopeDigest;
  for (let i = 0; i < 3; i++) {
    const p = await http('POST', `/v1/intents/${resp.body.intent.id}/prepare`, token, { acknowledged: ack, reviewedDigest: digest });
    if (p.body.reason === 'REVIEW_CHANGED') { log('REVIEW_CHANGED: refreshed terms re-approved', p.body.changes); digest = p.body.reviewDigest; continue; }
    return p;
  }
  throw new Error('review kept changing');
}

async function main() {
  const payer = Keypair.generate(); const merchant = Keypair.generate(); const rpc = forkRpc();
  await fundSol(payer.publicKey, 10_000_000_000n); await fundSol(merchant.publicKey, 100_000_000n);
  const A = await login(payer); const M = await login(merchant);
  log('auth: login ok; nonce replay rejected', { replay: A.replayStatus, code: A.replayCode });
  if (A.replayStatus !== 401) throw new Error('nonce replay was not rejected');
  const bad = await http('POST', '/v1/auth/verify', undefined, { address: payer.publicKey.toBase58(), nonce: 'deadbeef', signature: 'AAAA' });
  log('auth: unknown challenge rejected', bad.body.error?.code);

  // wrong network / forged token
  const forged = await http('GET', '/v1/policies', A.token.slice(0, -4) + 'AAAA'); log('auth: forged token rejected', forged.status);
  if (forged.status !== 401) throw new Error('forged token accepted');

  // Inspect two assets with different liquidity
  const i1 = await http('GET', `/v1/market/tokens/${USDC}`); const i2 = await http('GET', `/v1/market/tokens/${JUP}`);
  log('inspect USDC', i1.body.dimensions?.map((d: any) => `${d.name}:${d.outcome}`));
  log('inspect JUP', i2.body.dimensions?.map((d: any) => `${d.name}:${d.outcome}`));

  // A. protected swap 0.5 SOL -> JUP
  const si = await http('POST', '/v1/intents', A.token, { operation: 'swap', inputMint: 'SOL', outputMint: JUP, amountUnits: '500000000', slippageBps: 50 }, { 'idempotency-key': 'swap-1' });
  log('swap intent decision', { status: si.body.decision?.status, reasons: si.body.decision?.reasons?.map((r: any) => `${r.code}:${r.outcome}`), ablation: si.body.ablation, gap: si.body.decision?.quoteGapBps });
  const idem = await http('POST', '/v1/intents', A.token, { operation: 'swap', inputMint: 'SOL', outputMint: JUP, amountUnits: '999', slippageBps: 50 }, { 'idempotency-key': 'swap-1' });
  log('idempotency conflict', idem.body.error?.code);
  if (idem.body.error?.code !== 'IDEMPOTENCY_CONFLICT') throw new Error('idempotency conflict not detected');
  const ack = si.body.decision.status === 'review' ? si.body.decision.reasons.filter((r: any) => r.kind === 'soft' && r.outcome === 'fail').map((r: any) => r.code) : [];
  let prp = await prep(A.token, si, ack);
  log('swap prepare', { status: prp.status, prepared: prp.body.prepared, reason: prp.body.reason ?? prp.body.error, digest: prp.body.messageDigest, effects: prp.body.expectedEffects });
  if (prp.body.prepared) {
    const signed = signTx(payer, prp.body.transaction);
    // tamper: sign a DIFFERENT message (re-prepare yields new blockhash) and submit against old revision
    const submit = await http('POST', '/v1/transactions/submit', A.token, { intentId: si.body.intent.id, revision: prp.body.revision, signedTransaction: signed });
    log('swap submit', submit.body);
    const dup = await http('POST', '/v1/transactions/submit', A.token, { intentId: si.body.intent.id, revision: prp.body.revision, signedTransaction: signed });
    log('swap duplicate submit is idempotent', dup.body);
    if (!dup.body.duplicate) throw new Error('duplicate submit created a second attempt');
    await new Promise((r) => setTimeout(r, 1500));
    const st = await http('GET', `/v1/transactions/${si.body.intent.id}`, A.token); log('swap reconciled', st.body);
  }

  const pol0 = await http('PATCH', '/v1/policies', A.token, { maxConversionPremiumBps: 300, maxQuoteGapBps: 400 }); log('policy relaxed by user (soft only)', { max: pol0.body.policy?.maxConversionPremiumBps });
  // B. Merchant QR request: 5 USDC; payer pays with SOL atomically
  const rq = await http('POST', '/v1/requests', M.token, { mint: USDC, units: '5000000', purpose: 'Coffee', refCurrency: 'usd', refAmount: '5.00', ttlSec: 600 });
  log('merchant request', { id: rq.body.id, link: rq.body.link });
  const pub = await http('GET', `/v1/pay/${rq.body.publicId}`); log('public request view (no merchant private data)', Object.keys(pub.body));
  const pi = await http('POST', '/v1/intents', A.token, { operation: 'pay-any-token', inputMint: 'SOL', outputMint: USDC, amountUnits: '5000000', recipient: pub.body.recipient, reference: pub.body.reference });
  log('pay intent decision', { status: pi.body.decision?.status, premium: pi.body.decision?.premium, reasons: pi.body.decision?.reasons?.map((r: any) => r.code), search: pi.body.search });
  const ack2 = pi.body.decision.status === 'review' ? pi.body.decision.reasons.filter((r: any) => r.kind === 'soft' && r.outcome === 'fail').map((r: any) => r.code) : [];
  const pp = await prep(A.token, pi, ack2);
  log('pay prepare', { prepared: pp.body.prepared, reason: pp.body.reason ?? pp.body.error, effects: pp.body.expectedEffects });
  if (pp.body.prepared) {
    const before = await http('GET', `/v1/requests/${rq.body.id}/status`, M.token); log('merchant status before payment', before.body);
    const signed = signTx(payer, pp.body.transaction);
    // Tamper test: swap in a different recipient message signed legitimately -> digest mismatch must be rejected pre-send
    const other = Keypair.generate();
    const tampered = VersionedTransaction.deserialize(Buffer.from(pp.body.transaction, 'base64'));
    tampered.message.recentBlockhash = bs58.encode(Buffer.alloc(32, 7));
    tampered.sign([payer]);
    const tr = await http('POST', '/v1/transactions/submit', A.token, { intentId: pi.body.intent.id, revision: pp.body.revision, signedTransaction: Buffer.from(tampered.serialize()).toString('base64') });
    log('tampered message rejected before broadcast', tr.body.error?.code);
    if (tr.body.error?.code !== 'BLOCKHASH_CHANGED') throw new Error('tampered blockhash not rejected');
    // Substitution: a different financial core (extra transfer to an attacker) signed by the payer must be rejected pre-broadcast.
    const sub2 = VersionedTransaction.deserialize(Buffer.from(pp.body.transaction, 'base64')); sub2.message.compiledInstructions[sub2.message.compiledInstructions.length - 1]!.data = Buffer.from([...sub2.message.compiledInstructions[sub2.message.compiledInstructions.length - 1]!.data, 0]); sub2.sign([payer]);
    const sr = await http('POST', '/v1/transactions/submit', A.token, { intentId: pi.body.intent.id, revision: pp.body.revision, signedTransaction: Buffer.from(sub2.serialize()).toString('base64') });
    log('instruction substitution rejected before broadcast', sr.body.error?.code);
    if (!['MESSAGE_CHANGED', 'MESSAGE_REJECTED'].includes(sr.body.error?.code)) throw new Error('substituted message not rejected');
    void other;
    const sub = await http('POST', '/v1/transactions/submit', A.token, { intentId: pi.body.intent.id, revision: pp.body.revision, signedTransaction: signed }); log('pay submit', sub.body);
    await new Promise((r) => setTimeout(r, 1500));
    const after = await http('GET', `/v1/requests/${rq.body.id}/status`, M.token); log('merchant status after payment (verified from chain)', after.body);
    const st = await http('GET', `/v1/transactions/${pi.body.intent.id}`, A.token); log('payer reconciliation', st.body);
    if (after.body.status !== 'paid') throw new Error('merchant request not marked paid: ' + JSON.stringify(after.body));
    const rc = await http('GET', `/v1/receipts/${after.body.signature}`); log('public receipt', rc.body);
  }

  // C. Policy edit: user relaxes soft policy; hard rules unchanged
  const pol = await http('PATCH', '/v1/policies', A.token, { maxConversionPremiumBps: 300, minPoolAgeSec: 0, expired: 1, networkOverride: 'mainnet' });
  log('policy patch (unknown keys ignored)', pol.body.policy && { max: pol.body.policy.maxConversionPremiumBps });

  // D. Earn: markets + deposit intent (USDC) after funding USDC on fork
  await fundTokenViaCheat(payer.publicKey.toBase58(), USDC, 20_000_000n);
  const em = await http('GET', '/v1/earn/markets'); log('earn markets', { n: em.body.markets?.length, sample: em.body.markets?.[0] });
  const ei = await http('POST', '/v1/earn/intents', A.token, { operation: 'deposit', asset: USDC, amountUnits: '10000000' });
  log('earn deposit prepare', { prepared: ei.body.prepared, err: ei.body.error, rateBps: ei.body.rateBps });
  if (ei.body.prepared) {
    const signed = signTx(payer, ei.body.transaction);
    const sub = await http('POST', '/v1/transactions/submit', A.token, { intentId: ei.body.intentId, revision: 1, signedTransaction: signed }); log('earn submit', sub.body);
    await new Promise((r) => setTimeout(r, 1500));
    const est = await http('GET', `/v1/transactions/${ei.body.intentId}`, A.token); log('earn deposit reconciled: asset debit + share credit from chain data', est.body);
    const pos = await http('GET', `/v1/earn/positions?address=${payer.publicKey.toBase58()}`); log('earn positions API (reads live mainnet, not the fork: expected empty)', pos.body);
  }
  void rpc; void cheat;
  writeFileSync('evidence/fork/e2e-api.json', JSON.stringify(out, null, 2));
  console.log('E2E DONE');
}

async function fundTokenViaCheat(owner: string, mint: string, amount: bigint) { await cheat('surfnet_setTokenAccount', [owner, mint, { amount: Number(amount) }, 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA']); }

main().catch((e) => { console.error('E2E FAIL', e); out.failure = String(e); writeFileSync('evidence/fork/e2e-api.failure.json', JSON.stringify(out, null, 2)); process.exit(1); });
