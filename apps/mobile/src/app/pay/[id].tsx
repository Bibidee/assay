import { useEffect, useState } from 'react'
import { fmtUnits } from '../../assay/amount'
import { View } from 'react-native'
import { Text } from '@/assay/text'
import { useLocalSearchParams } from 'expo-router'
import { get } from '@/assay/api'
import { FlowPanel, useProtectedFlow } from '@/assay/flow'
import { useSession } from '@/assay/session'
import { Attribution, Btn, Card, ErrorNote, Hero, Loading, Notice, Pill, Row, Screen, T, short } from '@/assay/ui'
import { space, type, useColors } from '@/assay/theme'
import { CLUSTER, IS_JUDGE, USDC_MAINNET } from '@/assay/config'

export default function Pay() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const c = useColors()
  const s = useSession()
  const [req, setReq] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const flow = useProtectedFlow()
  useEffect(() => { get(`/v1/pay/${id}`).then(setReq).catch((e) => setErr(e.message)) }, [id])
  if (!req && !err) return <Screen><Loading /></Screen>
  if (req && req.network !== CLUSTER) return <Screen><Notice tone="bad">{`This request is for ${req.network}; this build only pays on ${CLUSTER}. Nothing was opened.`}</Notice></Screen>
  const human = req ? fmtUnits(req.units, req.decimals, req.decimals) : ''
  const symbol = req?.mint === USDC_MAINNET ? 'USDC' : req?.mint === 'SOL' ? 'SOL' : short(req?.mint ?? '', 4)
  const base = (op: string, input: string) => ({ operation: op, inputMint: input, outputMint: req?.mint, amountUnits: req?.units, recipient: req?.recipient, reference: req?.reference })
  return (
    <Screen>
      <ErrorNote message={err} />
      {req ? (
        <>
          <Hero>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[type.caption, { color: c.onHeroMuted, textTransform: 'uppercase', letterSpacing: 1.2 }]}>Payment request</Text>
              <Pill label={req.status === 'open' ? 'Open' : req.status} tone={req.status === 'open' ? 'ok' : 'muted'} dot />
            </View>
            <Text style={{ color: '#F4F7FA', fontSize: 46, fontWeight: '800', letterSpacing: -1.2 }}>{human} <Text style={{ fontSize: 24, color: c.onHeroMuted }}>{symbol}</Text></Text>
            {req.purpose ? <Text style={{ color: '#F4F7FA', fontSize: 17 }}>{req.purpose}</Text> : null}
            {req.referenceAmount ? <Text style={[type.caption, { color: c.onHeroMuted }]}>Reference ${req.referenceAmount.amount} {String(req.referenceAmount.currency).toUpperCase()} · settles in {symbol}, not bank money</Text> : null}
          </Hero>
          <Card>
            <Row k="Recipient" v={short(req.recipient, 6)} />
            <Row k="Network" v={req.network} />
            <Row k="Merchant receives" v={`exactly ${human} ${symbol}`} strong />
          </Card>
          {s.status !== 'signed-in' ? <Notice>Connect your wallet on the Home tab to pay.</Notice> : req.status === 'open' ? (
            <>
              {!flow.ev ? (
                <View style={{ gap: space.md }}>
                  <Btn title={`Pay ${human} ${symbol}`} onPress={() => flow.start('/v1/intents', base('pay-direct', req.mint))} busy={flow.phase === 'evaluating'} />
                  {!IS_JUDGE ? <Btn kind="secondary" title="Pay with SOL instead" onPress={() => flow.start('/v1/intents', base('pay-any-token', 'SOL'))} /> : null}
                  {!IS_JUDGE ? <T small muted>Paying with another token converts and pays in one step. You'll see the extra cost before you sign.</T> : null}
                  <ErrorNote message={flow.error} />
                </View>
              ) : <FlowPanel flow={flow} />}
            </>
          ) : <Notice tone="warn">This request is {req.status}. Ask the merchant for a new one.</Notice>}
        </>
      ) : null}
      <Attribution />
    </Screen>
  )
}
