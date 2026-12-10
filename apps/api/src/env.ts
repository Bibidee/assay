import type { Network } from '@assay/decision';
export interface Env {
  DB: D1Database;
  APP_ENV: 'production' | 'judge' | 'test';
  NETWORK: 'mainnet' | 'devnet' | 'fork';
  /** test-only private Surfpool fork RPC; ignored unless APP_ENV=test */
  FORK_RPC_URL?: string;
  /** test-only upstream forwarders (sandbox cannot resolve DNS from workerd); ignored unless APP_ENV=test */
  TEST_CG_BASE?: string; TEST_JUP_BASE?: string;
  ALLOWED_WEB_ORIGINS: string;
  FLAG_SWAP: string; FLAG_PAY: string; FLAG_EARN: string; FLAG_RWA: string;
  COINGECKO_API_KEY: string; JUPITER_API_KEY: string; HELIUS_API_KEY: string; SESSION_SIGNING_SECRET: string;
  FCM_PROJECT_ID?: string; FCM_SERVICE_ACCOUNT_JSON?: string;
}
export const network = (e: Env): Network => (e.APP_ENV === 'test' && e.NETWORK === 'fork' ? 'fork' : e.NETWORK === 'devnet' ? 'devnet' : 'mainnet');
export const flagOn = (e: Env, f: 'SWAP' | 'PAY' | 'EARN' | 'RWA') => (e as any)[`FLAG_${f}`] === 'on';
/** Credentialed RPC URL is built server-side only and never returned to clients or logged. */
export const rpcUrl = (e: Env) => e.APP_ENV === 'test' && e.NETWORK === 'fork' && e.FORK_RPC_URL ? e.FORK_RPC_URL : `https://${e.NETWORK === 'devnet' ? 'devnet' : 'mainnet'}.helius-rpc.com/?api-key=${e.HELIUS_API_KEY}`;
