/* Production-style smoke against a deployed Worker: auth, replay protection, policy write, public reads. No funds, no transactions. */
import { createPrivateKey, sign as edSign } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { writeFileSync } from 'node:fs';
const API = process.env.API_URL!;
const out: any = { date: new Date().toISOString(), api: API, steps: [] };
const http = async (m: string, p: string, tok?: string, b?: unknown) => { const t0 = Date.now(); const r = await fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, ms: Date.now() - t0, body: (await r.json()) as any }; };
const step = (s: string, d: unknown) => { console.log(s, JSON.stringify(d).slice(0, 200)); out.steps.push({ s, d }); };
async function main() {
  const kp = Keypair.generate(); const addr = kp.publicKey.toBase58();
  const ch = await http('POST', '/v1/auth/challenge', undefined, { address: addr });
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(kp.secretKey.slice(0, 32))]);
  const sig = edSign(null, Buffer.from(ch.body.message), createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).toString('base64');
  const v = await http('POST', '/v1/auth/verify', undefined, { address: addr, nonce: ch.body.nonce, signature: sig });
  step('login', { status: v.status, ms: v.ms });
  const replay = await http('POST', '/v1/auth/verify', undefined, { address: addr, nonce: ch.body.nonce, signature: sig });
  step('nonce replay rejected', { status: replay.status, code: replay.body.error?.code });
  const tok = v.body.accessToken;
  step('forged token rejected', (await http('GET', '/v1/policies', tok.slice(0, -4) + 'AAAA')).status);
  step('policy read', (await http('GET', '/v1/policies', tok)).body.policy?.maxConversionPremiumBps);
  const w = await http('GET', `/v1/wallet/${addr}`, tok); step('wallet view (empty wallet)', { status: w.status, sol: w.body.solLamports, holdings: w.body.holdings?.length });
  const rq = await http('POST', '/v1/requests', tok, { mint: 'SOL', units: '1000000', purpose: 'smoke', ttlSec: 120 });
  step('merchant request', { status: rq.status, link: rq.body.link });
  if (rq.body.publicId) { const pub = await http('GET', `/v1/pay/${rq.body.publicId}`); step('public request view keys', Object.keys(pub.body)); const st = await http('GET', `/v1/requests/${rq.body.id}/status`, tok); step('status (unpaid)', st.body.status); }
  const sw = await http('POST', '/v1/intents', tok, { operation: 'swap', inputMint: 'SOL', outputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', amountUnits: '1000' });
  step('swap intent on this build', { status: sw.status, code: sw.body.error?.code });
  const lat: number[] = []; for (let i = 0; i < 5; i++) lat.push((await http('GET', '/v1/market/discover?kind=trending')).ms); step('discover latency ms', lat);
  writeFileSync(process.env.OUT!, JSON.stringify(out, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
