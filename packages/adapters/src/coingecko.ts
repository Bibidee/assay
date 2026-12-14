import { E18, parseScaled, type Coverage, type HolderObservation, type LiquidityObservation, type PriceObservation, type SecurityObservation } from '@assay/decision';
import { requestJson, type CallMeta, type FetchLike } from './http.js';

export const CG_ATTRIBUTION = 'Data provided by CoinGecko';
const SOL = 'solana';

export interface CoinGeckoConfig {
  apiKey: string;
  baseUrl?: string; // pro by default
  fetch: FetchLike;
  now?: () => number;
  onCall?: (m: CallMeta) => void;
  priceTtlMs?: number; // observation validity window
  poolTtlMs?: number;
  holderTtlMs?: number;
}

type Obj = Record<string, any>;

export class CoinGecko {
  private base: string;
  private now: () => number;
  constructor(private cfg: CoinGeckoConfig) {
    this.base = cfg.baseUrl ?? 'https://pro-api.coingecko.com/api/v3';
    this.now = cfg.now ?? Date.now;
  }

  private async get<T = Obj>(path: string, label?: string): Promise<{ data: T; meta: CallMeta }> {
    return requestJson<T>({ provider: 'coingecko', fetch: this.cfg.fetch, now: this.now, onCall: this.cfg.onCall }, this.base + path, { headers: { 'x-cg-pro-api-key': this.cfg.apiKey } }, label ?? path.split('?')[0]!.replace(/\/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '/{address}'));
  }

  /** Mint-keyed prices, batched ≤30 addresses per request. Returns PriceObservations + the provider's own 24h/market fields. */
  async tokenPrices(mints: string[]): Promise<{ prices: PriceObservation[]; liquidity: LiquidityObservation[]; missing: string[] }> {
    const uniq = [...new Set(mints)];
    const prices: PriceObservation[] = [];
    const liquidity: LiquidityObservation[] = [];
    for (let i = 0; i < uniq.length; i += 30) {
      const chunk = uniq.slice(i, i + 30);
      const { data, meta } = await this.get<Obj>(`/onchain/simple/networks/${SOL}/token_price/${chunk.join(',')}?include_market_cap=true&include_24hr_vol=true&include_24hr_price_change=true&include_total_reserve_in_usd=true`);
      const a = data?.data?.attributes ?? {};
      const tp: Obj = a.token_prices ?? {};
      for (const m of chunk) {
        if (tp[m] == null) continue;
        const ttl = this.cfg.priceTtlMs ?? 120_000;
        prices.push({ kind: 'price', mint: m, currency: 'usd', priceE18: parseScaled(String(tp[m])).toString(), change24hBps: a.h24_price_change_percentage?.[m] != null ? Math.round(Number(a.h24_price_change_percentage[m]) * 100) : undefined, source: 'coingecko', endpoint: '/onchain/simple/networks/solana/token_price/{addresses}', fetchedAtMs: meta.fetchedAtMs, expiresAtMs: meta.fetchedAtMs + ttl, coverage: 'full' });
        const res = a.total_reserve_in_usd?.[m]; const vol = a.h24_volume_usd?.[m];
        if (res != null || vol != null) liquidity.push({ kind: 'liquidity', mint: m, source: 'coingecko', endpoint: '/onchain/simple/networks/solana/token_price/{addresses}', fetchedAtMs: meta.fetchedAtMs, expiresAtMs: meta.fetchedAtMs + (this.cfg.poolTtlMs ?? 300_000), coverage: res != null && vol != null ? 'full' : 'partial', reserveUsdE18: res != null ? parseScaled(String(res)).toString() : undefined, volume24hUsdE18: vol != null ? parseScaled(String(vol)).toString() : undefined });
      }
    }
    const got = new Set(prices.map((p) => p.mint));
    return { prices, liquidity, missing: uniq.filter((m) => !got.has(m)) };
  }

