import { useCallback, useRef, useState } from 'react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { get, post } from './api'
import { signPrepared } from './tx'
import { Btn, Card, ErrorNote, Pill, Row, T, statusTone } from './ui'
import { EXPLORER, IS_JUDGE } from './config'
import { useColors } from './theme'
import { Linking, Switch, View } from 'react-native'

export type Phase = 'idle' | 'evaluating' | 'evaluated' | 'preparing' | 'prepared' | 'signing' | 'submitting' | 'confirming' | 'done' | 'failed'

/** One protected-action lifecycle: intent → evaluate → prepare (digest bound) → wallet sign → submit → chain reconciliation. */
export function useProtectedFlow() {
  const wallet = useMobileWallet()
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [ev, setEv] = useState<any>(null)
  const [prep, setPrep] = useState<any>(null)
  const [result, setResult] = useState<any>(null)
  const [ack, setAck] = useState<Record<string, boolean>>({})
  const idem = useRef<string>('')

  const fail = (e: any) => {
    setError(String(e?.message ?? e))
    setPhase('failed')
  }

  const start = useCallback(async (path: string, body: unknown) => {
    setError(null); setPrep(null); setResult(null); setAck({}); setPhase('evaluating')
    idem.current = `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    try {
      const r = await post(path, body, { 'idempotency-key': idem.current })
      setEv(r)
      setPhase('evaluated')
    } catch (e) { fail(e) }
  }, [])

  /** Earn endpoints evaluate and prepare in one call (single-step, no policy acknowledgement). */
  const startPrepared = useCallback(async (path: string, body: unknown) => {
    setError(null); setPrep(null); setResult(null); setAck({}); setPhase('evaluating')
    try {
      const r = await post(path, body)
      setEv({ intent: { id: r.intentId }, decision: r.decision })
      if (r.prepared) { setPrep(r); setPhase('prepared') } else { setError(`Not prepared: ${r.reason ?? 'blocked'}`); setPhase('evaluated') }
    } catch (e) { fail(e) }
  }, [])

  const softFails: string[] = (ev?.decision?.reasons ?? []).filter((r: any) => r.kind === 'soft' && r.outcome === 'fail').map((r: any) => r.code)
  const allAcked = softFails.every((c) => ack[c])

  const prepare = useCallback(async () => {
    if (!ev) return
    setError(null); setPhase('preparing')
    try {
      const r = await post(`/v1/intents/${ev.intent.id}/prepare`, { acknowledged: softFails.filter((c) => ack[c]) })
      if (!r.prepared) { setEv({ ...ev, ...r }); setError(r.reason === 'ACKNOWLEDGEMENT_REQUIRED' ? 'Acknowledge each warning first.' : `Not prepared: ${r.reason ?? 'blocked'}`); setPhase('evaluated'); return }
      setPrep(r); setPhase('prepared')
    } catch (e) { fail(e) }
  }, [ev, ack, softFails])

  const signAndSubmit = useCallback(async () => {
    if (!prep || !ev) return
    setError(null); setPhase('signing')
    try {
      const signed = await signPrepared(prep, (t) => wallet.signTransaction(t))
      setPhase('submitting')
      const s = await post('/v1/transactions/submit', { intentId: ev.intent.id, revision: prep.revision, signedTransaction: signed })
      setResult({ signature: s.signature, status: s.state })
      setPhase('confirming')
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        const st = await get(`/v1/transactions/${ev.intent.id}`).catch(() => null)
        if (st) setResult(st)
        if (st && ['confirmed', 'finalized'].includes(st.status)) { setPhase('done'); return }
        if (st && st.status === 'failed') { setError('The transaction failed on chain.'); setPhase('failed'); return }
      }
      setError('Not yet confirmed. Check the signature on the explorer; do not retry until you have.')
      setPhase('failed')
    } catch (e: any) {
      // A wallet rejection is a normal outcome, not an error state of the app.
      const m = String(e?.message ?? e)
      setError(/reject|declin|cancel/i.test(m) ? 'Signing was declined in your wallet. Nothing was sent.' : m)
      setPhase('prepared')
    }
  }, [prep, ev, wallet])

  const reset = useCallback(() => { setPhase('idle'); setEv(null); setPrep(null); setResult(null); setError(null); setAck({}) }, [])
  return { phase, error, ev, prep, result, ack, setAck, softFails, allAcked, start, startPrepared, prepare, signAndSubmit, reset }
}

export function FlowPanel({ flow }: { flow: ReturnType<typeof useProtectedFlow> }) {
  const c = useColors()
  const { ev, prep, phase, result } = flow
  if (!ev) return <ErrorNote message={flow.error} />
  const d = ev.decision
  const busy = ['evaluating', 'preparing', 'signing', 'submitting', 'confirming'].includes(phase)
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T bold>Decision</T>
          <Pill label={String(d.status).toUpperCase()} tone={statusTone(d.status)} />
        </View>
        {d.premium ? (
          <>
            <Row k="Gross premium" v={`${(d.premium.grossBps / 100).toFixed(2)}%`} />
            <Row k="Expected net" v={`${(d.premium.expectedNetBps / 100).toFixed(2)}%`} />
            <Row k="Worst-case net" v={`${(d.premium.worstCaseNetBps / 100).toFixed(2)}%`} />
          </>
        ) : null}
        {typeof d.quoteGapBps === 'number' ? <Row k="CoinGecko vs executable quote" v={`${(d.quoteGapBps / 100).toFixed(2)}%`} /> : null}
        {ev.ablation ? <T small muted>Without CoinGecko evidence this decision would be: {String(ev.ablation.status ?? ev.ablation)}</T> : null}
      </Card>
      <Card>
        <T bold>Why</T>
        {d.reasons.map((r: any) => (
          <View key={r.code} style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Pill label={r.outcome} tone={r.outcome === 'pass' ? 'ok' : r.outcome === 'fail' ? (r.kind === 'hard' ? 'bad' : 'warn') : 'muted'} />
              <T small muted>{r.kind === 'hard' ? 'safety rule' : r.kind === 'soft' ? 'your policy' : 'info'}</T>
            </View>
            <T small>{r.message}</T>
            {r.kind === 'soft' && r.outcome === 'fail' && d.status === 'review' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Switch value={!!flow.ack[r.code]} onValueChange={(v) => flow.setAck({ ...flow.ack, [r.code]: v })} accessibilityLabel={`Acknowledge ${r.code}`} />
                <T small color={c.warn}>I accept this risk</T>
              </View>
            ) : null}
          </View>
        ))}
      </Card>
      {prep ? (
        <Card>
          <T bold>Exact transaction reviewed</T>
          <Row k="Message digest" v={prep.messageDigest.slice(0, 16) + '…'} />
          {prep.expectedEffects?.minOutUnits ? <Row k="Minimum received (base units)" v={String(prep.expectedEffects.minOutUnits)} /> : null}
          {prep.expectedEffects?.settlementUnits ? <Row k="Merchant receives exactly (base units)" v={String(prep.expectedEffects.settlementUnits)} /> : null}
          <T small muted>Your wallet will sign this exact message. If the wallet changes it, ASSAY refuses to submit.</T>
        </Card>
      ) : null}
      <ErrorNote message={flow.error} />
      {phase === 'evaluated' && d.status !== 'blocked' && d.status !== 'unknown' ? <Btn title="Prepare for signing" onPress={flow.prepare} disabled={!flow.allAcked} busy={busy} /> : null}
      {phase === 'evaluated' && (d.status === 'blocked' || d.status === 'unknown') ? <T color={c.bad}>{d.status === 'unknown' ? 'Evidence is missing, so ASSAY will not proceed.' : 'Blocked by a safety rule.'}</T> : null}
      {phase === 'prepared' ? <Btn title="Review in wallet and sign" onPress={flow.signAndSubmit} /> : null}
      {busy && phase !== 'evaluating' ? <T muted>{phase === 'signing' ? 'Waiting for wallet…' : phase === 'submitting' ? 'Submitting…' : phase === 'confirming' ? 'Confirming on chain…' : 'Preparing…'}</T> : null}
      {result?.signature ? (
        <Card>
          <Row k="Signature" v={result.signature} />
          <Row k="State" v={String(result.status ?? 'submitted')} />
          {result.verdict ? <Row k="Payment verified from chain" v={String(result.verdict.status ?? result.verdict.paid ?? '')} /> : null}
          {result.deviation ? <T color={c.bad}>{result.deviation}</T> : null}
          <Btn kind="ghost" title="Open in explorer" onPress={() => Linking.openURL(EXPLORER(result.signature))} />
          {IS_JUDGE ? <T small muted>Devnet judge build: no real funds.</T> : null}
        </Card>
      ) : null}
      {phase === 'done' || phase === 'failed' ? <Btn kind="ghost" title="Start over" onPress={flow.reset} /> : null}
    </View>
  )
}
