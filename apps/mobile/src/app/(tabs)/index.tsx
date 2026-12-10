import { useCallback, useEffect, useState } from 'react'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { useSession } from '@/assay/session'
import { Attribution, Btn, Card, ErrorNote, H, Loading, Row, Screen, T, short } from '@/assay/ui'
import { IS_JUDGE } from '@/assay/config'
import { formatScaled } from '@assay/decision'

export default function Home() {
  const s = useSession()
  const [data, setData] = useState<any>(null)
  const [inbox, setInbox] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!s.address) return
    setErr(null)
    try {
      const [w, a] = await Promise.all([get(`/v1/wallet/${s.address}`), get('/v1/alerts/inbox').catch(() => ({ alerts: [] }))])
      setData(w); setInbox(a.alerts ?? [])
    } catch (e: any) { setErr(e.message) }
  }, [s.address])
  useEffect(() => { void load() }, [load])

  if (s.status === 'loading') return <Screen><Loading /></Screen>
  if (s.status !== 'signed-in')
    return (
      <Screen>
        <H>ASSAY</H>
        <T muted>Decide with evidence before you sign. {IS_JUDGE ? 'Judge build: Solana devnet, no real funds.' : ''}</T>
        <Card>
          <T>Connect a Solana wallet and sign one message to sign in. The message cannot move funds; every transaction is reviewed and signed separately in your wallet.</T>
          <ErrorNote message={s.error} />
          <Btn title="Connect wallet" onPress={s.signIn} busy={s.status === 'connecting'} />
        </Card>
        <Attribution />
      </Screen>
    )
  return (
    <Screen>
      <H>Home</H>
      <T muted>{short(s.address!, 6)}</T>
      <ErrorNote message={err} />
      {!data && !err ? <Loading /> : null}
      {data ? (
        <Card>
          <T bold>Reference value</T>
          <T style={{ fontSize: 28, fontWeight: '700' }}>{data.referenceValueUsd ? `$${formatScaled(BigInt(data.referenceValueUsd), 18, 2)}` : 'Unavailable'}</T>
          <T small muted>{data.valueNote}</T>
          <Row k="SOL" v={(Number(data.solLamports) / 1e9).toFixed(4)} />
          <Row k="Tokens" v={String(data.holdings?.length ?? 0)} />
        </Card>
      ) : null}
      <Card>
        <T bold>Alerts</T>
        {inbox.length === 0 ? <T muted>No alerts yet. Create a rule under More → Watch.</T> : inbox.slice(0, 5).map((a) => <Row key={a.id} k={short(a.mint)} v={`${a.value} (was ${a.prev_value ?? '—'})`} />)}
      </Card>
      <Btn kind="ghost" title="Earn on idle stablecoins" onPress={() => router.push('/earn')} />
      <Attribution />
    </Screen>
  )
}
