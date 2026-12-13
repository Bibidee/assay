// Wallet intelligence from CoinGecko Solana wallet trades/transfers. Three disjoint categories, never merged:
//   assay-verified  : signatures ASSAY itself verified on-chain (tx_receipts)
//   indexed         : activity CoinGecko indexed that ASSAY did not verify (swaps / transfers)
//   provider-pnl    : CoinGecko's own PnL estimate (kept in the wallet response, labelled as an estimate)
// A transaction appears in exactly one category: ASSAY-verified wins over indexed; a swap wins over its constituent transfers.
import type { Env } from './env.js';
import { network } from './env.js';
import { clients, memo } from './services.js';
import { HttpError, isAddress } from './util.js';

type Cl = ReturnType<typeof clients>;
const attribution = 'Data provided by CoinGecko';
const SOL_MINT = 'So11111111111111111111111111111111111111112';

export interface ActivityRow { signature: string; time: string; category: 'assay-verified' | 'indexed-swap' | 'indexed-transfer'; summary: string; usd: number | null; mint: string | null }

/** Pure: build disjoint activity rows. `verified` = signatures from tx_receipts for this wallet. */
export function buildActivity(input: { trades: { txHash: string; blockTime: string; fromToken: string; toToken: string; kind: string; volumeUsd: number | null }[]; transfers: { txHash: string; direction: string; tokenAddress: string; amount: string; blockTime: string; usd: number | null }[]; verified: Map<string, { time: string; summary: string }> }): ActivityRow[] {
  const seen = new Set<string>();
  const rows: ActivityRow[] = [];
  for (const [signature, v] of input.verified) { seen.add(signature); rows.push({ signature, time: v.time, category: 'assay-verified', summary: v.summary, usd: null, mint: null }); }
  for (const t of input.trades) {
    if (seen.has(t.txHash)) continue; seen.add(t.txHash);
    rows.push({ signature: t.txHash, time: t.blockTime, category: 'indexed-swap', summary: `Swap (${t.kind || 'trade'})`, usd: t.volumeUsd, mint: t.kind === 'sell' ? t.fromToken : t.toToken });
  }
  for (const t of input.transfers) {
    if (seen.has(t.txHash)) continue; seen.add(t.txHash); // a transfer that is part of an indexed swap or ASSAY tx is not listed again
    rows.push({ signature: t.txHash, time: t.blockTime, category: 'indexed-transfer', summary: `${t.direction === 'in' ? 'Received' : 'Sent'} ${t.amount || ''}`.trim(), usd: t.usd, mint: t.tokenAddress });
  }
  return rows.sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || a.signature.localeCompare(b.signature));
}

export interface Holding { mint: string; valueUsd: number | null }
export interface Insight { id: string; level: 'info' | 'watch'; text: string; mint?: string; basis: string }
/** Pure portfolio observations. Unpriced holdings are NEVER counted as zero: they are reported as incomplete coverage. */
export function portfolioInsights(holdings: Holding[], reserveUsd: Map<string, number | null>, solValueUsd: number | null): { totalKnownUsd: number; pricedCount: number; unpricedCount: number; complete: boolean; insights: Insight[] } {
  const priced = holdings.filter((h) => h.valueUsd != null);
  const unpriced = holdings.length - priced.length;
  const known = priced.reduce((s, h) => s + h.valueUsd!, 0) + (solValueUsd ?? 0);
  const insights: Insight[] = [];
  if (unpriced > 0) insights.push({ id: 'partial-pricing', level: 'watch', text: `${unpriced} holding(s) have no CoinGecko price, so the total is a lower bound, not a complete value.`, basis: 'CoinGecko token price coverage' });
  if (known > 0) {
    const all = [...priced.map((h) => ({ mint: h.mint, v: h.valueUsd! })), ...(solValueUsd ? [{ mint: SOL_MINT, v: solValueUsd }] : [])].sort((a, b) => b.v - a.v);
    const top = all[0]!;
    const share = (top.v / known) * 100;
    if (share >= 50 && all.length > 1) insights.push({ id: 'concentration', level: 'watch', text: `${share.toFixed(0)}% of the priced value is in one asset.`, mint: top.mint, basis: 'priced holdings only' });
    for (const h of priced) {
      const r = reserveUsd.get(h.mint);
      if (r != null && h.valueUsd! > 0 && r > 0 && h.valueUsd! / r >= 0.02) insights.push({ id: 'thin-liquidity', level: 'watch', text: `This position is about ${((h.valueUsd! / r) * 100).toFixed(1)}% of the deepest listed pool reserve, so selling it could move the price.`, mint: h.mint, basis: 'CoinGecko pool reserve vs reference value' });
    }
  }
  return { totalKnownUsd: Number(known.toFixed(2)), pricedCount: priced.length, unpricedCount: unpriced, complete: unpriced === 0, insights };
}

