import { useEffect, useRef, useState } from 'react'
import { parseAmount, fmtUnits } from '../assay/amount'
import { useRouter } from 'expo-router'
import { nfcAvailable, writePaymentTag } from '@/assay/nfc'
import { Pressable, Share, View } from 'react-native'
import { Text } from '@/assay/text'
import { ApiError, get, post } from '@/assay/api'
import { useSession } from '@/assay/session'
import { Btn, Card, ErrorNote, Input, Notice, Pill, Row, Screen, T, short } from '@/assay/ui'
import { radius, space, type, useColors } from '@/assay/theme'
import { IS_JUDGE, USDC_MAINNET } from '@/assay/config'
import { QrCode } from '@/assay/qr'
import { FIATS, FxPreview, useFxQuote, type Cur } from '@/assay/fx'
import { haptic } from '@/assay/haptic'

const QUICK: Record<string, string[]> = { NATIVE: ['1', '5', '10', '20'], USD: ['5', '10', '20', '50'], EUR: ['5', '10', '20', '50'], GBP: ['5', '10', '20', '50'], NGN: ['1000', '2000', '5000', '10000'], KES: ['100', '500', '1000', '2000'] }
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export default function Merchant() {
  const c = useColors()
  const s = useSession()
  const router = useRouter()
  const [nfcOk, setNfcOk] = useState(false)
  useEffect(() => { void nfcAvailable().then(setNfcOk) }, [])
  const [cur, setCur] = useState<Cur>('NATIVE')
  const [amt, setAmt] = useState('5')
  const [purpose, setPurpose] = useState('')
  const [req, setReq] = useState<any>(null)
  const [st, setSt] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [bump, setBump] = useState(0)
  const [skr, setSkr] = useState('')
  const [skrRes, setSkrRes] = useState<any>(null)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const timer = useRef<any>(null)
  const paidBuzz = useRef(false)
  const mint = IS_JUDGE ? 'SOL' : USDC_MAINNET
  const decimals = IS_JUDGE ? 9 : 6
  const unit = IS_JUDGE ? 'SOL' : 'USDC'
  const fx = useFxQuote(cur, amt, bump)
  const fiat = cur !== 'NATIVE'
  const ready = !fiat || fx.q?.status === 'ok'

  const resolve = async () => {
    setErr(null); setSkrRes(null)
    try { const r = await get(`/v1/seeker/resolve?name=${encodeURIComponent(skr.trim())}`); r.status === 'resolved' ? setSkrRes(r) : setErr(r.reason) } catch (e: any) { setErr(e.message) }
  }
  const create = async () => {
    setErr(null); setSt(null); setBusy(true)
    try {
      const base: any = { mint, purpose: purpose.trim() || undefined, ttlSec: 900 }
      if (skr.trim()) { if (!skrRes) throw new Error('Resolve and confirm the .skr name first'); base.recipientName = skrRes.name; base.expectRecipient = skrRes.address }
      if (fiat) { if (fx.q?.status !== 'ok') throw new Error('No valid exchange rate yet'); base.fiat = { currency: cur, amount: amt.trim() }; base.expectUnits = fx.q.settlementUnits }
      else base.units = parseAmount(amt, decimals)
      paidBuzz.current = false
      setReq(await post('/v1/requests', base))
    } catch (e: any) {
      if (e instanceof ApiError && e.code === 'RATE_MOVED') { setBump((b) => b + 1); haptic.warn(); setErr('The exchange rate moved while you were reviewing. Check the new settlement amount above, then create the request again.') }
      else if (e instanceof ApiError && e.code === 'RECIPIENT_CHANGED') { setSkrRes(null); haptic.warn(); setErr(e.message) }
      else setErr(e.message)
    } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!req) return
    const tick = async () => { try { const r = await get(`/v1/requests/${req.id}/status`); setSt(r); if (['paid', 'expired'].includes(r.status)) clearInterval(timer.current) } catch {} }
    timer.current = setInterval(tick, 3000); void tick()
    const clock = setInterval(() => setNow(Date.now()), 1000)
    return () => { clearInterval(timer.current); clearInterval(clock) }
  }, [req])
  const paid = st?.status === 'paid'
  useEffect(() => { if (paid && !paidBuzz.current) { paidBuzz.current = true; haptic.verified() } }, [paid]) // success haptic only on chain-verified settlement
  if (s.status !== 'signed-in') return <Screen><Notice>Connect your wallet on the Home tab first.</Notice></Screen>

  const sym = req ? (IS_JUDGE ? 'test SOL' : 'USDC') : unit
  const human = req ? fmtUnits(req.units, decimals, decimals) : ''
  const left = req ? req.expiresAt - now : 0
  const expired = st?.status === 'expired' || (req && left <= 0 && !paid)
  const receiptText = req && paid ? `ASSAY receipt\n${req.fiat ? `${req.fiat.amount ?? ''} ${req.fiat.currency} (original amount)\n` : ''}Settled: ${human} ${sym}${IS_JUDGE ? ' (devnet test, no monetary value)' : ''}\nSignature: ${st.signature}\nVerified from chain data. This is a token payment, not a bank deposit.` : ''

  return (
    <Screen>
      {!req ? (
        <>
          <Card>
            <T bold>New payment request</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {(['NATIVE', ...FIATS] as Cur[]).map((k) => (
                <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: cur === k }} onPress={() => { haptic.tick(); setCur(k); setAmt(QUICK[k]![1]!) }} style={{ minHeight: 44, minWidth: 64, paddingHorizontal: space.md, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: cur === k ? c.accent : c.accentSoft }}>
                  <Text style={{ color: cur === k ? c.onAccent : c.accent, fontWeight: '800' }}>{k === 'NATIVE' ? unit : k}</Text>
                </Pressable>
              ))}
            </View>
            <Input label="Amount" value={amt} onChangeText={(v) => { haptic.tick(); setAmt(v) }} keyboardType="decimal-pad" suffix={fiat ? cur : unit} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {QUICK[cur]!.map((p) => (
                <Pressable key={p} accessibilityRole="button" onPress={() => { haptic.tick(); setAmt(p) }} style={{ flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: amt === p ? c.accent : c.accentSoft }}>
                  <Text style={{ color: amt === p ? c.onAccent : c.accent, fontWeight: '800' }}>{p}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
          <FxPreview q={fx.q} err={fx.err} busy={fx.busy} cur={cur} />
          <Card>
            <Input label="What for (optional)" value={purpose} onChangeText={setPurpose} placeholder="Coffee" autoCapitalize="sentences" />
            {!IS_JUDGE ? (
              <>
                <Input label="Pay to a .skr name (optional, default: you)" value={skr} onChangeText={(v) => { setSkr(v); setSkrRes(null) }} placeholder="name.skr" />
                {skr.trim() && !skrRes ? <Btn kind="secondary" small title="Resolve name" onPress={resolve} /> : null}
                {skrRes ? <Notice tone="ok">{skrRes.name} resolves to {skrRes.address}. This exact address is locked into the request; confirm it is the right one before creating.</Notice> : null}
              </>
            ) : null}
            <Btn title={fiat ? 'Confirm settlement and create QR' : 'Create QR'} onPress={create} busy={busy} disabled={!ready} />
            <ErrorNote message={err} />
          </Card>
          <Btn kind="secondary" title="Split a bill between people" onPress={() => router.push('/split')} />
          {IS_JUDGE ? <JudgeLab onPay={(id) => router.push(`/pay/${id}`)} /> : null}
          <Notice>{IS_JUDGE ? 'Devnet judge build: settlement is in test SOL with no monetary value. Test conversion scale: 1 USDC-equivalent of the fiat amount = 0.001 test SOL (so 25.00 USDC-equivalent = 0.025 test SOL). The fiat exchange rate is real CoinGecko data; the settled test SOL is not worth that amount.' : 'Fiat amounts are converted to USDC at the rate shown, then locked. The merchant receives USDC on Solana, not a bank deposit.'} A payment counts only after ASSAY verifies the exact amount, recipient and reference on chain.</Notice>
        </>
      ) : (
        <>
          <Card tone={paid ? 'ok' : undefined} style={{ alignItems: 'center', gap: space.md }}>
            <Pill label={paid ? 'Paid · verified on chain' : expired ? 'Expired' : 'Waiting for payment'} tone={paid ? 'ok' : expired ? 'bad' : 'warn'} dot />
            {req.fiat ? <Text style={[type.display, { color: c.text }]}>{req.fiat.amount} {req.fiat.currency}</Text> : null}
            <Text style={req.fiat ? { color: c.text, fontSize: 20, fontWeight: '800' } : [type.display, { color: c.text }]}>{req.fiat ? '= ' : ''}{human} {sym}</Text>
            {req.fiat ? <T small muted>Locked at 1 USDC = {req.fiat.rate} {req.fiat.currency} · CoinGecko, observed {new Date(req.fiat.rateObservedAt).toLocaleTimeString()}. Settles in {IS_JUDGE ? 'devnet test SOL' : 'USDC'}, not a bank deposit.</T> : null}
            {purpose ? <T muted>{purpose}</T> : null}
            {req.recipientName ? <T small muted>Pays {req.recipientName} → {short(req.recipient, 6)}</T> : null}
            {!paid && !expired ? <T bold>Expires in {mmss(left)}</T> : null}
            <View style={{ backgroundColor: '#FFFFFF', padding: space.md, borderRadius: radius.lg }}>
              <QrCode value={req.link} size={230} />
            </View>
            {st?.signature ? <Row k="Signature" v={short(st.signature, 8)} /> : null}
            {st?.finality ? <Row k="Finality" v={st.finality} /> : null}
          </Card>
          {paid ? <Btn title="Share receipt" onPress={() => Share.share({ message: receiptText })} /> : null}
          {nfcOk ? <Btn kind="secondary" title="Write to NFC tag" onPress={async () => { try { await writePaymentTag(req.link); setErr(null) } catch { setErr('Could not write the tag.') } }} /> : null}
          <Btn kind="secondary" title="Share request" onPress={() => Share.share({ message: `${req.fiat ? `${req.fiat.amount} ${req.fiat.currency} = ` : ''}${human} ${sym}\n${req.link}` })} />
          <ErrorNote message={err} />
          <Btn kind="ghost" title="New request" onPress={() => { setReq(null); setSt(null) }} />
        </>
      )}
    </Screen>
  )
}

/** Judge-only one-phone test: creates a devnet request to a throw-away recipient that you then pay from this same wallet. Visibly NOT a real payment. */
function JudgeLab({ onPay }: { onPay: (publicId: string) => void }) {
  const [r, setR] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const make = async () => { setErr(null); setBusy(true); try { const x = await post('/v1/judge/test-request', { sol: 0.01 }); setR(x) } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  return (
    <Card tone="warn">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T bold>Judge test lab</T>
        <Pill label="DEVNET · TEST FUNDS" tone="warn" dot />
      </View>
      <T small muted>Test the whole checkout from this one phone: create a request to a throw-away devnet address, open it, inspect the evidence, approve in your wallet, and watch independent verification. Nothing is paid unless you approve in your wallet; no real money is involved.</T>
      <Btn kind="secondary" title="Create a devnet test request (0.01 test SOL)" onPress={make} busy={busy} />
      {r ? <Btn title="Open it as the payer" onPress={() => onPay(r.publicId)} /> : null}
      <ErrorNote message={err} />
    </Card>
  )
}
