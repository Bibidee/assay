import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { AssetIcon } from '@/assay/assets'
import { Attribution, Avatar, Btn, Card, Chevron, Empty, ErrorNote, Icon, ListRow, Loading, Notice, Pill, Screen, SectionTitle, T, fmtUsd, short } from '@/assay/ui'
import { space } from '@/assay/theme'

type Load = { state: 'idle' } | { state: 'loading'; id: string; name: string } | { state: 'error'; id: string; name: string; message: string } | { state: 'ready'; id: string; data: any }

export default function Rwa() {
  const [d, setD] = useState<any>(null)
  const [sel, setSel] = useState<Load>({ state: 'idle' })
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { get('/v1/market/rwa').then(setD).catch((e) => setErr(e.message)) }, [])
  const open = useCallback(async (id: string, name: string) => {
    setSel({ state: 'loading', id, name })
    try { setSel({ state: 'ready', id, data: await get(`/v1/market/rwa/issuers/${encodeURIComponent(id)}`) }) } catch (e: any) { setSel({ state: 'error', id, name, message: String(e?.message ?? e) }) }
  }, [])
  if (!d && !err) return <Screen><Loading /></Screen>
  if (d && !d.enabled) return <Screen><Empty title="Not on this build" body={d.reason} /></Screen>
  const issuers: any[] = d?.issuers ?? []
  const selId = sel.state === 'idle' ? null : sel.id
  return (
    <Screen>
      <Notice tone="warn">{d?.note} Availability can depend on your region and eligibility. ASSAY never bypasses a restriction.</Notice>
      <ErrorNote message={err} />
      {/* The selected issuer's assets sit ABOVE the directory so a tap visibly responds. */}
      {sel.state === 'loading' ? <><SectionTitle>{sel.name}</SectionTitle><Card><Loading /><T small muted>Loading tokens issued by {sel.name}…</T></Card></> : null}
      {sel.state === 'error' ? <><SectionTitle>{sel.name}</SectionTitle><ErrorNote message={`Could not load this issuer: ${sel.message}`} /><Btn kind="secondary" title="Try again" onPress={() => open(sel.id, sel.name)} /></> : null}
      {sel.state === 'ready' ? <Issuer data={sel.data} onClose={() => setSel({ state: 'idle' })} /> : null}
      <SectionTitle>{selId ? 'Other issuers' : 'Issuers'}</SectionTitle>
      {issuers.length === 0 ? <Empty title="No issuers listed" body="CoinGecko returned no issuers right now. Try again shortly." /> : (
        <Card padded={false} style={{ paddingHorizontal: space.lg }}>
          {issuers.filter((i) => i.id !== selId).map((i: any, k: number, a: any[]) => <ListRow key={i.id} left={<Icon name="business" tone="warn" />} title={i.name} subtitle="Tokens issued on Solana" right={<Chevron />} onPress={() => open(i.id, i.name)} last={k === a.length - 1} />)}
        </Card>
      )}
      <Attribution />
    </Screen>
  )
}

function Issuer({ data, onClose }: { data: any; onClose: () => void }) {
  const toks: any[] = data.solanaTokens ?? []
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar uri={data.issuer.imageUrl} label={data.issuer.name} size={44} />
        <View style={{ flex: 1 }}>
          <SectionTitle>{data.issuer.name}</SectionTitle>
          <T small muted>Issuer · {data.count} token{data.count === 1 ? '' : 's'} on Solana{typeof data.issuer.marketCap === 'number' ? ` · issuer market cap ${fmtUsd(data.issuer.marketCap)}` : ''}</T>
        </View>
        <Btn kind="ghost" small title="Close" onPress={onClose} />
      </View>
      {toks.length === 0 ? <Empty title="No Solana tokens" body="CoinGecko lists no Solana mints for this issuer." /> : (
        <Card padded={false} style={{ paddingHorizontal: space.lg }}>
          {toks.map((t: any, k: number) => (
            <ListRow key={t.mint} left={<AssetIcon mint={t.mint} uri={t.imageUrl} symbol={t.symbol} />} title={`${t.symbol} · ${t.name}`}
              subtitle={`Issued by ${data.issuer.name} · ${short(t.mint, 6)}${t.priceUsdE18 ? ` · ${fmtUsd(Number(BigInt(t.priceUsdE18) / 10n ** 12n) / 1e6)}` : ''}`}
              right={<Chevron />} onPress={() => router.push(`/token/${t.mint}`)} last={k === toks.length - 1} />
          ))}
        </Card>
      )}
      <T small muted>{data.note}</T>
    </>
  )
}
