import { useEffect, useState } from 'react'
import { AssetIcon } from '@/assay/assets'
import { Pressable, View } from 'react-native'
import { Text } from '@/assay/text'
import { Stack, useLocalSearchParams } from 'expo-router'
import { get } from '@/assay/api'
import { FlowPanel, useProtectedFlow } from '@/assay/flow'
import { useSession } from '@/assay/session'
import { Attribution, Avatar, Card, Hero, Input, ListRow, Loading, Notice, Pill, Row, Screen, SectionTitle, T, ErrorNote, Btn, short } from '@/assay/ui'
import { radius, space, type, useColors } from '@/assay/theme'
import { PriceChart, TokenIntel } from '@/assay/intel'
import { IS_JUDGE } from '@/assay/config'
import { formatScaled, parseScaled } from '@assay/decision'

export default function Inspect() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const c = useColors()
  const s = useSession()
  const [d, setD] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const [amt, setAmt] = useState('0.1')
  const flow = useProtectedFlow()
  useEffect(() => { get(`/v1/market/tokens/${mint}`).then(setD).catch((e) => setErr(e.message)) }, [mint])

  const swap = () => {
    let units: string
    try { units = parseScaled(amt, 9).toString() } catch { setErr('Enter a valid SOL amount'); return }
    setErr(null)
    void flow.start('/v1/intents', { operation: 'swap', inputMint: 'SOL', outputMint: mint, amountUnits: units })
  }
  const price = d?.priceUsdE18 ? Number(formatScaled(BigInt(d.priceUsdE18), 18, 6)) : null
  const ev = d?.evidenceSummary ?? { pass: 0, fail: 0, unknown: 0, total: 0 }
  // Never "all clear" while anything is unknown: the pill states the real counts.
  const evTone = ev.fail ? 'warn' : ev.unknown ? 'muted' : 'ok'
  const evLabel = ev.fail ? `${ev.fail} failed · ${ev.unknown} unknown · ${ev.pass} passed` : ev.unknown ? `${ev.unknown} unknown · ${ev.pass} passed` : `${ev.pass} of ${ev.total} passed`

  return (
    <Screen>
      <Stack.Screen options={{ title: d?.symbol ?? 'Inspect' }} />
      {!d && !err ? <Loading /> : null}
      <ErrorNote message={err} />
      {d ? (
        <>
          <Hero>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <AssetIcon mint={d.mint} uri={d.imageUrl} symbol={d.symbol} size={52} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#F4F7FA', fontSize: 22, fontWeight: '800' }}>{d.symbol}</Text>
                <Text style={[type.caption, { color: c.onHeroMuted }]}>{d.name} · {short(String(mint), 6)}</Text>
              </View>
            </View>
            <Text style={{ color: '#F4F7FA', fontSize: 38, fontWeight: '800', letterSpacing: -1, marginTop: space.sm }}>{price != null ? `$${price}` : 'No price'}</Text>
            <Text style={[type.caption, { color: c.onHeroMuted }]}>CoinGecko reference price{d.priceFetchedAtMs ? ` · ${new Date(d.priceFetchedAtMs).toLocaleTimeString()}` : ''}. Not an executable price.</Text>
          </Hero>

          {IS_JUDGE ? <Notice tone="warn">Mainnet reference only: this CoinGecko intelligence describes the mainnet token. It is not a devnet valuation and shows no executable devnet liquidity.</Notice> : null}
          <SectionTitle action={<Pill label={evLabel} tone={evTone} dot />}>Evidence</SectionTitle>
          <Card>
            {d.dimensions.map((x: any) => {
              const col = x.outcome === 'pass' ? c.ok : x.outcome === 'fail' ? c.warn : c.faint
              return (
                <View key={x.name} style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.xs }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: col, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 14 }}>{x.outcome === 'pass' ? '✓' : x.outcome === 'fail' ? '!' : '?'}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[type.heading, { color: c.text, fontSize: 16, textTransform: 'capitalize' }]}>{x.name}</Text>
                    <T small muted>{x.detail}</T>
                    {x.conflict ? <Notice tone="warn">CoinGecko and the on-chain mint disagree. The on-chain state is authoritative; a provider "none" is never proof of safety.</Notice> : null}
                    {x.observedAtMs ? <T small muted>{x.sources ?? 'CoinGecko'} · observed {new Date(x.observedAtMs).toISOString().slice(11, 19)} UTC</T> : null}
                    <T small muted>{x.kind === 'safety' ? 'Safety rule (cannot be overridden)' : 'Your policy (configurable)'} · {x.outcome === 'unknown' ? 'Unknown: not counted as safe' : x.outcome === 'pass' ? 'Passed' : 'Failed'}. {x.threshold}</T>
                  </View>
                </View>
              )
            })}
            {d.gaps?.length ? <Notice tone="warn">Missing evidence is shown as unknown, never as safe: {d.gaps.join(', ')}</Notice> : null}
          </Card>

          <PriceChart mint={String(mint)} />
          <TokenIntel mint={String(mint)} />

          {d.pools?.length ? (
            <>
              <SectionTitle>Top pools</SectionTitle>
              <Card padded={false} style={{ paddingHorizontal: space.lg }}>
                {d.pools.map((p: any, i: number) => <ListRow key={p.address} title={p.name} subtitle={`Pool liquidity · CoinGecko${p.dex ? ` · ${p.dex}` : ''} · ${String(p.address).slice(0, 4)}…${String(p.address).slice(-4)}`} right={<T bold>{p.reserveUsdE18 ? `$${Number(formatScaled(BigInt(p.reserveUsdE18), 18, 0).replace(/,/g, '')).toLocaleString()}` : '—'}</T>} last={i === d.pools.length - 1} />)}
              </Card>
            </>
          ) : null}

          <SectionTitle>Trade</SectionTitle>
          {s.status !== 'signed-in' ? <Notice>Connect your wallet on the Home tab to trade.</Notice> : IS_JUDGE ? (
            <Notice tone="warn">Protected swaps run on the mainnet build. This devnet judge build covers sign-in, evidence, direct payments and the merchant terminal, using test assets.</Notice>
          ) : (
            flow.ev ? <FlowPanel flow={flow} /> : (
              <Card>
                <T bold>Swap from SOL</T>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  {['0.1', '0.5', '1'].map((p) => (
                    <Pressable key={p} accessibilityRole="button" onPress={() => setAmt(p)} style={{ flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: amt === p ? c.accent : c.accentSoft }}>
                      <Text style={{ color: amt === p ? c.onAccent : c.accent, fontWeight: '800' }}>{p} SOL</Text>
                    </Pressable>
                  ))}
                </View>
                <Input label="Amount" value={amt} onChangeText={setAmt} keyboardType="decimal-pad" suffix="SOL" />
                <ErrorNote message={flow.error} />
                <Btn title="Test this swap" onPress={swap} busy={flow.phase === 'evaluating'} />
                <T small muted>ASSAY checks the token, the live quote and your policy before anything is built.</T>
              </Card>
            )
          )}
        </>
      ) : null}
      <Attribution />
    </Screen>
  )
}
