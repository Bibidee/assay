import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { get } from '@/assay/api'
import { fmtUnits } from '@/assay/amount'
import { Btn, Card, Notice, Pill, Skeleton, T } from '@/assay/ui'
import { IS_JUDGE } from '@/assay/config'

export const FIATS = ['USD', 'NGN', 'EUR', 'GBP', 'KES'] as const
export type Cur = 'NATIVE' | (typeof FIATS)[number]

export type FxQuote = { status: 'ok'; currency: string; fiatAmount: string; rate: string; rateObservedAt: number; fetchedAt: number; settlementUnits: string; settlementAsset: string; settlementDecimals: number; rounding: string; note: string } | { status: 'stale' | 'unavailable'; currency: string; reason: string }

/** Debounced live quote. The server does all the maths (fixed-point); the app only displays and passes back the reviewed settlement amount. */
export function useFxQuote(cur: Cur, amount: string, bump = 0) {
  const [q, setQ] = useState<FxQuote | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setQ(null); setErr(null)
    if (cur === 'NATIVE' || !/^\d{1,9}(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) return
    let live = true; setBusy(true)
    const t = setTimeout(() => {
      get<FxQuote>(`/v1/fx/quote?currency=${cur}&amount=${encodeURIComponent(amount.trim())}`).then((x) => live && setQ(x)).catch((e) => live && setErr(e.message)).finally(() => live && setBusy(false))
    }, 500)
    return () => { live = false; clearTimeout(t) }
  }, [cur, amount, bump])
  return { q, err, busy }
}

const when = (ms: number) => new Date(ms).toLocaleTimeString()

/** Rate, observation time and resulting settlement amount. Visibly a PREVIEW until the request is created. */
export function FxPreview({ q, err, busy, cur }: { q: FxQuote | null; err: string | null; busy: boolean; cur: Cur }) {
  const [more, setMore] = useState(false)
  if (cur === 'NATIVE') return null
  if (err) return <Notice tone="warn">{err}</Notice>
  if (busy && !q) return <Card><Skeleton h={14} /><Skeleton h={14} w="60%" /></Card>
  if (!q) return null
  if (q.status !== 'ok') return <Notice tone="warn">{q.reason} Enter the amount in USDC instead, or try again shortly.</Notice>
  const sym = q.settlementAsset === 'SOL' ? 'test SOL' : 'USDC'
  const amt = fmtUnits(q.settlementUnits, q.settlementDecimals, q.settlementDecimals)
  return (
    <Card tone={IS_JUDGE ? 'warn' : undefined}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T small muted>Settlement preview (not issued yet)</T>
        <Pill label={IS_JUDGE ? 'DEVNET TEST' : 'Preview'} tone={IS_JUDGE ? 'warn' : 'muted'} />
      </View>
      <T bold>{q.fiatAmount} {q.currency} ≈ {amt} {sym}</T>
      <T small muted>1 USDC = {q.rate} {q.currency} · CoinGecko, observed {when(q.rateObservedAt)}</T>
      <T small muted>{IS_JUDGE ? 'Test settlement on devnet: no real value.' : 'You are paid in USDC on Solana, not by bank transfer. The rate is locked when you create the request.'}</T>
      <Btn kind="ghost" small title={more ? 'Hide details' : 'How this is calculated'} onPress={() => setMore(!more)} />
      {more ? <><T small muted>{q.note}</T><T small muted>{q.rounding}</T></> : null}
    </Card>
  )
}
