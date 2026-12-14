import { useCallback, useEffect, useRef, useState } from 'react'
import { AssetIcon } from '@/assay/assets'
import { View } from 'react-native'
import { Text } from '@/assay/text'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { Attribution, Avatar, Card, Chevron, Empty, ErrorNote, Input, ListRow, Loading, Notice, Pill, Screen, Segmented, T, short } from '@/assay/ui'
import { space, type, useColors } from '@/assay/theme'
import { formatScaled } from '@assay/decision'

const usd = (v?: string | null) => {
  if (!v) return '—'
  const n = Number(formatScaled(BigInt(v), 18, 0).replace(/,/g, ''))
  return n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${n}`
}

export default function Explore() {
  const c = useColors()
  const [kind, setKind] = useState<'trending' | 'new' | 'established'>('trending')
  const [pools, setPools] = useState<any[] | null>(null)
  const [q, setQ] = useState('')
  const [cands, setCands] = useState<any[] | null>(null)
  const [meta, setMeta] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    setPools(null); setErr(null)
    try { const r = await get(`/v1/market/discover?kind=${kind}`); setPools(r.pools); setMeta(r) } catch (e: any) { setErr(e.message) }
  }, [kind])
  useEffect(() => { void load() }, [load])
  // Only the newest request may update the screen: rapid typing can never let a slow, older answer overwrite a newer one.
  const seq = useRef(0)
  const [searching, setSearching] = useState(false)
  const [searchNote, setSearchNote] = useState<string | null>(null)
  const search = useCallback(async (text: string) => {
    const mine = ++seq.current
    const t = text.trim()
    setErr(null)
    if (t.length < 2) { setCands(null); setSearching(false); setSearchNote(null); return }
    setSearching(true)
    try {
      const r = await get(`/v1/market/search?q=${encodeURIComponent(t)}`)
      if (mine !== seq.current) return
      setCands(r.candidates ?? []); setSearchNote(r.referenceOnlyNote ?? null)
    } catch (e: any) { if (mine === seq.current) { setErr(e.message); setCands(null) } }
    finally { if (mine === seq.current) setSearching(false) }
  }, [])
  useEffect(() => { const h = setTimeout(() => { void search(q) }, 350); return () => clearTimeout(h) }, [q, search])
  return (
    <Screen large title="Explore" subtitle="Find it. Then test it.">
      <Input label="Search tokens" hideLabel icon="search" value={q} onChangeText={setQ} onSubmit={() => search(q)} placeholder="Symbol, name or mint address" />
      {searching ? <Loading /> : null}
      {cands && !searching ? (
        <Card padded={false} style={{ paddingHorizontal: space.lg }}>
          {searchNote ? <View style={{ paddingTop: space.md }}><Notice>{searchNote}</Notice></View> : null}
          {cands.length > 1 && cands.some((x) => x.sameSymbolCount > 1) ? <View style={{ paddingTop: space.md }}><Notice tone="warn">Several different tokens share a symbol. The canonical asset is listed first; always check the mint address.</Notice></View> : null}
          {cands.length === 0 ? <Empty title="No match" body="Nothing matched this symbol or name. Try the full mint address." /> : cands.map((x, i) => (
            <ListRow key={x.mint} left={<AssetIcon mint={x.mint} uri={x.imageUrl} symbol={x.symbol} />}
              title={x.symbol ? `${x.symbol} · ${x.name ?? 'Name unavailable'}` : 'Metadata unavailable'}
              subtitle={`${short(x.mint, 6)} · ${x.identity === 'canonical' ? 'Canonical asset (ASSAY registry)' : x.identity === 'provider' ? 'Described by CoinGecko' : 'Unverified: no independent metadata'}${x.bestPool ? `\n${x.bestPool.pairName}${x.bestPool.dex ? ' on ' + x.bestPool.dex : ''} · pool ${short(x.bestPool.address, 4)}` : ''}${x.sameSymbolCount > 1 ? `\n${x.sameSymbolCount} tokens share this symbol` : ''}${x.referenceOnly ? '\nMainnet reference only' : ''}`}
              right={<Chevron />} onPress={() => router.push(`/token/${x.mint}`)} last={i === cands.length - 1} />
          ))}
        </Card>
      ) : null}
      <Segmented value={kind} onChange={setKind} options={[['trending', 'Trending'], ['new', 'New'], ['established', 'Top pools']]} />
      {meta ? <Text style={[type.caption, { color: c.faint }]}>Ranked by: {meta.rankingBasis}</Text> : null}
      <ErrorNote message={err} />
      {!pools && !err ? <Loading /> : null}
      {pools ? (
        <Card padded={false} style={{ paddingHorizontal: space.lg }}>
          {pools.map((p, i) => {
            const up = (p.change24hBps ?? 0) >= 0
            return (
              <ListRow key={p.address} left={<AssetIcon mint={p.baseMint} uri={p.imageUrl} symbol={String(p.name).split(' / ')[0]} />} title={p.name} subtitle={`${p.dex ?? 'DEX'} · pool ${short(p.address, 4)} · Reserve ${usd(p.reserveUsdE18)}\n24h volume ${usd(p.volume24hUsdE18)}`}
                right={p.change24hBps != null ? <Pill label={`${up ? '+' : ''}${(p.change24hBps / 100).toFixed(1)}%`} tone={up ? 'ok' : 'bad'} /> : <Chevron />} onPress={() => p.baseMint && router.push(`/token/${p.baseMint}`)} last={i === pools.length - 1} />
            )
          })}
        </Card>
      ) : null}
      <T small muted>Rankings are a starting point, not advice, and can be gamed. Tap a token to see the evidence.</T>
      <Attribution />
    </Screen>
  )
}
