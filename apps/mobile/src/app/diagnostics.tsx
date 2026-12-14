import { lastJsError } from '@/assay/crashguard'
import { pushDiag } from '@/assay/push'
import { useEffect, useState } from 'react'
import { get } from '@/assay/api'
import { APP_ENV, API_BASE, CLUSTER } from '@/assay/config'
import { Card, ErrorNote, Loading, Notice, Pill, Row, Screen, SectionTitle } from '@/assay/ui'
import { useSession } from '@/assay/session'
import Constants from 'expo-constants'

export default function Diagnostics() {
  const s = useSession()
  const [h, setH] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ms, setMs] = useState<number | null>(null)
  useEffect(() => {
    const t0 = Date.now()
    get('/v1/health').then((r) => { setMs(Date.now() - t0); setH(r) }).catch((e) => setErr(e.message))
  }, [])
  return (
    <Screen>
      <Notice>Facts only. Nothing on this page is a secret.</Notice>
      <SectionTitle>This app</SectionTitle>
      <Card>
        <Row k="Version" v={String(Constants.expoConfig?.version)} />
        <Row k="Build" v={APP_ENV} />
        <Row k="Network" v={CLUSTER} />
        <Row k="API" v={API_BASE || 'not configured'} />
        <Row k="Session" v={s.status} />
        <Row k="Last contained JS error" v={lastJsError()?.message ?? 'none'} />
      </Card>
      <SectionTitle>Backend</SectionTitle>
      {!h && !err ? <Loading /> : null}
      <ErrorNote message={err ? `Backend unreachable: ${err}` : null} />
      {h ? (
        <Card>
          <Row k="Service" v={`${h.service} ${h.version}`} />
          <Row k="Network" v={h.network} />
          <Row k="Latency" v={ms != null ? `${ms} ms` : '—'} />
          {(['swap', 'pay', 'earn', 'rwa'] as const).map((k) => <Row key={k} k={k} v={h.flags?.[k] ? 'on' : 'off'} />)}
          <Row k="Push (FCM)" v={h.fcm ? 'configured' : 'not configured'} />
          {h.providerUsageToday?.map?.((u: any) => <Row key={u.provider} k={`${u.provider} today`} v={`${u.calls} calls · ${u.errors} ${u.errors === 1 ? 'error' : 'errors'}`} />)}
        </Card>
      ) : null}
      {pushDiag.last ? <Notice>{`Last test push (${new Date(pushDiag.at ?? 0).toLocaleTimeString()}): ${JSON.stringify(pushDiag.last)}`}</Notice> : null}
      <Notice tone="warn">Push delivery on a physical device has not been verified in this build. ASSAY does not claim it until it is.</Notice>
    </Screen>
  )
}
