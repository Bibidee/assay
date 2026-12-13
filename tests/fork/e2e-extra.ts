/* End-to-end through the real Worker (local workerd + isolated local D1) against a private mainnet fork (Surfpool).
 * Wallet signing here is a headless local keypair: it proves protocol/API semantics, NOT native MWA integration. */
import { createPrivateKey, sign as edSign } from 'node:crypto';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { writeFileSync } from 'node:fs';
import { cheat, forkRpc, fundSol } from './harness.js';

const API = process.env.API_URL ?? 'http://127.0.0.1:8787';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
// Output mint for the duplicate-execution scenarios. USDT is used because on 2026-12-12 the live Jupiter route for JUP failed simulation on the fork (custom program error 5464), which is a fork/route-state issue unrelated to the scenario under test.
const JUP = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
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
  if (!resp.body?.envelope) throw new Error('intent response: ' + JSON.stringify(resp.body).slice(0, 400));
  let digest = resp.body.envelope.envelopeDigest;
  for (let i = 0; i < 3; i++) {
    const p = await http('POST', `/v1/intents/${resp.body.intent.id}/prepare`, token, { acknowledged: ack, reviewedDigest: digest });
    if (p.body.reason === 'REVIEW_CHANGED') { log('REVIEW_CHANGED: refreshed terms re-approved', p.body.changes); digest = p.body.reviewDigest; continue; }
    return p;
  }
  throw new Error('review kept changing');
}

