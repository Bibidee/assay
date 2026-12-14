/**
 * Deterministic token/wallet intelligence over CoinGecko observations. Pure functions: no I/O, no clocks other than the passed `nowMs`.
 * Design rules (documented in docs/DESIGN_NOTES.md):
 *  - a balance reduction is never called a sale; a "sale" needs a matching swap trade selling this token from the attributed wallet;
 *  - holders are excluded from adjusted concentration ONLY when CoinGecko labels them exactly "LP" or their address is one of the token's pools
 *    returned by CoinGecko; every other label stays included and visible;
 *  - a window high/low is always called a window high/low, never an all-time high;
 *  - incomplete history is labelled incomplete and never summed into a total.
 */
import type { TradeRow } from '@assay/adapters';

export interface Holder { rank: number; address: string; pctBps: number; label: string | null; valueUsd: number | null }
export interface HolderView extends Holder { class: 'pool' | 'labelled' | 'unidentified'; includedInAdjusted: boolean; why: string }

export function classifyHolders(holders: Holder[], poolAddresses: Set<string>): { rows: HolderView[]; rawTop10Bps: number | null; adjustedTop10Bps: number | null; excluded: HolderView[]; coverage: 'full' | 'partial' | 'none'; note: string } {
  if (!holders.length) return { rows: [], rawTop10Bps: null, adjustedTop10Bps: null, excluded: [], coverage: 'none', note: 'CoinGecko returned no holder rows for this token.' };
  const sorted = [...holders].sort((a, b) => a.rank - b.rank);
  const rows: HolderView[] = sorted.map((h) => {
    const isPool = poolAddresses.has(h.address) || (h.label ?? '').trim().toUpperCase() === 'LP';
    if (isPool) return { ...h, class: 'pool', includedInAdjusted: false, why: poolAddresses.has(h.address) ? 'address is a pool CoinGecko lists for this token' : 'CoinGecko labels it LP' };
    if (h.label) return { ...h, class: 'labelled', includedInAdjusted: true, why: `labelled "${h.label}" by CoinGecko; not treated as a pool, so kept in the adjusted figure` };
    return { ...h, class: 'unidentified', includedInAdjusted: true, why: 'no label; an unidentified address is never assumed to be a developer or exempt' };
  });
  const raw = sorted.slice(0, 10).reduce((a, h) => a + h.pctBps, 0);
  const kept = rows.filter((r) => r.includedInAdjusted);
  const top10 = kept.slice(0, 10);
  const excluded = rows.filter((r) => !r.includedInAdjusted);
  const complete = top10.length === 10 || sorted.length < 10 ? true : false;
  // If fewer than 10 non-pool holders are listed the adjusted figure covers only the listed holders: say so.
  const coverage: 'full' | 'partial' = top10.length === 10 ? 'full' : 'partial';
  void complete;
  return { rows, rawTop10Bps: raw, adjustedTop10Bps: top10.reduce((a, h) => a + h.pctBps, 0), excluded, coverage, note: excluded.length ? `${excluded.length} pool address(es) shown separately; only reliably identified pools are excluded. Method: raw = combined share of total supply held by the 10 largest listed holders; adjusted = the same measure over the 10 largest listed holders that are not identified pools (pool balances stay in the supply denominator, and the figure covers only the holders CoinGecko lists).` : 'No reliably identified pool among the listed holders; the adjusted figure equals the raw figure.' };
}

export type DevHolding =
  | { state: 'unknown'; reason: string }
  | { state: 'verified'; providerPct: number | null; rpcPct: number; discrepancyPct: number | null; material: boolean; zero: boolean };
/** Independent check of provider-reported developer holdings. `material` = differs by more than 1 percentage point (a display flag, not a policy). */
export function reconcileDevHolding(providerPct: number | null, rpcPct: number | null): DevHolding {
  if (rpcPct === null) return { state: 'unknown', reason: providerPct === null ? 'Neither CoinGecko nor Solana RPC returned a developer holding.' : 'Solana RPC could not confirm the holding; only the provider figure exists.' };
  const d = providerPct === null ? null : Math.abs(providerPct - rpcPct);
  return { state: 'verified', providerPct, rpcPct, discrepancyPct: d, material: d !== null && d > 1, zero: rpcPct === 0 };
}