export async function activity(env: Env, c: Cl, address: string, page: number) {
  if (!isAddress(address)) throw new HttpError(400, 'BAD_ADDRESS', 'Invalid address');
  if (network(env) !== 'mainnet') return { address, network: network(env), status: 'not-applicable', note: 'CoinGecko indexes mainnet only. Devnet activity is shown from ASSAY receipts, never mixed with mainnet intelligence.', rows: [], attribution };
  const within = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), 9_000))]);
  const [tr, tf] = await Promise.allSettled([within(memo(`wtr:${address}:${page}`, 60_000, () => c.cg.walletTrades(address, page))), within(memo(`wtf:${address}:${page}`, 60_000, () => c.cg.walletTransfers(address, page)))]);
  const verified = new Map<string, { time: string; summary: string }>();
  const q = await env.DB.prepare(`SELECT r.signature, r.created_at, r.intent_id, r.request_id FROM tx_receipts r LEFT JOIN intents i ON i.id=r.intent_id AND i.address=? WHERE r.network=? AND r.verified=1 AND r.deviation IS NULL AND (i.address IS NOT NULL OR r.request_id IN (SELECT id FROM payment_requests WHERE recipient=? AND network=? AND status='paid')) ORDER BY r.created_at DESC LIMIT 50`).bind(address, network(env), address, network(env)).all<{ signature: string; created_at: number; intent_id: string | null; request_id: string | null }>().then((r) => r.results).catch(() => []);
  for (const r of q) verified.set(r.signature, { time: new Date(r.created_at).toISOString(), summary: r.request_id ? 'Payment request settled (ASSAY-verified)' : 'ASSAY-reviewed transaction (chain-verified)' });
  const rows = buildActivity({ trades: tr.status === 'fulfilled' ? tr.value.trades : [], transfers: tf.status === 'fulfilled' ? tf.value.transfers : [], verified });
  const gaps = [tr.status === 'rejected' ? 'trades' : null, tf.status === 'rejected' ? 'transfers' : null].filter(Boolean);
  return { address, network: 'mainnet', status: gaps.length === 2 ? 'unavailable' : gaps.length ? 'partial' : 'ok', page, rows: page === 1 ? rows : rows.filter((r) => r.category !== 'assay-verified'), gaps, note: 'Indexed activity comes from CoinGecko and may lag the chain or omit transactions; it is not a complete history and not a PnL.', attribution };
}

export async function insights(env: Env, c: Cl, holdings: Holding[], solValueUsd: number | null) {
  if (network(env) !== 'mainnet') return { status: 'not-applicable', note: 'Portfolio observations use mainnet CoinGecko data only.', insights: [] };
  const mints = holdings.map((h) => h.mint).slice(0, 30);
  const reserve = new Map<string, number | null>();
  if (mints.length) {
    const r = await memo(`pxr:${mints.join(',')}`, 60_000, () => c.cg.tokenPrices(mints)).catch(() => null);
    for (const l of r?.liquidity ?? []) reserve.set(l.mint, l.reserveUsdE18 ? Number(BigInt(l.reserveUsdE18)) / 1e18 : null);
  }
  return { status: 'ok', ...portfolioInsights(holdings, reserve, solValueUsd), attribution };
}
