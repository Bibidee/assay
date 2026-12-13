import { useCallback, useEffect, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { alertsEnabled, disableAlerts, enableAlerts } from '@/assay/push'
import { get, post } from '@/assay/api'
import { AssetIcon, useAssets } from '@/assay/assets'
import { useSession } from '@/assay/session'
import { Btn, Card, Empty, ErrorNote, Icon, Input, ListRow, Notice, Screen, Segmented, SectionTitle, short, T } from '@/assay/ui'
import { space } from '@/assay/theme'

import { formatScaled } from '@assay/decision'
const fmtThreshold = (metric: string, t: string) => { try { return metric === 'price_usd' || metric === 'liquidity_usd' ? `$${formatScaled(BigInt(t), 18, 6)}` : `${Number(t) / 100}%`; } catch { return t } }
// Metrics the server cron evaluates from one batched CoinGecko call: price, pool liquidity reserve and absolute 24h move.
const METRICS: [string, string][] = [['price_usd', 'Price'], ['liquidity_usd', 'Liquidity'], ['pct_move', '24h move']]

export default function Watch() {
  const s = useSession()
  const [rules, setRules] = useState<any[]>([])
  const [meta, setMeta] = useState<any>(null)
  const [pushMsg, setPushMsg] = useState<string | null>(null)
  const [inbox, setInbox] = useState<any[]>([])
  const [mint, setMint] = useState('')
  const [metric, setMetric] = useState('price_usd')
  const [dir, setDir] = useState<'above' | 'below'>('above')
  const [thr, setThr] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [push, setPush] = useState(false)
  useEffect(() => { void alertsEnabled().then(setPush) }, [])
  const togglePush = async () => { setErr(null); if (push) { await disableAlerts(); setPush(false); return } const r = await enableAlerts().catch((e) => ({ ok: false, reason: String(e?.message ?? e) })); if (r.ok) setPush(true); else setErr(r.reason ?? 'Could not enable alerts') }
  const load = useCallback(async () => {
    try { const [r, i] = await Promise.all([get('/v1/watch/rules'), get('/v1/alerts/inbox')]); setRules(r.rules ?? []); setMeta({ cron: r.cron, pushDevices: r.pushDevices, every: r.scheduleMinutes }); const list = i.alerts ?? []; setInbox(list); if (list.some((a: any) => !a.read)) void post('/v1/alerts/read', {}).catch(() => {}) } catch (e: any) { setErr(e.message) }
  }, [])
  useEffect(() => { if (s.status === 'signed-in') void load() }, [s.status, load])
  useFocusEffect(useCallback(() => { if (s.status === 'signed-in') void load() }, [s.status, load]))
  const names = useAssets([...rules.map((r) => r.mint), ...inbox.map((a) => a.mint)])
  const testPush = async () => {
    setPushMsg(null)
    try { const r = await post('/v1/alerts/test-push', {}); setPushMsg(r.result === 'FCM_NOT_CONFIGURED' ? 'This build has no push delivery configured.' : r.devices === 0 ? 'No registered device found for this wallet. Turn on push alerts first.' : `Sent ${r.sent} of ${r.devices} test message(s). Result per device: ${JSON.stringify(r.result)}`) } catch (e: any) { setPushMsg(e.message) }
  }
  const val = (metric: string, v?: string | null) => (v ? fmtThreshold(metric, v) : '—')
  const when = (ms?: number | null) => (ms ? new Date(ms).toLocaleString() : 'never')
  const add = async () => {
    setErr(null)
    try { await post('/v1/watch/rules', { mint: mint.trim(), metric, direction: dir, threshold: metric === 'pct_move' ? String(Math.round(Number(thr) * 100)) : thr }); setMint(''); setThr(''); await load() } catch (e: any) { setErr(e.message) }
  }
  if (s.status !== 'signed-in') return <Screen><Empty title="Not connected" body="Connect your wallet on the Home tab." /></Screen>
  return (
    <Screen>
      <Notice>Rules are checked on the server on a schedule using CoinGecko data. Alerts land in this inbox. Push notifications need a Firebase-enabled build and are reported in Diagnostics.</Notice>
      <Card>
        <T bold>Push alerts</T>
        <T small muted>Optional. ASSAY registers this device with Firebase Cloud Messaging only after you turn this on, and sends no balances or amounts. You can turn it off at any time.</T>
        <Btn kind={push ? 'secondary' : 'primary'} small title={push ? 'Turn off push alerts' : 'Turn on push alerts'} onPress={togglePush} />
        <T small muted>{`Registered devices for this wallet: ${meta?.pushDevices ?? 0}. Scheduled check: every ${meta?.every ?? '10–15'} minutes${meta?.cron ? `; last run ${when(meta.cron.at)} (${meta.cron.evaluated} rule(s) checked, ${meta.cron.fired} fired${meta.cron.error ? `, error: ${meta.cron.error}` : ''})` : '; no run recorded yet'}.`}</T>
        <Btn kind="secondary" small title="Send a test notification" onPress={testPush} disabled={!push} />
        {pushMsg ? <T small muted>{pushMsg}</T> : null}
      </Card>
      <SectionTitle>New rule</SectionTitle>
      <Card>
        <Input label="Token mint" value={mint} onChangeText={setMint} placeholder="Mint address" />
        <Segmented value={metric} onChange={setMetric} options={METRICS} />
        <Segmented value={dir} onChange={setDir} options={[['above', 'Goes above'], ['below', 'Drops below']]} />
        <Input label="Threshold" value={thr} onChangeText={setThr} keyboardType="decimal-pad" placeholder={metric === 'price_usd' ? 'USD, e.g. 0.80' : metric === 'liquidity_usd' ? 'Reserve in USD, e.g. 250000' : 'Percent, e.g. 15'} />
        <Btn title="Add rule" onPress={add} disabled={!mint.trim() || !thr} />
        <ErrorNote message={err} />
      </Card>
      <SectionTitle>Rules</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        {rules.length === 0 ? <Empty title="No rules" body="Add one above." /> : rules.map((r, i) => (
          <ListRow key={r.id} left={<AssetIcon mint={r.mint} symbol={names(r.mint)?.symbol} />} title={`${names(r.mint)?.symbol ?? short(r.mint, 5)} · ${METRICS.find(([k]) => k === r.metric)?.[1] ?? r.metric}`}
            subtitle={`${r.direction === 'above' ? 'Goes above' : 'Drops below'} ${fmtThreshold(r.metric, r.threshold)} · latest ${val(r.metric, r.latestValue ?? r.last_value)} (${when(r.latestAt ?? r.lastEvaluatedAt)})\n${names(r.mint)?.name ? names(r.mint)!.name + ' · ' : ''}${short(r.mint, 5)}\n${r.statusLabel}: ${r.statusText}${r.lastError ? ` (${r.lastError})` : ''}`} last={i === rules.length - 1} />
        ))}
      </Card>
      <SectionTitle>Inbox</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        {inbox.length === 0 ? <Empty title="No alerts" body="Crossings show up here." /> : inbox.map((a, i) => <ListRow key={a.id} left={<AssetIcon mint={a.mint} symbol={names(a.mint)?.symbol} />} title={`${names(a.mint)?.symbol ?? short(a.mint, 5)}${a.read ? '' : '  · new'}`} subtitle={`${fmtThreshold(a.metric ?? 'price_usd', a.value)} · was ${a.prev_value ? fmtThreshold(a.metric ?? 'price_usd', a.prev_value) : '—'} · ${when(a.observed_at)}\nPush: ${a.push ?? 'not attempted'}`} last={i === inbox.length - 1} />)}
      </Card>
    </Screen>
  )
}
