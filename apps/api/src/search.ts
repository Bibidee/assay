import type { Env } from './env.js';
import { network } from './env.js';
import { clients, memo } from './services.js';
import { assetMeta, type AssetMeta } from './assets.js';
import { CANONICAL, brandMint, canonicalBySymbol, canonicalOf, type CanonicalAsset, type Net } from './canonical.js';
import { HttpError, isAddress } from './util.js';

type Cl = ReturnType<typeof clients>;
const WSOL = 'So11111111111111111111111111111111111111112';

export interface Candidate {
  chain: 'solana'; mint: string; symbol: string | null; name: string | null; imageUrl: string | null; decimals: number | null;
  /** canonical = the mint is in ASSAY's per-network registry; provider = CoinGecko describes this exact mint; unverified = nothing independent describes it. Never inferred from ticker or logo. */
  identity: 'canonical' | 'provider' | 'unverified'; identityNote: string; metadataAvailable: boolean;
  matchedBy: 'mint' | 'symbol' | 'name'; sameSymbolCount: number;
  bestPool?: { address: string; pairName: string; dex: string | null; reserveUsdE18: string | null }; poolCount: number; referenceOnly?: boolean;
}

export interface PoolLite { address: string; name: string; dex: string | null; baseMint: string | null; quoteMint: string | null; reserveUsdE18?: string | null }

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/** How well a token's symbol/name matches the query (0 = no match). Pure and deterministic. */
export function matchScore(q: string, symbol: string | null, name: string | null): { score: number; by: 'symbol' | 'name' } {
  const Q = norm(q), S = norm(symbol), N = norm(name);
  if (!Q) return { score: 0, by: 'symbol' };
  if (S === Q) return { score: 800, by: 'symbol' };
  if (N === Q) return { score: 700, by: 'name' };
  if (S.startsWith(Q)) return { score: 500, by: 'symbol' };
  if (N.startsWith(Q)) return { score: 400, by: 'name' };
  if (Q.length >= 3 && S.includes(Q)) return { score: 250, by: 'symbol' };
  if (Q.length >= 3 && N.includes(Q)) return { score: 200, by: 'name' };
  return { score: 0, by: 'symbol' };
}

const liq = (p?: { reserveUsdE18?: string | null }) => { try { return BigInt(p?.reserveUsdE18 ?? '0'); } catch { return 0n; } };

/** Builds ranked candidates from pools + resolved metadata + canonical matches. Canonical assets rank first for their symbol; other same-symbol tokens are kept and counted. */
export function buildCandidates(q: string, net: Net, pools: PoolLite[], meta: Record<string, AssetMeta>, canon: CanonicalAsset[]): Candidate[] {
  const byMint = new Map<string, Candidate & { _s: number; _l: bigint }>();
  const put = (c: Candidate & { _s: number; _l: bigint }) => { const cur = byMint.get(c.mint); if (!cur || c._s > cur._s) byMint.set(c.mint, c); };
  for (const k of canon) {
    if (k.mainnet === 'SOL') continue; // native SOL has no mint to inspect; its SPL form (wrapped SOL) is the canonical entry
    const mint = net === 'devnet' ? k.devnet! : k.mainnet;
    const m = meta[brandMint(k)] ?? meta[mint];
    put({ chain: 'solana', mint, symbol: k.symbol, name: k.name, imageUrl: m?.imageUrl ?? null, decimals: k.decimals, identity: 'canonical', identityNote: `Canonical ${net === 'devnet' ? 'devnet' : 'mainnet'} mint in ASSAY's registry`, metadataAvailable: true, matchedBy: 'symbol', sameSymbolCount: 1, poolCount: 0, _s: 10_000, _l: 0n });
  }
  const tokens = new Set<string>();
  for (const p of pools) { if (p.baseMint) tokens.add(p.baseMint); if (p.quoteMint) tokens.add(p.quoteMint); }
  for (const mint of tokens) {
    if (net === 'devnet' && !canonicalOf(mint, net)) { /* mainnet reference tokens are kept below */ }
    const m = meta[mint]; const k = canonicalOf(mint, net === 'devnet' ? 'mainnet' : net);
    const symbol = k ? k.symbol : m?.symbol ?? null; const name = k ? k.name : m?.name ?? null;
    const sc = matchScore(q, symbol, name); if (!sc.score) continue;
    const mine = pools.filter((p) => p.baseMint === mint || p.quoteMint === mint).sort((a, b) => (liq(b) > liq(a) ? 1 : -1));
    const best = mine[0];
    const isCanon = net !== 'devnet' && !!k;
    put({
      chain: 'solana', mint, symbol, name, imageUrl: m?.imageUrl ?? null, decimals: m?.decimals ?? k?.decimals ?? null,
      identity: isCanon ? 'canonical' : m && m.source !== 'unavailable' ? 'provider' : 'unverified',
      identityNote: isCanon ? "Canonical mainnet mint in ASSAY's registry" : m && m.source !== 'unavailable' ? 'Described by CoinGecko for this exact mint; not an endorsement' : 'Metadata unavailable for this mint; verify it independently',
      metadataAvailable: !!(m && m.source !== 'unavailable') || isCanon, matchedBy: sc.by, sameSymbolCount: 1,
      bestPool: best ? { address: best.address, pairName: best.name, dex: best.dex, reserveUsdE18: best.reserveUsdE18 ?? null } : undefined, poolCount: mine.length,
      referenceOnly: net === 'devnet' ? true : undefined, _s: (isCanon ? 5000 : 0) + sc.score, _l: liq(best),
    });
  }
  const list = [...byMint.values()].sort((a, b) => b._s - a._s || (b._l > a._l ? 1 : b._l < a._l ? -1 : 0) || a.mint.localeCompare(b.mint));
  const count = new Map<string, number>(); for (const c of list) count.set(norm(c.symbol), (count.get(norm(c.symbol)) ?? 0) + 1);
  return list.slice(0, 20).map(({ _s, _l, ...c }) => { void _s; void _l; return { ...c, sameSymbolCount: count.get(norm(c.symbol)) ?? 1 }; });
}

