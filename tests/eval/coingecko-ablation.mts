/* Reproducible CoinGecko ablation over ~30 live Solana mints (discovered from CoinGecko's own trending / new / established pools).
 * For each mint: gather real evidence, fetch a real Jupiter quote for a USDC→mint swap, evaluate with the production decision engine
 * (a) with CoinGecko evidence and (b) with every CoinGecko observation removed. Nothing is fabricated; failures are recorded as such.
 * Run: set -a; . /root/.assay-secrets/env; set +a; NODE_USE_ENV_PROXY=1 npx tsx tests/eval/coingecko-ablation.ts  */
import { writeFileSync } from 'node:fs';
import { ablate, DEFAULT_HARD, DEFAULT_SOFT, evaluate, USDC_MAINNET, type Intent } from '@assay/decision';
import { clients, gatherEvidence } from '../../apps/api/src/services.js';
import { DEFAULT_ALLOWED_PROGRAMS } from '@assay/transactions';

const env: any = { APP_ENV: 'production', NETWORK: 'mainnet', COINGECKO_API_KEY: process.env.COINGECKO_API_KEY, JUPITER_API_KEY: process.env.JUPITER_API_KEY, HELIUS_API_KEY: process.env.HELIUS_API_KEY };
const c = clients(env);
const AMOUNT = process.env.EVAL_AMOUNT_USDC_UNITS ?? '25000000'; // 25 USDC
const SIGNER = '11111111111111111111111111111112';

const pools = [
  ...(await c.cg.topPools(1).then((r) => r.pools.map((p) => ({ p, src: 'established' }))).catch(() => [])),
  ...(await c.cg.trendingPools('1h', 1).then((r) => r.pools.map((p) => ({ p, src: 'trending' }))).catch(() => [])),
  ...(await c.cg.newPools(1).then((r) => r.pools.map((p) => ({ p, src: 'new' }))).catch(() => [])),
];
const seen = new Set<string>([USDC_MAINNET]); const picks: { mint: string; src: string; name: string }[] = [];
for (const { p, src } of pools) if (p.baseMint && !seen.has(p.baseMint)) { seen.add(p.baseMint); picks.push({ mint: p.baseMint, src, name: p.name }); }
const sample = [...picks.filter((x) => x.src === 'established').slice(0, 10), ...picks.filter((x) => x.src === 'trending').slice(0, 10), ...picks.filter((x) => x.src === 'new').slice(0, 10)];

const rows: any[] = [];
for (const s of sample) {
  const row: any = { mint: s.mint, name: s.name, discoveredVia: s.src };
  try {
    const { evidence, gaps } = await gatherEvidence(env, c, [USDC_MAINNET, s.mint], { holders: true });
    const f = evidence.mintFacts[s.mint]; const u = evidence.mintFacts[USDC_MAINNET];
    if (!f || !u) { row.error = 'mint facts unavailable'; rows.push(row); continue; }
    let quote: any;
    try { quote = (await c.jup.order({ inputMint: USDC_MAINNET, outputMint: s.mint, amount: AMOUNT })).quote; } catch (e) { row.quoteError = String((e as Error).message).slice(0, 80); }
    const intent: Intent = { id: 'eval', revision: 1, operation: 'swap', network: 'mainnet', signer: SIGNER, input: { network: 'mainnet', mint: USDC_MAINNET, tokenProgram: u.tokenProgram, decimals: u.decimals }, output: { network: 'mainnet', mint: s.mint, tokenProgram: f.tokenProgram, decimals: f.decimals }, amountUnits: AMOUNT, policyVersion: DEFAULT_SOFT.version, createdAtMs: Date.now() };
    const ev = { intent, quote, evidence, policy: DEFAULT_SOFT, hard: { ...DEFAULT_HARD, allowedNetworks: ['mainnet'] as any, allowedRoutePrograms: DEFAULT_ALLOWED_PROGRAMS }, nowMs: Date.now() };
    const a = ablate(ev);
    row.withCoinGecko = a.withProvider.status; row.withoutCoinGecko = a.withoutProvider.status; row.materialDifference = a.materialDifference;
    row.coinGeckoReasons = a.withProvider.reasons.filter((r) => r.outcome !== 'pass' && r.kind !== 'info').map((r) => r.code);
    row.degradedWithout = a.degraded; row.gaps = gaps; row.hadQuote = !!quote;
    row.liquidityUsd = evidence.liquidity.find((l) => l.mint === s.mint)?.reserveUsdE18 ? (BigInt(evidence.liquidity.find((l) => l.mint === s.mint)!.reserveUsdE18!) / 10n ** 18n).toString() : null;
    row.top10Bps = evidence.holders.find((h) => h.mint === s.mint)?.top10PctBps ?? null;
  } catch (e) { row.error = String((e as Error).message).slice(0, 120); }
  rows.push(row);
  console.log(row.name, row.withCoinGecko, '→', row.withoutCoinGecko, row.error ?? '');
}
const ok = rows.filter((r) => r.withCoinGecko);
const tally = (k: string) => Object.fromEntries(['eligible', 'review', 'blocked', 'unknown'].map((s) => [s, ok.filter((r) => r[k] === s).length]));
const summary = { date: new Date().toISOString(), amountUsdcUnits: AMOUNT, evaluated: ok.length, attempted: rows.length, withCoinGecko: tally('withCoinGecko'), withoutCoinGecko: tally('withoutCoinGecko'), decisionChanged: ok.filter((r) => r.materialDifference).length, decisionUnchanged: ok.filter((r) => !r.materialDifference).length };
writeFileSync('evidence/coingecko/ablation.json', JSON.stringify({ summary, rows }, null, 2));
console.log(summary);
