import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { Btn, Card, ErrorNote, Icon, Input, Notice, Screen, T } from '@/assay/ui'
import { radius, space, useColors } from '@/assay/theme'
import { IS_JUDGE } from '@/assay/config'
import { haptic } from '@/assay/haptic'
import { otherNetworkOf, parsePayTarget, parseScanTarget, wrongNetworkMessage } from '@/assay/paylink'
import { nfcAvailable, readPaymentTag } from '@/assay/nfc'

export { parsePayTarget }

export default function Scan() {
  const c = useColors()
  const [perm, ask] = useCameraPermissions()
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [nfc, setNfc] = useState(false)
  useEffect(() => { void nfcAvailable().then(setNfc) }, [])
  const tapTag = async () => { setErr(null); try { const u = await readPaymentTag(); if (!u) setErr('No ASSAY payment link found on that tag.'); else go(u) } catch { setErr('Could not read the tag. Nothing was opened.') } }
  const go = (raw: string) => {
    const tg = parseScanTarget(raw, IS_JUDGE)
    const other = otherNetworkOf(raw, IS_JUDGE)
    if (other) { setErr(wrongNetworkMessage(other)); haptic.warn(); return }
    if (!tg) { setErr('That is not an ASSAY payment request or a token address. Nothing was opened.'); return }
    setErr(null); setDone(true); haptic.scanned()
    // A token code opens read-only CoinGecko inspection first; nothing is ever started from a scan.
    router.push(tg.kind === 'pay' ? `/pay/${tg.id}` : `/token/${tg.mint}`)
    setTimeout(() => setDone(false), 1500)
  }
  const corner = (pos: object) => <View style={[{ position: 'absolute', width: 34, height: 34, borderColor: '#FFFFFF', borderWidth: 0 }, pos]} />
  return (
    <Screen large title="Scan" subtitle="Payment QR or token address QR.">
      {perm?.granted ? (
        <View style={{ height: 340, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={done ? undefined : (e: { data: string }) => go(e.data)} />
          <View pointerEvents="none" style={{ position: 'absolute', inset: 48 } as any}>
            {corner({ top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 })}
            {corner({ top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 })}
            {corner({ bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 })}
            {corner({ bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 })}
          </View>
        </View>
      ) : (
        <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxl }}>
          <Icon name="camera" size={30} />
          <T bold>Camera access</T>
          <T small muted style={{ textAlign: 'center' }}>Used only to read payment QR codes on this screen. Nothing is recorded or uploaded.</T>
          <Btn title="Allow camera" onPress={ask} />
        </Card>
      )}
      <Card>
        <T bold>Or paste a link</T>
        <Input label="Payment link" value={text} onChangeText={setText} placeholder="assay://pay/…" />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1 }}><Btn small kind="secondary" title="Paste" onPress={async () => setText(await Clipboard.getStringAsync())} /></View>
          <View style={{ flex: 1 }}><Btn small title="Open" onPress={() => go(text)} disabled={!text.trim()} /></View>
        </View>
        {nfc ? <Btn small kind="secondary" title="Tap an NFC tag" onPress={tapTag} /> : null}
        <ErrorNote message={err} />
      </Card>
      <Notice>ASSAY opens only its own payment links. Anything else is ignored.</Notice>
    </Screen>
  )
}
