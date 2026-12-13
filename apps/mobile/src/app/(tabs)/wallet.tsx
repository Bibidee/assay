import { useEffect, useState } from 'react'
import { AssetIcon } from '@/assay/assets'
import { useRefreshTick } from '../../assay/refresh'
import { fmtUnits } from '../../assay/amount'
import { View } from 'react-native'
import { Text } from '@/assay/text'
import { router } from 'expo-router'
import { get } from '@/assay/api'
import { useSession } from '@/assay/session'
import { VALUE_LABEL, describeValue } from '@/assay/valuation'
import { Attribution, Avatar, Btn, Card, Chevron, Empty, ErrorNote, Hero, Icon, ListRow, Loading, Pill, Screen, SectionTitle, T, fmtUsd, short } from '@/assay/ui'
import { SeekerCard, WalletIntel } from '@/assay/intel'
import { space, type, useColors } from '@/assay/theme'
import { formatScaled } from '@assay/decision'

export default function WalletTab() {
  const s = useSession()
  const c = useColors()
  const [w, setW] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const tick = useRefreshTick()
  useEffect(() => { if (s.address) get(`/v1/wallet/${s.address}`).then(setW).catch((e) => setErr(e.message)) }, [s.address, tick])
  if (s.status !== 'signed-in') return <Screen large title="Wallet"><Empty title="Not connected" body="Connect your wallet on the Home tab to see your balances." /></Screen>
  const value = w?.referenceValueUsd != null ? Number(w.referenceValueUsd) : null
  const vdesc = describeValue({ value, state: w?.valuation?.state, unpricedCount: w?.valuation?.unpricedCount }, fmtUsd)
  return (
    <Screen large title="Wallet" subtitle={short(s.address!, 6)}>
      <ErrorNote message={err} />
      {!w && !err ? <Loading /> : null}
      {w ? (
        <>
          <Hero>
            <Text style={[type.caption, { color: c.onHeroMuted, textTransform: 'uppercase', letterSpacing: 1.2 }]}>{VALUE_LABEL}</Text>
            <Text style={{ color: '#F4F7FA', fontSize: 40, fontWeight: '800', letterSpacing: -1 }}>{vdesc.text}</Text>
            <Text style={[type.caption, { color: c.onHeroMuted }]}>{vdesc.note}</Text>
          </Hero>
          <SectionTitle>Balances</SectionTitle>
          <Card padded={false} style={{ paddingHorizontal: space.lg }}>
            <ListRow left={<AssetIcon mint="SOL" symbol="SOL" />} title="Solana" subtitle="SOL" right={<T bold>{fmtUnits(w.solLamports, 9, 4)}</T>} />
            {w.holdings.map((h: any, i: number) => (
              <ListRow key={h.mint} left={<AssetIcon mint={h.mint} symbol={h.symbol} />} title={h.symbol ?? short(h.mint, 5)} subtitle={[h.rwa ? `Tokenized asset · ${h.rwa.issuer}` : null, h.valueUsd != null ? fmtUsd(Number(h.valueUsd)) : null].filter(Boolean).join(' · ') || undefined}
                right={h.valueUsd == null ? <Pill label="Unquoted" tone="warn" /> : <T bold>{fmtUnits(h.units, h.decimals, 4)}</T>} onPress={() => router.push(`/token/${h.mint}`)} last={i === w.holdings.length - 1} />
            ))}
          </Card>
          {w.holdings.some((h: any) => h.rwa) ? <T small muted>Tokenized assets are tokens classified by CoinGecko as real-world-asset issuances. Holding one is not legal ownership of the underlying instrument.{w.rwaClassification?.coverage === 'partial' ? ' Classification coverage is partial right now.' : ''}</T> : null}
        </>
      ) : null}
      {w && w.network === 'mainnet' ? <SeekerCard address={s.address!} /> : null}
      {w && w.network === 'mainnet' ? <WalletIntel address={s.address!} onToken={(m) => router.push(`/token/${m}`)} /> : null}
      <SectionTitle>Put it to work</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        <ListRow left={<Icon name="trending-up" />} title="Earn" subtitle="Lend stablecoins and SOL via Jupiter Lend" right={<Chevron />} onPress={() => router.push('/earn')} />
        <ListRow left={<Icon name="business" tone="warn" />} title="Real-world assets" subtitle="Issuer-verified tokenized assets" right={<Chevron />} onPress={() => router.push('/rwa')} last />
      </Card>
      <Attribution />
    </Screen>
  )
}
