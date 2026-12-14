import { useCallback, useEffect, useRef, useState } from 'react'
import { AssetIcon } from '@/assay/assets'
import { useFocusEffect } from 'expo-router'
import { useDiscover } from '@/assay/discover'
import { Pressable, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { Text } from '@/assay/text'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { Attribution, Avatar, Card, Chevron, Empty, ErrorNote, Input, ListRow, Loading, Notice, Pill, Screen, Segmented, T, short } from '@/assay/ui'
import { space, type, useColors } from '@/assay/theme'
import { formatScaled } from '@assay/decision'

// Long unbroken strings (addresses) must wrap on every platform; web needs an explicit break rule, native wraps by character already.
const WRAP: any = { wordBreak: 'break-all', overflowWrap: 'anywhere' }

/** A search result: identity, the full (selectable, copyable) mint, and an honest label. Names never imply a token's origin chain. */
function SearchRow({ x, last }: { x: any; last: boolean }) {
  const c = useColors()
  const [copied, setCopied] = useState(false)
  const label = x.identity === 'canonical' ? 'Canonical asset (ASSAY registry, verified mint)' : x.identity === 'provider' ? 'Noncanonical token — verify mint identity. Described by CoinGecko; not an endorsement.' : 'Noncanonical token — verify mint identity. No independent metadata is available.'
  const wrapped = x.mint === 'So11111111111111111111111111111111111111112'
  return (
    <View style={{ paddingVertical: space.md, gap: space.xs, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <Pressable accessibilityRole="button" onPress={() => router.push(`/token/${x.mint}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <AssetIcon mint={x.mint} uri={x.imageUrl} symbol={x.symbol} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[type.heading, { color: c.text, fontSize: 16 }]}>{x.symbol ? `${x.symbol} · ${x.name ?? 'Name unavailable'}` : 'Metadata unavailable'}</Text>
          <Text style={[type.caption, { color: x.identity === 'canonical' ? c.ok : c.warn }]}>{label}</Text>
        </View>
        <Chevron />
      </Pressable>
      {wrapped ? <T small muted>Wrapped SOL (SPL token). Native SOL is the network's gas asset; this is its token form used by swaps.</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text selectable style={[type.caption, { color: c.muted, flex: 1, minWidth: 0, fontFamily: 'monospace' }, WRAP]}>{x.mint}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Copy mint address" onPress={async () => { await Clipboard.setStringAsync(x.mint); setCopied(true); setTimeout(() => setCopied(false), 1500) }}><Text style={{ color: c.accent, fontWeight: '800', fontSize: 13 }}>{copied ? 'Copied' : 'Copy'}</Text></Pressable>
      </View>
      {x.bestPool ? <T small muted>{x.bestPool.pairName}{x.bestPool.dex ? ' on ' + x.bestPool.dex : ''} · pool {x.bestPool.address}</T> : null}
      {x.sameSymbolCount > 1 ? <T small muted>{x.sameSymbolCount} different tokens share this symbol.</T> : null}
      {x.referenceOnly ? <T small muted>Mainnet reference only.</T> : null}
    </View>
  )
}

const usd = (v?: string | null) => {
  if (!v) return '—'
  const n = Number(formatScaled(BigInt(v), 18, 0).replace(/,/g, ''))
  return n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${n}`
}

export default function Explore() {
  const c = useColors()
  const [kind, setKind] = useState<'trending' | 'new' | 'established'>('trending')
  const { pools, meta, err: discErr, refresh } = useDiscover(kind)
  const [searchErr, setErr] = useState<string | null>(null)
  const err = searchErr ?? discErr
  const [q, setQ] = useState('')
  const [cands, setCands] = useState<any[] | null>(null)
  useFocusEffect(useCallback(() => { void refresh() }, [refresh]))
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
            <SearchRow key={x.mint} x={x} last={i === cands.length - 1} />
          ))}
        </Card>
      ) : null}
      <Segmented value={kind} onChange={setKind} options={[['trending', 'Trending'], ['new', 'New'], ['established', 'Top pools']]} />
      {meta?.referenceOnly ? <Notice tone="warn">{meta.referenceNote}</Notice> : null}
      {meta ? <Text style={[type.caption, { color: c.faint }]}>Ranked by: {meta.rankingBasis}</Text> : null}
      <ErrorNote message={err} />
      {!pools && !err ? <Loading /> : null}
      {pools ? (
        <Card padded={false} style={{ paddingHorizontal: space.lg }}>
          {pools.map((p: any, i: number) => {
            const up = (p.change24hBps ?? 0) >= 0
            return (
              <ListRow key={p.address} left={<AssetIcon mint={p.baseMint} uri={p.imageUrl} symbol={p.symbol ?? String(p.name).split(' / ')[0]} />} title={p.name} subtitle={`${p.dex ?? 'DEX'} · pool ${short(p.address, 4)} · Pool liquidity · CoinGecko ${usd(p.reserveUsdE18)}\n24h volume (this pool) ${usd(p.volume24hUsdE18)}`}
                right={p.change24hBps != null ? <Pill label={`${up ? '+' : ''}${(p.change24hBps / 100).toFixed(1)}% · 24h`} tone={up ? 'ok' : 'bad'} /> : <Chevron />} onPress={() => p.baseMint && router.push(`/token/${p.baseMint}`)} last={i === pools.length - 1} />
            )
          })}
        </Card>
      ) : null}
      <T small muted>Rankings are a starting point, not advice, and can be gamed. Tap a token to see the evidence.</T>
      <Attribution />
    </Screen>
  )
}
