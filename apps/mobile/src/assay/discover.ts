import { useCallback, useEffect, useRef, useState } from 'react'
import { get } from './api'
import { seedAssets } from './assets'

/** One discovery response (already enriched with exact-mint CoinGecko metadata by the server) shared by Home and Explore. */
const store = new Map<string, { at: number; data: any }>()
const TTL = 60_000

export async function fetchDiscover(kind: string, force = false): Promise<any> {
  const hit = store.get(kind)
  if (!force && hit && Date.now() - hit.at < TTL) return hit.data
  const data = await get(`/v1/market/discover?kind=${kind}`)
  store.set(kind, { at: Date.now(), data })
  seedAssets((data.pools ?? []).map((p: any) => ({ mint: p.baseMint, symbol: p.symbol, name: p.tokenName, imageUrl: p.imageUrl, canonical: p.canonical })))
  return data
}

/** Loads (and, via `refresh`, reloads on screen focus) a discovery list. Cached for 60 s so focus changes never storm the API. */
export function useDiscover(kind: string, limit?: number) {
  const [data, setData] = useState<any>(() => store.get(kind)?.data ?? null)
  const [err, setErr] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const refresh = useCallback(async (force = false) => {
    try { const d = await fetchDiscover(kind, force); if (alive.current) { setData(d); setErr(null) } } catch (e: any) { if (alive.current) setErr(e?.message ?? 'Unavailable') }
  }, [kind])
  useEffect(() => { setData(store.get(kind)?.data ?? null); void refresh() }, [kind, refresh])
  const pools = data ? (limit ? data.pools.slice(0, limit) : data.pools) : null
  return { pools, meta: data, err, refresh }
}
