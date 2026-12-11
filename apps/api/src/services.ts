import { CoinGecko, Jupiter, Rpc, poolsToLiquidity, type CallMeta, type FetchLike } from '@assay/adapters';
import type { EvidenceSet, MintFacts } from '@assay/decision';
import { WSOL_MINT } from '@assay/decision';
import type { Env } from './env.js';
import { network, rpcUrl } from './env.js';

const f: FetchLike = (u, i) => fetch(u, i as RequestInit) as any;

/** Usage accounting: one row per provider/day, bounded writes. */
export function usageRecorder(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
  const counts = new Map<string, { calls: number; errors: number }>();
  const on = (m: CallMeta) => { const c = counts.get(m.provider) ?? { calls: 0, errors: 0 }; c.calls++; if (m.status === 0 || m.status >= 400) c.errors++; counts.set(m.provider, c); };
  const flush = () => { const day = new Date().toISOString().slice(0, 10); ctx.waitUntil(env.DB.batch([...counts].map(([p, c]) => env.DB.prepare('INSERT INTO provider_usage (day,provider,calls,errors) VALUES (?,?,?,?) ON CONFLICT(day,provider) DO UPDATE SET calls=calls+excluded.calls, errors=errors+excluded.errors').bind(day, p, c.calls, c.errors))).catch(() => {})); };
  return { on, flush };
}

export function clients(env: Env, onCall?: (m: CallMeta) => void) {
  return {
    cg: new CoinGecko({ apiKey: env.COINGECKO_API_KEY, fetch: f, onCall, baseUrl: env.APP_ENV === 'test' ? env.TEST_CG_BASE : undefined }),
    jup: new Jupiter({ apiKey: env.JUPITER_API_KEY, fetch: f, onCall, baseUrl: env.APP_ENV === 'test' ? env.TEST_JUP_BASE : undefined }),
    rpc: new Rpc({ url: rpcUrl(env), network: network(env), fetch: f, onCall }),
  };
}

/** In-isolate coalescing cache (TTL-bounded) so concurrent requests share one upstream call. */
const cache = new Map<string, { exp: number; v: Promise<any> }>();
export function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>, onFresh?: (v: T, expMs: number) => void): Promise<T> {
  const t = Date.now(); const hit = cache.get(key);
  if (hit && hit.exp > t) return hit.v;
  const v = fn().then((x) => { onFresh?.(x, t + ttlMs); return x; }).catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { exp: t + ttlMs, v });
  if (cache.size > 500) for (const [k, e] of cache) if (e.exp < t) cache.delete(k);
  return v;
}

/** Preload the isolate cache from the shared D1 cache with ONE query (replaces up to ~8 provider subrequests per evaluation). */
async function warm(env: Env, keys: string[]) {
  const t = Date.now(); const need = keys.filter((k) => !(cache.get(k)?.exp! > t));
  if (!need.length) return;
  try {
    const rows = (await env.DB.prepare(`SELECT k,v,expires_at FROM kv_cache WHERE expires_at>? AND k IN (${need.map(() => '?').join(',')})`).bind(t, ...need).all<{ k: string; v: string; expires_at: number }>()).results;
    for (const r of rows) cache.set(r.k, { exp: r.expires_at, v: Promise.resolve(JSON.parse(r.v)) });
  } catch { /* cache is an optimisation only */ }
}
async function persist(env: Env, fresh: { k: string; v: unknown; exp: number }[]) {
  const stmts: D1PreparedStatement[] = [];
  for (const f of fresh) { try { stmts.push(env.DB.prepare('INSERT INTO kv_cache (k,v,expires_at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, expires_at=excluded.expires_at').bind(f.k, JSON.stringify(f.v), f.exp)); } catch { /* not serialisable: skip */ } }
  if (stmts.length) await env.DB.batch(stmts).catch(() => {});
}

/** Gather independent CoinGecko evidence + chain facts for mints. Failures degrade coverage; they are never turned into zeros. */
export async function gatherEvidence(env: Env, c: ReturnType<typeof clients>, mints: string[], opts: { holders?: boolean } = {}): Promise<{ evidence: EvidenceSet; gaps: string[] }> {
  const uniq = [...new Set(mints.map((m) => (m === 'SOL' ? WSOL_MINT : m)))];
  const ev: EvidenceSet = { prices: [], liquidity: [], holders: [], security: [], mintFacts: {} };
  const gaps: string[] = [];
  const pxKey = `px:${[...uniq].sort().join(',')}`;
  await warm(env, [pxKey, ...uniq.flatMap((m) => [`pools:${m}`, `info:${m}`, `mint:${network(env)}:${m}`, ...(opts.holders ? [`th:${m}`] : [])])]);
  const fresh: { k: string; v: unknown; exp: number }[] = [];
  const memo2 = <T,>(k: string, ttl: number, fn: () => Promise<T>) => memo(k, ttl, fn, (v, exp) => fresh.push({ k, v, exp }));
  await Promise.all([
    memo2(pxKey, 15_000, () => c.cg.tokenPrices(uniq)).then((r) => { ev.prices.push(...r.prices); ev.liquidity.push(...r.liquidity); r.missing.forEach((m) => gaps.push(`coingecko:no-price:${m}`)); }).catch((e) => gaps.push(`coingecko:prices:${(e as Error).message.slice(0, 60)}`)),
    ...uniq.flatMap((m) => [
      memo2(`pools:${m}`, 60_000, () => c.cg.tokenPools(m)).then((r) => { const l = poolsToLiquidity(m, r.pools, r.meta.fetchedAtMs); if (l) { ev.liquidity = ev.liquidity.filter((x) => !(x.mint === m && x.coverage !== 'full')); ev.liquidity.push(l); } }).catch(() => gaps.push(`coingecko:pools:${m}`)),
      memo2(`info:${m}`, 300_000, () => c.cg.tokenInfo(m)).then((r) => { if (r.security) ev.security.push(r.security); if (r.holders) ev.holders.push(r.holders); }).catch(() => gaps.push(`coingecko:info:${m}`)),
      ...(opts.holders ? [memo2(`th:${m}`, 300_000, () => c.cg.topHolders(m)).then((r) => { if (r.holders) { ev.holders = ev.holders.filter((x) => x.mint !== m); ev.holders.push(r.holders); } }).catch(() => gaps.push(`coingecko:holders:${m}`))] : []),
      memo2(`mint:${network(env)}:${m}`, 120_000, () => c.rpc.mintFacts(m)).then((f: MintFacts | null) => { if (f) ev.mintFacts[m] = f; else gaps.push(`rpc:no-mint:${m}`); }).catch(() => gaps.push(`rpc:mint:${m}`)),
    ]),
  ]);
  await persist(env, fresh);
  return { evidence: ev, gaps };
}
export const _clearMemoForTests = () => cache.clear();
