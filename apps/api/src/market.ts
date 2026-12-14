import { DEFAULT_HARD, DEFAULT_SOFT, ablate, evaluate, formatScaled, reconcileSecurity, type Intent } from '@assay/decision';
import { rwaSolanaTokens } from '@assay/adapters';
import type { Env } from './env.js';
import { flagOn, network } from './env.js';
import { clients, gatherEvidence, memo } from './services.js';
import { HttpError, isAddress } from './util.js';
import { assetMeta, providerImage, safeImageUrl } from './assets.js';
import { canonicalOf } from './canonical.js';
import { metaFor } from './search.js';

type Cl = ReturnType<typeof clients>;
const attribution = 'Data provided by CoinGecko';

export async function discover(env: Env, c: Cl, kind: string, page: number) {
  const r = await memo(`disc:${kind}:${page}`, 30_000, () => (kind === 'new' ? c.cg.newPools(page) : kind === 'established' ? c.cg.topPools(page) : c.cg.trendingPools('1h', page)));
  // One batched, exact-mint metadata lookup enriches every row, so Home and Explore render from the same response. A provider failure marks rows retryable; it never invents an image.
  const net = network(env);
  const mints = [...new Set(r.pools.map((p) => p.baseMint).filter((m): m is string => !!m))].slice(0, 30);
  const meta = mints.length ? await metaFor(env, c, mints, net === 'devnet' ? 'devnet' : 'mainnet').catch(() => ({} as Record<string, any>)) : {};
  const pools = r.pools.map((p) => { const m = p.baseMint ? meta[p.baseMint] : undefined; return { ...p, symbol: m?.symbol ?? null, tokenName: m?.name ?? null, imageUrl: safeImageUrl(m?.imageUrl) ?? null, metadataRetryable: !m || m.retryable === true, canonical: m?.canonical === true }; });
  return { kind, page, network: net, referenceOnly: net === 'devnet', referenceNote: net === 'devnet' ? 'Mainnet reference data from CoinGecko. Not devnet valuation or executable devnet liquidity.' : undefined, scope: 'Solana pools (CoinGecko onchain)', fetchedAtMs: r.meta.fetchedAtMs, rankingBasis: kind === 'new' ? 'pool_created_at (most recent first, provider order)' : kind === 'established' ? 'CoinGecko default pool ranking (liquidity/volume); a ranking, not an assessment that a token is established or safe' : 'provider trending_pools metric (1h)', changeBasis: '24h price change of the pool, CoinGecko', pools, attribution };
}

export async function search(c: Cl, q: string) {
  q = String(q);
  if (isAddress(q)) { const [info, pools] = await Promise.all([memo(`info:${q}`, 300_000, () => c.cg.tokenInfo(q)).catch(() => null), memo(`pools:${q}`, 60_000, () => c.cg.tokenPools(q)).catch(() => null)]); return { candidates: info?.info ? [{ ...info.info, poolCount: pools?.pools.length ?? 0 }] : [], note: info?.info ? undefined : 'No CoinGecko record; verify the mint on-chain before any action', attribution }; }
  if (q.length < 2 || q.length > 64) throw new HttpError(400, 'BAD_QUERY', 'Query must be 2–64 characters');
  const r = await memo(`s:${q.toLowerCase()}`, 60_000, () => c.cg.searchPools(q));
  // Duplicate tickers are never auto-resolved: each candidate carries chain, mint and pool context.
  const seen = new Map<string, any>();
  for (const p of r.pools) { const mint = p.baseMint; if (!mint) continue; const cur = seen.get(mint); if (!cur || BigInt(p.reserveUsdE18 ?? '0') > BigInt(cur.bestPoolReserveUsdE18 ?? '0')) seen.set(mint, { chain: 'solana', mint, pairName: p.name, bestPool: p.address, bestPoolReserveUsdE18: p.reserveUsdE18, dex: p.dex, createdAt: p.createdAt }); }
  return { candidates: [...seen.values()], requiresExplicitSelection: seen.size > 1, attribution };
}

