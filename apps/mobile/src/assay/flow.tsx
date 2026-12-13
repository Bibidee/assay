import { haptic } from '@/assay/haptic'
import { settled } from './refresh'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as SecureStore from 'expo-secure-store'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { get, post } from './api'
import { signPrepared } from './tx'
import { Btn, Card, ErrorNote, Notice, Pill, Row, SectionTitle, T } from './ui'
import { CheckList, Premium, ReasonList, Stepper, Verdict } from './verdict'
import { EXPLORER, IS_JUDGE } from './config'
import { short } from './ui'
import { fmtUnits } from './amount'
import { AssetIcon, useAssets } from './assets'
import { checkFunds, useFunds, type FundsNeed } from './funds'
import { useColors } from './theme'
import { Linking, Share, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { Text } from '@/assay/text'

import { clearIfTerminal, foreignUnresolved, loadInflight, mayDiscardAfterError, saveInflight, stateFromStatus, updateInflight, type Inflight, type KV } from './inflight'
import { useSession } from './session'
const kv: KV = { get: (k) => SecureStore.getItemAsync(k), set: (k, v) => SecureStore.setItemAsync(k, v), del: (k) => SecureStore.deleteItemAsync(k) }
const NET = IS_JUDGE ? 'devnet' : 'mainnet'

import { getBase58Decoder } from '@solana/codecs-strings'
/** First signature of a serialized v0/legacy transaction (base64): 1-byte compact length then 64-byte signature. */
function firstSignature(b64: string): string | undefined {
  try { const bin = atob(b64); const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0)); return getBase58Decoder().decode(bytes.slice(1, 65)) } catch { return undefined }
}

const STATUS_LABEL: Record<string, string> = { submitted: 'Submitted, not yet on chain', processed: 'Processed, not yet confirmed', confirmed: 'Confirmed, verification pending', finalized: 'Finalized, verification pending', rejected: 'Not the transaction you reviewed' }
export type Phase = 'idle' | 'evaluating' | 'evaluated' | 'preparing' | 'prepared' | 'signing' | 'submitting' | 'confirming' | 'done' | 'failed' | 'changed' | 'unconfirmed'

