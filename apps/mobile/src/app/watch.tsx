import { useCallback, useEffect, useState } from 'react'
import { TextInput, View } from 'react-native'
import { get, post } from '@/assay/api'
import { useSession } from '@/assay/session'
import { useColors } from '@/assay/theme'
import { Btn, Card, ErrorNote, H, Row, Screen, T, short } from '@/assay/ui'

export default function Watch() {
  const c = useColors()
  const s = useSession()
  const [rules, setRules] = useState<any[]>([])
  const [inbox, setInbox] = useState<any[]>([])
  const [mint, setMint] = useState('')
  const [metric, setMetric] = useState('price_usd')
  const [dir, setDir] = useState<'above' | 'below'>('above')
  const [thr, setThr] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    try { const [r, i] = await Promise.all([get('/v1/watch/rules'), get('/v1/alerts/inbox')]); setRules(r.rules ?? []); setInbox(i.alerts ?? []) } catch (e: any) { setErr(e.message) }
  }, [])
  useEffect(() => { if (s.status === 'signed-in') void load() }, [s.status, load])
  const add = async () => {
    setErr(null)
    try { await post('/v1/watch/rules', { mint: mint.trim(), metric, direction: dir, threshold: thr }); setMint(''); setThr(''); await load() } catch (e: any) { setErr(e.message) }
  }
  if (s.status !== 'signed-in') return <Screen><T muted>Sign in on the Home tab.</T></Screen>
  const input = (v: string, set: (x: string) => void, label: string) => (
    <TextInput value={v} onChangeText={set} placeholder={label} accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} placeholderTextColor={c.muted}
      style={{ minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.bg }} />
  )
  return (
    <Screen>
      <H>Watch & alerts</H>
      <T muted>Rules are checked on the server on a schedule using CoinGecko data. Alerts appear here; push delivery needs a Firebase-enabled build and is reported in Diagnostics.</T>
      <Card>
        {input(mint, setMint, 'Token mint')}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['price_usd', 'pct_move', 'liquidity_usd', 'top10_holder_bps'].map((m) => <Btn key={m} kind={metric === m ? 'primary' : 'ghost'} title={m} onPress={() => setMetric(m)} />)}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn kind={dir === 'above' ? 'primary' : 'ghost'} title="Above" onPress={() => setDir('above')} />
          <Btn kind={dir === 'below' ? 'primary' : 'ghost'} title="Below" onPress={() => setDir('below')} />
        </View>
        {input(thr, setThr, 'Threshold')}
        <Btn title="Add rule" onPress={add} disabled={!mint.trim() || !thr} />
        <ErrorNote message={err} />
      </Card>
      <Card><T bold>Rules</T>{rules.length === 0 ? <T muted>None yet.</T> : rules.map((r) => <Row key={r.id} k={`${short(r.mint)} ${r.metric}`} v={`${r.direction} ${r.threshold}`} />)}</Card>
      <Card><T bold>Alert inbox</T>{inbox.length === 0 ? <T muted>No alerts.</T> : inbox.map((a) => <Row key={a.id} k={short(a.mint)} v={`${a.value} (was ${a.prev_value ?? '—'})`} />)}</Card>
    </Screen>
  )
}
