import { useEffect, useState } from 'react'
import { fmtUnits } from '../../assay/amount'
import { View } from 'react-native'
import { Text } from '@/assay/text'
import { useLocalSearchParams } from 'expo-router'
import { get } from '@/assay/api'
import { AssetIcon } from '@/assay/assets'
import { FlowPanel, useProtectedFlow } from '@/assay/flow'
import { useSession } from '@/assay/session'
import { Attribution, Btn, Card, ErrorNote, Hero, Loading, Notice, Pill, Row, Screen, T, short } from '@/assay/ui'
import { space, type, useColors } from '@/assay/theme'
import { CLUSTER, IS_JUDGE, USDC_MAINNET } from '@/assay/config'

export default function Pay() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const c = useColors()
  const s = useSession()
  const [req, setReq] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const flow = useProtectedFlow()
  useEffect(() => { get(`/v1/pay/${id}`).then(setReq).catch((e) => setErr(e?.code === 'NOT_FOUND' ? `This payment request was not found on ${CLUSTER}. If it was created in the ${IS_JUDGE ? 'mainnet (assay)' : 'devnet test (assay-judge)'} build, open it in that app.` : e?.code === 'BAD_ID' || e?.status === 400 ? 'This is not a valid ASSAY payment request link.' : e.message)) }, [id])
  if (!req && !err) return <Screen><Loading /></Screen>
  if (req && req.network !== CLUSTER) return <Screen><Notice tone="bad">{`This request is for ${req.network}; this build only pays on ${CLUSTER}. Nothing was opened.`}</Notice></Screen>
  const human = req ? fmtUnits(req.units, req.decimals, req.decimals) : ''
  const symbol = req?.mint === USDC_MAINNET ? 'USDC' : req?.mint === 'SOL' ? 'SOL' : short(req?.mint ?? '', 4)
  const base = (op: string, input: string) => ({ operation: op, inputMint: input, outputMint: req?.mint, amountUnits: req?.units, recipient: req?.recipient, reference: req?.reference })
  return (
    <Screen>
      <ErrorNote message={err} />
      {req ? (
        <>
          <Hero>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[type.caption, { color: c.onHeroMuted, textTransform: 'uppercase', letterSpacing: 1.2 }]}>Payment request</Text>
              <Pill label={req.status === 'open' ? 'Open' : req.status} tone={req.status === 'open' ? 'ok' : 'muted'} dot />
            </View>
            <Text style={{ color: '#F4F7FA', fontSize: 46, fontWeight: '800', letterSpacing: -1.2 }}>{human} <Text style={{ fontSize: 24, color: c.onHeroMuted }}>{symbol}</Text></Text>
            {req.purpose ? <Text style={{ color: '#F4F7FA', fontSize: 17 }}>{req.purpose}</Text> : null}
            {req.referenceAmount ? <Text style={{ color: '#F4F7FA', fontSize: 17, fontWeight: '700' }}>{req.referenceAmount.exact ? '' : '≈ '}{req.referenceAmount.amount} {String(req.referenceAmount.currency).toUpperCase()} <Text style={[type.caption, { color: c.onHeroMuted }]}>original amount</Text></Text> : null}
            {req.referenceAmount ? <Text style={[type.caption, { color: c.onHeroMuted }]}>{req.referenceAmount.rate ? `Locked at 1 USDC = ${req.referenceAmount.rate.fiatPerUsdc} ${String(req.referenceAmount.currency).toUpperCase()} (CoinGecko, ${new Date(req.referenceAmount.rate.observedAt).toLocaleTimeString()}). ` : ''}{req.referenceAmount.note} Settles on-chain, not as a bank deposit.</Text> : null}
          </Hero>
          <Card>
            <Row k="Recipient" v={req.recipientName ? `${req.recipientName} → ${short(req.recipient, 6)}` : short(req.recipient, 6)} />
            <Row k="Network" v={req.network} />
            <Row k="Merchant receives" v={`exactly ${human} ${symbol}`} strong />
          </Card>
          {s.status !== 'signed-in' ? <Notice>Connect your wallet on the Home tab to pay.</Notice> : req.status === 'open' ? (
            <>
              {!flow.ev ? (
                <View style={{ gap: space.md }}>
                  <Btn title={`Pay ${human} ${symbol}`} onPress={() => flow.start('/v1/intents', base('pay-direct', req.mint))} busy={flow.phase === 'evaluating'} />
                  {!IS_JUDGE && req.mint === USDC_MAINNET ? <AnyToken address={s.address!} units={req.units} onPick={(mint) => flow.start('/v1/intents', base('pay-any-token', mint))} /> : null}
                  <ErrorNote message={flow.error} />
                </View>
              ) : <FlowPanel flow={flow} />}
            </>
          ) : <Notice tone="warn">This request is {req.status}. Ask the merchant for a new one.</Notice>}
        </>
      ) : null}
      <Attribution />
    </Screen>
  )
}

/** Payable assets, from the wallet's real balances and CoinGecko reference prices. Unpriced or too-small holdings are NOT offered. Numbers are estimates; the exact quote and reviewed maximum spend appear after review, before signing. */
function AnyToken({ address, units, onPick }: { address: string; units: string; onPick: (mint: string) => void }) {
  const [w, setW] = useState<any>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => { if (open && !w) get(`/v1/wallet/${address}`).then(setW).catch(() => setW({ error: true })) }, [open, w, address])
  if (!open) return <Btn kind="secondary" title="Pay with another token" onPress={() => setOpen(true)} />
  if (!w) return <Loading />
  if (w.error || w.valuation?.state === 'provider-unavailable') return <Notice tone="warn">Wallet balances or prices are unavailable right now, so no alternative tokens are offered. Try again shortly.</Notice>
  const needUsd = Number(BigInt(units)) / 1e6
  const rows: { mint: string; symbol: string; balance: string; est: string; ok: boolean }[] = []
  const solBal = Number(w.solLamports) / 1e9
  if (w.solValueUsd && solBal > 0) { const px = w.solValueUsd / solBal; rows.push({ mint: 'SOL', symbol: 'SOL', balance: fmtUnits(w.solLamports, 9, 4), est: (needUsd / px).toFixed(4), ok: w.solValueUsd > needUsd * 1.03 + 0.02 }) }
  for (const h of w.holdings ?? []) {
    if (h.mint === USDC_MAINNET || h.valueUsd == null || !(h.priceUsd > 0)) continue
    rows.push({ mint: h.mint, symbol: h.symbol ?? short(h.mint, 4), balance: fmtUnits(h.units, h.decimals, 4), est: (needUsd / Number(h.priceUsd)).toFixed(4), ok: h.valueUsd > needUsd * 1.03 + 0.02 })
  }
  const usable = rows.filter((r) => r.ok)
  return (
    <Card>
      <T bold>Pay with a token you hold</T>
      {usable.length ? usable.map((r) => (
        <View key={r.mint} style={{ gap: 2, paddingVertical: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><AssetIcon mint={r.mint} symbol={r.symbol} size={28} /><T>{r.symbol} · balance {r.balance}</T></View>
          <T small muted>Needs about {r.est} {r.symbol} (CoinGecko reference estimate). The exact quote and your reviewed maximum spend are shown before you sign.</T>
          <Btn kind="secondary" small title={`Review paying with ${r.symbol}`} onPress={() => onPick(r.mint)} />
        </View>
      )) : <T small muted>None of your priced tokens has enough balance to cover this payment. Tokens without a CoinGecko price are never offered.</T>}
    </Card>
  )
}
