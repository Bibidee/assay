/* Per-endpoint-class load against a deployed Worker, one class per wall-clock minute so Cloudflare analytics (minute buckets) can attribute CPU.
 * Usage: NODE_USE_ENV_PROXY=1 npx tsx tests/perf/load-profile.mts <baseUrl>   (uses a throwaway keypair; no funds, no transactions are sent) */
import { Keypair } from '@solana/web3.js';
import { createPrivateKey, sign } from 'node:crypto';
const base = process.argv[2]!; const N = 24;
const kp = Keypair.generate();
const j = async (m: string, p: string, body?: unknown, tok?: string) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, b: (await r.json().catch(() => ({}))) as any }; };
const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(kp.secretKey.slice(0, 32))]);
const ch = await j('POST', '/v1/auth/challenge', { address: kp.publicKey.toBase58() });
const v = await j('POST', '/v1/auth/verify', { address: kp.publicKey.toBase58(), nonce: ch.b.nonce, signature: sign(null, Buffer.from(ch.b.message), createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).toString('base64') });
const tok = v.b.accessToken as string;
const disc = await j('GET', '/v1/market/discover?kind=established');
const mints: string[] = [...new Set<string>((disc.b.pools ?? []).map((p: any) => p.baseMint).filter(Boolean))];
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const classes: Record<string, (i: number) => Promise<unknown>> = {
  health: () => j('GET', '/v1/health'),
  discover: (i) => j('GET', `/v1/market/discover?kind=${['established', 'new', 'trending'][i % 3]}&page=${1 + (i % 5)}`),
  token_search: (i) => j('GET', `/v1/market/search?q=${['SOL', 'USDC', 'USDT', 'TWO', 'bonk', 'jup', 'pump', 'wif'][i % 8]}${i >= 8 ? i : ''}`),
  inspect_token: (i) => j('GET', `/v1/market/tokens/${mints[i % mints.length]}`),
  wallet_view: () => j('GET', `/v1/wallet/${kp.publicKey.toBase58()}`),
  intent_swap_evaluate: (i) => j('POST', '/v1/intents', { operation: 'swap', inputMint: USDC, outputMint: mints[i % mints.length], amountUnits: '25000000' }, tok),
  market_intel: (i) => j('GET', `/v1/market/intel/${mints[i % mints.length]}`),
  market_chart: (i) => j('GET', `/v1/market/chart/${mints[i % mints.length]}?range=${['1h', '24h', '7d', '30d'][i % 4]}`),
  wallet_insights: () => j('GET', `/v1/wallet/${kp.publicKey.toBase58()}/insights`),
  wallet_activity: () => j('GET', `/v1/wallet/${kp.publicKey.toBase58()}/activity`),
  seeker_indicators: () => j('GET', `/v1/seeker/${kp.publicKey.toBase58()}`),
  fx_quote: (i) => j('GET', `/v1/fx/quote?currency=${['NGN', 'USD', 'EUR', 'GBP', 'KES'][i % 5]}&amount=${100 + i}`),
  skr_resolve: (i) => j('GET', `/v1/seeker/resolve?name=${['beeman', 'a-unregistered-test', 'seeker'][i % 3]}.skr`),
  request_fiat_create: async (i) => { const q = await j('GET', '/v1/fx/quote?currency=KES&amount=500'); return j('POST', '/v1/requests', { mint: 'SOL', fiat: { currency: 'KES', amount: '500' }, expectUnits: q.b.settlementUnits, ttlSec: 60 }, tok); },
  judge_test_request: () => j('POST', '/v1/judge/test-request', { sol: 0.01 }, tok),
  policies: () => j('GET', '/v1/policies', undefined, tok),
};
const out: any[] = [];
const only = process.env.CLASSES?.split(',');
for (const [name, fn] of Object.entries(classes)) {
  if (only && !only.includes(name)) continue;
  const wait = 60 - (new Date().getUTCSeconds()) + 2; await new Promise((r) => setTimeout(r, wait * 1000));
  const start = new Date(); const lat: number[] = []; let ok = 0;
  for (let i = 0; i < N; i++) { const t = performance.now(); const r: any = await fn(i); lat.push(performance.now() - t); if (!r || r.s < 500) ok++; }
  lat.sort((a, b) => a - b);
  out.push({ class: name, minute: start.toISOString().slice(0, 16), n: N, nonServerError: ok, clientP50ms: Math.round(lat[N >> 1]!), clientMaxMs: Math.round(lat[N - 1]!) });
  console.log(JSON.stringify(out.at(-1)));
}
console.log('DONE ' + JSON.stringify(out));
