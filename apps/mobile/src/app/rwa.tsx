import { useEffect, useState } from 'react'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { Attribution, Card, Chevron, Empty, ErrorNote, Icon, ListRow, Loading, Notice, Screen, SectionTitle, short } from '@/assay/ui'
import { space } from '@/assay/theme'

export default function Rwa() {
  const [d, setD] = useState<any>(null)
  const [tokens, setTokens] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { get('/v1/market/rwa').then(setD).catch((e) => setErr(e.message)) }, [])
  const open = async (id: string) => { try { setTokens(await get(`/v1/market/rwa/issuers/${encodeURIComponent(id)}`)) } catch (e: any) { setErr(e.message) } }
  if (!d && !err) return <Screen><Loading /></Screen>
  if (d && !d.enabled) return <Screen><Empty title="Not on this build" body={d.reason} /></Screen>
  return (
    <Screen>
      <Notice tone="warn">{d?.note} Availability can depend on your region and eligibility. ASSAY never bypasses a restriction.</Notice>
      <ErrorNote message={err} />
      <SectionTitle>Issuers</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        {d?.issuers?.slice(0, 20).map((i: any, k: number, a: any[]) => <ListRow key={i.id} left={<Icon name="business" tone="warn" />} title={i.name} subtitle="Verified Solana mints" right={<Chevron />} onPress={() => open(i.id)} last={k === a.length - 1} />)}
      </Card>
      {tokens ? (
        <>
          <SectionTitle>{tokens.issuer.name} · {tokens.count} on Solana</SectionTitle>
          <Card padded={false} style={{ paddingHorizontal: space.lg }}>
            {tokens.solanaTokens.map((t: any, k: number, a: any[]) => <ListRow key={t.mint} title={t.symbol ?? t.name ?? short(t.mint)} subtitle={short(t.mint, 8)} right={<Chevron />} onPress={() => router.push(`/token/${t.mint}`)} last={k === a.length - 1} />)}
          </Card>
        </>
      ) : null}
      <Attribution />
    </Screen>
  )
}
