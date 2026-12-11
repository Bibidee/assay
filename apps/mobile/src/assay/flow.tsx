import { useCallback, useRef, useState } from 'react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { get, post } from './api'
import { signPrepared } from './tx'
import { Btn, Card, ErrorNote, Notice, Pill, Row, SectionTitle, T } from './ui'
import { Premium, ReasonList, Stepper, Verdict } from './verdict'
import { EXPLORER, IS_JUDGE } from './config'
import { short } from './ui'
import { useColors } from './theme'
import { Linking, View } from 'react-native'
import { Text } from '@/assay/text'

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
  const step = phase === 'done' ? 3 : ['signing', 'submitting', 'confirming'].includes(phase) ? 2 : prep ? 1 : 0
  const verified = phase === 'done'
  return (
    <View style={{ gap: 16 }}>
      <Stepper step={step} />
      <Verdict decision={d} ablation={ev.ablation} />
      {d.premium || typeof d.quoteGapBps === 'number' ? <Card><SectionTitle>Cost</SectionTitle><Premium premium={d.premium} gapBps={d.quoteGapBps} /></Card> : null}
      <Card>
        <SectionTitle>Evidence</SectionTitle>
        <ReasonList reasons={d.reasons} ack={flow.ack} onAck={(code, v) => flow.setAck({ ...flow.ack, [code]: v })} canAck={d.status === 'review' && phase === 'evaluated'} />
      </Card>
      {prep ? (
        <Card tone="accent">
          <SectionTitle>What your wallet will sign</SectionTitle>
          <Row k="Message fingerprint" v={prep.messageDigest.slice(0, 20) + '…'} />
          {prep.expectedEffects?.minOutUnits ? <Row k="You receive at least (base units)" v={String(prep.expectedEffects.minOutUnits)} strong /> : null}
          {prep.expectedEffects?.settlementUnits ? <Row k="Merchant receives exactly (base units)" v={String(prep.expectedEffects.settlementUnits)} strong /> : null}
          <T small muted>ASSAY checks this fingerprint again after your wallet signs. If anything changed, nothing is sent.</T>
        </Card>
      ) : null}
      <ErrorNote message={flow.error} />
      {phase === 'evaluated' && d.status !== 'blocked' && d.status !== 'unknown' ? <Btn title="Prepare for signing" onPress={flow.prepare} disabled={!flow.allAcked} busy={busy} /> : null}
      {phase === 'evaluated' && (d.status === 'blocked' || d.status === 'unknown') ? <Notice tone={d.status === 'blocked' ? 'bad' : 'warn'}>{d.status === 'unknown' ? 'ASSAY will not proceed without the missing evidence. Try again shortly.' : 'This cannot be overridden. Choose a different asset or amount.'}</Notice> : null}
      {phase === 'prepared' ? <Btn title="Review and sign in wallet" onPress={flow.signAndSubmit} /> : null}
      {busy && phase !== 'evaluating' ? <Notice>{phase === 'signing' ? 'Waiting for your wallet…' : phase === 'submitting' ? 'Submitting your signed transaction…' : phase === 'confirming' ? 'Confirming on chain. This can take a few seconds.' : 'Preparing the exact transaction…'}</Notice> : null}
      {result?.signature ? (
        <Card tone={verified ? 'ok' : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pill label={verified ? 'Verified on chain' : String(result.status ?? 'submitted')} tone={verified ? 'ok' : 'warn'} dot />
          </View>
          <Row k="Signature" v={short(result.signature, 8)} />
          {result.verdict ? <Row k="Payment check" v={String(result.verdict.status ?? result.verdict.paid ?? '')} /> : null}
          {result.deviation ? <Notice tone="bad">{result.deviation}</Notice> : null}
          <Btn kind="secondary" small title="Open in explorer" onPress={() => Linking.openURL(EXPLORER(result.signature))} />
          {IS_JUDGE ? <T small muted>Devnet judge build: test assets only.</T> : null}
        </Card>
      ) : null}
      {phase === 'done' || phase === 'failed' ? <Btn kind="ghost" title="Start over" onPress={flow.reset} /> : null}
    </View>
  )
}
