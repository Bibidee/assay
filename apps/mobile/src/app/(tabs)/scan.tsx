import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { Btn, Card, ErrorNote, H, Screen, T } from '@/assay/ui'
import { useColors } from '@/assay/theme'

/** Accepts assay://pay/<id>, assay-judge://pay/<id>, https://…/pay/<id>, or a bare request id. */
export function parsePayTarget(raw: string): string | null {
  const t = raw.trim()
  const m = t.match(/^(?:assay(?:-judge)?:\/\/|https:\/\/[a-z0-9.-]+\/)pay\/([0-9a-f]{24})\/?$/i) ?? t.match(/^([0-9a-f]{24})$/i)
  return m ? m[1]!.toLowerCase() : null
}

export default function Scan() {
  const c = useColors()
  const [perm, ask] = useCameraPermissions()
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const go = (raw: string) => {
    const id = parsePayTarget(raw)
    if (!id) { setErr('That is not an ASSAY payment request. Nothing was opened.'); return }
    setErr(null); setDone(true); router.push(`/pay/${id}`)
    setTimeout(() => setDone(false), 1500)
  }
  return (
    <Screen>
      <H>Scan</H>
      {perm?.granted ? (
        <View style={{ height: 300, borderRadius: 14, overflow: 'hidden' }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={done ? undefined : (e) => go(e.data)} accessibilityLabel="QR scanner" />
        </View>
      ) : (
        <Card>
          <T>Camera access is only used to read payment QR codes on this screen. Nothing is recorded or uploaded.</T>
          <Btn title="Allow camera" onPress={ask} />
        </Card>
      )}
      <Card>
        <T bold>Paste a payment link</T>
        <TextInput value={text} onChangeText={setText} placeholder="assay://pay/…" placeholderTextColor={c.muted} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Payment link"
          style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.bg }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn kind="ghost" title="Paste" onPress={async () => setText(await Clipboard.getStringAsync())} />
          <Btn title="Open" onPress={() => go(text)} disabled={!text.trim()} />
        </View>
        <ErrorNote message={err} />
      </Card>
    </Screen>
  )
}