  async trendingPools(duration: '5m' | '1h' | '6h' | '24h' = '1h', page = 1) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/trending_pools?duration=${duration}&page=${page}`);
    return { pools: normalizePools(data, meta.fetchedAtMs), meta };
  }
  async newPools(page = 1) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/new_pools?page=${page}`);
    return { pools: normalizePools(data, meta.fetchedAtMs), meta };
  }
  async topPools(page = 1) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/pools?page=${page}`);
    return { pools: normalizePools(data, meta.fetchedAtMs), meta };
  }
  async tokenPools(mint: string) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/tokens/${mint}/pools?page=1`);
    return { pools: normalizePools(data, meta.fetchedAtMs), meta };
  }
  async searchPools(query: string) {
    const { data, meta } = await this.get<Obj>(`/onchain/search/pools?query=${encodeURIComponent(query)}&network=${SOL}&page=1`);
    return { pools: normalizePools(data, meta.fetchedAtMs), meta };
  }

  async tokenInfo(mint: string): Promise<{ info?: TokenInfo; security?: SecurityObservation; holders?: HolderObservation; meta: CallMeta }> {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/tokens/${mint}/info`);
    const a = data?.data?.attributes;
    if (!a) return { meta };
    const top10 = a.holders?.distribution_percentage?.top_10;
    const info: TokenInfo = { mint, name: a.name, symbol: a.symbol, decimals: a.decimals, imageUrl: a.image?.small ?? a.image_url ?? null, coingeckoCoinId: a.coingecko_coin_id ?? null, websites: a.websites ?? [], gtScore: a.gt_score ?? null, gtVerified: a.gt_verified ?? null, categories: a.categories ?? [] };
    const exp = meta.fetchedAtMs + (this.cfg.holderTtlMs ?? 900_000);
    const security: SecurityObservation = { kind: 'security', mint, source: 'coingecko', endpoint: '/onchain/networks/solana/tokens/{address}/info', fetchedAtMs: meta.fetchedAtMs, expiresAtMs: exp, coverage: a.mint_authority === undefined && a.freeze_authority === undefined ? 'partial' : 'full', gtScore: a.gt_score ?? undefined, gtVerified: a.gt_verified ?? undefined, mintAuthorityPresent: authorityPresent(a.mint_authority), freezeAuthorityPresent: authorityPresent(a.freeze_authority) };
    const holders: HolderObservation | undefined = top10 != null ? { kind: 'holders', mint, source: 'coingecko', endpoint: '/onchain/networks/solana/tokens/{address}/info', fetchedAtMs: meta.fetchedAtMs, expiresAtMs: exp, coverage: 'full', top10PctBps: Math.round(Number(top10) * 100), holderCount: a.holders?.count ?? undefined } : undefined;
    return { info, security, holders, meta };
  }

  /** Batched metadata for up to 30 mints in one call (exact addresses, never symbols). */
  async tokensMulti(mints: string[]) {
    const list = [...new Set(mints)].slice(0, 30);
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/tokens/multi/${list.join(',')}`);
    const rows: Obj[] = data?.data ?? [];
    return { tokens: rows.map((r) => r.attributes ?? {}).filter((a) => a.address).map((a) => ({ mint: String(a.address), symbol: String(a.symbol ?? ''), name: String(a.name ?? ''), decimals: a.decimals != null ? Number(a.decimals) : null, imageUrl: (a.image_url ?? a.image?.small ?? null) as string | null })), meta };
  }

  async topHoldersN(mint: string, count = 20) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/tokens/${mint}/top_holders?holders=${Math.min(Math.max(count, 1), 50)}`);
    const hs: Obj[] = data?.data?.attributes?.holders ?? [];
    return { holders: hs.map((h) => ({ rank: Number(h.rank), address: String(h.address), pctBps: Math.round(Number(h.percentage) * 100), label: (h.label ?? null) as string | null, valueUsd: h.value != null ? Number(h.value) : null })), sourceTime: data?.data?.attributes?.last_updated_at as string | undefined, meta };
  }
  /** Provider-reported developer attribution from the token info endpoint (absent when CoinGecko has none). */
  async tokenDeveloper(mint: string) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/tokens/${mint}/info`);
    const a = data?.data?.attributes ?? {};
    return { developerAddress: (a.developer_address ?? null) as string | null, developerPct: a.developer_holding_percentage != null && a.developer_holding_percentage !== '' ? Number(a.developer_holding_percentage) : null, meta };
  }
  async tokenTrades(mint: string) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/tokens/${mint}/trades`);
    return { trades: normalizeTrades(data), meta };
  }
  async walletTrades(address: string, page = 1) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/wallets/${address}/trades?page=${page}`);
    return { trades: normalizeTrades(data), meta };
  }
  async walletTransfers(address: string, page = 1) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/wallets/${address}/transfers?page=${page}`);
    const rows: Obj[] = data?.data ?? [];
    return { transfers: rows.map((r) => r.attributes ?? {}).filter((a) => a.tx_hash).map((a) => ({ txHash: String(a.tx_hash), direction: String(a.direction), tokenAddress: String(a.token_address), amount: String(a.amount ?? ''), blockTime: String(a.block_timestamp ?? ''), usd: a.volume_in_usd != null ? Number(a.volume_in_usd) : null })), meta };
  }

  async topHolders(mint: string): Promise<{ holders?: HolderObservation; list: Array<{ rank: number; address: string; pctBps: number; label: string | null }>; meta: CallMeta }> {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/tokens/${mint}/top_holders`);
    const hs: Obj[] = data?.data?.attributes?.holders ?? [];
    const list = hs.map((h) => ({ rank: h.rank, address: h.address, pctBps: Math.round(Number(h.percentage) * 100), label: h.label ?? null }));
    if (!list.length) return { list, meta };
    const top10 = list.slice(0, 10).reduce((s, h) => s + h.pctBps, 0);
    return { list, meta, holders: { kind: 'holders', mint, source: 'coingecko', endpoint: '/onchain/networks/solana/tokens/{address}/top_holders', sourceTime: data?.data?.attributes?.last_updated_at, fetchedAtMs: meta.fetchedAtMs, expiresAtMs: meta.fetchedAtMs + (this.cfg.holderTtlMs ?? 900_000), coverage: list.length >= 10 ? 'full' : 'partial', top10PctBps: top10, topHolderPctBps: list[0]!.pctBps } };
  }

  async ohlcv(pool: string, timeframe: 'day' | 'hour' | 'minute', limit = 100, aggregate = 1) {
    const { data, meta } = await this.get<Obj>(`/onchain/networks/${SOL}/pools/${pool}/ohlcv/${timeframe}?limit=${limit}&aggregate=${aggregate}&currency=usd`);
    const rows: number[][] = data?.data?.attributes?.ohlcv_list ?? [];
    return { candles: rows.map(([t, o, h, l, c, v]) => ({ t: t!, o: o!, h: h!, l: l!, c: c!, v: v! })).sort((a, b) => a.t - b.t), meta };
  }

  async rwaMarkets() { const { data, meta } = await this.get<Obj[]>('/rwas/markets'); return { assets: data, meta }; }
  async rwaList() { const { data, meta } = await this.get<Obj[]>('/rwas/list'); return { assets: data, meta }; }
  async rwaIssuers() { const { data, meta } = await this.get<Obj[]>('/rwas/issuers/list'); return { issuers: data, meta }; }
  async rwaIssuer(id: string) { const { data, meta } = await this.get<Obj>(`/rwas/issuers/${encodeURIComponent(id)}`); return { issuer: data, meta }; }

  /** USDC price in each fiat (fiat per 1 USDC), with the provider's own observation time. Rates stay decimal TEXT so money maths can be done in BigInt. */
  async usdcFiatRates(): Promise<{ rates: Record<string, string>; observedAtMs: number | null; meta: CallMeta }> {
    const { data, meta } = await this.get<Obj>('/simple/price?ids=usd-coin&vs_currencies=usd,ngn,eur,gbp,kes&include_last_updated_at=true&precision=full');
    const d = data?.['usd-coin'] ?? {}; const rates: Record<string, string> = {};
    for (const k of ['usd', 'ngn', 'eur', 'gbp', 'kes']) { const v = d[k]; if (typeof v === 'number' && Number.isFinite(v) && v > 0) rates[k.toUpperCase()] = v.toFixed(10).replace(/0+$/, '').replace(/\.$/, ''); }
    return { rates, observedAtMs: typeof d.last_updated_at === 'number' ? d.last_updated_at * 1000 : null, meta };
  }

  async simplePrice(ids: string[], vs: string[]) {
    const { data, meta } = await this.get<Obj>(`/simple/price?ids=${ids.join(',')}&vs_currencies=${vs.join(',')}&include_last_updated_at=true`);
    return { data, meta };
  }

  async walletBalances(address: string) {
    const { data, meta } = await this.get<Obj>(`/onchain/wallets/${address}/balances?networks=${SOL}`);
    return { balances: (data?.data?.attributes?.balances ?? []) as Obj[], totalUsd: data?.data?.attributes?.total_value_usd as string | undefined, meta };
  }
  async walletPnl(address: string) {
    const { data, meta } = await this.get<Obj>(`/onchain/wallets/${address}/pnl?networks=${SOL}`);
    const a = data?.data?.attributes ?? {};
    return { realizedUsd: a.total_realized_pnl_usd as number | undefined, unrealizedUsd: a.total_unrealized_pnl_usd as number | undefined, tokenCount: (a.total_tokens ?? 0) as number, covered: (a.networks?.length ?? 0) > 0, tokenStats: (a.token_stats ?? []) as Obj[], meta };
  }
  async keyUsage() { const { data } = await this.get<Obj>('/key'); return data; }
}

