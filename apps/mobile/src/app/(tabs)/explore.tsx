import { useCallback, useEffect, useState } from 'react'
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
  const search = async (text = q) => {
    setErr(null); setCands(null)
    if (text.trim().length < 2) return
    try { setCands((await get(`/v1/market/search?q=${encodeURIComponent(text.trim())}`)).candidates) } catch (e: any) { setErr(e.message) }
  }
  return (
    <Screen large title="Explore" subtitle="Find it. Then test it.">
      <Input label="Search tokens" hideLabel icon="search" value={q} onChangeText={(v) => { setQ(v); if (v.length < 2) setCands(null) }} onSubmit={() => search()} placeholder="Symbol, name or mint address" />
      {cands ? (
        <Card padded={false} style={{ paddingHorizontal: space.lg }}>
          {cands.length > 1 ? <View style={{ paddingTop: space.md }}><Notice tone="warn">Several tokens share this name. Check the mint address before you continue.</Notice></View> : null}
          {cands.length === 0 ? <Empty title="No match" body="Try the full mint address." /> : cands.map((x, i) => (
            <ListRow key={x.mint ?? x.address} left={<AssetIcon mint={x.mint ?? x.address} uri={x.imageUrl} symbol={x.symbol} />} title={`${x.symbol ?? '?'} · ${x.name ?? ''}`} subtitle={short(x.mint ?? x.address, 8)} right={<Chevron />} onPress={() => router.push(`/token/${x.mint ?? x.address}`)} last={i === cands.length - 1} />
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
