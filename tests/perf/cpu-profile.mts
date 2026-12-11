/* Node-side CPU profile (process.cpuUsage, network wait excluded) of each provider call + normalisation used by an intent evaluation.
 * Absolute numbers differ from workerd, relative cost shows where the CPU goes.  Run with the secrets env + NODE_USE_ENV_PROXY=1. */
import { clients } from '../../apps/api/src/services.js';
import { USDC_MAINNET } from '@assay/decision';
const env: any = { APP_ENV: 'production', NETWORK: 'mainnet', COINGECKO_API_KEY: process.env.COINGECKO_API_KEY, JUPITER_API_KEY: process.env.JUPITER_API_KEY, HELIUS_API_KEY: process.env.HELIUS_API_KEY };
const c = clients(env);
const cpu = async <T,>(name: string, f: () => Promise<T>): Promise<T> => { const a = process.cpuUsage(); const t = performance.now(); const r = await f(); const u = process.cpuUsage(a); console.log(name.padEnd(22), 'cpu', ((u.user + u.system) / 1000).toFixed(1).padStart(6), 'ms  wall', (performance.now() - t).toFixed(0).padStart(5), 'ms'); return r; };
const pools = await c.cg.topPools(1); const mint = pools.pools.find((p) => p.baseMint && p.baseMint !== USDC_MAINNET)!.baseMint!;
for (let round = 0; round < 2; round++) {
  console.log('--- round', round + 1, '(second round = warm JIT)');
  await cpu('cg.tokenPrices', () => c.cg.tokenPrices([USDC_MAINNET, mint]));
  await cpu('cg.tokenPools', () => c.cg.tokenPools(mint));
  await cpu('cg.tokenInfo', () => c.cg.tokenInfo(mint));
  await cpu('cg.topHolders', () => c.cg.topHolders(mint));
  await cpu('rpc.mintFacts', () => c.rpc.mintFacts(mint));
  await cpu('jup.order (quote)', () => c.jup.order({ inputMint: USDC_MAINNET, outputMint: mint, amount: '25000000' }));
  await cpu('jup.build', () => c.jup.build({ inputMint: USDC_MAINNET, outputMint: mint, amount: '25000000', taker: '11111111111111111111111111111112', slippageBps: 50 }).catch(() => null));
}
