import type { Env } from './env.js';
import { network } from './env.js';
import { clients, memo } from './services.js';
import { HttpError } from './util.js';
import { buildQuote, isFiat, type Quote } from './fx-core.js';

type Cl = ReturnType<typeof clients>;
export const USDC_MAINNET = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/** Current quote for `amount` of `currency`. Rates are cached 20 s per isolate (one CoinGecko call serves all currencies). */
export async function quote(env: Env, c: Cl, currency: string, amount: string): Promise<Quote> {
  const cur = String(currency ?? '').toUpperCase();
  if (!isFiat(cur)) throw new HttpError(400, 'BAD_CURRENCY', 'Supported currencies: USD, NGN, EUR, GBP, KES');
  let r: Awaited<ReturnType<Cl['cg']['usdcFiatRates']>> | null = null;
  try { r = await memo('fx:usdc', 20_000, () => c.cg.usdcFiatRates()); } catch { r = null; }
  try {
    return buildQuote({ currency: cur, fiatAmount: String(amount ?? '').trim(), rateText: r?.rates[cur] ?? null, observedAtMs: r?.observedAtMs ?? null, fetchedAtMs: r?.meta.fetchedAtMs ?? Date.now(), judge: network(env) !== 'mainnet' });
  } catch (e) { if ((e as Error).message === 'BAD_FIAT_AMOUNT') throw new HttpError(400, 'BAD_FIAT_AMOUNT', 'Enter a positive amount with at most 2 decimals'); throw e; }
}
