import Ionicons from '@expo/vector-icons/Ionicons'
import { AssetIcon, useAssets } from '@/assay/assets'
import { fmtThreshold } from '@/assay/watchfmt'
import { useDiscover } from '@/assay/discover'
import { fmtUnits } from '../../assay/amount'
import { useCallback, useEffect, useState } from 'react'
import { useRefreshTick } from '../../assay/refresh'
import { syncWidget } from '../../assay/widget'
import { VALUE_LABEL, describeValue } from '../../assay/valuation'
import { Pressable, View, useWindowDimensions } from 'react-native'
import { Text } from '@/assay/text'
import { router, useFocusEffect } from 'expo-router'
import { useSystemInsets } from '@/assay/insets'
import { get } from '@/assay/api'
import { Geo, Hatch } from '@/assay/art'
import { useSession } from '@/assay/session'
import { ActionTile, Attribution, Avatar, Btn, Card, Chevron, Empty, ErrorNote, FadeIn, Hero, HRow, Icon, ListRow, Loading, MiniTile, Notice, Pill, Promo, Screen, SectionTitle, Steps, T, fmtUsd, short } from '@/assay/ui'
import { IS_JUDGE } from '@/assay/config'
import { space, useColors } from '@/assay/theme'
import { formatScaled } from '@assay/decision'

const PRINCIPLES: [string, string, string][] = [
  ['01', 'Evidence before you sign', 'Independent CoinGecko data is checked against the live quote and your own policy.'],
  ['02', 'The exact transaction, checked twice', 'ASSAY fingerprints what you reviewed and refuses to submit anything different.'],
  ['03', 'Your wallet signs. Always.', 'No custody, no hidden approvals, no delegated authority.'],
]

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}
const INK = '#16102C'

