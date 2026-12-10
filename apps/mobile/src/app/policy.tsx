import { useEffect, useState } from 'react'
import { Switch, TextInput, View } from 'react-native'
import { api, get } from '@/assay/api'
import { useColors } from '@/assay/theme'
import { Btn, Card, ErrorNote, H, Loading, Screen, T } from '@/assay/ui'
import { useSession } from '@/assay/session'

const FIELDS: [string, string, string][] = [
  ['maxConversionPremiumBps', 'Max conversion premium (bps)', '100 = 1%'],
  ['slippageBps', 'Slippage tolerance (bps)', '50 = 0.5%'],
  ['maxQuoteGapBps', 'Max CoinGecko-vs-quote gap (bps)', ''],
  ['maxQuoteAgeMs', 'Max quote age (ms)', '5000–120000'],
  ['minPoolAgeSec', 'Min pool age (seconds)', ''],
  ['maxTop10HolderBps', 'Max top-10 holder share (bps)', ''],
]

export default function Policy() {
  const c = useColors()
  const s = useSession()
  const [p, setP] = useState<any>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (s.status === 'signed-in') get('/v1/policies').then((r) => setP(r.policy)).catch((e) => setErr(e.message)) }, [s.status])
  if (s.status !== 'signed-in') return <Screen><T muted>Sign in on the Home tab.</T></Screen>
  if (!p && !err) return <Screen><Loading /></Screen>
  const save = async () => {
    setErr(null); setMsg(null)
    try {
      const body: any = { premiumMode: p.premiumMode, allowFreezeAuthority: p.allowFreezeAuthority, allowMintAuthority: p.allowMintAuthority }
      for (const [k] of FIELDS) body[k] = Number(p[k])
      const r = await api('PATCH', '/v1/policies', body)
      setP(r.policy); setMsg(`Saved as version ${r.version}. ${r.note}`)
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <Screen>
      <H>Policy</H>
      <T muted>Your soft policy tunes warnings. Hard chain-safety rules (right network, verified mint, no hidden approvals, exact amounts) cannot be changed here.</T>
      <Card>
        {FIELDS.map(([k, label, hint]) => (
          <View key={k} style={{ gap: 4 }}>
            <T small bold>{label}</T>
            <TextInput value={String(p?.[k] ?? '')} onChangeText={(v) => setP({ ...p, [k]: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" accessibilityLabel={label} placeholder={hint} placeholderTextColor={c.muted}
              style={{ minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: c.border, color: c.text, paddingHorizontal: 12, backgroundColor: c.bg }} />
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Switch value={p?.premiumMode === 'block'} onValueChange={(v) => setP({ ...p, premiumMode: v ? 'block' : 'review' })} accessibilityLabel="Block when premium exceeds the cap" />
          <T small>Block (instead of warn) when premium exceeds the cap</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Switch value={!!p?.allowFreezeAuthority} onValueChange={(v) => setP({ ...p, allowFreezeAuthority: v })} accessibilityLabel="Allow tokens with freeze authority" />
          <T small>Allow tokens with a freeze authority</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Switch value={!!p?.allowMintAuthority} onValueChange={(v) => setP({ ...p, allowMintAuthority: v })} accessibilityLabel="Allow tokens with mint authority" />
          <T small>Allow tokens with a mint authority</T>
        </View>
        <Btn title="Save policy" onPress={save} />
        <ErrorNote message={err} />
        {msg ? <T small muted>{msg}</T> : null}
      </Card>
    </Screen>
  )
}
