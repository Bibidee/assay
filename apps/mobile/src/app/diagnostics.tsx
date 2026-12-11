import { useEffect, useState } from 'react'
import { get } from '@/assay/api'
import { APP_ENV, API_BASE, CLUSTER } from '@/assay/config'
import { Card, ErrorNote, H, Row, Screen, T } from '@/assay/ui'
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
      <H>Diagnostics</H>
      <T muted>Facts only. Nothing here is a secret.</T>
      <Card>
        <Row k="App version" v={String(Constants.expoConfig?.version)} />
        <Row k="Build" v={APP_ENV} />
        <Row k="Network (app)" v={CLUSTER} />
        <Row k="API" v={API_BASE || 'not configured'} />
        <Row k="Session" v={s.status} />
      </Card>
      <ErrorNote message={err ? `Backend unreachable: ${err}` : null} />
      {h ? (
        <Card>
          <Row k="Backend" v={`${h.service} ${h.version}`} />
          <Row k="Backend network" v={h.network} />
          <Row k="Health latency" v={ms != null ? `${ms} ms` : '—'} />
          <Row k="Swap / Pay / Earn / RWA" v={['swap', 'pay', 'earn', 'rwa'].map((k) => `${k}:${h.flags?.[k] ? 'on' : 'off'}`).join(' ')} />
          <Row k="Push (FCM) configured" v={h.fcm ? 'server yes' : 'no'} />
          {h.providerUsageToday?.map?.((u: any) => <Row key={u.provider} k={`${u.provider} calls today`} v={`${u.calls} (${u.errors} errors)`} />)}
        </Card>
      ) : null}
      <T small muted>Push delivery on a physical device has not been verified in this build; ASSAY does not claim it until it is.</T>
    </Screen>
  )
}
