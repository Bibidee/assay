import { useCallback, useEffect, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { Attribution, Btn, Card, ErrorNote, H, Loading, Pill, Screen, T, short } from '@/assay/ui'
import { useColors } from '@/assay/theme'
import { formatScaled } from '@assay/decision'

const KINDS = [['trending', 'Trending'], ['new', 'New'], ['established', 'Established']] as const
const usd = (v?: string | null) => (v ? `$${formatScaled(BigInt(v), 18, 0)}` : '—')

export default function Explore() {
  const c = useColors()
  const [kind, setKind] = useState<string>('trending')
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
  const search = async () => {
    setErr(null); setCands(null)
    try { setCands((await get(`/v1/market/search?q=${encodeURIComponent(q.trim())}`)).candidates) } catch (e: any) { setErr(e.message) }
  }
  return (
    <Screen>
      <H>Explore</H>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={q} onChangeText={setQ} placeholder="Symbol, name or mint" placeholderTextColor={c.muted} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Search tokens"
          style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.card }} onSubmitEditing={search} />
        <Btn title="Search" onPress={search} disabled={q.trim().length < 2} />
      </View>
      {cands ? (
        <Card>
          <T bold>{cands.length > 1 ? 'Several tokens share this name. Verify the mint.' : 'Result'}</T>
          {cands.length === 0 ? <T muted>No match.</T> : cands.map((x) => (
            <Pressable key={x.mint ?? x.address} accessibilityRole="button" onPress={() => router.push(`/token/${x.mint ?? x.address}`)} style={{ paddingVertical: 8 }}>
              <T bold>{x.symbol ?? '?'} · {x.name ?? ''}</T>
              <T small muted>{x.mint ?? x.address}</T>
            </Pressable>
          ))}
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {KINDS.map(([k, label]) => <Btn key={k} kind={kind === k ? 'primary' : 'ghost'} title={label} onPress={() => setKind(k)} />)}
      </View>
      {meta ? <T small muted>{meta.rankingBasis}. {meta.scope}.</T> : null}
      <ErrorNote message={err} />
      {!pools && !err ? <Loading /> : null}
      {pools?.map((p) => (
        <Pressable key={p.address} accessibilityRole="button" onPress={() => p.baseMint && router.push(`/token/${p.baseMint}`)}>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T bold>{p.name}</T>
              {p.change24hBps != null ? <Pill label={`${(p.change24hBps / 100).toFixed(1)}% 24h`} tone={p.change24hBps >= 0 ? 'ok' : 'bad'} /> : null}
            </View>
            <T small muted>{p.dex ?? ''} · Reserve {usd(p.reserveUsdE18)} · 24h vol {usd(p.volume24hUsdE18)}</T>
            <T small muted>{p.baseMint ? short(p.baseMint, 6) : ''}</T>
          </Card>
        </Pressable>
      ))}
      <T small muted>Discovery is a starting point for due diligence, not advice. Provider rankings can be gamed; ASSAY shows evidence, not endorsements.</T>
      <Attribution />
    </Screen>
  )
}
