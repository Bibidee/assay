import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { useCallback, useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { Text } from '@/assay/text'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { get } from '@/assay/api'
import { useSession } from '@/assay/session'
import { ActionTile, Attribution, Banner, Btn, Card, Chevron, Empty, ErrorNote, Hero, Icon, ListRow, Loading, MiniTile, Pill, Screen, SectionTitle, T, fmtUsd, short } from '@/assay/ui'
import { IS_JUDGE } from '@/assay/config'
import { radius, space, useColors } from '@/assay/theme'
import { formatScaled } from '@assay/decision'

const PROPS: [any, string, string, 'accent' | 'ok' | 'warn'][] = [
  ['shield-checkmark', 'Evidence before you sign', 'Independent CoinGecko data is checked against the live quote and your own policy.', 'accent'],
  ['finger-print', 'The exact transaction, checked twice', 'ASSAY fingerprints what you reviewed and refuses to submit anything different.', 'ok'],
  ['key', 'Your wallet signs. Always.', 'No custody, no hidden approvals, no delegated authority.', 'warn'],
]

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function Home() {
  const s = useSession()
  const c = useColors()
  const insets = useSafeAreaInsets()
  const [data, setData] = useState<any>(null)
  const [inbox, setInbox] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [hide, setHide] = useState(false)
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
      <Screen large scroll>
        <LinearGradient colors={c.heroGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ marginHorizontal: -space.lg, marginTop: -(insets.top + space.md), paddingTop: insets.top + space.xxl, paddingHorizontal: space.xl, paddingBottom: space.xxl + space.lg, borderBottomLeftRadius: 44, borderBottomRightRadius: 44, gap: space.lg, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -60, top: 30, opacity: 0.5 }}><BigMark size={260} /></View>
          <Mark size={60} />
          <Text style={{ color: '#FFFFFF', fontSize: 42, fontWeight: '800', letterSpacing: -1.4, lineHeight: 48 }}>Know before{'\n'}you sign.</Text>
          <Text style={{ color: c.onHeroMuted, fontSize: 16, lineHeight: 24, maxWidth: '88%' }}>ASSAY tests every swap, payment and deposit against independent market evidence, then lets your wallet decide.</Text>
          {IS_JUDGE ? <Pill label="Judge build · Solana devnet · test assets only" tone="warn" dot /> : null}
        </LinearGradient>
        <View style={{ gap: space.md, marginTop: -space.xl }}>
          <Card>
            {PROPS.map(([icon, title, body, tone], i) => (
              <ListRow key={title} left={<Icon name={icon} tone={tone} />} title={title} subtitle={body} last={i === PROPS.length - 1} />
            ))}
          </Card>
        </View>
        <ErrorNote message={s.error} />
        <Btn title="Connect wallet" icon={<Ionicons name="wallet" size={20} color="#fff" />} onPress={s.signIn} busy={s.status === 'connecting'} />
        <T small muted style={{ textAlign: 'center' }}>You'll sign one message to sign in. It cannot move funds.</T>
        <Attribution />
      </Screen>
    )

  const value = data?.referenceValueUsd ? Number(formatScaled(BigInt(data.referenceValueUsd), 18, 2).replace(/,/g, '')) : null
  return (
    <Screen large>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Mark size={46} />
        <View style={{ flex: 1 }}>
          <T small muted>{greeting()}</T>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>{short(s.address!, 4)}</Text>
        </View>
        <Pill label={IS_JUDGE ? 'Devnet' : 'Mainnet'} tone={IS_JUDGE ? 'warn' : 'accent'} dot />
        <Pressable accessibilityRole="button" accessibilityLabel={`Alerts, ${inbox.length} new`} onPress={() => router.push('/watch')} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center', borderWidth: c.dark ? 1 : 0, borderColor: c.border }}>
          <Ionicons name="notifications-outline" size={22} color={c.text} />
          {inbox.length ? <View style={{ position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.bad, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{inbox.length}</Text></View> : null}
        </Pressable>
      </View>

      <ErrorNote message={err} />
      {!data && !err ? <Loading /> : null}
      {data ? (
        <Hero>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: c.onHeroMuted, fontSize: 14, fontWeight: '600' }}>Reference value</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={hide ? 'Show balance' : 'Hide balance'} onPress={() => setHide(!hide)} hitSlop={12}>
              <Ionicons name={hide ? 'eye-off-outline' : 'eye-outline'} size={18} color={c.onHeroMuted} />
            </Pressable>
          </View>
          <Text style={{ color: '#FFFFFF', fontSize: 46, fontWeight: '800', letterSpacing: -1.5 }}>{hide ? '••••••' : value != null ? fmtUsd(value) : 'Unavailable'}</Text>
          <Text style={{ color: c.onHeroMuted, fontSize: 12, lineHeight: 17, maxWidth: '85%' }}>{data.valueNote}</Text>
          <View style={{ flexDirection: 'row', marginTop: space.md, gap: space.sm }}>
            <HeroStat label="SOL" value={hide ? '••' : (Number(data.solLamports) / 1e9).toFixed(3)} />
            <HeroStat label="Tokens" value={String(data.holdings?.length ?? 0)} />
            <HeroStat label="Alerts" value={String(inbox.length)} />
          </View>
        </Hero>
      ) : null}

      <Card style={{ paddingVertical: space.xl }}>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <ActionTile icon="scan" label="Scan & pay" grad={['#8A6BFF', '#5B3DF5']} onPress={() => router.push('/scan')} />
          <ActionTile icon="swap-horizontal" label="Swap" grad={['#2FD6A5', '#0E9F7B']} onPress={() => router.push('/explore')} />
          <ActionTile icon="trending-up" label="Earn" grad={['#FFC75A', '#EE9A1E']} onPress={() => router.push('/earn')} />
          <ActionTile icon="storefront" label="Get paid" grad={['#FF7BA9', '#E0466F']} onPress={() => router.push('/merchant')} />
        </View>
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <MiniTile icon="notifications-outline" label="Watch" onPress={() => router.push('/watch')} />
          <MiniTile icon="options-outline" label="Policy" onPress={() => router.push('/policy')} />
          <MiniTile icon="business-outline" label="RWA" onPress={() => router.push('/rwa')} />
          <MiniTile icon="pulse-outline" label="Status" onPress={() => router.push('/diagnostics')} />
        </View>
      </Card>

      <Banner title="Is this swap actually safe?" body="See how ASSAY checks CoinGecko evidence against the live quote before anything is signed." cta="Explore tokens" onPress={() => router.push('/explore')} />

      <SectionTitle action={inbox.length ? <Text onPress={() => router.push('/watch')} style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>See all</Text> : undefined}>Alerts</SectionTitle>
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
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.md }}>
      <Text style={{ color: '#D8D0FF', fontSize: 11, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800' }}>{value}</Text>
    </View>
  )
}

/** The ASSAY hallmark: a gold diamond stamped in a ring. */
export function Mark({ size = 56 }: { size?: number }) {
  return (
    <LinearGradient colors={['#2B1A8F', '#6B4EFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size * 0.36, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.46, height: size * 0.46, borderWidth: size * 0.075, borderColor: '#F5B73B', borderRadius: size * 0.09, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: size * 0.13, height: size * 0.13, backgroundColor: '#FFFFFF', borderRadius: size * 0.03 }} />
      </View>
    </LinearGradient>
  )
}
function BigMark({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.18)' }} />
      <View style={{ position: 'absolute', width: size * 0.72, height: size * 0.72, borderRadius: size * 0.36, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.2)' }} />
      <View style={{ width: size * 0.4, height: size * 0.4, borderWidth: 4, borderColor: '#F5B73B', borderRadius: 14, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 18, height: 18, backgroundColor: '#F5B73B', borderRadius: 5 }} />
      </View>
    </View>
  )
}
