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
  const w = Keypair.generate();
  await fundSol(w.publicKey, 10_000_000_000n);
  await cheat('surfnet_setTokenAccount', [w.publicKey.toBase58(), USDC, { amount: 200_000_000 }, 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA']);
  const A = await login(w);
  await http('PATCH', '/v1/policies', A.token, { maxConversionPremiumBps: 500, maxQuoteGapBps: 800 });
  const rwa = await http('GET', '/v1/market/rwa'); log('rwa discovery', { enabled: rwa.body.enabled, assets: rwa.body.assets?.length, issuers: rwa.body.issuers?.length });
  const issuers: string[] = (rwa.body.issuers ?? []).map((i: any) => i.id);
  const candidates: { issuer: string; mint: string; symbol?: string }[] = [];
  for (const id of issuers) { const r = await http('GET', `/v1/market/rwa/issuers/${id}`); for (const t of (r.body.solanaTokens ?? []).slice(0, 3)) candidates.push({ issuer: id, mint: t.mint ?? t.address, symbol: t.symbol }); }
  log('rwa solana mint candidates (issuer endpoint mapping)', candidates);
  let executed = false;
  const tally: Record<string, number> = {};
  for (const c of candidates.slice(0, 60)) {
    if (!c.mint) continue;
    await new Promise((r) => setTimeout(r, 900));
    const insp = await http('GET', `/v1/market/tokens/${c.mint}`); log(`inspect ${c.symbol ?? c.mint}`, insp.body.dimensions?.map((d: any) => `${d.name}:${d.outcome}`) ?? insp.body.error);
    const si = await http('POST', '/v1/intents', A.token, { operation: 'swap', inputMint: USDC, outputMint: c.mint, amountUnits: '20000000', slippageBps: 100 });
    const d = si.body.decision; log(`swap decision ${c.symbol}`, { status: d?.status, reasons: d?.reasons?.filter((r: any) => r.outcome !== 'pass').map((r: any) => r.code), gaps: si.body.gaps, err: si.body.error?.code });
    tally[`${c.issuer}:${d?.status ?? si.body.error?.code ?? 'error'}`] = (tally[`${c.issuer}:${d?.status ?? si.body.error?.code ?? 'error'}`] ?? 0) + 1;
    if (!d || d.status === 'blocked' || d.status === 'unknown') continue;
    const ack = d.status === 'review' ? d.reasons.filter((r: any) => r.kind === 'soft' && r.outcome === 'fail').map((r: any) => r.code) : [];
    const p = await prep(A.token, si, ack);
    log('rwa prepare', { prepared: p.body.prepared, reason: p.body.reason ?? p.body.error });
    if (!p.body.prepared) continue;
    const sub = await http('POST', '/v1/transactions/submit', A.token, { intentId: si.body.intent.id, revision: p.body.revision, signedTransaction: signTx(w, p.body.transaction) }); log('rwa submit', sub.body);
    await new Promise((r) => setTimeout(r, 2000));
    const st = await http('GET', `/v1/transactions/${si.body.intent.id}`, A.token); log('rwa reconciled', { status: st.body.status, verified: st.body.verified, deviation: st.body.deviation, deltas: st.body.tokenDeltas });
    executed = st.body.verified === true; if (executed) break;
  }
  log('RWA decision tally by issuer', tally);
  log('RWA execution on fork', { executed });
}
main().then(() => { writeFileSync('evidence/fork/e2e-rwa.json', JSON.stringify(out, null, 2)); console.log('E2E RWA DONE'); }).catch((e) => { writeFileSync('evidence/fork/e2e-rwa.json', JSON.stringify({ ...out, failure: String(e) }, null, 2)); console.error('E2E RWA FAILED', e); process.exit(1); });
