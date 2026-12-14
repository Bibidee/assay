// Lazy, cached, provenance-tagged CoinGecko market intelligence. NEVER on the transaction-preparation path:
// these endpoints are read-only context for the inspection screen; a failure here cannot block or alter a decision.
import type { Env } from './env.js';
import { network } from './env.js';
import { clients, memo } from './services.js';
import { HttpError, isAddress } from './util.js';
import { RANGES, classifyHolders, devSellEvidence, isRange, movementStatements, reconcileDevHolding, type Candle } from './intel-core.js';

type Cl = ReturnType<typeof clients>;
const attribution = 'Data provided by CoinGecko';
const e18 = (v: string | null | undefined) => (v == null ? null : Number(BigInt(v)) / 1e18);
const stamp = (ms: number) => new Date(ms).toISOString();

/** Bound every provider read so a rate-limited upstream (retry-after) degrades to 'unavailable' instead of hanging the screen. */
const within = <T,>(p: Promise<T>, ms = 9_000): Promise<T> => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

async function topPool(c: Cl, mint: string) {
  const r = await within(memo(`pools:${mint}`, 60_000, () => c.cg.tokenPools(mint)));
  const rel = r.pools.filter((p) => p.baseMint === mint || p.quoteMint === mint);
  const best = [...rel].sort((a, b) => (BigInt(b.reserveUsdE18 ?? '0') > BigInt(a.reserveUsdE18 ?? '0') ? 1 : -1))[0] ?? null;
  return { pools: r.pools, best, fetchedAtMs: r.meta.fetchedAtMs };
}

export async function chart(env: Env, c: Cl, mint: string, range: string) {
  if (!isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  if (!isRange(range)) throw new HttpError(400, 'BAD_RANGE', 'range must be 1h, 24h, 7d or 30d');
  const cfg = RANGES[range];
  const tp = await topPool(c, mint).catch(() => null);
  if (!tp?.best) return { mint, range, label: cfg.label, status: 'no-pool', candles: [], note: 'CoinGecko lists no pool for this token, so no price history is available.', attribution };
  const ttl = range === '1h' ? 30_000 : range === '24h' ? 60_000 : 300_000;
  try {
    const r = await within(memo(`ohlcv:${tp.best.address}:${range}`, ttl, () => c.cg.ohlcv(tp.best!.address, cfg.tf, cfg.limit, cfg.agg)));
    const candles = r.candles.filter((k) => [k.t, k.o, k.h, k.l, k.c].every(Number.isFinite));
    return { mint, range, label: cfg.label, status: candles.length ? 'ok' : 'empty', candles, pool: tp.best.address, dex: tp.best.dex, source: 'CoinGecko onchain OHLCV (deepest listed pool; USD)', fetchedAt: stamp(r.meta.fetchedAtMs), note: candles.length ? 'Window high/low are for this chart range only; they are not all-time values.' : 'CoinGecko returned no candles for this range.', attribution };
  } catch (e) {
    return { mint, range, label: cfg.label, status: 'unavailable', candles: [], note: 'Price history is temporarily unavailable from CoinGecko.', error: (e as Error).message.slice(0, 80), attribution };
  }
}

export async function intel(env: Env, c: Cl, mint: string) {
  if (!isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  const now = Date.now();
  const tp = await topPool(c, mint).catch(() => null);
  const poolSet = new Set((tp?.pools ?? []).map((p) => p.address));
  const [holdersR, devR, tradesR, candlesR] = await Promise.allSettled([
    within(memo(`th20:${mint}`, 300_000, () => c.cg.topHoldersN(mint, 20))),
    within(memo(`dev:${mint}`, 300_000, () => c.cg.tokenDeveloper(mint))),
    within(memo(`trades:${mint}`, 30_000, () => c.cg.tokenTrades(mint))),
    tp?.best ? within(memo(`ohlcv:${tp.best.address}:24h`, 60_000, () => c.cg.ohlcv(tp.best!.address, RANGES['24h'].tf, RANGES['24h'].limit, RANGES['24h'].agg))) : Promise.reject(new Error('no-pool')),
  ]);
  const gaps: string[] = [];
  // ---- holders ----
  let holders: unknown = { status: 'unavailable' };
  if (holdersR.status === 'fulfilled') {
    const h = classifyHolders(holdersR.value.holders, poolSet);
    holders = { status: h.coverage === 'none' ? 'empty' : 'ok', ...h, sourceTime: holdersR.value.sourceTime ?? null, fetchedAt: stamp(holdersR.value.meta.fetchedAtMs), source: 'CoinGecko onchain top_holders (up to 20 rows)' };
  } else gaps.push('holders');
  // ---- developer exposure ----
  let developer: Record<string, unknown> = { status: 'unknown', note: 'CoinGecko does not attribute a developer address for this token. ASSAY does not guess one.' };
  if (devR.status === 'fulfilled' && devR.value.developerAddress && isAddress(devR.value.developerAddress)) {
    const addr = devR.value.developerAddress;
    const rpc = await within(memo(`devhold:${network(env)}:${mint}:${addr}`, 120_000, () => c.rpc.holdingPct(addr, mint))).catch(() => null);
    const holding = reconcileDevHolding(devR.value.developerPct, rpc ? rpc.pct : null);
    const tr = await within(memo(`wt:${addr}`, 120_000, () => c.cg.walletTrades(addr, 1))).catch(() => null);
    developer = {
      status: 'attributed', address: addr, attribution: 'CoinGecko-attributed developer address (provider field developer_address)',
      holding, providerPct: devR.value.developerPct, rpcVerifiedAt: rpc ? stamp(Date.now()) : null,
      sales24h: tr ? devSellEvidence(tr.trades, mint, now, 24) : { status: 'unavailable', note: 'Developer trade history unavailable from CoinGecko; absence of data is not evidence of no sales.' },
      note: 'Provider-attributed address; ASSAY does not infer intent from any of these figures.',
    };
  } else if (devR.status === 'rejected') { developer = { status: 'unavailable', note: 'CoinGecko token info could not be read.' }; gaps.push('developer'); }
  // ---- movement ----
  const best = tp?.best;
  const pool = best ? { name: best.name, dex: best.dex, buys24h: best.buys24h, sells24h: best.sells24h, volume24hUsd: e18(best.volume24hUsdE18), reserveUsd: e18(best.reserveUsdE18), change1hPct: best.change1hBps == null ? null : best.change1hBps / 100, change24hPct: best.change24hBps == null ? null : best.change24hBps / 100 } : null;
  const candles: Candle[] | null = candlesR.status === 'fulfilled' ? candlesR.value.candles : null;
  const movement = { statements: movementStatements({ candles24h: candles, trades: tradesR.status === 'fulfilled' ? tradesR.value.trades : null, pool, nowMs: now }), poolFetchedAt: tp ? stamp(tp.fetchedAtMs) : null, note: 'Descriptive only. ASSAY states what the data shows and never offers a cause.' };
  if (tradesR.status === 'rejected') gaps.push('trades');
  if (candlesR.status === 'rejected') gaps.push('ohlcv');
  return { mint, network: network(env), generatedAt: stamp(now), holders, developer, movement, gaps, attribution };
}
