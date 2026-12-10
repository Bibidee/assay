import { useEffect, useState } from 'react'
import { router } from 'expo-router'
import { Pressable } from 'react-native'
import { get } from '@/assay/api'
import { useSession } from '@/assay/session'
import { Attribution, Btn, Card, ErrorNote, H, Loading, Row, Screen, T, short } from '@/assay/ui'
import { formatScaled } from '@assay/decision'

export default function WalletTab() {
  const s = useSession()
  const [w, setW] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (s.address) get(`/v1/wallet/${s.address}`).then(setW).catch((e) => setErr(e.message)) }, [s.address])
  if (s.status !== 'signed-in') return <Screen><H>Wallet</H><T muted>Sign in on the Home tab.</T></Screen>
  return (
    <Screen>
      <H>Wallet</H>
      <ErrorNote message={err} />
      {!w && !err ? <Loading /> : null}
      {w ? (
        <>
          <Card>
            <Row k="SOL" v={(Number(w.solLamports) / 1e9).toFixed(5)} />
            {w.holdings.length === 0 ? <T muted>No token balances.</T> : null}
            {w.holdings.map((h: any) => (
              <Pressable key={h.mint} accessibilityRole="button" onPress={() => router.push(`/token/${h.mint}`)}>
                <Row k={h.symbol ?? short(h.mint, 5)} v={`${(Number(h.units) / 10 ** h.decimals).toLocaleString(undefined, { maximumFractionDigits: 6 })}${h.valueUsd != null ? ` · $${Number(h.valueUsd).toFixed(2)}` : ' · unquoted'}`} />
              </Pressable>
            ))}
            <T small muted>Tokens without a CoinGecko price are shown as unquoted, not as zero.</T>
          </Card>
          {w.pnl ? <Card><T bold>PnL (CoinGecko)</T><T small muted>{w.pnl.covered ? `Realized $${w.pnl.realizedUsd} · Unrealized $${w.pnl.unrealizedUsd}` : 'Not covered by the provider for this wallet; shown as unavailable rather than zero.'}</T></Card> : null}
        </>
      ) : null}
      <Btn kind="ghost" title="Earn" onPress={() => router.push('/earn')} />
      <Btn kind="ghost" title="Real-world assets" onPress={() => router.push('/rwa')} />
      <Attribution />
    </Screen>
  )
}
