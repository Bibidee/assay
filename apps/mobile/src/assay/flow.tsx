import { settled } from './refresh'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as SecureStore from 'expo-secure-store'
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

const INFLIGHT = 'assay.inflight.v1'
type Inflight = { intentId: string; revision?: number; signature?: string; signed?: string; network: string }
const saveInflight = (v: Inflight | null) => (v ? SecureStore.setItemAsync(INFLIGHT, JSON.stringify(v)) : SecureStore.deleteItemAsync(INFLIGHT)).catch(() => {})
const loadInflight = async (): Promise<Inflight | null> => { try { const r = await SecureStore.getItemAsync(INFLIGHT); return r ? JSON.parse(r) : null } catch { return null } }

import { getBase58Decoder } from '@solana/codecs-strings'
/** First signature of a serialized v0/legacy transaction (base64): 1-byte compact length then 64-byte signature. */
function firstSignature(b64: string): string | undefined {
  try { const bin = atob(b64); const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0)); return getBase58Decoder().decode(bytes.slice(1, 65)) } catch { return undefined }
}

export type Phase = 'idle' | 'evaluating' | 'evaluated' | 'preparing' | 'prepared' | 'signing' | 'submitting' | 'confirming' | 'done' | 'failed' | 'changed' | 'unconfirmed'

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
  const oneShot = useRef<{ path: string; body: any } | null>(null)
  const [changes, setChanges] = useState<string[]>([])
  const signedRef = useRef<{ intentId: string; revision: number; signed: string } | null>(null)

  const fail = (e: any) => {
    setError(String(e?.message ?? e))
    setPhase('failed')
  }

  const start = useCallback(async (path: string, body: unknown) => {
    setError(null); setPrep(null); setResult(null); setAck({}); setPhase('evaluating')
    oneShot.current = null
    idem.current = `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    try {
      const r = await post(path, body, { 'idempotency-key': idem.current })
      setEv(r)
      setPhase('evaluated')
    } catch (e) { fail(e) }
  }, [])

  /** Earn endpoints evaluate and prepare in one call (single-step, no policy acknowledgement). */
  const startPrepared = useCallback(async (path: string, body: unknown, acknowledged: string[] = []) => {
    setError(null); setPrep(null); setResult(null); if (!acknowledged.length) setAck({}); setPhase('evaluating')
    oneShot.current = { path, body }
    try {
      const r = await post(path, { ...(body as object), acknowledged })
      setEv({ intent: { id: r.intentId }, decision: r.decision })
      if (r.prepared) { setPrep(r); setPhase('prepared') } else { setError(`Not prepared: ${r.reason ?? 'blocked'}`); setPhase('evaluated') }
    } catch (e) { fail(e) }
  }, [])

  const softFails: string[] = (ev?.decision?.reasons ?? []).filter((r: any) => r.kind === 'soft' && r.outcome === 'fail').map((r: any) => r.code)
  const allAcked = softFails.every((c) => ack[c])

  const prepare = useCallback(async () => {
    if (!ev) return
    if (oneShot.current) { await startPrepared(oneShot.current.path, oneShot.current.body, softFails.filter((c) => ack[c])); return }
    setError(null); setChanges([]); setPhase('preparing')
    try {
      const r = await post(`/v1/intents/${ev.intent.id}/prepare`, { acknowledged: softFails.filter((c) => ack[c]), reviewedDigest: ev.envelope?.envelopeDigest })
      // Always show what the server actually evaluated last: refreshed decision, quote, costs and ablation.
      const fresh = { ...ev, decision: r.decision ?? ev.decision, quote: r.quote ?? ev.quote, ablation: r.ablation ?? ev.ablation, envelope: r.envelope ?? ev.envelope, gaps: r.gaps ?? ev.gaps }
      if (!r.prepared) {
        setEv(fresh)
        if (r.reason === 'REVIEW_CHANGED') { fresh.envelope = { ...(fresh.envelope ?? {}), envelopeDigest: r.reviewDigest }; setEv(fresh); setAck({}); setChanges(r.changes ?? []); setError('Conditions changed since you reviewed. Check the refreshed details and approve again.'); setPhase('changed'); return }
        setError(r.reason === 'ACKNOWLEDGEMENT_REQUIRED' ? 'Acknowledge each warning first.' : `Not prepared: ${r.reason ?? 'blocked'}`)
        setPhase('evaluated'); return
      }
      setEv(fresh); setPrep(r); setPhase('prepared')
    } catch (e) { fail(e) }
  }, [ev, ack, softFails, startPrepared])

  /** Polls chain-verified status; safe to call again after an app restart, a network failure or a timeout. */
  const poll = useCallback(async (intentId: string, tries = 30) => {
    setPhase('confirming')
    for (let i = 0; i < tries; i++) {
      const st = await get(`/v1/transactions/${intentId}`).catch(() => null)
      if (st) setResult(st)
      if (st && st.status === 'rejected') { await saveInflight(null); setError('The transaction on chain is not the one you reviewed, so it was not counted. Check your wallet history.'); setPhase('failed'); return }
      if (st && ['confirmed', 'finalized'].includes(st.status)) {
        await saveInflight(null)
        // Confirmation alone is not success: the server's independent verification must pass.
        if (st.deviation) { setError(`Confirmed on chain, but not verified: ${st.deviation}`); setPhase('failed'); settled(); return }
        setPhase('done'); settled(); return
      }
      if (st && st.status === 'failed') { await saveInflight(null); setError('The transaction failed on chain. No funds moved except the network fee.'); setPhase('failed'); return }
      await new Promise((r) => setTimeout(r, 2000))
    }
    setError('Not confirmed yet. The transaction may still land. Tap "Check status" before doing anything else; never sign the same action twice.')
    setPhase('unconfirmed')
  }, [])

  const submitSigned = useCallback(async (intentId: string, revision: number, signed: string) => {
    setPhase('submitting')
    try {
      const s = await post('/v1/transactions/submit', { intentId, revision, signedTransaction: signed })
      await saveInflight({ intentId, revision, signature: s.signature, network: IS_JUDGE ? 'devnet' : 'mainnet' })
      setResult({ signature: s.signature, status: s.state })
      signedRef.current = null
    } catch (e: any) {
      // Network failure after signing: keep the signed bytes for an idempotent retry; the server never double-sends.
      const m = String(e?.message ?? e)
      if (e?.code === 'SUBMIT_UNKNOWN' || /network|fetch|timeout|failed to/i.test(m)) { setError('Connection problem while sending. Your signed transaction is saved on this device; tap "Retry send" or "Check status". It cannot be sent twice.'); setPhase('unconfirmed'); return }
      throw e
    }
    await poll(intentId)
  }, [poll])

  const signAndSubmit = useCallback(async () => {
    if (!prep || !ev) return
    setError(null); setPhase('signing')
    let signed: string
    try {
      signed = await signPrepared(prep, (t) => wallet.signTransaction(t))
    } catch (e: any) {
      // A wallet rejection is a normal outcome, not an error state of the app.
      const m = String(e?.message ?? e)
      setError(/reject|declin|cancel/i.test(m) ? 'Signing was declined in your wallet. Nothing was sent.' : `Wallet error: ${m}. Nothing was sent.`)
      setPhase('prepared'); return
    }
    signedRef.current = { intentId: ev.intent.id, revision: prep.revision, signed }
    // Persist the signed bytes and signature BEFORE any network call, so a crash between broadcast and response is recoverable.
    await saveInflight({ intentId: ev.intent.id, revision: prep.revision, signed, signature: firstSignature(signed), network: IS_JUDGE ? 'devnet' : 'mainnet' })
    try { await submitSigned(ev.intent.id, prep.revision, signed) } catch (e: any) { setError(String(e?.message ?? e)); setPhase('failed'); await saveInflight(null) }
  }, [prep, ev, wallet, submitSigned])

  /** After a timeout / app restart: never re-prepare, never re-sign — only read the chain-verified status (or retry the same signed bytes). */
  const checkStatus = useCallback(async () => {
    const s = signedRef.current
    if (s) { setError(null); try { await submitSigned(s.intentId, s.revision, s.signed) } catch (e: any) { setError(String(e?.message ?? e)); setPhase('unconfirmed') } return }
    const inf = await loadInflight(); const id = inf?.intentId ?? ev?.intent?.id
    if (!id) return
    setError(null); await poll(id, 10)
  }, [ev, poll, submitSigned])

  // App restart / return from background: resume an unfinished submission. Same signed bytes → server is idempotent (never a second send).
  useEffect(() => { (async () => {
    const inf = await loadInflight(); if (!inf) return
    setEv((v: any) => v ?? { intent: { id: inf.intentId }, decision: { status: 'eligible', reasons: [] }, resumed: true })
    if (inf.signature) setResult({ signature: inf.signature, status: 'submitted' })
    if (inf.signed && inf.revision !== undefined) { signedRef.current = { intentId: inf.intentId, revision: inf.revision, signed: inf.signed }; await submitSigned(inf.intentId, inf.revision, inf.signed).catch(() => setPhase('unconfirmed')); return }
    await poll(inf.intentId, 10).catch(() => {})
  })() }, [poll, submitSigned])

  const reset = useCallback(() => { setPhase('idle'); setEv(null); setPrep(null); setResult(null); setError(null); setAck({}); setChanges([]); signedRef.current = null; oneShot.current = null; void saveInflight(null) }, [])
  return { phase, error, ev, prep, result, ack, setAck, softFails, allAcked, changes, start, startPrepared, prepare, signAndSubmit, checkStatus, reset }
}

export function FlowPanel({ flow }: { flow: ReturnType<typeof useProtectedFlow> }) {
  const c = useColors()
  const { ev, prep, phase, result } = flow
  if (!ev) return <ErrorNote message={flow.error} />
  const d = ev.decision
  const busy = ['evaluating', 'preparing', 'signing', 'submitting', 'confirming'].includes(phase)
  const q = ev.quote
  const step = phase === 'done' ? 3 : ['signing', 'submitting', 'confirming'].includes(phase) ? 2 : prep ? 1 : 0
  const verified = phase === 'done' && result?.verified === true
  const deviated = phase === 'done' && !verified
  return (
    <View style={{ gap: 16 }}>
      <Stepper step={step} />
      <Verdict decision={d} ablation={ev.ablation} />
      {d.premium || typeof d.quoteGapBps === 'number' ? <Card><SectionTitle>Cost</SectionTitle><Premium premium={d.premium} gapBps={d.quoteGapBps} /></Card> : null}
      <Card>
        <SectionTitle>Evidence</SectionTitle>
        <ReasonList reasons={d.reasons} ack={flow.ack} onAck={(code, v) => flow.setAck({ ...flow.ack, [code]: v })} canAck={d.status === 'review' && (phase === 'evaluated' || phase === 'changed')} />
      </Card>
      {q ? (
        <Card>
          <SectionTitle>{prep ? 'Refreshed quote (what you are approving)' : 'Executable quote'}</SectionTitle>
          <Row k="You pay at most (base units)" v={String(q.inAmount)} />
          <Row k="You receive at least (base units)" v={String(q.minOutAmount)} strong />
          {typeof q.priceImpactBps === 'number' ? <Row k="Price impact" v={`${(q.priceImpactBps / 100).toFixed(2)}%`} /> : null}
          <T small muted>{IS_JUDGE ? 'Devnet test assets.' : 'Mainnet quote; it expires within about a minute.'}</T>
        </Card>
      ) : null}
      {flow.changes.length ? <Notice tone="warn">{`Changed since you reviewed: ${flow.changes.join('; ')}.`}</Notice> : null}
      {prep ? (
        <Card tone="accent">
          <SectionTitle>What your wallet will sign</SectionTitle>
          <Row k="Message fingerprint" v={prep.messageDigest.slice(0, 20) + '…'} />
          {prep.expectedEffects?.maxSolDebitLamports ? <Row k="Most SOL that can leave (incl. fees, lamports)" v={String(prep.expectedEffects.maxSolDebitLamports)} /> : null}
          {prep.expectedEffects?.minOutUnits ? <Row k="You receive at least (base units)" v={String(prep.expectedEffects.minOutUnits)} strong /> : null}
          {prep.expectedEffects?.settlementUnits ? <Row k="Merchant receives exactly (base units)" v={String(prep.expectedEffects.settlementUnits)} strong /> : null}
          <T small muted>ASSAY checks this fingerprint again after your wallet signs. If anything changed, nothing is sent.</T>
        </Card>
      ) : null}
      <ErrorNote message={flow.error} />
      {(phase === 'evaluated' || phase === 'changed') && d.status !== 'blocked' && d.status !== 'unknown' ? <Btn title={phase === 'changed' ? 'Approve refreshed terms' : 'Prepare for signing'} onPress={flow.prepare} disabled={!flow.allAcked} busy={busy} /> : null}
      {phase === 'evaluated' && (d.status === 'blocked' || d.status === 'unknown') ? <Notice tone={d.status === 'blocked' ? 'bad' : 'warn'}>{d.status === 'unknown' ? 'ASSAY will not proceed without the missing evidence. Try again shortly.' : 'This cannot be overridden. Choose a different asset or amount.'}</Notice> : null}
      {phase === 'unconfirmed' ? <Btn title="Check status / retry send" onPress={flow.checkStatus} /> : null}
      {phase === 'prepared' ? <Btn title="Review and sign in wallet" onPress={flow.signAndSubmit} /> : null}
      {busy && phase !== 'evaluating' ? <Notice>{phase === 'signing' ? 'Waiting for your wallet…' : phase === 'submitting' ? 'Submitting your signed transaction…' : phase === 'confirming' ? 'Confirming on chain. This can take a few seconds.' : 'Preparing the exact transaction…'}</Notice> : null}
      {result?.signature ? (
        <Card tone={verified ? 'ok' : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pill label={verified ? 'Verified on chain' : deviated ? 'Confirmed, NOT verified' : String(result.status ?? 'submitted')} tone={verified ? 'ok' : deviated ? 'bad' : 'warn'} dot />
          </View>
          <Row k="Signature" v={short(result.signature, 8)} />
          {result.verdict ? <Row k="Payment check" v={result.verdict.paid ? 'Exact amount, recipient and reference matched' : String(result.verdict.exception ?? 'Not matched')} /> : null}
          {result.deviation ? <Notice tone="bad">{result.deviation}</Notice> : null}
          <Btn kind="secondary" small title="Open in explorer" onPress={() => Linking.openURL(EXPLORER(result.signature))} />
          {IS_JUDGE ? <T small muted>Devnet judge build: test assets only.</T> : null}
        </Card>
      ) : null}
      {phase === 'done' || phase === 'failed' || phase === 'unconfirmed' ? <Btn kind="ghost" title="Start over" onPress={flow.reset} /> : null}
    </View>
  )
}