export async function searchTokens(env: Env, c: Cl, raw: string) {
  const q = String(raw ?? '').trim();
  const net = network(env) as Net;
  const attribution = 'Data provided by CoinGecko';
  if (isAddress(q)) {
    const [info, pools, meta] = await Promise.all([
      memo(`info:${q}`, 300_000, () => c.cg.tokenInfo(q)).catch(() => null),
      memo(`pools:${q}`, 60_000, () => c.cg.tokenPools(q)).catch(() => null),
      assetMeta(env, c, [q]).catch(() => null),
    ]);
    const m = meta?.assets[q]; const k = canonicalOf(q, net); const i = info?.info;
    const cand: Candidate = {
      chain: 'solana', mint: q, symbol: k?.symbol ?? i?.symbol ?? m?.symbol ?? null, name: k?.name ?? i?.name ?? m?.name ?? null, imageUrl: m?.imageUrl ?? i?.imageUrl ?? null, decimals: k?.decimals ?? i?.decimals ?? m?.decimals ?? null,
      identity: k ? 'canonical' : i || (m && m.source !== 'unavailable') ? 'provider' : 'unverified',
      identityNote: k ? `Canonical ${net === 'devnet' ? 'devnet' : 'mainnet'} mint in ASSAY's registry` : i || (m && m.source !== 'unavailable') ? 'Described by CoinGecko for this exact mint; not an endorsement' : 'No CoinGecko record for this mint; verify it on-chain before any action',
      metadataAvailable: !!(k || i || (m && m.source !== 'unavailable')), matchedBy: 'mint', sameSymbolCount: 1, poolCount: pools?.pools.length ?? 0, referenceOnly: net === 'devnet' && !k ? true : undefined,
    };
    return { query: q, network: net, candidates: [cand], requiresExplicitSelection: false, attribution };
  }
  if (q.length < 2 || q.length > 64) throw new HttpError(400, 'BAD_QUERY', 'Query must be 2–64 characters');
  const key = q.toLowerCase().replace(/\s+/g, ' ');
  const r = await memo(`s:${net}:${key}`, 60_000, () => c.cg.searchPools(q));
  const pools = r.pools.map((p) => ({ address: p.address, name: p.name, dex: p.dex, baseMint: p.baseMint, quoteMint: p.quoteMint, reserveUsdE18: p.reserveUsdE18 }));
  const mints = new Set<string>(); for (const p of pools) { if (p.baseMint) mints.add(p.baseMint); if (p.quoteMint) mints.add(p.quoteMint); }
  const canon = canonicalBySymbol(q, net).concat(CANON_NAME_MATCH(q, net));
  for (const k of canon) mints.add(net === 'devnet' ? k.devnet! : k.mainnet === 'SOL' ? WSOL : k.mainnet);
  // metadata for the mainnet reference tokens is requested on the mainnet index even for the judge build (reference only)
  const meta = await metaFor(env, c, [...mints].slice(0, 30), net);
  const candidates = buildCandidates(q, net, pools, meta, [...new Map(canon.map((k) => [k.symbol, k])).values()]);
  return { query: q, network: net, candidates, requiresExplicitSelection: candidates.length > 1 && new Set(candidates.map((x) => norm(x.symbol))).size < candidates.length, referenceOnlyNote: net === 'devnet' ? 'Devnet build: pool results are CoinGecko MAINNET reference data, not devnet markets or executable liquidity.' : undefined, attribution };
}

const CANON_NAME_MATCH = (q: string, net: Net): CanonicalAsset[] => canonicalByName(q, net);
function canonicalByName(q: string, net: Net): CanonicalAsset[] {
  const Q = norm(q); if (Q.length < 3) return [];
  return CANONICAL.filter((c) => (net === 'devnet' ? c.devnet : c.mainnet) && norm(c.name).includes(Q));
}

/** Metadata for result mints: the mainnet index describes mainnet mints (also used as reference on the judge build). */
export async function metaFor(env: Env, c: Cl, mints: string[], net: Net): Promise<Record<string, AssetMeta>> {
  const asMain = { ...env, NETWORK: net === 'devnet' ? 'mainnet' : env.NETWORK } as Env;
  const r = await assetMeta(asMain, c, mints.length ? mints : [WSOL]).catch(() => null);
  return { ...(r?.assets ?? {}) };
}
