import { useCallback, useEffect, useState } from 'react'
import { Share, View } from 'react-native'
import { get, post } from '@/assay/api'
import { useSession } from '@/assay/session'
import { fmtUnits, parseAmount } from '@/assay/amount'
import { Btn, Card, ErrorNote, Input, ListRow, Notice, Pill, Screen, SectionTitle, T } from '@/assay/ui'
import { IS_JUDGE, USDC_MAINNET } from '@/assay/config'
import { QrCode } from '@/assay/qr'
import { space } from '@/assay/theme'

/** Split a bill into exact shares; each share is its own verified payment request. Also shows round-up suggestions (never automatic). */
export default function Split() {
  const s = useSession()
  const [title, setTitle] = useState('')
  const [total, setTotal] = useState('30')
  const [people, setPeople] = useState('3')
  const [g, setG] = useState<any>(null)
  const [view, setView] = useState<any>(null)
  const [round, setRound] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const mint = IS_JUDGE ? 'SOL' : USDC_MAINNET
  const decimals = IS_JUDGE ? 9 : 6
  const unit = IS_JUDGE ? 'SOL' : 'USDC'
  const signedIn = s.status === 'signed-in'

  const refresh = useCallback(async (id: string) => { try { setView(await get(`/v1/groups/${id}`)) } catch (e: any) { setErr(e.message) } }, [])
  useEffect(() => { if (signedIn) get('/v1/roundups').then(setRound).catch(() => {}) }, [signedIn])
  useEffect(() => {
    if (!g?.id) return
    const t = setInterval(() => { void refresh(g.id) }, 5000); void refresh(g.id)
    return () => clearInterval(t)
  }, [g?.id, refresh])

  const create = async () => {
    setErr(null)
    try {
      const n = Number.parseInt(people, 10)
      if (!Number.isInteger(n) || n < 2 || n > 20) throw new Error('Choose 2 to 20 people')
      const totalUnits = parseAmount(total, decimals)
      setG(await post('/v1/groups', { title: title.trim() || 'Shared bill', mint, totalUnits, members: Array.from({ length: n }, (_, i) => ({ label: `Person ${i + 1}` })) }))
    } catch (e: any) { setErr(e.message) }
  }
  if (!signedIn) return <Screen><Notice>Connect your wallet on the Home tab first.</Notice></Screen>
  return (
    <Screen>
      {!g ? (
        <Card>
          <T bold>Split a bill</T>
          <Input label="What for" value={title} onChangeText={setTitle} placeholder="Dinner" autoCapitalize="sentences" />
          <Input label="Total" value={total} onChangeText={setTotal} keyboardType="decimal-pad" suffix={unit} />
          <Input label="People" value={people} onChangeText={setPeople} keyboardType="number-pad" />
          <Btn title="Create shares" onPress={create} />
          <ErrorNote message={err} />
          <T small muted>Shares are exact; any remainder is distributed one base unit at a time. Each share is paid to you and counts only after chain verification.</T>
        </Card>
      ) : (
        <>
          <SectionTitle>{g.title}: {fmtUnits(g.totalUnits, decimals, 4)} {unit}</SectionTitle>
          {g.shares.map((sh: any) => {
            const st = view?.shares?.find((x: any) => x.shareId === sh.shareId)?.status ?? 'open'
            return (
              <Card key={sh.shareId} style={{ alignItems: 'center', gap: space.sm }}>
                <ListRow title={sh.label} subtitle={`${fmtUnits(sh.units, decimals, 6)} ${unit}`} right={<Pill label={st === 'paid' ? 'Paid · verified' : st === 'expired' ? 'Expired' : 'Open'} tone={st === 'paid' ? 'ok' : st === 'expired' ? 'bad' : 'warn'} dot />} last />
                {st !== 'paid' ? <><QrCode value={sh.link} size={180} /><Btn kind="secondary" small title="Share link" onPress={() => Share.share({ message: sh.httpsLink })} /></> : null}
              </Card>
            )
          })}
          <T small muted>{view ? `Collected ${fmtUnits(view.paidUnits, decimals, 4)} of ${fmtUnits(view.totalUnits, decimals, 4)} ${unit}` : ''}</T>
          <Btn kind="ghost" title="New split" onPress={() => { setG(null); setView(null) }} />
        </>
      )}
      {round && round.pendingCount > 0 ? (
        <Card>
          <SectionTitle>Round-up suggestions</SectionTitle>
          <T>{`${fmtUnits(round.pendingUnits, round.decimals, 2)} USDC from ${round.pendingCount} verified payment(s).`}</T>
          <T small muted>{round.note}</T>
        </Card>
      ) : null}
    </Screen>
  )
}
