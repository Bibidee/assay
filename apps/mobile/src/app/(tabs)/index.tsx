import { useCallback, useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { useSession } from '@/assay/session'
import { Attribution, Btn, Card, Chevron, Empty, ErrorNote, Hero, Icon, ListRow, Loading, Pill, Row, Screen, SectionTitle, Stat, T, fmtUsd, short } from '@/assay/ui'
import { IS_JUDGE } from '@/assay/config'
import { radius, space, type, useColors } from '@/assay/theme'
import { formatScaled } from '@assay/decision'

const PROPS: [any, string, string][] = [
  ['shield-checkmark', 'Evidence before you sign', 'Independent CoinGecko data is checked against the live quote and your own policy.'],
  ['document-lock', 'The exact transaction, checked twice', 'ASSAY fingerprints what you reviewed and refuses to submit anything different.'],
  ['key', 'Your wallet signs. Always.', 'No custody, no hidden approvals, no delegated authority.'],
]

export default function Home() {
  const s = useSession()
  const c = useColors()
  const [data, setData] = useState<any>(null)
  const [inbox, setInbox] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!s.address) return
    setErr(null)
    try {
      const [w, a] = await Promise.all([get(`/v1/wallet/${s.address}`), get('/v1/alerts/inbox').catch(() => ({ alerts: [] }))])
      setData(w); setInbox(a.alerts ?? [])
    } catch (e: any) { setErr(e.message) }
  }, [s.address])
  useEffect(() => { void load() }, [load])

  if (s.status === 'loading') return <Screen large><Loading /></Screen>

  if (s.status !== 'signed-in')
    return (
      <Screen large>
        <View style={{ gap: space.md, paddingTop: space.lg }}>
          <Mark />
          <Text style={[type.display, { color: c.text, fontSize: 40 }]}>Know before{'\n'}you sign.</Text>
          <Text style={[type.body, { color: c.muted, fontSize: 17, lineHeight: 24 }]}>ASSAY tests every swap, payment and deposit against independent market evidence, then lets your wallet decide.</Text>
          {IS_JUDGE ? <Pill label="Judge build · Solana devnet · test assets only" tone="warn" dot /> : null}
        </View>
        <Card>
          {PROPS.map(([icon, title, body], i) => (
            <ListRow key={title} left={<Icon name={icon} />} title={title} subtitle={body} last={i === PROPS.length - 1} />
          ))}
        </Card>
        <ErrorNote message={s.error} />
        <Btn title="Connect wallet" onPress={s.signIn} busy={s.status === 'connecting'} />
        <T small muted style={{ textAlign: 'center' }}>You'll sign one message to sign in. It cannot move funds.</T>
        <Attribution />
      </Screen>
    )

  const value = data?.referenceValueUsd ? Number(formatScaled(BigInt(data.referenceValueUsd), 18, 2).replace(/,/g, '')) : null
  return (
    <Screen large title="Home" subtitle={short(s.address!, 5)} right={<Pill label={IS_JUDGE ? 'Devnet' : 'Mainnet'} tone={IS_JUDGE ? 'warn' : 'accent'} dot />}>
      <ErrorNote message={err} />
      {!data && !err ? <Loading /> : null}
      {data ? (
        <Hero>
          <Text style={[type.caption, { color: c.onHeroMuted, textTransform: 'uppercase', letterSpacing: 1.2 }]}>Reference value</Text>
          <Text style={{ color: c.onHero, fontSize: 44, fontWeight: '800', letterSpacing: -1.2 }}>{value != null ? fmtUsd(value) : 'Unavailable'}</Text>
          <Text style={[type.caption, { color: c.onHeroMuted }]}>{data.valueNote}</Text>
          <View style={{ flexDirection: 'row', marginTop: space.md, gap: space.md }}>
            <HeroStat label="SOL" value={(Number(data.solLamports) / 1e9).toFixed(3)} />
            <HeroStat label="Tokens" value={String(data.holdings?.length ?? 0)} />
            <HeroStat label="Alerts" value={String(inbox.length)} />
          </View>
        </Hero>
      ) : null}
      <SectionTitle>Do something</SectionTitle>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Tile icon="scan" label="Scan to pay" onPress={() => router.push('/scan')} />
        <Tile icon="compass" label="Explore" onPress={() => router.push('/explore')} />
      </View>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Tile icon="trending-up" label="Earn" onPress={() => router.push('/earn')} />
        <Tile icon="storefront" label="Get paid" onPress={() => router.push('/merchant')} />
      </View>
      <SectionTitle action={inbox.length ? <T small color={c.accent} bold>See all</T> : undefined}>Alerts</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        {inbox.length === 0 ? <Empty title="No alerts yet" body="Create a price or liquidity rule and ASSAY will tell you when it crosses." action={<Btn small kind="secondary" title="Create a rule" onPress={() => router.push('/watch')} />} /> : inbox.slice(0, 4).map((a, i, arr) => (
          <ListRow key={a.id} left={<Icon name="notifications" tone="warn" />} title={short(a.mint, 5)} subtitle={`${a.value} · was ${a.prev_value ?? '—'}`} right={<Chevron />} onPress={() => router.push(`/token/${a.mint}`)} last={i === arr.length - 1} />
        ))}
      </Card>
      <Attribution />
    </Screen>
  )
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.md, padding: space.md }}>
      <Text style={{ color: '#9FB6CC', fontSize: 11, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: '#F4F7FA', fontSize: 19, fontWeight: '800' }}>{value}</Text>
    </View>
  )
}

function Tile({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  return (
    <Card onPress={onPress} style={{ flex: 1, gap: space.md }}>
      <Icon name={icon} />
      <T bold>{label}</T>
    </Card>
  )
}

/** The ASSAY hallmark: a diamond stamped in a ring. */
export function Mark({ size = 56 }: { size?: number }) {
  const c = useColors()
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.hero, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.5, height: size * 0.5, borderWidth: size * 0.07, borderColor: '#F4F7FA', borderRadius: size * 0.1, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: size * 0.16, height: size * 0.16, backgroundColor: '#B47824', borderRadius: size * 0.04 }} />
      </View>
    </View>
  )
}
