import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { get } from '@/assay/api'
import { FlowPanel, useProtectedFlow } from '@/assay/flow'
import { useSession } from '@/assay/session'
import { Attribution, Btn, Card, ErrorNote, H, Loading, Row, Screen, T, short } from '@/assay/ui'
import { IS_JUDGE, USDC_MAINNET } from '@/assay/config'

export default function Pay() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const s = useSession()
  const [req, setReq] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const flow = useProtectedFlow()
  useEffect(() => { get(`/v1/pay/${id}`).then(setReq).catch((e) => setErr(e.message)) }, [id])
  if (!req && !err) return <Screen><Loading /></Screen>
  const human = req ? (Number(req.units) / 10 ** req.decimals).toString() : ''
  const symbol = req?.mint === USDC_MAINNET ? 'USDC' : req?.mint === 'SOL' ? 'SOL' : short(req?.mint ?? '', 4)
  const base = (op: string, input: string) => ({ operation: op, inputMint: input, outputMint: req.mint, amountUnits: req.units, recipient: req.recipient, reference: req.reference })
  const busy = flow.phase !== 'idle' && flow.phase !== 'failed'
  return (
    <Screen>
      <H>Payment request</H>
      <ErrorNote message={err} />
      {req ? (
        <Card>
          <T style={{ fontSize: 28, fontWeight: '700' }}>{human} {symbol}</T>
          {req.purpose ? <T>{req.purpose}</T> : null}
          <Row k="Recipient" v={short(req.recipient, 6)} />
          <Row k="Status" v={req.status} />
          {req.referenceAmount ? <T small muted>Reference: {req.referenceAmount.amount} {req.referenceAmount.currency}. Settlement is in {symbol}, not bank money.</T> : null}
          <T small muted>The merchant receives exactly this amount. If you pay with another token, the extra cost is your conversion premium, shown before you sign.</T>
        </Card>
      ) : null}
      {req && s.status !== 'signed-in' ? <T muted>Sign in on the Home tab to pay.</T> : null}
      {req && s.status === 'signed-in' && req.status === 'open' ? (
        <>
          <Btn title={`Pay with ${symbol} directly`} onPress={() => flow.start('/v1/intents', base('pay-direct', req.mint))} disabled={busy} busy={flow.phase === 'evaluating'} />
          {!IS_JUDGE ? <Btn kind="ghost" title="Pay with SOL (atomic conversion)" onPress={() => flow.start('/v1/intents', base('pay-any-token', 'SOL'))} disabled={busy} /> : null}
          <FlowPanel flow={flow} />
        </>
      ) : null}
      <Attribution />
    </Screen>
  )
}
