import { useEffect, useRef, useState } from 'react'
import { Share, TextInput } from 'react-native'
import { get, post } from '@/assay/api'
import { useSession } from '@/assay/session'
import { useColors } from '@/assay/theme'
import { Btn, Card, ErrorNote, H, Pill, Row, Screen, T } from '@/assay/ui'
import { IS_JUDGE, USDC_MAINNET } from '@/assay/config'
import { QrCode } from '@/assay/qr'

export default function Merchant() {
  const c = useColors()
  const s = useSession()
  const [amt, setAmt] = useState('5')
  const [purpose, setPurpose] = useState('')
  const [req, setReq] = useState<any>(null)
  const [st, setSt] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const timer = useRef<any>(null)
  const mint = IS_JUDGE ? 'SOL' : USDC_MAINNET
  const decimals = IS_JUDGE ? 9 : 6
  const create = async () => {
    setErr(null); setSt(null)
    try {
      const units = BigInt(Math.round(Number(amt) * 10 ** decimals)).toString()
      setReq(await post('/v1/requests', { mint, units, purpose: purpose.trim() || undefined, ttlSec: 900 }))
    } catch (e: any) { setErr(e.message) }
  }
  useEffect(() => {
    if (!req) return
    const tick = async () => { try { const r = await get(`/v1/requests/${req.id}/status`); setSt(r); if (['paid', 'expired'].includes(r.status)) clearInterval(timer.current) } catch {} }
    timer.current = setInterval(tick, 3000); void tick()
    return () => clearInterval(timer.current)
  }, [req])
  if (s.status !== 'signed-in') return <Screen><H>Merchant terminal</H><T muted>Sign in on the Home tab.</T></Screen>
  return (
    <Screen>
      <H>Merchant terminal</H>
      <T muted>Request {IS_JUDGE ? 'SOL (devnet)' : 'USDC'}. A payment counts only when ASSAY verifies the exact amount, recipient and reference on chain.</T>
      <Card>
        <TextInput value={amt} onChangeText={setAmt} keyboardType="decimal-pad" accessibilityLabel="Amount" placeholderTextColor={c.muted}
          style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.bg }} />
        <TextInput value={purpose} onChangeText={setPurpose} placeholder="What for (optional)" accessibilityLabel="Purpose" placeholderTextColor={c.muted}
          style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.bg }} />
        <Btn title="Create request" onPress={create} />
        <ErrorNote message={err} />
      </Card>
      {req ? (
        <Card style={{ alignItems: 'center' }}>
          <QrCode value={req.link} size={220} />
          <Pill label={String(st?.status ?? 'open').toUpperCase()} tone={st?.status === 'paid' ? 'ok' : st?.status === 'expired' ? 'bad' : 'warn'} />
          {st?.signature ? <Row k="Signature" v={st.signature} /> : null}
          {st?.finality ? <Row k="Finality" v={st.finality} /> : null}
          <Btn kind="ghost" title="Share link" onPress={() => Share.share({ message: req.httpsLink })} />
        </Card>
      ) : null}
    </Screen>
  )
}
