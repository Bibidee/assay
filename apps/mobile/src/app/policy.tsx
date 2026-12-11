import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { api, get } from '@/assay/api'
import { Btn, Card, Empty, ErrorNote, Input, Loading, Notice, Screen, SectionTitle, T } from '@/assay/ui'
import { Toggle } from '@/assay/toggle'
import { useSession } from '@/assay/session'

const FIELDS: [string, string, string][] = [
  ['maxConversionPremiumBps', 'Max conversion premium', 'bps · 100 = 1%'],
  ['slippageBps', 'Slippage tolerance', 'bps · 50 = 0.5%'],
  ['maxQuoteGapBps', 'Max CoinGecko vs quote gap', 'bps'],
  ['maxQuoteAgeMs', 'Max quote age', 'ms · 5000–120000'],
  ['minPoolAgeSec', 'Min pool age', 'seconds'],
  ['maxTop10HolderBps', 'Max top-10 holder share', 'bps · 8000 = 80%'],
]

export default function Policy() {
  const s = useSession()
  const [p, setP] = useState<any>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (s.status === 'signed-in') get('/v1/policies').then((r) => setP(r.policy)).catch((e) => setErr(e.message)) }, [s.status])
  if (s.status !== 'signed-in') return <Screen><Empty title="Not connected" body="Connect your wallet on the Home tab." /></Screen>
  if (!p && !err) return <Screen><Loading /></Screen>
  const save = async () => {
    setErr(null); setMsg(null)
    try {
      const body: any = { premiumMode: p.premiumMode, allowFreezeAuthority: p.allowFreezeAuthority, allowMintAuthority: p.allowMintAuthority }
      for (const [k] of FIELDS) body[k] = Number(p[k])
      const r = await api('PATCH', '/v1/policies', body)
      setP(r.policy); setMsg(`Saved as version ${r.version}.`)
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <Screen>
      <Notice>Your policy tunes warnings. Hard safety rules (right network, verified mint, no hidden approvals, exact amounts) cannot be changed here.</Notice>
      <SectionTitle>Limits</SectionTitle>
      <Card>
        {FIELDS.map(([k, label, hint]) => (
          <Input key={k} label={`${label} (${hint})`} value={String(p?.[k] ?? '')} onChangeText={(v) => setP({ ...p, [k]: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
        ))}
      </Card>
      <SectionTitle>Rules</SectionTitle>
      <Card>
        <Toggle value={p?.premiumMode === 'block'} onChange={(v) => setP({ ...p, premiumMode: v ? 'block' : 'review' })} label="Block when premium exceeds the cap" hint="Off means warn and let me decide." />
        <Toggle value={!!p?.allowFreezeAuthority} onChange={(v) => setP({ ...p, allowFreezeAuthority: v })} label="Allow tokens with a freeze authority" />
        <Toggle value={!!p?.allowMintAuthority} onChange={(v) => setP({ ...p, allowMintAuthority: v })} label="Allow tokens with a mint authority" />
      </Card>
      <ErrorNote message={err} />
      {msg ? <Notice tone="ok">{msg}</Notice> : null}
      <Btn title="Save policy" onPress={save} />
    </Screen>
  )
}