export interface TokenInfo { mint: string; name: string; symbol: string; decimals: number; imageUrl: string | null; coingeckoCoinId: string | null; websites: string[]; gtScore: number | null; gtVerified: boolean | null; categories: string[] }

export interface NormalizedPool {
  address: string; name: string; dex: string | null; baseMint: string | null; quoteMint: string | null;
  baseTokenPriceUsdE18: string | null; reserveUsdE18: string | null; volume24hUsdE18: string | null; volume1hUsdE18: string | null;
  buys24h: number | null; sells24h: number | null; change24hBps: number | null; change1hBps: number | null; createdAt: string | null; fdvUsdE18: string | null; fetchedAtMs: number;
}

function authorityPresent(v: unknown): boolean | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === 'no' || v === false) return false;
  return true; // any address or 'yes' means an authority exists; conservative
}

const mintOf = (rel: Obj | undefined): string | null => {
  const id: string | undefined = rel?.data?.id;
  return id && id.startsWith('solana_') ? id.slice(7) : null;
};
const toE18 = (v: unknown): string | null => (v == null || v === '' ? null : parseScaled(String(v)).toString());
const toBps = (v: unknown): number | null => (v == null || v === '' ? null : Math.round(Number(v) * 100));

export function normalizePools(resp: Obj, fetchedAtMs: number): NormalizedPool[] {
  const arr: Obj[] = Array.isArray(resp?.data) ? resp.data : resp?.data ? [resp.data] : [];
  return arr.map((p) => {
    const a = p.attributes ?? {};
    return {
      address: a.address, name: a.name, dex: p.relationships?.dex?.data?.id ?? null,
      baseMint: mintOf(p.relationships?.base_token), quoteMint: mintOf(p.relationships?.quote_token),
      baseTokenPriceUsdE18: toE18(a.base_token_price_usd), reserveUsdE18: toE18(a.reserve_in_usd), fdvUsdE18: toE18(a.fdv_usd),
      volume24hUsdE18: toE18(a.volume_usd?.h24), volume1hUsdE18: toE18(a.volume_usd?.h1),
      buys24h: a.transactions?.h24?.buys ?? null, sells24h: a.transactions?.h24?.sells ?? null,
      change24hBps: toBps(a.price_change_percentage?.h24), change1hBps: toBps(a.price_change_percentage?.h1),
      createdAt: a.pool_created_at ?? null, fetchedAtMs,
    };
  }).filter((p) => !!p.address);
}

