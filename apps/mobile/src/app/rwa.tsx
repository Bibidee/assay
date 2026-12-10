import { useEffect, useState } from 'react'
import { router } from 'expo-router'
import { Pressable } from 'react-native'
import { get } from '@/assay/api'
import { Attribution, Card, ErrorNote, H, Loading, Row, Screen, T, short } from '@/assay/ui'

export default function Rwa() {
  const [d, setD] = useState<any>(null)
  const [tokens, setTokens] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { get('/v1/market/rwa').then(setD).catch((e) => setErr(e.message)) }, [])
  const open = async (id: string) => { try { setTokens(await get(`/v1/market/rwa/issuers/${encodeURIComponent(id)}`)) } catch (e: any) { setErr(e.message) } }
  if (!d && !err) return <Screen><Loading /></Screen>
  if (d && !d.enabled) return <Screen><H>Real-world assets</H><T muted>{d.reason}</T></Screen>
  return (
    <Screen>
      <H>Real-world assets</H>
      <T muted>{d?.note}</T>
      <ErrorNote message={err} />
      {d?.issuers?.slice(0, 20).map((i: any) => (
        <Pressable key={i.id} accessibilityRole="button" onPress={() => open(i.id)}><Card><T bold>{i.name}</T><T small muted>Tap to list verified Solana mints</T></Card></Pressable>
      ))}
      {tokens ? (
        <Card>
          <T bold>{tokens.issuer.name}: Solana tokens ({tokens.count})</T>
          {tokens.solanaTokens.map((t: any) => (
            <Pressable key={t.mint} accessibilityRole="button" onPress={() => router.push(`/token/${t.mint}`)}><Row k={t.symbol ?? t.name ?? ''} v={short(t.mint, 5)} /></Pressable>
          ))}
          <T small muted>A token is not direct ownership of the underlying instrument. Availability may depend on your region and eligibility; ASSAY does not bypass any restriction.</T>
        </Card>
      ) : null}
      <Attribution />
    </Screen>
  )
}