export interface DevSales { windowHours: number; count: number; usd: number | null; usdComplete: boolean; first: string | null; last: string | null; txs: string[]; coverage: 'covers-window' | 'may-not-cover-window'; note: string }
/** Swap trades by the attributed wallet that sell `mint`. Evidence = provider-indexed swaps, nothing inferred from balance changes. */
export function devSellEvidence(trades: TradeRow[], mint: string, nowMs: number, windowHours = 24): DevSales {
  const from = nowMs - windowHours * 3600_000;
  const inWin = trades.filter((t) => { const ts = Date.parse(t.blockTime); return Number.isFinite(ts) && ts >= from; });
  const sells = inWin.filter((t) => t.fromToken === mint);
  const oldest = trades.length ? Math.min(...trades.map((t) => Date.parse(t.blockTime)).filter(Number.isFinite)) : Infinity;
  const covers = trades.length > 0 && oldest <= from;
  const usdVals = sells.map((t) => t.volumeUsd);
  return {
    windowHours, count: sells.length, usd: sells.length && usdVals.every((v) => v !== null) ? Number((usdVals as number[]).reduce((a, b) => a + b, 0).toFixed(2)) : null,
    usdComplete: usdVals.every((v) => v !== null), first: sells.length ? sells.map((t) => t.blockTime).sort()[0]! : null, last: sells.length ? sells.map((t) => t.blockTime).sort().at(-1)! : null,
    txs: sells.slice(0, 5).map((t) => t.txHash), coverage: covers ? 'covers-window' : 'may-not-cover-window',
    note: covers ? 'CoinGecko-indexed swaps by this wallet within the window. A sale is not evidence of bad intent.' : 'CoinGecko returned only its most recent swaps for this wallet; older swaps inside the window may exist.',
  };
}

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }
export const RANGES = { '1h': { tf: 'minute' as const, agg: 1, limit: 60, label: 'Last hour (1-minute candles)' }, '24h': { tf: 'minute' as const, agg: 15, limit: 96, label: 'Last 24 hours (15-minute candles)' }, '7d': { tf: 'hour' as const, agg: 1, limit: 168, label: 'Last 7 days (hourly candles)' }, '30d': { tf: 'day' as const, agg: 1, limit: 30, label: 'Last 30 days (daily candles)' } };
export type RangeKey = keyof typeof RANGES;
export const isRange = (x: unknown): x is RangeKey => typeof x === 'string' && x in RANGES;

/** Window statistics. The high/low are the extremes OF THIS WINDOW only. */
export function windowStats(candles: Candle[]) {
  const c = candles.filter((x) => [x.t, x.o, x.h, x.l, x.c].every(Number.isFinite) && x.h >= x.l);
  if (c.length < 2) return null;
  const first = c[0]!, last = c.at(-1)!;
  return { from: first.t, to: last.t, open: first.o, close: last.c, changePct: first.o > 0 ? ((last.c - first.o) / first.o) * 100 : null, windowHigh: Math.max(...c.map((x) => x.h)), windowLow: Math.min(...c.map((x) => x.l)), volume: c.reduce((a, x) => a + (Number.isFinite(x.v) ? x.v : 0), 0), candles: c.length };
}

/** Volume divided by liquidity, defined only when both belong to the SAME pool and liquidity is positive. */
export const volumeToLiquidity = (volumeUsd: number, reserveUsd: number): number | null => (Number.isFinite(volumeUsd) && Number.isFinite(reserveUsd) && reserveUsd > 0 ? volumeUsd / reserveUsd : null);