/** One protected-action lifecycle: intent → evaluate → prepare (digest bound) → wallet sign → submit → chain reconciliation. */
export function useProtectedFlow() {
  const wallet = useMobileWallet()
  const sess = useSession()
  const address = sess.address ?? undefined
  const rec = useRef<Inflight | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [ev, setEv] = useState<any>(null)
  const [prep, setPrep] = useState<any>(null)
  const [result, setResult] = useState<any>(null)
  const [ack, setAck] = useState<Record<string, boolean>>({})
  const idem = useRef<string>('')
  const oneShot = useRef<{ path: string; body: any } | null>(null)
  const [changes, setChanges] = useState<string[]>([])
  const signedRef = useRef<{ intentId: string; revision: number; signed: string; address: string } | null>(null)

  const fail = (e: any) => {
    // Plain explanation first; the exact network error stays attached for diagnostics.
    const exact = e?.detail?.exact !== undefined ? `\n\nDiagnostic (${e.detail.category ?? 'error'}): ${JSON.stringify(e.detail.exact)}` : ''
    setError(String(e?.message ?? e) + exact)
    setPhase('failed')
  }

  const [refreshable, setRefreshable] = useState(false)
  /** A message that expired before it could be sent (nothing was sent) is recovered by rebuilding and re-reviewing the SAME request, not by starting over. */
  const REFRESH_CODES = ['BLOCKHASH_EXPIRED', 'EXPIRED', 'BLOCKHASH_CHANGED']
  const failOrRefresh = (e: any) => {
    if (e?.code && REFRESH_CODES.includes(e.code) && ev) { setError(`${String(e.message)}\n\nThe request and its locked terms are kept. A fresh message needs your approval again.`); setPrep(null); setRefreshable(true); setPhase('evaluated'); return }
    fail(e)
  }

  const start = useCallback(async (path: string, body: unknown) => {
    setError(null); setPrep(null); setResult(null); setAck({}); setPhase('evaluating')
    oneShot.current = null
    idem.current = `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    try {
      const r = await post(path, body, { 'idempotency-key': idem.current })
      setEv(r)
      if (r?.decision?.status === 'review' || r?.decision?.status === 'blocked') haptic.warn()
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
    setError(null); setChanges([]); setRefreshable(false); setPhase('preparing')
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
    } catch (e) { failOrRefresh(e) }
  }, [ev, ack, softFails, startPrepared])

  /** Polls chain-verified status; safe to call again after an app restart, a network failure or a timeout. */
  const poll = useCallback(async (intentId: string, tries = 30) => {
    setPhase('confirming')
    for (let i = 0; i < tries; i++) {
      const st = await get(`/v1/transactions/${intentId}`).catch(() => null)
      if (st) setResult(st)
      const next = stateFromStatus(st)
      if (next && rec.current) {
        rec.current = await updateInflight(kv, rec.current, { state: next }).catch(() => rec.current)
        if (next === 'verified') { await clearIfTerminal(kv, rec.current); rec.current = null; haptic.verified(); setPhase('done'); settled(); return }
        if (next === 'failed') { await clearIfTerminal(kv, rec.current); rec.current = null; setError('The transaction failed on chain. No funds moved except the network fee.'); setPhase('failed'); return }
        if (next === 'exception') { setError(st?.status === 'rejected' ? 'The transaction on chain is not the one you reviewed, so it was not counted. It stays recorded on this device until you dismiss it.' : `Confirmed on chain, but NOT verified: ${st?.deviation ?? 'financial effects differ from what you approved'}. It stays recorded on this device until you dismiss it.`); setPhase('failed'); settled(); return }
        if (next === 'unverified') { setError('Confirmed on chain; independent verification is still pending. Check status again shortly. Do not repeat the action.'); setPhase('unconfirmed'); return }
      }
      await new Promise((r) => setTimeout(r, 2000))
    }
    setError('Not confirmed yet. The transaction may still land. Tap "Check status" before doing anything else; never sign the same action twice.')
    setPhase('unconfirmed')
  }, [])

  const submitSigned = useCallback(async (intentId: string, revision: number, signed: string) => {
    setPhase('submitting')
    try {
      const r = await post('/v1/transactions/submit', { intentId, revision, signedTransaction: signed })
      if (rec.current) rec.current = await updateInflight(kv, rec.current, { state: 'submitted', signature: r.signature }).catch(() => rec.current)
      setResult({ signature: r.signature, status: r.state })
      signedRef.current = null
    } catch (e: any) {
      const m = String(e?.message ?? e)
      // Only a definitive "nothing was sent" server answer may drop the recovery record. Timeouts, network errors, 5xx and unexpected
      // responses keep the signed bytes: the server is idempotent, so retrying the SAME bytes can never execute twice.
      const probe = async () => { try { await get(`/v1/transactions/${intentId}`); return 'attempt' as const } catch (pe: any) { return pe?.code === 'NO_ATTEMPT' ? ('no-attempt' as const) : ('unknown' as const) } }
      if (rec.current && (await mayDiscardAfterError(e?.code, rec.current, probe))) { rec.current = await updateInflight(kv, rec.current, { state: 'failed' }).catch(() => rec.current); await clearIfTerminal(kv, rec.current); rec.current = null; signedRef.current = null; throw e }
      setError('The outcome of sending is not known. Your signed transaction is saved on this device; tap "Check status / retry send". It cannot be sent twice.'); setPhase('unconfirmed'); return
    }
    await poll(intentId)
  }, [poll])

  const signAndSubmit = useCallback(async () => {
    if (!prep || !ev) return
    // Check the remaining validity BEFORE opening the wallet: never ask for a signature that cannot be sent.
    if (prep.expiresAt && Number(prep.expiresAt) - Date.now() < 8_000) { setError('This prepared transaction expired (or is about to). Nothing was signed or sent. Refresh and review to build a fresh message.'); setPrep(null); setRefreshable(true); setPhase('evaluated'); return }
    setError(null); setPhase('signing')
    let signed: string
    try {
      signed = await signPrepared(prep, (t) => wallet.signTransaction(t))
    } catch (e: any) {
      // A wallet rejection is a normal outcome, not an error state of the app.
      const m = String(e?.message ?? e)
      if (/reject|declin|cancel/i.test(m)) haptic.rejected(); else haptic.warn()
      setError(/reject|declin|cancel/i.test(m) ? 'Signing was declined in your wallet. Nothing was sent.' : `Wallet error: ${m}. Nothing was sent.`)
      setPhase('prepared'); return
    }
    haptic.approved()
    if (!address) { setError('Wallet session missing. Nothing was sent.'); setPhase('prepared'); return }
    // Persist the signed bytes BEFORE any network call, bound to wallet + network + intent + revision. If this cannot be saved reliably, nothing is sent.
    try { rec.current = await saveInflight(kv, { address, network: NET, intentId: ev.intent.id, revision: prep.revision, signed, signature: firstSignature(signed), state: 'signed' }) } catch (e: any) { setError(`Could not save recovery information on this device (${String(e?.message ?? e)}). Nothing was sent. Free some storage and try again.`); setPhase('prepared'); return }
    signedRef.current = { intentId: ev.intent.id, revision: prep.revision, signed, address }
    try { await submitSigned(ev.intent.id, prep.revision, signed) } catch (e: any) { failOrRefresh(e) }
  }, [prep, ev, wallet, submitSigned])

  /** After a timeout / app restart: never re-prepare, never re-sign — only read the chain-verified status (or retry the same signed bytes). */
  const checkStatus = useCallback(async () => {
    if (!address) return
    const sr = signedRef.current
    if (sr && sr.address === address) { setError(null); await submitSigned(sr.intentId, sr.revision, sr.signed).catch((e: any) => { setError(String(e?.message ?? e)); setPhase('unconfirmed') }); return }
    const inf = rec.current ?? (await loadInflight(kv, NET, address)); const id = inf?.intentId ?? ev?.intent?.id
    if (!id) return
    rec.current = inf; setError(null); await poll(id, 10)
  }, [ev, poll, submitSigned, address])

  // App restart / return from background / wallet change: resume ONLY the record bound to the connected wallet and network. Same signed bytes → server is idempotent.
  useEffect(() => { (async () => {
    if (!address) return
    const other = await foreignUnresolved(kv, NET, address)
    const inf = await loadInflight(kv, NET, address)
    if (!inf) { if (other.length) setError(`An unfinished transaction from another wallet (${other[0]!.address.slice(0, 4)}…${other[0]!.address.slice(-4)}) is saved on this device. Reconnect that wallet to resolve it before repeating the action.`); return }
    rec.current = inf
    setEv((v: any) => v ?? { intent: { id: inf.intentId }, decision: { status: 'eligible', reasons: [] }, resumed: true })
    if (inf.signature) setResult({ signature: inf.signature, status: inf.state })
    if (inf.state === 'signed' && inf.signed) { signedRef.current = { intentId: inf.intentId, revision: inf.revision, signed: inf.signed, address }; await submitSigned(inf.intentId, inf.revision, inf.signed).catch(() => setPhase('unconfirmed')); return }
    if (inf.state === 'exception') { setError(inf.note ?? 'A previous transaction was confirmed but did not match what you approved. Review it in your wallet history, then dismiss.'); setPhase('failed'); return }
    await poll(inf.intentId, 10).catch(() => {})
  })() }, [address, poll, submitSigned])

  /** UI reset. Never discards an unresolved recovery record; an exception is dismissed only by the explicit "Start over" press. */
  const reset = useCallback((explicit?: boolean) => {
    const cur = rec.current
    if (cur && (cur.state === 'signed' || cur.state === 'submitted' || cur.state === 'unverified')) return // unresolved: the screen keeps showing it until chain evidence resolves it
    setPhase('idle'); setEv(null); setPrep(null); setResult(null); setError(null); setAck({}); setChanges([]); signedRef.current = null; oneShot.current = null
    const r = rec.current
    if (r && explicit === true && r.state === 'exception') void clearIfTerminal(kv, { ...r, state: 'failed' })
    else if (r) void clearIfTerminal(kv, r)
    if (!r || !(r.state === 'signed' || r.state === 'submitted' || r.state === 'unverified')) rec.current = null
  }, [])
  return { refreshable, phase, error, ev, prep, result, ack, setAck, softFails, allAcked, changes, start, startPrepared, prepare, signAndSubmit, checkStatus, reset }
}

export function FlowPanel({ flow }: { flow: ReturnType<typeof useProtectedFlow> }) {
  const c = useColors()
  const { ev, prep, phase, result } = flow
  const asset = useAssets([ev?.intent?.input?.mint, ev?.intent?.output?.mint])
  const [tech, setTech] = useState(false)
  const funds = useFunds()
  if (!ev) return <ErrorNote message={flow.error} />
  const symOf = (a?: { mint: string }) => (!a ? '' : a.mint === 'SOL' ? 'SOL' : asset(a.mint)?.symbol ?? short(a.mint, 4))
  /** Human amount + symbol; base units stay in the technical details. */
  const human = (units: string | bigint | undefined, a?: { mint: string; decimals: number }, frac = 6) => (units === undefined || !a ? '—' : `${fmtUnits(units, a.decimals, frac)} ${symOf(a)}`)
  const inA = ev.intent?.input, outA = ev.intent?.output
  const SOLA = { mint: 'SOL', decimals: 9 }
  // Funding pre-check: evaluating a market never needs funds; preparing a transaction does. Unknown balances never block.
  let need: FundsNeed | null = null
  try {
    const op = ev.intent?.operation
    if ((op === 'swap' || op === 'pay-any-token') && inA && ev.quote) need = { mint: inA.mint, units: BigInt(ev.quote.inAmount), symbol: symOf(inA), decimals: inA.decimals }
    else if ((op === 'pay-direct' || op === 'transfer-raw' || op === 'earn-deposit') && inA) need = { mint: inA.mint, units: BigInt(ev.intent.amountUnits), symbol: symOf(inA), decimals: inA.decimals, createsAccount: op === 'earn-deposit' }
  } catch { need = null }
  const fv = checkFunds(funds, need, (u, d) => fmtUnits(u, d, 6))
  const costs = prep?.expectedEffects?.costs
  const stl = prep?.expectedEffects?.settlement
  const stlAsset = stl ? (inA?.mint === stl.mint ? inA : outA?.mint === stl.mint ? outA : undefined) : undefined
  const d = ev.decision
  const busy = ['evaluating', 'preparing', 'signing', 'submitting', 'confirming'].includes(phase)
  const q = ev.quote
  const step = phase === 'done' ? 3 : ['signing', 'submitting', 'confirming'].includes(phase) ? 2 : prep ? 1 : 0
  const verified = phase === 'done' && result?.verified === true
  const deviated = phase === 'done' && !verified
  return (
    <View style={{ gap: 16 }}>
      <Stepper step={step} />
      {inA ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <AssetIcon mint={inA.mint} symbol={symOf(inA)} size={32} /><Text style={{ color: c.text, fontWeight: '800' }}>{symOf(inA)}</Text>
          {outA ? <><Text style={{ color: c.muted }}>→</Text><AssetIcon mint={outA.mint} symbol={symOf(outA)} size={32} /><Text style={{ color: c.text, fontWeight: '800' }}>{symOf(outA)}</Text></> : null}
        </View>
      ) : null}
      <Verdict decision={d} ablation={ev.ablation} />
      {d.premium || typeof d.quoteGapBps === 'number' ? <Card><SectionTitle>Cost</SectionTitle><Premium premium={d.premium} gapBps={d.quoteGapBps} /></Card> : null}
      <Card>
        <SectionTitle>Evidence</SectionTitle>
        <ReasonList reasons={d.reasons} ack={flow.ack} onAck={(code, v) => flow.setAck({ ...flow.ack, [code]: v })} canAck={d.status === 'review' && (phase === 'evaluated' || phase === 'changed')} />
        <SectionTitle>Checks performed</SectionTitle>
        <CheckList checks={d.checks} />
      </Card>
      {q ? (
        <Card>
          <SectionTitle>{prep ? 'Refreshed quote (what you are approving)' : 'Executable quote'}</SectionTitle>
          <Row k="You pay at most" v={human(q.inAmount, inA)} />
          <Row k="You expect to receive" v={human(q.outAmount, outA ?? inA)} />
          <Row k="You receive at least (minimum)" v={human(q.minOutAmount, outA ?? inA)} strong />
          {typeof q.priceImpactBps === 'number' ? <Row k="Price impact" v={`${(q.priceImpactBps / 100).toFixed(2)}%`} /> : null}
          <T small muted>{IS_JUDGE ? 'Devnet test assets. ' : 'Mainnet quote; it expires within about a minute. '}This is an executable quote from the swap route. The CoinGecko price shown elsewhere is a market reference, not a promise of this price.</T>
        </Card>
      ) : null}
      {!prep && !fv.ok ? <Notice tone="warn">{`${fv.message} You can still review the verdict above without funds.`}</Notice> : null}
      {flow.changes.length ? <Notice tone="warn">{`Changed since you reviewed: ${flow.changes.join('; ')}.`}</Notice> : null}
      {prep ? (
        <Card tone="accent">
          <SectionTitle>What your wallet will sign</SectionTitle>
          <Row k="Message fingerprint" v={prep.messageDigest.slice(0, 20) + '…'} />
          {costs ? (
            <>
              {BigInt(costs.principalLamports) > 0n ? <Row k="SOL you spend (principal)" v={human(costs.principalLamports, SOLA, 9)} /> : null}
              <Row k="Network fee (est.)" v={human(costs.networkFeeLamports, SOLA, 9)} />
              {costs.walletHeadroomLamports ? <Row k="Wallet fee allowance (max)" v={human(costs.walletHeadroomLamports, SOLA, 9)} /> : null}
              {BigInt(costs.priorityFeeLamports) > 0n ? <Row k="Priority fee (max)" v={human(costs.priorityFeeLamports, SOLA, 9)} /> : null}
              {costs.accountsCreated > 0 ? <Row k={`Account creation (${costs.accountsCreated}, refundable rent)`} v={human(costs.accountCreationLamports, SOLA, 9)} /> : null}
              <Row k="Most SOL that can leave (total)" v={human(costs.maxTotalLamports, SOLA, 9)} strong />
            </>
          ) : null}
          {stl && stlAsset ? <Row k="Recipient receives exactly" v={human(stl.units, stlAsset)} strong /> : null}
          {prep.expectedEffects?.directSol ? <Row k="Recipient receives exactly" v={human(prep.expectedEffects.directSol.lamports, SOLA, 9)} strong /> : null}
          {prep.expectedEffects?.minOutUnits ? <Row k="You receive at least (minimum)" v={human(prep.expectedEffects.minOutUnits, outA ?? inA)} strong /> : null}
          {prep.expectedEffects?.maxInUnits ? <Row k="You pay at most" v={human(prep.expectedEffects.maxInUnits, inA)} /> : null}
          <Btn kind="ghost" small title={tech ? 'Hide technical details' : 'Technical details (raw base units)'} onPress={() => setTech(!tech)} />
          {tech ? (
            <View style={{ gap: 2 }}>
              {costs ? <Row k="Max SOL debit (lamports)" v={String(costs.maxTotalLamports)} /> : null}
              {costs ? <Row k="Principal / fee / priority / rent (lamports)" v={`${costs.principalLamports} / ${costs.networkFeeLamports} / ${costs.priorityFeeLamports} / ${costs.accountCreationLamports} (+${costs.walletHeadroomLamports ?? 0} wallet allowance)`} /> : null}
              {prep.expectedEffects?.maxInUnits ? <Row k="Max input (base units)" v={String(prep.expectedEffects.maxInUnits)} /> : null}
              {prep.expectedEffects?.minOutUnits ? <Row k="Min output (base units)" v={String(prep.expectedEffects.minOutUnits)} /> : null}
              {stl ? <Row k="Settlement (base units)" v={String(stl.units)} /> : null}
              <Row k="Message digest" v={String(prep.messageDigest)} />
            </View>
          ) : null}
          <T small muted>ASSAY checks this fingerprint again after your wallet signs. If anything changed, nothing is sent.</T>
        </Card>
      ) : null}
      <ErrorNote message={flow.error} />
      {(phase === 'evaluated' || phase === 'changed') && d.status !== 'blocked' && d.status !== 'unknown' ? <Btn title={phase === 'changed' ? 'Approve refreshed terms' : flow.refreshable ? 'Refresh and review' : 'Prepare for signing'} onPress={flow.prepare} disabled={!flow.allAcked || !fv.ok} busy={busy} /> : null}
      {phase === 'evaluated' && (d.status === 'blocked' || d.status === 'unknown') ? <Notice tone={d.status === 'blocked' ? 'bad' : 'warn'}>{d.status === 'unknown' ? 'ASSAY will not proceed without the missing evidence. Try again shortly.' : 'This cannot be overridden. Choose a different asset or amount.'}</Notice> : null}
      {phase === 'unconfirmed' ? <Btn title="Check status / retry send" onPress={flow.checkStatus} /> : null}
      {phase === 'prepared' ? <Btn title="Review and sign in wallet" onPress={flow.signAndSubmit} /> : null}
      {busy && phase !== 'evaluating' ? <Notice>{phase === 'signing' ? 'Waiting for your wallet…' : phase === 'submitting' ? 'Submitting your signed transaction…' : phase === 'confirming' ? 'Confirming on chain. This can take a few seconds.' : 'Preparing the exact transaction…'}</Notice> : null}
      {result?.signature ? (
        <Card tone={verified ? 'ok' : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pill label={verified ? 'Verified on chain' : deviated ? 'Confirmed, NOT verified' : STATUS_LABEL[String(result.status ?? 'submitted')] ?? String(result.status ?? 'submitted')} tone={verified ? 'ok' : deviated ? 'bad' : 'warn'} dot />
          </View>
          <Row k="Signature" v={short(result.signature, 8)} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Btn kind="secondary" small title="Copy signature" onPress={async () => { await Clipboard.setStringAsync(String(result.signature)); haptic.tick() }} /></View>
            <View style={{ flex: 1 }}><Btn kind="secondary" small title="Share link" onPress={() => Share.share({ message: `${IS_JUDGE ? 'ASSAY devnet transaction' : 'ASSAY transaction'}: ${EXPLORER(result.signature)}` })} /></View>
          </View>
          {result.verdict ? <Row k="Payment check" v={result.verdict.paid ? 'Exact amount, recipient and reference matched' : String(result.verdict.exception ?? 'Not matched')} /> : null}
          {result.deviation ? <Notice tone="bad">{result.deviation}</Notice> : null}
          <Btn kind="secondary" small title="Open in explorer" onPress={() => Linking.openURL(EXPLORER(result.signature))} />
          {IS_JUDGE ? <T small muted>Devnet judge build: test assets only.</T> : null}
        </Card>
      ) : null}
      {phase === 'done' || phase === 'failed' ? <Btn kind="ghost" title={flow.result?.deviation || flow.error?.includes('NOT verified') ? 'Dismiss and start over' : 'Start over'} onPress={() => flow.reset(true)} /> : null}
    </View>
  )
}