export default function Home() {
  const s = useSession()
  const c = useColors()
  const insets = useSystemInsets()
  const { width: W } = useWindowDimensions()
  const [data, setData] = useState<any>(null)
  const [inbox, setInbox] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [hide, setHide] = useState(false)
  const { pools: trendAll, refresh: refreshTrend, meta: trendMeta } = useDiscover('trending', 5)
  const trend: any[] = trendAll ?? []
  const load = useCallback(async () => {
    if (!s.address) return
    setErr(null)
    try {
      const [w, a] = await Promise.all([get(`/v1/wallet/${s.address}`), get('/v1/alerts/inbox').catch(() => ({ alerts: [] }))])
      setData(w); setInbox(a.alerts ?? [])
      void syncWidget(w?.referenceValueUsd != null ? Number(w.referenceValueUsd) : null, w?.valuation?.state === 'partial')
    } catch (e: any) { setErr(e.message) }
  }, [s.address])
  const tick = useRefreshTick()
  useEffect(() => { void load() }, [load, tick])
  // Returning to Home (e.g. from the alerts screen) always re-reads the inbox so the badge is never stale.
  useFocusEffect(useCallback(() => { void load(); void refreshTrend() }, [load, refreshTrend]))
  const alertNames = useAssets(inbox.map((a) => a.mint))
  const unread = inbox.filter((a) => !a.read).length

  if (s.status === 'loading') return <Screen large><Loading /></Screen>

  if (s.status !== 'signed-in')
    return (
      <Screen large>
        <View style={{ marginHorizontal: -space.lg, marginTop: -(insets.top + space.md), backgroundColor: c.hero, paddingTop: insets.top + space.lg, paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.lg, overflow: 'hidden', borderBottomWidth: 4, borderBottomColor: c.gold }}>
          <View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0 }}><Hatch width={260} height={420} /></View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Mark size={32} />
            <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 5 }}>ASSAY</Text>
            <View style={{ flex: 1 }} />
            {IS_JUDGE ? <Pill label="Devnet · judge build" tone="warn" dot /> : null}
          </View>
          <View style={{ height: 150 }} />
          <Text style={{ color: '#FFFFFF', fontSize: 58, fontWeight: '700', letterSpacing: -2.2, lineHeight: 60 }}>Know{'\n'}before{'\n'}you <Text style={{ color: '#F2B63C', fontStyle: 'italic' }}>sign.</Text></Text>
          <Text style={{ color: '#D6CEFF', fontSize: 16, lineHeight: 24, maxWidth: '88%' }}>Every swap, payment and deposit is tested against independent market evidence. Then your wallet decides.</Text>
        </View>

        <View style={{ marginTop: space.sm }}>
          {PRINCIPLES.map(([n, title, body]) => (
            <View key={n} style={{ flexDirection: 'row', gap: space.lg, paddingVertical: space.lg, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <Text style={{ color: c.gold, fontSize: 28, fontWeight: '700', width: 44, fontStyle: 'italic' }}>{n}</Text>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{title}</Text>
                <Text style={{ color: c.muted, fontSize: 14, lineHeight: 21 }}>{body}</Text>
              </View>
            </View>
          ))}
        </View>
        {IS_JUDGE ? <Notice tone="warn">Devnet build. Before connecting, open Phantom, then Settings, then Developer Settings, turn on Testnet Mode and select Solana Devnet. Phantom or Solflare is required; install one from the Play Store if you have none.</Notice> : <Notice>A Solana wallet such as Phantom or Solflare is required. Install one from the Play Store if you have none.</Notice>}
        <ErrorNote message={s.error} />
        <Btn title="Connect wallet" icon={<Ionicons name="wallet" size={20} color="#fff" />} onPress={s.signIn} busy={s.status === 'connecting'} />
        <T small muted style={{ textAlign: 'center' }}>You'll sign one message to sign in. It cannot move funds.</T>
        <Attribution />
      </Screen>
    )

  const value = data?.referenceValueUsd != null ? Number(data.referenceValueUsd) : null
  const vstate = data?.valuation?.state
  const vdesc = describeValue({ value, state: vstate, unpricedCount: data?.valuation?.unpricedCount }, fmtUsd)
  const cw = W * 0.8
  return (
    <Screen large>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Mark size={44} />
        <View style={{ flex: 1 }}>
          <T small muted>{greeting()}</T>
          <Text style={{ color: c.text, fontSize: 19, fontWeight: '700' }}>{short(s.address!, 4)}</Text>
        </View>
        <Pill label={IS_JUDGE ? 'Devnet' : 'Mainnet'} tone={IS_JUDGE ? 'warn' : 'accent'} dot />
        <Pressable accessibilityRole="button" accessibilityLabel={`Alerts, ${unread} new`} onPress={() => router.push('/watch')} style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: c.text, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="notifications-outline" size={21} color={c.text} />
          {unread ? <View style={{ position: 'absolute', top: -6, right: -6, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: INK, fontSize: 10, fontWeight: '800' }}>{unread > 9 ? "9+" : unread}</Text></View> : null}
        </Pressable>
      </View>

      <ErrorNote message={err} />
      {!data && !err ? <Loading /> : null}
      {data ? (
        <FadeIn>
          <Hero>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ color: '#F2B63C', fontSize: 12, fontWeight: '800', letterSpacing: 2.5 }}>{VALUE_LABEL.toUpperCase()}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={hide ? 'Show balance' : 'Hide balance'} onPress={() => setHide(!hide)} hitSlop={12}>
                <Ionicons name={hide ? 'eye-off-outline' : 'eye-outline'} size={17} color="#D6CEFF" />
              </Pressable>
            </View>
            <Text style={{ color: '#FFFFFF', fontSize: 56, fontWeight: '700', letterSpacing: -2.2, marginTop: 2 }}>{hide ? '••••••' : vdesc.text}</Text>
            <Text style={{ color: '#D6CEFF', fontSize: 12, lineHeight: 17, maxWidth: '80%' }}>{vdesc.note}</Text>
            <View style={{ flexDirection: 'row', marginTop: space.lg, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.22)', paddingTop: space.md }}>
              <HeroStat label="SOL" value={hide ? '••' : fmtUnits(data.solLamports, 9, 3)} />
              <HeroStat label="Tokens" value={String(data.holdings?.length ?? 0)} divider />
              <HeroStat label="New alerts" value={String(unread)} divider />
            </View>
          </Hero>
        </FadeIn>
      ) : null}

      <FadeIn delay={120}>
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <ActionTile icon="scan" label="Scan & pay" bg="#5B3DF5" fg="#FFFFFF" onPress={() => router.push('/scan')} />
            <ActionTile icon="swap-horizontal" label="Swap" bg="#F2B63C" fg={INK} onPress={() => router.push('/explore')} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <ActionTile icon="trending-up" label="Earn" bg={c.dark ? '#E4DCFF' : INK} fg={c.dark ? INK : '#FFFFFF'} onPress={() => router.push('/earn')} />
            <ActionTile icon="storefront" label="Get paid" bg="#16C79A" fg={INK} onPress={() => router.push('/merchant')} />
          </View>
        </View>
      </FadeIn>

      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border, paddingVertical: space.sm }}>
        <MiniTile icon="notifications-outline" label="Watch" onPress={() => router.push('/watch')} />
        <MiniTile icon="options-outline" label="Policy" onPress={() => router.push('/policy')} />
        <MiniTile icon="business-outline" label="RWA" onPress={() => router.push('/rwa')} />
        <MiniTile icon="pulse-outline" label="Status" onPress={() => router.push('/diagnostics')} />
      </View>

      <HRow snap={cw + space.md}>
        <Promo width={cw} bg="#F2B63C" ink={INK} title="Is this swap actually safe?" body="See how ASSAY checks CoinGecko evidence before you sign." cta="Explore tokens" onPress={() => router.push('/explore')} art={<Geo variant={0} a="#5B3DF5" b="#FFFFFF" c={INK} size={170} />} />
        <Promo width={cw} bg="#5B3DF5" ink="#FFFFFF" title="Your wallet signs. Always." body="The exact transaction is checked twice. We never hold keys." cta="Read the policy" onPress={() => router.push('/policy')} art={<Geo variant={3} a="#FFFFFF" b="#F2B63C" c="#16102C" size={170} />} />
        <Promo width={cw} bg={INK} ink="#FFFFFF" title="Put idle stablecoins to work" body="Lend via Jupiter Lend with the evidence up front." cta="See Earn rates" onPress={() => router.push('/earn')} art={<Geo variant={1} a="#5B3DF5" b="#F2B63C" c="#16C79A" size={170} />} />
        <Promo width={cw} bg="#DCD3FF" ink={INK} title="Pay with any token" body="Scan a QR. The merchant is settled in USDC, atomically." cta="Scan to pay" onPress={() => router.push('/scan')} art={<Geo variant={2} a="#5B3DF5" b="#16102C" c="#F2B63C" size={170} />} />
      </HRow>

      {trend.length ? (
        <>
          <SectionTitle action={<Text onPress={() => router.push('/explore')} style={{ color: c.accent, fontWeight: '800', fontSize: 13, marginBottom: 4 }}>See all</Text>}>Trending</SectionTitle>
          <View>
            {trend.map((p, i) => {
              const up = (p.change24hBps ?? 0) >= 0
              const sym = p.symbol ?? String(p.name).split(' / ')[0]
              return (
                <Pressable key={p.address} accessibilityRole="button" accessibilityLabel={p.name} onPress={() => p.baseMint && router.push(`/token/${p.baseMint}`)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: c.border, opacity: pressed ? 0.7 : 1 })}>
                  <Text style={{ color: c.faint, fontSize: 22, fontWeight: '700', width: 28, fontStyle: 'italic' }}>{i + 1}</Text>
                  <AssetIcon mint={p.baseMint} uri={p.imageUrl} symbol={sym} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{sym}</Text>
                    <T small muted>{p.name} · {p.dex ?? 'DEX'}{trendMeta?.referenceOnly ? ' · mainnet reference' : ''}</T>
                  </View>
                  {p.change24hBps != null ? <Text style={{ color: up ? c.ok : c.bad, fontSize: 16, fontWeight: '800' }}>{up ? '+' : ''}{(p.change24hBps / 100).toFixed(1)}% <Text style={{ fontSize: 11, fontWeight: '600', color: c.faint }}>24h</Text></Text> : null}
                </Pressable>
              )
            })}
          </View>
        </>
      ) : null}

      <SectionTitle>How ASSAY decides</SectionTitle>
      <Steps items={[
        { title: 'Independent evidence', body: 'CoinGecko market data is checked against the live Jupiter quote.' },
        { title: 'Your policy', body: 'Safety rules are fixed. Your own limits decide what needs a second look.' },
        { title: 'The exact transaction', body: 'ASSAY fingerprints what you reviewed and refuses anything different.' },
        { title: 'You sign', body: 'Your wallet signs. ASSAY never holds keys, funds or approvals.' },
      ]} />

      <SectionTitle action={inbox.length ? <Text onPress={() => router.push('/watch')} style={{ color: c.accent, fontWeight: '800', fontSize: 13, marginBottom: 4 }}>See all</Text> : undefined}>Alerts</SectionTitle>
      <Card padded={false}>
        {inbox.length === 0 ? <Empty title="No alerts yet" body="Create a price or liquidity rule and ASSAY will tell you when it crosses." action={<Btn small kind="ghost" title="Create a rule" onPress={() => router.push('/watch')} />} /> : inbox.slice(0, 4).map((a, i, arr) => (
          <ListRow key={a.id} left={<AssetIcon mint={a.mint} symbol={alertNames(a.mint)?.symbol} />} title={alertNames(a.mint)?.symbol ?? short(a.mint, 5)} subtitle={`${fmtThreshold(a.metric ?? 'price_usd', a.value)} · was ${a.prev_value ? fmtThreshold(a.metric ?? 'price_usd', a.prev_value) : '—'}`} right={<Chevron />} onPress={() => router.push(`/token/${a.mint}`)} last={i === arr.length - 1} />
        ))}
      </Card>
      <Attribution />
    </Screen>
  )
}

function HeroStat({ label, value, divider }: { label: string; value: string; divider?: boolean }) {
  return (
    <View style={{ flex: 1, paddingLeft: divider ? space.lg : 0, borderLeftWidth: divider ? 1 : 0, borderLeftColor: 'rgba(255,255,255,0.22)' }}>
      <Text style={{ color: '#CFC6FF', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 }}>{label.toUpperCase()}</Text>
      <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '700' }}>{value}</Text>
    </View>
  )
}

/** The ASSAY hallmark: a gold diamond stamped in a violet roundel. */
export function Mark({ size = 56 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#5B3DF5', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.42, height: size * 0.42, borderWidth: size * 0.07, borderColor: '#F2B63C', borderRadius: size * 0.05, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: size * 0.12, height: size * 0.12, backgroundColor: '#FFFFFF' }} />
      </View>
    </View>
  )
}