export interface Statement { text: string; basis: string }
/** Deterministic, number-backed statements about OBSERVED movement. No causal explanation is ever offered. */
export function movementStatements(i: { candles24h: Candle[] | null; trades: TradeRow[] | null; pool: { name?: string | null; dex?: string | null; buys24h: number | null; sells24h: number | null; volume24hUsd: number | null; reserveUsd: number | null; change1hPct: number | null; change24hPct: number | null } | null; nowMs: number }): Statement[] {
  const out: Statement[] = [];
  const pct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(Math.abs(n) < 10 ? 2 : 1)}%`;
  if (i.pool?.change1hPct != null) out.push({ text: `Price ${pct(i.pool.change1hPct)} over the last hour.`, basis: 'CoinGecko pool price change (1h)' });
  if (i.pool?.change24hPct != null) out.push({ text: `Price ${pct(i.pool.change24hPct)} over the last 24 hours.`, basis: 'CoinGecko pool price change (24h)' });
  const ws = i.candles24h ? windowStats(i.candles24h) : null;
  if (ws) {
    out.push({ text: `Within the last 24 hours the price ranged from ${ws.windowLow.toPrecision(4)} to ${ws.windowHigh.toPrecision(4)} USD (candle highs and lows within this window only, not an all-time high).`, basis: `OHLCV, ${ws.candles} candles` });
    const half = Math.floor(i.candles24h!.length / 2);
    if (half >= 4) {
      const a = i.candles24h!.slice(0, half).reduce((s, x) => s + (Number.isFinite(x.v) ? x.v : 0), 0), b = i.candles24h!.slice(half).reduce((s, x) => s + (Number.isFinite(x.v) ? x.v : 0), 0);
      if (a > 0) out.push({ text: `Trading volume in the later half of the window was ${(b / a).toFixed(1)}x the earlier half.`, basis: 'OHLCV volume, two equal halves of the 24h window' });
    }
  }
  if (i.pool?.buys24h != null && i.pool.sells24h != null && i.pool.buys24h + i.pool.sells24h > 0) out.push({ text: `${i.pool.buys24h} buys and ${i.pool.sells24h} sells in 24 hours.`, basis: 'CoinGecko pool transaction counts (24h)' });
  if (i.trades?.length) {
    const sorted = [...i.trades].sort((a, b) => Date.parse(b.blockTime) - Date.parse(a.blockTime));
    const priced = sorted.filter((t) => t.volumeUsd !== null && (t.kind === 'buy' || t.kind === 'sell'));
    if (priced.length >= 5) {
      const buy = priced.filter((t) => t.kind === 'buy').reduce((s, t) => s + t.volumeUsd!, 0), sell = priced.filter((t) => t.kind === 'sell').reduce((s, t) => s + t.volumeUsd!, 0), tot = buy + sell;
      const span = Math.max(0, Date.parse(priced[0]!.blockTime) - Date.parse(priced.at(-1)!.blockTime));
      if (tot > 0) out.push({ text: `Among the latest ${priced.length} trades (spanning ${Math.max(1, Math.round(span / 60_000))} min), ${Math.round((sell / tot) * 100)}% of the USD volume was sells.`, basis: 'CoinGecko token trades (most recent page only)' });
      const big = [...priced].sort((a, b) => b.volumeUsd! - a.volumeUsd!)[0]!;
      out.push({ text: `Largest recent trade: a ${big.kind} of about ${big.volumeUsd!.toFixed(2)} USD.`, basis: `tx ${big.txHash.slice(0, 8)}…` });
    }
  }
  if (i.pool?.reserveUsd != null && i.pool.volume24hUsd != null && i.pool.reserveUsd > 0) {
    const where = i.pool.name ? `${i.pool.name}${i.pool.dex ? ' on ' + i.pool.dex : ''}` : 'the largest pool';
    out.push({ text: `In ${where}, 24h volume is ${volumeToLiquidity(i.pool.volume24hUsd, i.pool.reserveUsd)!.toFixed(2)}x that pool's liquidity of ${Math.round(i.pool.reserveUsd).toLocaleString('en-US')} USD.`, basis: 'CoinGecko pool volume and liquidity, same pool' });
  }
  return out;
}
