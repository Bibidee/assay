import { useEffect, useState } from 'react'
import { get } from './api'
import { Avatar } from './ui'

export interface AssetMeta { mint: string; symbol: string | null; name: string | null; decimals: number | null; imageUrl: string | null; source: 'coingecko' | 'native' | 'canonical' | 'unavailable'; canonical?: boolean; retryable?: boolean }

/**
 * Process-wide asset metadata cache keyed by EXACT mint (never symbol). Lookups made in the same tick are batched into one request
 * (GET /v1/assets/meta, <=30 mints), so a list of 40 rows costs one or two requests, not 40.
 */
const cache = new Map<string, AssetMeta>()
const pending = new Set<string>()
const inflight = new Set<string>()
const listeners = new Set<() => void>()
const retries = new Map<string, number>()
const expiry = new Map<string, number>()
let timer: ReturnType<typeof setTimeout> | null = null

async function flush() {
  timer = null
  const batch = [...pending].slice(0, 30)
  batch.forEach((m) => { pending.delete(m); inflight.add(m) })
  try {
    const r = await get<{ assets: Record<string, AssetMeta> }>(`/v1/assets/meta?mints=${batch.join(',')}`)
    // A provider outage (retryable) or a missing entry is never remembered as "this asset has no logo": it expires quickly and is asked again.
    for (const m of batch) { const a = r.assets[m]; if (a && !a.retryable && a.source !== 'unavailable') cache.set(m, a); else { cache.set(m, a ?? { mint: m, symbol: null, name: null, decimals: null, imageUrl: null, source: 'unavailable' }); expiry.set(m, Date.now() + (a?.retryable || !a ? 20_000 : 10 * 60_000)) } }
    const redo = batch.filter((m) => expiry.has(m)); if (redo.length) setTimeout(() => { requestAssets(redo); listeners.forEach((l) => l()) }, 21_000)
  } catch {
    // Transient failure (network, rate limit, provider): bounded retries with backoff (2 s, 4 s, 8 s, 16 s). After that the entry expires after a minute and is requested again, so a temporary failure can never become permanent.
    for (const m of batch) retries.set(m, (retries.get(m) ?? 0) + 1)
    const worst = Math.max(...batch.map((m) => retries.get(m) ?? 1))
    if (worst <= 4) setTimeout(() => { for (const m of batch) if (!cache.has(m)) pending.add(m); schedule() }, 2000 * 2 ** (worst - 1))
    else for (const m of batch) { cache.set(m, { mint: m, symbol: null, name: null, decimals: null, imageUrl: null, source: 'unavailable', retryable: true }); expiry.set(m, Date.now() + 60_000); retries.delete(m) }
  } finally {
    batch.forEach((m) => inflight.delete(m))
    listeners.forEach((l) => l())
    if (pending.size) schedule()
  }
}
function schedule() { if (!timer) timer = setTimeout(flush, 40) }
export function requestAssets(mints: Array<string | null | undefined>) {
  for (const m of mints) { if (!m) continue; const exp = expiry.get(m); if (exp && exp < Date.now()) { cache.delete(m); expiry.delete(m) } if (!cache.has(m) && !inflight.has(m) && !pending.has(m)) pending.add(m) }
  if (pending.size) schedule()
}
/** Seeds the cache from an already-enriched list (exact mint, real image only). Never overwrites a better entry and never invents an image. */
export function seedAssets(rows: Array<{ mint?: string | null; symbol?: string | null; name?: string | null; imageUrl?: string | null; canonical?: boolean }>) {
  for (const r of rows) {
    if (!r.mint || !r.imageUrl) continue
    const cur = cache.get(r.mint)
    if (cur && cur.imageUrl && !expiry.has(r.mint)) continue
    cache.set(r.mint, { mint: r.mint, symbol: r.symbol ?? cur?.symbol ?? null, name: r.name ?? cur?.name ?? null, decimals: cur?.decimals ?? null, imageUrl: r.imageUrl, source: 'coingecko', ...(r.canonical ? { canonical: true } : {}) })
    expiry.delete(r.mint); retries.delete(r.mint)
  }
  listeners.forEach((l) => l())
}
export const assetOf = (mint?: string | null) => (mint ? cache.get(mint) : undefined)

/** Subscribes the component to the cache and requests any mint it has not seen. */
export function useAssets(mints: Array<string | null | undefined>): (mint?: string | null) => AssetMeta | undefined {
  const [, bump] = useState(0)
  const key = mints.filter(Boolean).join(',')
  useEffect(() => {
    const l = () => bump((n) => n + 1)
    listeners.add(l)
    requestAssets(key ? key.split(',') : [])
    return () => { listeners.delete(l) }
  }, [key])
  return assetOf
}

/** Icon for an asset identified by mint; initials until/unless a genuine image is available. */
export function AssetIcon({ mint, symbol, uri, size = 40 }: { mint?: string | null; symbol?: string | null; uri?: string | null; size?: number }) {
  const look = useAssets([mint])
  const m = look(mint)
  return <Avatar uri={m?.imageUrl ?? uri ?? null} fallbackUri={m?.imageUrl ? uri ?? null : null} label={symbol ?? m?.symbol ?? undefined} size={size} />
}