/** Turn a pool list for a mint into a LiquidityObservation using the deepest pool (by reported reserve) — reserve ≠ executable depth. */
export function poolsToLiquidity(mint: string, pools: NormalizedPool[], fetchedAtMs: number, ttlMs = 300_000): LiquidityObservation | undefined {
  const rel = pools.filter((p) => p.baseMint === mint || p.quoteMint === mint);
  if (!rel.length) return undefined;
  const best = [...rel].sort((a, b) => (BigInt(b.reserveUsdE18 ?? '0') > BigInt(a.reserveUsdE18 ?? '0') ? 1 : -1))[0]!;
  const totalVol = rel.reduce((s, p) => s + BigInt(p.volume24hUsdE18 ?? '0'), 0n);
  const coverage: Coverage = best.reserveUsdE18 && best.createdAt ? 'full' : 'partial';
  return { kind: 'liquidity', mint, source: 'coingecko', endpoint: '/onchain/networks/solana/tokens/{address}/pools', poolAddress: best.address, dex: best.dex ?? undefined, reserveUsdE18: best.reserveUsdE18 ?? undefined, volume24hUsdE18: totalVol.toString(), bestPoolVolume24hUsdE18: best.volume24hUsdE18 ?? undefined, poolCount: rel.length, poolName: best.name ?? undefined, buys24h: best.buys24h ?? undefined, sells24h: best.sells24h ?? undefined, poolCreatedAt: rel.map((p) => p.createdAt).filter(Boolean).sort()[0] ?? undefined, fetchedAtMs, expiresAtMs: fetchedAtMs + ttlMs, coverage };
}

