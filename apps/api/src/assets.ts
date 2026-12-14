import type { Env } from './env.js';
import { network } from './env.js';
import { clients, memo } from './services.js';
import { HttpError, isAddress } from './util.js';
import { brandMint, canonicalOf } from './canonical.js';

type Cl = ReturnType<typeof clients>;
const WSOL = 'So11111111111111111111111111111111111111112';
const TTL = 6 * 3600_000;

export interface AssetMeta { mint: string; symbol: string | null; name: string | null; decimals: number | null; imageUrl: string | null; source: 'coingecko' | 'native' | 'canonical' | 'unavailable'; canonical?: boolean; retryable?: boolean }

/** An image URL is used only if it is a plain https URL without credentials and of sane length. */
/** CoinGecko images arrive either as a URL string or as {thumb, small, large}; both are accepted. Anything else is no image. */
export function providerImage(v: any): string | null { return typeof v === 'string' ? safeImageUrl(v) : v && typeof v === 'object' ? safeImageUrl(v.small ?? v.large ?? v.thumb) : null; }
export function safeImageUrl(u: unknown): string | null {
  if (typeof u !== 'string' || u.length > 512) return null;
  try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password ? x.toString() : null; } catch { return null; }
}

/**
 * Metadata for exact mint addresses, batched into ONE CoinGecko call (<=30) and cached per mint for hours. Native SOL borrows wrapped SOL's
 * image (same asset). On devnet CoinGecko has no index, so only native SOL is described; everything else is `unavailable` (UI shows initials).
 */
export async function assetMeta(env: Env, c: Cl, mints: string[]): Promise<{ assets: Record<string, AssetMeta>; attribution: string }> {
  const uniq = [...new Set(mints)].slice(0, 30);
  for (const m of uniq) if (m !== 'SOL' && !isAddress(m)) throw new HttpError(400, 'BAD_MINT', 'Invalid mint address');
  const out: Record<string, AssetMeta> = {};
  const net = network(env);
  // Canonical assets are identified by exact mint on THIS network; their brand image comes from the mainnet counterpart (logo only, never prices or balances).
  const brand = new Map<string, string>();
  for (const m of uniq) { const k = canonicalOf(m, net); if (k) brand.set(m, brandMint(k)); }
  const lookup = (m: string) => (net === 'devnet' ? brand.get(m) : m === 'SOL' ? WSOL : m);
  const need = [...new Set(uniq.map(lookup).filter((x): x is string => !!x))];
  const found = new Map<string, AssetMeta>();
  const missing = need.filter((m) => { const hit = peek(m); if (hit) { found.set(m, hit); return false; } return true; });
  let providerFailed = false;
  if (missing.length) {
    const key = `am:${[...missing].sort().join(',')}`;
    const r = await memo(key, 60_000, () => c.cg.tokensMulti(missing)).catch(() => null);
    if (!r) providerFailed = true;
    for (const t of r?.tokens ?? []) { const a: AssetMeta = { mint: t.mint, symbol: t.symbol || null, name: t.name || null, decimals: t.decimals, imageUrl: safeImageUrl(t.imageUrl), source: 'coingecko' }; store(t.mint, a); found.set(t.mint, a); }
  }
  for (const m of uniq) {
    const k = canonicalOf(m, net);
    const hit = found.get(lookup(m) ?? '');
    if (k) { out[m] = { mint: m, symbol: k.symbol, name: k.name, decimals: k.decimals, imageUrl: hit?.imageUrl ?? null, source: m === 'SOL' ? 'native' : 'canonical', canonical: true, ...(hit || !providerFailed ? {} : { retryable: true }) }; continue; }
    if (net === 'devnet') { out[m] = { mint: m, symbol: null, name: null, decimals: null, imageUrl: null, source: 'unavailable' }; continue; }
    out[m] = hit ?? { mint: m, symbol: null, name: null, decimals: null, imageUrl: null, source: 'unavailable', ...(providerFailed ? { retryable: true } : {}) };
  }
  return { assets: out, attribution: 'Token metadata and images: CoinGecko' };
}

const store_ = new Map<string, { exp: number; v: AssetMeta }>();
function peek(m: string) { const h = store_.get(m); return h && h.exp > Date.now() ? h.v : null; }
function store(m: string, v: AssetMeta) { store_.set(m, { exp: Date.now() + TTL, v }); if (store_.size > 1000) for (const [k, e] of store_) if (e.exp < Date.now()) store_.delete(k); }
export const _clearAssetCacheForTests = () => store_.clear();