/** Evidence card: every dimension reports pass/fail/unknown with metric + threshold + observation time. */
export async function inspect(env: Env, c: Cl, mint: string, amountUnits?: string) {
  if (!isAddress(mint)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint');
  await c.rpc.assertChain();
  const { evidence, gaps } = await gatherEvidence(env, c, [mint], { holders: true });
  const f = evidence.mintFacts[mint];
  const info = await memo(`info:${mint}`, 300_000, () => c.cg.tokenInfo(mint)).catch(() => null);
  const pools = await memo(`pools:${mint}`, 60_000, () => c.cg.tokenPools(mint)).catch(() => null);
  const px = evidence.prices[0]; const liq = evidence.liquidity.find((l) => l.mint === mint && l.poolAddress) ?? evidence.liquidity.find((l) => l.mint === mint); const hold = evidence.holders[0]; const sec = evidence.security[0];
  const dim = (name: string, outcome: 'pass' | 'fail' | 'unknown', detail: string, extra: object = {}) => ({ name, outcome, detail, ...extra });
  const dims = [
    f ? dim('identity', f.extensions.some((e) => DEFAULT_HARD.blockedTokenExtensions.includes(e)) ? 'fail' : 'pass', `On-chain mint verified; program ${f.tokenProgram.slice(0, 6)}…, ${f.decimals} decimals${f.extensions.length ? ', extensions: ' + f.extensions.join(',') : ''}.`, { tokenProgram: f.tokenProgram, decimals: f.decimals, extensions: f.extensions, mintAuthority: f.mintAuthority, freezeAuthority: f.freezeAuthority }) : dim('identity', 'unknown', 'Mint could not be verified on-chain.'),
    liq?.reserveUsdE18 ? dim('liquidity', BigInt(liq.reserveUsdE18) >= BigInt(DEFAULT_SOFT.minReserveUsdE18) ? 'pass' : 'fail', `Pool liquidity · CoinGecko $${formatScaled(BigInt(liq.reserveUsdE18), 18, 0)} in the largest pool${liq.poolName ? ` (${liq.poolName}${liq.dex ? ' on ' + liq.dex : ''})` : ''}. Reported reserve, not executable depth.`, { metric: 'reserve_usd', observedAtMs: liq.fetchedAtMs, pool: liq.poolAddress, dex: liq.dex }) : dim('liquidity', 'unknown', 'No provider liquidity data.'),
    liq?.volume24hUsdE18 ? dim('activity', BigInt(liq.volume24hUsdE18) >= BigInt(DEFAULT_SOFT.minVolume24hUsdE18) ? 'pass' : 'fail', `24h volume · CoinGecko $${formatScaled(BigInt(liq.volume24hUsdE18), 18, 0)} summed over ${liq.poolCount ?? 'all'} listed pool${liq.poolCount === 1 ? '' : 's'}${liq.bestPoolVolume24hUsdE18 && liq.poolCount !== 1 ? `; $${formatScaled(BigInt(liq.bestPoolVolume24hUsdE18), 18, 0)} in the largest pool` : ''}. Buys/sells (${liq.buys24h ?? 'unavailable'}/${liq.sells24h ?? 'unavailable'}) are largest-pool only. Not a guarantee of organic volume.`, { metric: 'volume24h_usd', scope: 'all-listed-pools', poolCount: liq.poolCount, observedAtMs: liq.fetchedAtMs }) : dim('activity', 'unknown', 'No activity data.'),
    hold?.top10PctBps !== undefined ? dim('concentration', hold.top10PctBps <= DEFAULT_SOFT.maxTop10HolderBps ? 'pass' : 'fail', `Top-10 holders: ${(hold.top10PctBps / 100).toFixed(1)}%. Concentration is not fraud and known pools/escrow may be included.`, { metric: 'top10_pct_bps', observedAtMs: hold.fetchedAtMs }) : dim('concentration', 'unknown', 'Holder data unavailable.'),
    (() => { const a = reconcileSecurity(f, sec, { canonical: !!canonicalOf(mint, network(env)) }); return dim('security', a.outcome, a.detail, { facts: a.facts, conflicts: a.conflicts, conflict: a.conflicts.length > 0, onChainObservedAtMs: a.onChainObservedAtMs, observedAtMs: a.providerObservedAtMs ?? a.onChainObservedAtMs, gtScore: sec?.gtScore, gtVerified: sec?.gtVerified, sources: 'On-chain mint state (authoritative) · CoinGecko (provider observation)' }) })(),
  ];
  // Which rule family each observation belongs to, and the threshold it is judged against (policy values are the defaults; the user's own policy applies at evaluation).
  const usd0 = (e18: string) => `$${formatScaled(BigInt(e18), 18, 0)}`;
  const rule: Record<string, { kind: 'safety' | 'policy'; threshold: string }> = {
    identity: { kind: 'safety', threshold: 'Mint must verify on-chain; blocked Token-2022 extensions fail and cannot be overridden' },
    liquidity: { kind: 'policy', threshold: `Reported pool reserve at least ${usd0(DEFAULT_SOFT.minReserveUsdE18)}` },
    activity: { kind: 'policy', threshold: `24h volume at least ${usd0(DEFAULT_SOFT.minVolume24hUsdE18)}` },
    concentration: { kind: 'policy', threshold: `Top-10 holders at most ${(DEFAULT_SOFT.maxTop10HolderBps / 100).toFixed(0)}% of supply (provider figure, pools not set aside here)` },
    security: { kind: 'policy', threshold: 'No mint or freeze authority (verified on-chain; CoinGecko observation shown beside it) unless you allow it in Policy' },
  };
  for (const d of dims as any[]) Object.assign(d, rule[d.name]);
  const summary = { pass: dims.filter((d) => d.outcome === 'pass').length, fail: dims.filter((d) => d.outcome === 'fail').length, unknown: dims.filter((d) => d.outcome === 'unknown').length, total: dims.length };
  // Size ladder (measured quotes only, capped) when amount given and swaps available.
  let ladder: any[] | undefined;
  if (amountUnits && flagOn(env, 'SWAP') && f) {
    ladder = [];
    for (const mult of [1n, 2n, 5n]) {
      const amt = (BigInt(amountUnits) * mult).toString();
      try { const q = await c.jup.order({ inputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', outputMint: mint, amount: amt }); ladder.push({ multiple: Number(mult), inUnits: amt, outUnits: q.quote.outAmount, priceImpactBps: q.quote.priceImpactBps, route: q.quote.route, fetchedAtMs: q.quote.fetchedAtMs }); } catch { ladder.push({ multiple: Number(mult), unavailable: true }); }
    }
  }
  return { mint, network: network(env), name: info?.info?.name, symbol: info?.info?.symbol, imageUrl: info?.info?.imageUrl, priceUsdE18: px?.priceE18, priceFetchedAtMs: px?.fetchedAtMs, pools: pools?.pools.slice(0, 5), dimensions: dims, evidenceSummary: summary, sizeLadderUsdcIn: ladder, gaps, disclaimer: 'Starting point for due diligence; not investment advice. Eligibility describes policy at observation time, not a prediction.', attribution };
}

export async function rwa(env: Env, c: Cl) {
  if (!flagOn(env, 'RWA')) return { enabled: false, reason: 'RWA discovery is only available on the mainnet build', attribution };
  const [markets, issuers] = await Promise.all([memo('rwa:m', 120_000, () => c.cg.rwaMarkets()), memo('rwa:i', 600_000, () => c.cg.rwaIssuers())]);
  return { enabled: true, assets: markets.assets.slice(0, 100), issuers: issuers.issuers, note: 'A token is not direct ownership of the underlying instrument. Mapping is by verified Solana mint from the issuer endpoint.', attribution };
}

/** Human-readable symbol: the on-chain/CoinGecko token symbol when known, else the provider symbol upper-cased (the issuer endpoint lists them lowercase). */
export function displaySymbol(metaSymbol: string | null | undefined, providerSymbol: string | null | undefined): string {
  const m = (metaSymbol ?? '').trim(); if (m) return m;
  return String(providerSymbol ?? '').trim().toUpperCase();
}

export async function rwaIssuerSolana(env: Env, c: Cl, issuerId: string) {
  const r = await memo(`rwai:${issuerId}`, 600_000, () => c.cg.rwaIssuer(issuerId)).catch((e) => { throw /404|not.?found/i.test(String(e?.message ?? e)) || e?.status === 404 ? new HttpError(404, 'ISSUER_NOT_FOUND', 'No such issuer in CoinGecko\'s RWA directory') : e; });
  if (!r.issuer?.id) throw new HttpError(404, 'ISSUER_NOT_FOUND', 'No such issuer in CoinGecko\'s RWA directory');
  const tokens = rwaSolanaTokens(r.issuer).slice(0, 60);
  const mints = tokens.map((t) => t.mint);
  const metas: Record<string, any> = {};
  for (let i = 0; i < mints.length; i += 30) Object.assign(metas, (await assetMeta(env, c, mints.slice(i, i + 30)).catch(() => ({ assets: {} as Record<string, any> }))).assets);
  const px = mints.length ? await memo(`rwapx:${issuerId}`, 60_000, () => c.cg.tokenPrices(mints)).catch(() => null) : null;
  const price = new Map((px?.prices ?? []).map((p) => [p.mint, p]));
  const solanaTokens = tokens.map((t) => { const m = metas[t.mint]; const p = price.get(t.mint); return {
    mint: t.mint, symbol: displaySymbol(m?.symbol, t.symbol), name: m?.name || t.name, instrumentName: t.name, providerSymbol: t.symbol, coingeckoId: t.coingeckoId, decimals: m?.decimals ?? null, imageUrl: m?.imageUrl ?? null,
    priceUsdE18: p?.priceE18 ?? null, change24hBps: p?.change24hBps ?? null, priceObservedAtMs: p?.fetchedAtMs ?? null };
  });
  const iss: any = r.issuer;
  return { issuer: { id: iss.id, name: iss.name, imageUrl: providerImage(iss.image), marketCap: iss.market_cap, volume24h: iss.volume_24h ?? null, updatedAt: iss.updated_at ?? null }, solanaTokens, count: tokens.length,
    note: 'Each row is a token issued by this issuer; it is not the issuer itself and not direct ownership of any underlying company or instrument. Trading eligibility is decided per token by ASSAY safety rules and is not weakened for any asset.', attribution };
}

/** CoinGecko-classified tokenised real-world assets on Solana: mint -> issuer. Built from the issuer endpoints (verified mints only), cached 6 h in D1. Free tier: ~1 call per issuer per 6 h. */
export async function rwaMintMap(env: Env, c: Cl): Promise<{ map: Record<string, { issuer: string; symbol: string }>; complete: boolean; builtAt: number } | null> {
  const KEY = 'rwa:mintmap:v1';
  try { const hit = await env.DB.prepare('SELECT v FROM kv_cache WHERE k=? AND expires_at>?').bind(KEY, Date.now()).first<{ v: string }>(); if (hit) return JSON.parse(hit.v); } catch { /* cache is an optimisation */ }
  try {
    const issuers = (await memo('rwa:i', 600_000, () => c.cg.rwaIssuers())).issuers as any[];
    const map: Record<string, { issuer: string; symbol: string }> = {}; let complete = true;
    await Promise.all(issuers.slice(0, 40).map(async (i) => { try { const r = await memo(`rwai:${i.id}`, 600_000, () => c.cg.rwaIssuer(i.id)); for (const t of rwaSolanaTokens(r.issuer)) map[t.mint] = { issuer: String(r.issuer.name ?? i.id), symbol: String(t.symbol ?? '') }; } catch { complete = false; } }));
    const v = { map, complete, builtAt: Date.now() };
    if (complete) await env.DB.prepare('INSERT INTO kv_cache (k,v,expires_at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, expires_at=excluded.expires_at').bind(KEY, JSON.stringify(v), Date.now() + 6 * 3600_000).run().catch(() => {});
    return v;
  } catch { return null; }
}

/** Why the reference value is (not) available. Unknown is never presented as zero. */
export function valuationOf(net: string, priced: boolean, emptyWallet: boolean, unpricedCount = 0): { state: 'priced' | 'partial' | 'empty' | 'no-market-devnet' | 'provider-unavailable'; reason: string; unpricedCount: number } {
  if (net !== 'mainnet') return { state: 'no-market-devnet', unpricedCount, reason: 'Devnet test assets have no market price, so no reference value is shown. Balances below are read directly from devnet.' };
  if (!priced) return { state: 'provider-unavailable', unpricedCount, reason: 'CoinGecko pricing could not be reached just now. Balances are still read from the chain; try again shortly.' };
  if (emptyWallet) return { state: 'empty', unpricedCount, reason: 'This wallet holds no SOL or tokens on mainnet.' };
  if (unpricedCount > 0) return { state: 'partial', unpricedCount, reason: `At least this much: ${unpricedCount} token${unpricedCount === 1 ? ' has' : 's have'} no CoinGecko price and ${unpricedCount === 1 ? 'is' : 'are'} not counted (never treated as zero).` };
  return { state: 'priced', unpricedCount, reason: 'CoinGecko reference market value.' };
}
export async function wallet(env: Env, c: Cl, address: string) {
  if (!isAddress(address)) throw new HttpError(400, 'BAD_ADDRESS', 'Invalid address');
  await c.rpc.assertChain();
  const [sol, toks, cg, pnl] = await Promise.all([c.rpc.solBalance(address), c.rpc.tokenBalances(address), network(env) === 'mainnet' ? c.cg.walletBalances(address).catch(() => null) : Promise.resolve(null), network(env) === 'mainnet' ? c.cg.walletPnl(address).catch(() => null) : Promise.resolve(null)]);
  const priced = new Map<string, any>((cg?.balances ?? []).map((b: any) => [b.address, b]));
  // Units always come from a fresh RPC read; only the PRICE comes from CoinGecko. Provider balance rows lag settlements by seconds, so the
  // value is recomputed from fresh units x provider price (never from the provider's own possibly stale value).
  const usd = (units: string, dec: number, price: unknown) => { const pr = Number(price); return Number.isFinite(pr) && pr > 0 ? Number(((Number(units) / 10 ** dec) * pr).toFixed(2)) : null; };
  let stale = false;
  const holdings = toks.filter((t) => t.amount !== '0').map((t) => { const p = priced.get(t.mint); if (p?.balance_raw !== undefined && String(p.balance_raw) !== t.amount) stale = true; return { mint: t.mint, units: t.amount, decimals: t.decimals, tokenProgram: t.tokenProgram, symbol: p?.symbol, valueUsd: p ? usd(t.amount, t.decimals, p.price_usd) : null, priceUsd: p?.price_usd ?? null, valueStatus: p ? 'reference' : 'unquoted' }; });
  const rwaMap = network(env) === 'mainnet' && holdings.length ? await rwaMintMap(env, c) : null;
  const holdingsOut = holdings.map((h) => ({ ...h, rwa: rwaMap?.map[h.mint] ? { ...rwaMap.map[h.mint], note: 'CoinGecko-classified tokenised real-world asset. A token is not legal ownership of the underlying instrument.' } : null }));
  const solRow = priced.get('11111111111111111111111111111111'); const solValueUsd = solRow ? usd(sol.toString(), 9, solRow.price_usd) : null;
  const freshTotal = holdings.reduce((a, h) => a + (h.valueUsd ?? 0), 0) + (solValueUsd ?? 0);
  return { address, network: network(env), solLamports: sol.toString(), holdings: holdingsOut, rwaClassification: rwaMap ? { coverage: rwaMap.complete ? 'complete' : 'partial', basis: 'CoinGecko RWA issuer endpoints, verified Solana mints' } : { coverage: 'unavailable' }, referenceValueUsd: cg ? freshTotal.toFixed(2) : null, valuation: valuationOf(network(env), !!cg, sol === 0n && holdings.length === 0, holdings.filter((h) => h.valueUsd === null).length), solValueUsd, providerBalanceStale: stale, valueNote: 'CoinGecko reference market value; not a guaranteed liquidation value.', pnl: pnl ? { covered: pnl.covered, realizedUsd: pnl.covered ? pnl.realizedUsd : null, unrealizedUsd: pnl.covered ? pnl.unrealizedUsd : null, status: pnl.covered ? 'provider-estimate' : 'unknown (no provider coverage or acquisition history)' } : { status: 'unknown' }, attribution };
}
void evaluate; void ablate; void ({} as Intent);