/** RWA: join an issuer's token list with Solana platform mints. Mapping is by verified mint from CoinGecko's own issuer endpoint. */
export function rwaSolanaTokens(issuer: Obj): Array<{ coingeckoId: string; symbol: string; name: string; mint: string }> {
  const out: Array<{ coingeckoId: string; symbol: string; name: string; mint: string }> = [];
  for (const t of (issuer?.tokens ?? []) as Obj[]) if (t.platforms?.solana) out.push({ coingeckoId: t.id, symbol: t.symbol, name: t.name, mint: t.platforms.solana });
  return out;
}

export { E18 };

export interface TradeRow { txHash: string; kind: string; poolAddress: string | null; blockTime: string; fromToken: string; toToken: string; fromAmount: string; toAmount: string; volumeUsd: number | null; txFrom: string | null }
export function normalizeTrades(data: any): TradeRow[] {
  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  const out: TradeRow[] = [];
  for (const r of rows) {
    const a = r?.attributes; if (!a || typeof a.tx_hash !== 'string' || typeof a.block_timestamp !== 'string') continue; // malformed rows are dropped, never guessed
    const v = a.volume_in_usd != null ? Number(a.volume_in_usd) : NaN;
    out.push({ txHash: a.tx_hash, kind: String(a.kind ?? ''), poolAddress: a.pool_address ?? null, blockTime: a.block_timestamp, fromToken: String(a.from_token_address ?? ''), toToken: String(a.to_token_address ?? ''), fromAmount: String(a.from_token_amount ?? ''), toAmount: String(a.to_token_amount ?? ''), volumeUsd: Number.isFinite(v) ? v : null, txFrom: a.tx_from_address ?? null });
  }
  return out;
}
