import { useCallback, useEffect, useState } from 'react'
import { get, post } from '@/assay/api'
import { useSession } from '@/assay/session'
import { Btn, Card, Empty, ErrorNote, Icon, Input, ListRow, Notice, Screen, Segmented, SectionTitle, short } from '@/assay/ui'
import { space } from '@/assay/theme'

import { formatScaled } from '@assay/decision'
const fmtThreshold = (metric: string, t: string) => { try { return metric === 'price_usd' || metric === 'liquidity_usd' ? `$${formatScaled(BigInt(t), 18, 6)}` : metric === 'top10_holder_bps' ? `${Number(t) / 100}%` : `${Number(t)} bps`; } catch { return t } }
// Only the price metric is evaluated by the server cron; other metrics are not offered until they can be evaluated reliably.
const METRICS: [string, string][] = [['price_usd', 'Price']]

export default function Watch() {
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
  if (s.status !== 'signed-in') return <Screen><Empty title="Not connected" body="Connect your wallet on the Home tab." /></Screen>
  return (
    <Screen>
      <Notice>Rules are checked on the server on a schedule using CoinGecko data. Alerts land in this inbox. Push notifications need a Firebase-enabled build and are reported in Diagnostics.</Notice>
      <SectionTitle>New rule</SectionTitle>
      <Card>
        <Input label="Token mint" value={mint} onChangeText={setMint} placeholder="Mint address" />
        <Segmented value={metric} onChange={setMetric} options={METRICS} />
        <Segmented value={dir} onChange={setDir} options={[['above', 'Goes above'], ['below', 'Drops below']]} />
        <Input label="Threshold" value={thr} onChangeText={setThr} keyboardType="decimal-pad" placeholder={metric === 'price_usd' ? 'USD, e.g. 0.80' : 'Number'} />
        <Btn title="Add rule" onPress={add} disabled={!mint.trim() || !thr} />
        <ErrorNote message={err} />
      </Card>
      <SectionTitle>Rules</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        {rules.length === 0 ? <Empty title="No rules" body="Add one above." /> : rules.map((r, i) => <ListRow key={r.id} left={<Icon name="eye" />} title={`${short(r.mint, 5)} · ${METRICS.find(([k]) => k === r.metric)?.[1] ?? r.metric}`} subtitle={`${r.direction === 'above' ? 'Goes above' : 'Drops below'} ${fmtThreshold(r.metric, r.threshold)}`} last={i === rules.length - 1} />)}
      </Card>
      <SectionTitle>Inbox</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        {inbox.length === 0 ? <Empty title="No alerts" body="Crossings show up here." /> : inbox.map((a, i) => <ListRow key={a.id} left={<Icon name="notifications" tone="warn" />} title={short(a.mint, 5)} subtitle={`${a.value} · was ${a.prev_value ?? '—'}`} last={i === inbox.length - 1} />)}
      </Card>
    </Screen>
  )
}
