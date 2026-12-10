import { useEffect, useState } from 'react'
import { TextInput, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { get } from '@/assay/api'
import { FlowPanel, useProtectedFlow } from '@/assay/flow'
import { useSession } from '@/assay/session'
import { Attribution, Btn, Card, ErrorNote, H, Loading, Pill, Row, Screen, T } from '@/assay/ui'
import { useColors } from '@/assay/theme'
import { IS_JUDGE } from '@/assay/config'
import { formatScaled, parseScaled } from '@assay/decision'

export default function Inspect() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const c = useColors()
  const s = useSession()
  const [d, setD] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [amt, setAmt] = useState('0.1')
  const flow = useProtectedFlow()
  useEffect(() => { get(`/v1/market/tokens/${mint}`).then(setD).catch((e) => setErr(e.message)) }, [mint])

  const swap = () => {
    let units: string
    try { units = (parseScaled(amt, 9) ).toString() } catch { setErr('Enter a valid SOL amount'); return }
    setErr(null)
    void flow.start('/v1/intents', { operation: 'swap', inputMint: 'SOL', outputMint: mint, amountUnits: units })
  }

  if (!d && !err) return <Screen><Loading /></Screen>
  return (
    <Screen>
      <H>{d?.symbol ?? 'Token'} {d?.name ? `· ${d.name}` : ''}</H>
      <T small muted>{mint}</T>
      <ErrorNote message={err} />
      {d ? (
        <>
          <Card>
            <T bold>Reference price (CoinGecko)</T>
            <T style={{ fontSize: 24, fontWeight: '700' }}>{d.priceUsdE18 ? `$${formatScaled(BigInt(d.priceUsdE18), 18, 6)}` : 'Unavailable'}</T>
            <T small muted>A reference observation, not an executable price. {d.priceFetchedAtMs ? `Fetched ${new Date(d.priceFetchedAtMs).toLocaleTimeString()}` : ''}</T>
          </Card>
          <Card>
            <T bold>Evidence</T>
            {d.dimensions.map((x: any) => (
              <View key={x.name} style={{ gap: 2 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Pill label={x.outcome} tone={x.outcome === 'pass' ? 'ok' : x.outcome === 'fail' ? 'warn' : 'muted'} />
                  <T bold>{x.name}</T>
                </View>
                <T small muted>{x.detail}</T>
              </View>
            ))}
            {d.gaps?.length ? <T small color={c.warn}>Missing evidence is shown as unknown, never as safe: {d.gaps.join(', ')}</T> : null}
          </Card>
          {d.pools?.length ? (
            <Card>
              <T bold>Top pools</T>
              {d.pools.map((p: any) => <Row key={p.address} k={p.name} v={p.reserveUsdE18 ? `$${formatScaled(BigInt(p.reserveUsdE18), 18, 0)} reserve` : '—'} />)}
            </Card>
          ) : null}
          {s.status !== 'signed-in' ? <T muted>Sign in on the Home tab to trade.</T> : IS_JUDGE ? (
            <Card><T bold>Swaps</T><T muted>Protected swaps run on the mainnet build. This devnet judge build verifies sign-in, evidence and direct transfers without real funds.</T></Card>
          ) : (
            <Card>
              <T bold>Protected swap from SOL</T>
              <TextInput value={amt} onChangeText={setAmt} keyboardType="decimal-pad" accessibilityLabel="SOL amount" placeholderTextColor={c.muted}
                style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.bg }} />
              <Btn title="Get decision" onPress={swap} busy={flow.phase === 'evaluating'} disabled={flow.phase !== 'idle' && flow.phase !== 'failed'} />
              <FlowPanel flow={flow} />
            </Card>
          )}
        </>
      ) : null}
      <Attribution />
    </Screen>
  )
}
