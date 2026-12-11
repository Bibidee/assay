import { useRefreshTick } from '../assay/refresh'
import { useEffect, useState } from 'react'
import { parseAmount, fmtUnits } from '../assay/amount'
import { View } from 'react-native'
import { Text } from '@/assay/text'
import { get } from '@/assay/api'
import { FlowPanel, useProtectedFlow } from '@/assay/flow'
import { useSession } from '@/assay/session'
import { Avatar, Btn, Card, Empty, ErrorNote, Input, ListRow, Loading, Notice, Pill, Screen, SectionTitle, T, short } from '@/assay/ui'
import { radius, space, type, useColors } from '@/assay/theme'

export default function Earn() {
  const c = useColors()
  const s = useSession()
  const [m, setM] = useState<any>(null)
  const [pos, setPos] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [sel, setSel] = useState<any>(null)
  const [amt, setAmt] = useState('10')
  const flow = useProtectedFlow()
  const tick = useRefreshTick()
  useEffect(() => {
    get('/v1/earn/markets').then(setM).catch((e) => setErr(e.message))
    if (s.address) get(`/v1/earn/positions?address=${s.address}`).then((r) => setPos(r.positions ?? [])).catch(() => {})
  }, [s.address, tick])
  if (!m && !err) return <Screen><Loading /></Screen>
  if (m && !m.enabled) return <Screen><Empty title="Not on this build" body={m.reason} /></Screen>
  const run = (operation: 'deposit' | 'withdraw' | 'redeem') => {
    if (!sel) return
    // optional chaining keeps React Compiler from reading sel.* before sel exists
    let units = '1'
    if (operation !== 'redeem') {
      try { units = parseAmount(amt, sel?.decimals ?? 6) } catch (e: any) { setErr(e.message); return }
    }
    void flow.startPrepared('/v1/earn/intents', { operation, asset: sel?.asset, amountUnits: units })
  }
  return (
    <Screen>
      <ErrorNote message={err} />
      <Notice tone="warn">{m?.rateNote}</Notice>
      {pos.length ? (
        <>
          <SectionTitle>Your positions</SectionTitle>
          <Card padded={false} style={{ paddingHorizontal: space.lg }}>
            {pos.map((p, i) => <ListRow key={p.shareToken} left={<Avatar label={p.symbol} />} title={p.symbol ?? short(p.shareToken)} subtitle="Underlying" right={<T bold>{fmtUnits(p.underlyingAssets, m?.markets?.find((x: any) => x.assetAddress === p.asset)?.decimals ?? 6, 4)}</T>} last={i === pos.length - 1} />)}
          </Card>
        </>
      ) : null}
      <SectionTitle>Markets</SectionTitle>
      {m?.markets.map((x: any) => {
        const on = sel?.id === x.id
        return (
          <Card key={x.id ?? x.shareToken} onPress={() => { setSel(x); flow.reset() }} style={{ borderColor: on ? c.accent : c.border, borderWidth: on ? 2 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Avatar label={x.assetSymbol ?? x.symbol} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={[type.heading, { color: c.text }]}>{x.assetSymbol ?? x.symbol}</Text>
                <T small muted>Variable rate</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: c.ok, fontSize: 24, fontWeight: '800' }}>{Number.isFinite(x.totalRateBps) ? `${(x.totalRateBps / 100).toFixed(2)}%` : '—'}</Text>
                <T small muted>per year, now</T>
              </View>
            </View>
          </Card>
        )
      })}
      {sel ? (
        <Card>
          <T bold>{sel.assetSymbol ?? 'Asset'}</T>
          <Input label="Amount" value={amt} onChangeText={setAmt} keyboardType="decimal-pad" suffix={sel.assetSymbol} />
          {!flow.ev ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={{ flex: 1 }}><Btn title="Deposit" onPress={() => run('deposit')} /></View>
              <View style={{ flex: 1 }}><Btn kind="secondary" title="Withdraw" onPress={() => run('withdraw')} /></View>
              {pos.some((p) => p.asset === sel?.asset) ? <View style={{ flex: 1 }}><Btn kind="secondary" title="Withdraw all" onPress={() => run('redeem')} /></View> : null}
            </View>
          ) : null}
          {!flow.ev ? <ErrorNote message={flow.error} /> : null}
          {!flow.ev ? <T small muted>Not insured. Rates move. Withdrawals depend on the market's available liquidity. A deposit also creates your share-token account (rent paid by you).</T> : <FlowPanel flow={flow} />}
        </Card>
      ) : null}
    </Screen>
  )
}
