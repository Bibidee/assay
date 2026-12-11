import { useEffect, useRef, useState } from 'react'
import { parseAmount, fmtUnits } from '../assay/amount'
import { useRouter } from 'expo-router'
import { nfcAvailable, writePaymentTag } from '@/assay/nfc'
import { Pressable, Share, View } from 'react-native'
import { Text } from '@/assay/text'
import { get, post } from '@/assay/api'
import { useSession } from '@/assay/session'
import { Btn, Card, ErrorNote, Input, Notice, Pill, Row, Screen, T, short } from '@/assay/ui'
import { radius, space, type, useColors } from '@/assay/theme'
import { IS_JUDGE, USDC_MAINNET } from '@/assay/config'
import { QrCode } from '@/assay/qr'

export default function Merchant() {
  const c = useColors()
  const s = useSession()
  const router = useRouter()
  const [nfcOk, setNfcOk] = useState(false)
  useEffect(() => { void nfcAvailable().then(setNfcOk) }, [])
  const [amt, setAmt] = useState('5')
  const [purpose, setPurpose] = useState('')
  const [req, setReq] = useState<any>(null)
  const [st, setSt] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const timer = useRef<any>(null)
  const mint = IS_JUDGE ? 'SOL' : USDC_MAINNET
  const decimals = IS_JUDGE ? 9 : 6
  const unit = IS_JUDGE ? 'SOL' : 'USDC'
  const create = async () => {
    setErr(null); setSt(null)
    try {
      const units = parseAmount(amt, decimals)
      setReq(await post('/v1/requests', { mint, units, purpose: purpose.trim() || undefined, ttlSec: 900 }))
    } catch (e: any) { setErr(e.message) }
  }
  useEffect(() => {
    if (!req) return
    const tick = async () => { try { const r = await get(`/v1/requests/${req.id}/status`); setSt(r); if (['paid', 'expired'].includes(r.status)) clearInterval(timer.current) } catch {} }
    timer.current = setInterval(tick, 3000); void tick()
    return () => clearInterval(timer.current)
  }, [req])
  if (s.status !== 'signed-in') return <Screen><Notice>Connect your wallet on the Home tab first.</Notice></Screen>
  const paid = st?.status === 'paid'
  return (
    <Screen>
      {!req ? (
        <>
          <Card>
            <T bold>New payment request</T>
            <Input label="Amount" value={amt} onChangeText={setAmt} keyboardType="decimal-pad" suffix={unit} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {['1', '5', '10', '20'].map((p) => (
                <Pressable key={p} accessibilityRole="button" onPress={() => setAmt(p)} style={{ flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: amt === p ? c.accent : c.accentSoft }}>
                  <Text style={{ color: amt === p ? c.onAccent : c.accent, fontWeight: '800' }}>{p}</Text>
                </Pressable>
              ))}
            </View>
            <Input label="What for (optional)" value={purpose} onChangeText={setPurpose} placeholder="Coffee" autoCapitalize="sentences" />
            <Btn title="Create QR" onPress={create} />
            <ErrorNote message={err} />
          </Card>
          <Btn kind="secondary" title="Split a bill between people" onPress={() => router.push('/split')} />
          <Notice>{IS_JUDGE ? 'Devnet judge build: requests are in SOL on devnet.' : 'Requests are in USDC.'} A payment counts only after ASSAY verifies the exact amount, recipient and reference on chain.</Notice>
        </>
      ) : (
        <>
          <Card tone={paid ? 'ok' : undefined} style={{ alignItems: 'center', gap: space.md }}>
            <Pill label={paid ? 'Paid · verified on chain' : st?.status === 'expired' ? 'Expired' : 'Waiting for payment'} tone={paid ? 'ok' : st?.status === 'expired' ? 'bad' : 'warn'} dot />
            <Text style={[type.display, { color: c.text }]}>{amt} {unit}</Text>
            {purpose ? <T muted>{purpose}</T> : null}
            <View style={{ backgroundColor: '#FFFFFF', padding: space.md, borderRadius: radius.lg }}>
              <QrCode value={req.link} size={230} />
            </View>
            {st?.signature ? <Row k="Signature" v={short(st.signature, 8)} /> : null}
            {st?.finality ? <Row k="Finality" v={st.finality} /> : null}
          </Card>
          {nfcOk ? <Btn kind="secondary" title="Write to NFC tag" onPress={async () => { try { await writePaymentTag(req.link); setErr(null) } catch { setErr('Could not write the tag.') } }} /> : null}
          <Btn kind="secondary" title="Share link" onPress={() => Share.share({ message: req.link })} />
          <Btn kind="ghost" title="New request" onPress={() => { setReq(null); setSt(null) }} />
        </>
      )}
    </Screen>
  )
}
