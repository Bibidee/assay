import type { Env } from './env.js';
import { network } from './env.js';
import { clients, memo } from './services.js';
import { HttpError, isAddress } from './util.js';

type Cl = ReturnType<typeof clients>;
const WSOL = 'So11111111111111111111111111111111111111112';
const TTL = 6 * 3600_000;

export interface AssetMeta { mint: string; symbol: string | null; name: string | null; decimals: number | null; imageUrl: string | null; source: 'coingecko' | 'native' | 'unavailable' }

/** An image URL is used only if it is a plain https URL without credentials and of sane length. */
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
  const mainnet = network(env) === 'mainnet';
  const need = uniq.filter((m) => m !== 'SOL' && mainnet).concat(uniq.includes('SOL') && mainnet && !uniq.includes(WSOL) ? [WSOL] : []);
  const found = new Map<string, AssetMeta>();
  const missing = need.filter((m) => { const hit = peek(m); if (hit) { found.set(m, hit); return false; } return true; });
  if (missing.length) {
    const key = `am:${[...missing].sort().join(',')}`;
    const r = await memo(key, 60_000, () => c.cg.tokensMulti(missing)).catch(() => null);
    for (const t of r?.tokens ?? []) { const a: AssetMeta = { mint: t.mint, symbol: t.symbol || null, name: t.name || null, decimals: t.decimals, imageUrl: safeImageUrl(t.imageUrl), source: 'coingecko' }; store(t.mint, a); found.set(t.mint, a); }
  }
  for (const m of uniq) {
    if (m === 'SOL') { const w = found.get(WSOL); out[m] = { mint: 'SOL', symbol: 'SOL', name: 'Solana', decimals: 9, imageUrl: w?.imageUrl ?? null, source: 'native' }; continue; }
    out[m] = found.get(m) ?? { mint: m, symbol: null, name: null, decimals: null, imageUrl: null, source: 'unavailable' };
  }
  return { assets: out, attribution: 'Token metadata and images: CoinGecko' };
}

const store_ = new Map<string, { exp: number; v: AssetMeta }>();
function peek(m: string) { const h = store_.get(m); return h && h.exp > Date.now() ? h.v : null; }
function store(m: string, v: AssetMeta) { store_.set(m, { exp: Date.now() + TTL, v }); if (store_.size > 1000) for (const [k, e] of store_) if (e.exp < Date.now()) store_.delete(k); }
export const _clearAssetCacheForTests = () => store_.clear();