async function main() {
  const w = Keypair.generate(); const merchant = Keypair.generate(); const rpc = forkRpc(); void rpc;
  await fundSol(w.publicKey, 10_000_000_000n); await fundSol(merchant.publicKey, 100_000_000n);
  await cheat('surfnet_setTokenAccount', [w.publicKey.toBase58(), USDC, { amount: 50_000_000 }, 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA']);
  const A = await login(w); const M = await login(merchant);
  await http('PATCH', '/v1/policies', A.token, { maxConversionPremiumBps: 400, maxQuoteGapBps: 500 });
  const ackOf = (d: any) => (d.status === 'review' ? d.reasons.filter((r: any) => r.kind === 'soft' && r.outcome === 'fail').map((r: any) => r.code) : []);

  // 1. Duplicate-execution guard: two prepares make two revisions; only the latest is signable; after submit, re-prepare is refused.
  const si = await http('POST', '/v1/intents', A.token, { operation: 'swap', inputMint: 'SOL', outputMint: JUP, amountUnits: '200000000', slippageBps: 50 });
  const p1 = await prep(A.token, si, ackOf(si.body.decision)); if (!p1.body.envelope) throw new Error('p1: ' + JSON.stringify({ d: si.body.decision?.status, r: si.body.decision?.reasons?.map((x: any) => x.code + ':' + x.outcome), p: p1.body.reason ?? p1.body }).slice(0, 600));
  const p2 = await prep(A.token, { body: { intent: si.body.intent, envelope: p1.body.envelope } }, ackOf(si.body.decision)); // the user reviews the latest persisted revision
  log('two prepares', { r1: p1.body.revision, r2: p2.body.revision });
  const old = await http('POST', '/v1/transactions/submit', A.token, { intentId: si.body.intent.id, revision: p1.body.revision, signedTransaction: signTx(w, p1.body.transaction) });
  log('older revision is no longer signable', old.body.error?.code); if (old.body.error?.code !== 'NOT_PREPARED') throw new Error('superseded revision accepted');
  const s2 = await http('POST', '/v1/transactions/submit', A.token, { intentId: si.body.intent.id, revision: p2.body.revision, signedTransaction: signTx(w, p2.body.transaction) });
  log('latest revision submitted', s2.body);
  const again = await prep(A.token, { body: { intent: si.body.intent, envelope: p2.body.envelope } }, []);
  log('re-prepare after submit is refused', again.body.error?.code); if (again.body.error?.code !== 'ATTEMPT_IN_FLIGHT') throw new Error('re-prepare allowed after a live attempt');
  await new Promise((r) => setTimeout(r, 1500));
  const st1 = await http('GET', `/v1/transactions/${si.body.intent.id}`, A.token); log('swap reconciled', { status: st1.body.status, verified: st1.body.verified, deviation: st1.body.deviation });

  // 2. Native SOL merchant request settled by a direct SOL payment (same verifier as SPL).
  const rq = await http('POST', '/v1/requests', M.token, { mint: 'SOL', units: '50000000', purpose: 'SOL tip', ttlSec: 600 });
  const pub = await http('GET', `/v1/pay/${rq.body.publicId}`);
  const pi = await http('POST', '/v1/intents', A.token, { operation: 'pay-direct', inputMint: 'SOL', amountUnits: '50000000', recipient: pub.body.recipient, reference: pub.body.reference });
  const pp = await prep(A.token, pi, ackOf(pi.body.decision));
  log('direct SOL pay prepare', { decision: pi.body.decision.status, prepared: pp.body.prepared, reason: pp.body.reason ?? pp.body.error });
  const sub = await http('POST', '/v1/transactions/submit', A.token, { intentId: pi.body.intent.id, revision: pp.body.revision, signedTransaction: signTx(w, pp.body.transaction) }); log('direct SOL submit', sub.body);
  await new Promise((r) => setTimeout(r, 1500));
  const after = await http('GET', `/v1/requests/${rq.body.id}/status`, M.token); log('SOL request verified from chain', after.body);
  if (after.body.status !== 'paid') throw new Error('SOL request not paid');
  const rc = await http('GET', `/v1/receipts/${after.body.signature}`); log('fork receipt has no explorer link', { network: rc.body.network, explorer: rc.body.explorer }); if (rc.body.explorer !== null) throw new Error('fork receipt must not link an explorer');

  // 2b. Fiat-denominated request (live CoinGecko rate, fixed-point, locked) settled in SOL on the fork, and the judge one-phone test request.
  const fq = await http('GET', '/v1/fx/quote?currency=NGN&amount=5000'); log('fx quote NGN 5000', { status: fq.body.status, units: fq.body.settlementUnits, rate: fq.body.rate, note: String(fq.body.note).slice(0, 40) });
  if (fq.body.status !== 'ok') throw new Error('no fx quote');
  const noConfirm = await http('POST', '/v1/requests', M.token, { mint: 'SOL', fiat: { currency: 'NGN', amount: '5000' } }); if (noConfirm.body?.error?.code !== 'EXPECT_UNITS_REQUIRED') throw new Error('unconfirmed fiat request must be refused');
  const fr = await http('POST', '/v1/requests', M.token, { mint: 'SOL', fiat: { currency: 'NGN', amount: '5000' }, expectUnits: fq.body.settlementUnits, ttlSec: 600 }); log('fiat request locked', fr.body.fiat);
  const fpub = await http('GET', `/v1/pay/${fr.body.publicId}`); if (fpub.body.referenceAmount?.amount !== '5000' || fpub.body.referenceAmount?.currency !== 'NGN') throw new Error('payer view lost the fiat denomination');
  const fi = await http('POST', '/v1/intents', A.token, { operation: 'pay-direct', inputMint: 'SOL', amountUnits: fpub.body.units, recipient: fpub.body.recipient, reference: fpub.body.reference });
  const fp = await prep(A.token, fi, ackOf(fi.body.decision));
  await http('POST', '/v1/transactions/submit', A.token, { intentId: fi.body.intent.id, revision: fp.body.revision, signedTransaction: signTx(w, fp.body.transaction) });
  await new Promise((r) => setTimeout(r, 1500));
  const fa = await http('GET', `/v1/requests/${fr.body.id}/status`, M.token); log('fiat request verified from chain', fa.body); if (fa.body.status !== 'paid') throw new Error('fiat request not paid');
  const frc = await http('GET', `/v1/receipts/${fa.body.signature}`); log('receipt carries original fiat', frc.body.fiat); if (frc.body.fiat?.currency !== 'NGN') throw new Error('receipt lost fiat');
  const jt = await http('POST', '/v1/judge/test-request', A.token, { sol: 0.01 }); log('judge test request', { units: jt.body.units, judgeTest: jt.body.judgeTest });
  const jpub = await http('GET', `/v1/pay/${jt.body.publicId}`);
  const ji = await http('POST', '/v1/intents', A.token, { operation: 'pay-direct', inputMint: 'SOL', amountUnits: jpub.body.units, recipient: jpub.body.recipient, reference: jpub.body.reference });
  const jp = await prep(A.token, ji, ackOf(ji.body.decision));
  await http('POST', '/v1/transactions/submit', A.token, { intentId: ji.body.intent.id, revision: jp.body.revision, signedTransaction: signTx(w, jp.body.transaction) });
  await new Promise((r) => setTimeout(r, 1500));
  const jstat = await http('GET', `/v1/requests/${jt.body.id}/status`, A.token); log('judge one-phone test verified from chain', jstat.body); if (jstat.body.status !== 'paid') throw new Error('judge test request not paid');

  // 3. Direct SPL payment (USDC)
  const rq2 = await http('POST', '/v1/requests', M.token, { mint: USDC, units: '2500000', ttlSec: 600 });
  const pub2 = await http('GET', `/v1/pay/${rq2.body.publicId}`);
  const di = await http('POST', '/v1/intents', A.token, { operation: 'pay-direct', inputMint: USDC, amountUnits: '2500000', recipient: pub2.body.recipient, reference: pub2.body.reference });
  const dp = await prep(A.token, di, ackOf(di.body.decision));
  const ds = await http('POST', '/v1/transactions/submit', A.token, { intentId: di.body.intent.id, revision: dp.body.revision, signedTransaction: signTx(w, dp.body.transaction) }); log('direct USDC submit', { decision: di.body.decision.status, ...ds.body });
  await new Promise((r) => setTimeout(r, 1500));
  const a2 = await http('GET', `/v1/requests/${rq2.body.id}/status`, M.token); log('USDC request verified', a2.body); if (a2.body.status !== 'paid') throw new Error('USDC request not paid');

  // 4. Bill split → exact shares, each its own verified request
  const g = await http('POST', '/v1/groups', M.token, { title: 'Dinner', mint: USDC, totalUnits: '10000001', members: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] });
  log('group shares sum exactly', { shares: g.body.shares?.map((s: any) => s.units), check: g.body.check }); if (!g.body.check) throw new Error('group shares do not sum to total');

  // 5. Earn deposit then withdraw round trip
  const ed = await http('POST', '/v1/earn/intents', A.token, { operation: 'deposit', asset: USDC, amountUnits: '10000000', acknowledged: [] });
  log('earn deposit', { prepared: ed.body.prepared, reason: ed.body.reason, decision: ed.body.decision?.status });
  if (ed.body.prepared) {
    const es = await http('POST', '/v1/transactions/submit', A.token, { intentId: ed.body.intentId, revision: 1, signedTransaction: signTx(w, ed.body.transaction) }); log('earn deposit submit', es.body);
    await new Promise((r) => setTimeout(r, 2000));
    const est = await http('GET', `/v1/transactions/${ed.body.intentId}`, A.token); log('earn deposit reconciled', { status: est.body.status, verified: est.body.verified });
    const ew = await http('POST', '/v1/earn/intents', A.token, { operation: 'withdraw', asset: USDC, amountUnits: '4000000', acknowledged: [] });
    log('earn withdraw prepare', { prepared: ew.body.prepared, reason: ew.body.reason, error: ew.body.error });
    if (ew.body.prepared) {
      const ws = await http('POST', '/v1/transactions/submit', A.token, { intentId: ew.body.intentId, revision: 1, signedTransaction: signTx(w, ew.body.transaction) }); log('earn withdraw submit', ws.body);
      await new Promise((r) => setTimeout(r, 2000));
      const wst = await http('GET', `/v1/transactions/${ew.body.intentId}`, A.token); log('earn withdraw reconciled', { status: wst.body.status, verified: wst.body.verified, deviation: wst.body.deviation });
    }
    // Full redemption: exact share count from a fresh RPC read; verification requires zero shares remaining.
    const er = await http('POST', '/v1/earn/intents', A.token, { operation: 'redeem', asset: USDC, acknowledged: [] });
    log('earn full redemption prepare', { prepared: er.body.prepared, shares: er.body.shares, reason: er.body.reason, error: er.body.error });
    if (er.body.prepared) {
      const rs = await http('POST', '/v1/transactions/submit', A.token, { intentId: er.body.intentId, revision: 1, signedTransaction: signTx(w, er.body.transaction) }); log('earn full redemption submit', rs.body);
      await new Promise((r) => setTimeout(r, 2000));
      const rst = await http('GET', `/v1/transactions/${er.body.intentId}`, A.token); log('earn full redemption reconciled', { status: rst.body.status, verified: rst.body.verified, deviation: rst.body.deviation });
      if (!rst.body.verified) throw new Error('full redemption not verified: ' + rst.body.deviation);
    }
  }
  // 6. Round-up from a genuinely verified USDC payment (statusOf verifies the on-chain message + movements first)
  const pst = await http('GET', `/v1/transactions/${di.body.intent.id}`, A.token); log('USDC payment verified by chain data', { verified: pst.body.verified, deviation: pst.body.deviation });
  const ru = await http('GET', '/v1/roundups', A.token); log('round-up suggestions from verified payments', ru.body);
  if (!pst.body.verified || ru.body.pendingUnits !== '500000') throw new Error('round-up not derived from the verified payment: ' + JSON.stringify(ru.body));

  // 7. Bill split settled on chain: one share paid with a real SOL transfer, group view syncs from chain
  const g2 = await http('POST', '/v1/groups', M.token, { title: 'Taxi', mint: 'SOL', totalUnits: '60000000', members: [{ label: 'Ann' }, { label: 'Bo' }] });
  const share = g2.body.shares[0]; const pubS = await http('GET', `/v1/pay/${(await http('GET', `/v1/requests/${share.requestId}/status`, M.token), share.link.split('/').pop())}`);
  const si2 = await http('POST', '/v1/intents', A.token, { operation: 'pay-direct', inputMint: 'SOL', amountUnits: share.units, recipient: pubS.body.recipient, reference: pubS.body.reference });
  const sp2 = await prep(A.token, si2, ackOf(si2.body.decision));
  const ss2 = await http('POST', '/v1/transactions/submit', A.token, { intentId: si2.body.intent.id, revision: sp2.body.revision, signedTransaction: signTx(w, sp2.body.transaction) }); log('share payment submit', ss2.body);
  await new Promise((r) => setTimeout(r, 1500));
  const gv = await http('GET', `/v1/groups/${g2.body.id}`, M.token); log('group synced from chain', { paidUnits: gv.body.paidUnits, shares: gv.body.shares?.map((x: any) => `${x.label}:${x.status}`) });
  if (gv.body.paidUnits !== share.units) throw new Error('group not synchronised');
  // 8. Duplicate payment of the SAME request from a second intent is refused
  const dup = await http('POST', '/v1/intents', A.token, { operation: 'pay-direct', inputMint: 'SOL', amountUnits: share.units, recipient: pubS.body.recipient, reference: pubS.body.reference });
  log('second intent against an already-paid request is refused', dup.body.error?.code); if (dup.body.error?.code !== 'REQUEST_NOT_OPEN') throw new Error('duplicate request payment not refused');

  // 9. Confirmed but NOT verified: a reported signature of an unrelated on-chain transaction
  const ci = await http('POST', '/v1/intents', A.token, { operation: 'pay-direct', inputMint: 'SOL', amountUnits: '1000000', recipient: merchant.publicKey.toBase58() });
  const cp = await prep(A.token, ci, ackOf(ci.body.decision));
  const rep = await http('POST', '/v1/transactions/report', A.token, { intentId: ci.body.intent.id, revision: cp.body.revision, signature: s2.body.signature }); log('unrelated signature reported', rep.body);
  const cst = await http('GET', `/v1/transactions/${ci.body.intent.id}`, A.token); log('confirmed-but-not-verified', { chainStatus: cst.body.status, verified: cst.body.verified, deviation: cst.body.deviation });
  if (cst.body.verified === true) throw new Error('unrelated signature was verified');

}
main().then(() => { writeFileSync('evidence/fork/e2e-extra.json', JSON.stringify(out, null, 2)); console.log('E2E EXTRA DONE'); }).catch((e) => { writeFileSync('evidence/fork/e2e-extra.json', JSON.stringify({ ...out, failure: String(e) }, null, 2)); console.error('E2E EXTRA FAILED', e); process.exit(1); });
