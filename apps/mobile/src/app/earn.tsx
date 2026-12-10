import { useEffect, useState } from 'react'
import { TextInput } from 'react-native'
import { get } from '@/assay/api'
import { FlowPanel, useProtectedFlow } from '@/assay/flow'
import { useSession } from '@/assay/session'
import { useColors } from '@/assay/theme'
import { Btn, Card, ErrorNote, H, Loading, Row, Screen, T, short } from '@/assay/ui'

export default function Earn() {
  const c = useColors()
  const s = useSession()
  const [m, setM] = useState<any>(null)
  const [pos, setPos] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [sel, setSel] = useState<any>(null)
  const [amt, setAmt] = useState('1')
  const flow = useProtectedFlow()
  useEffect(() => {
    get('/v1/earn/markets').then(setM).catch((e) => setErr(e.message))
    if (s.address) get(`/v1/earn/positions?address=${s.address}`).then((r) => setPos(r.positions ?? [])).catch(() => {})
  }, [s.address])
  if (!m && !err) return <Screen><Loading /></Screen>
  if (m && !m.enabled) return <Screen><H>Earn</H><T muted>{m.reason}</T></Screen>
  const run = (operation: 'deposit' | 'withdraw') => {
    const decimals = sel.decimals ?? 6
    const units = String(Math.round(Number(amt) * 10 ** decimals))
    void flow.startPrepared('/v1/earn/intents', { operation, asset: sel.asset, amountUnits: units })
  }
  return (
    <Screen>
      <H>Earn</H>
      <T muted>{m?.rateNote}</T>
      <ErrorNote message={err} />
      {pos.length ? <Card><T bold>Your positions</T>{pos.map((p) => <Row key={p.shareToken} k={p.symbol ?? short(p.shareToken)} v={String(p.underlyingAssets)} />)}</Card> : null}
      {m?.markets.map((x: any) => (
        <Card key={x.id ?? x.shareToken}>
          <Row k={x.assetSymbol ?? x.symbol ?? short(x.asset ?? '')} v={Number.isFinite(x.totalRateBps) ? `${(x.totalRateBps / 100).toFixed(2)}% variable` : 'rate unavailable'} />
          <Btn kind="ghost" title="Choose" onPress={() => { setSel(x); flow.reset() }} />
        </Card>
      ))}
      {sel ? (
        <Card>
          <T bold>{sel.assetSymbol ?? sel.symbol ?? 'Asset'}</T>
          <TextInput value={amt} onChangeText={setAmt} keyboardType="decimal-pad" accessibilityLabel="Amount" placeholderTextColor={c.muted}
            style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.bg }} />
          <Btn title="Prepare deposit" onPress={() => run('deposit')} disabled={flow.phase !== 'idle' && flow.phase !== 'failed'} />
          <Btn kind="ghost" title="Prepare withdraw" onPress={() => run('withdraw')} disabled={flow.phase !== 'idle' && flow.phase !== 'failed'} />
          <T small muted>Not insured. Rates move. Withdrawals depend on the market's available liquidity. Deposit also creates your share-token account (rent paid by you).</T>
          <FlowPanel flow={flow} />
        </Card>
      ) : null}
    </Screen>
  )
}
