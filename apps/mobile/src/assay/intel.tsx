import { useEffect, useState } from 'react'
import { AssetIcon } from './assets'
import { View } from 'react-native'
import Svg, { Polyline, Line } from 'react-native-svg'
import { get } from '@/assay/api'
import { Btn, Card, Notice, Pill, SectionTitle, Segmented, Skeleton, T, short } from '@/assay/ui'
import { useColors } from '@/assay/theme'

type Range = '1h' | '24h' | '7d' | '30d'
const pct = (bps: number | null | undefined) => (bps == null ? 'unavailable' : `${(bps / 100).toFixed(2)}%`)
const ago = (iso?: string | null) => {
  if (!iso) return 'time unknown'
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000))
  return m < 1 ? 'just now' : m < 90 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
}

/** Lightweight SVG line chart (no chart dependency). Missing or empty data is stated, never drawn as a flat line. */
export function PriceChart({ mint }: { mint: string }) {
  const c = useColors()
  const [range, setRange] = useState<Range>('24h')
  const [d, setD] = useState<any>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setD(null)
    setFailed(false)
    let live = true
    get(`/v1/market/chart/${mint}?range=${range}`).then((x) => live && setD(x)).catch(() => live && setFailed(true))
    return () => { live = false }
  }, [mint, range])
  const W = 320
  const H = 120
  const cs: { t: number; c: number }[] = d?.candles ?? []
  let body: React.ReactNode = <Skeleton h={H} />
  if (failed || d?.status === 'unavailable') body = <T small muted>Price history is unavailable right now. Nothing is inferred from the gap.</T>
  else if (d && (d.status === 'no-pool' || d.status === 'empty' || cs.length < 2)) body = <T small muted>{d.note ?? 'Not enough price history to draw a chart.'}</T>
  else if (d) {
    const lo = Math.min(...cs.map((k) => k.c))
    const hi = Math.max(...cs.map((k) => k.c))
    const span = hi - lo || 1
    const pts = cs.map((k, i) => `${((i / (cs.length - 1)) * W).toFixed(1)},${(H - 6 - ((k.c - lo) / span) * (H - 12)).toFixed(1)}`).join(' ')
    const up = cs[cs.length - 1]!.c >= cs[0]!.c
    body = (
      <View accessible accessibilityLabel={`Price chart, ${d.label}, from ${cs[0]!.c.toPrecision(4)} to ${cs[cs.length - 1]!.c.toPrecision(4)} US dollars`}>
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <Line x1="0" y1={H - 1} x2={W} y2={H - 1} stroke={c.faint} strokeWidth="1" />
          <Polyline points={pts} fill="none" stroke={up ? c.ok : c.warn} strokeWidth="2" strokeLinejoin="round" />
        </Svg>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T small muted>Lowest close {lo.toPrecision(4)}</T>
          <T small muted>Highest close {hi.toPrecision(4)}</T>
        </View>
        <T small muted>{d.label}. The line and the range above use candle closing prices; the movement statements below use each candle's full high and low, so the two can differ slightly. Updated {ago(d.fetchedAt)}. Data provided by CoinGecko.</T>
      </View>
    )
  }
  return (
    <>
      <SectionTitle>Price history</SectionTitle>
      <Card>
        <Segmented<Range> value={range} options={[['1h', '1H'], ['24h', '24H'], ['7d', '7D'], ['30d', '30D']]} onChange={setRange} />
        {body}
      </Card>
    </>
  )
}

/** Holder, developer and movement context. Loaded lazily AFTER the evidence screen; never blocks or alters a swap decision. */
export function TokenIntel({ mint }: { mint: string }) {
  const [d, setD] = useState<any>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    get(`/v1/market/intel/${mint}`).then((x) => live && setD(x)).catch(() => live && setFailed(true))
    return () => { live = false }
  }, [mint])
  if (failed) return <Notice tone="warn">Holder, developer and movement context could not be loaded. This does not change the evidence above.</Notice>
  if (!d) return <Card><Skeleton h={14} /><Skeleton h={14} w="70%" /></Card>
  const h = d.holders
  const dev = d.developer
  const mv = d.movement
  const sales = dev?.sales24h
  return (
    <>
      <SectionTitle action={h?.status === 'ok' ? <Pill label={h.coverage === 'full' ? 'Full top 20' : 'Partial'} tone={h.coverage === 'full' ? 'ok' : 'warn'} /> : undefined}>Holders</SectionTitle>
      <Card>
        {h?.status === 'ok' ? (
          <>
            <T bold>Top 10 hold {pct(h.rawTop10Bps)} (raw)</T>
            <T small muted>{h.adjustedTop10Bps != null && h.excluded?.length ? `${pct(h.adjustedTop10Bps)} after setting aside ${h.excluded.length} provider-labelled liquidity-pool account(s).` : 'No account was set aside; unlabelled accounts are never assumed to be pools or developers.'}</T>
            {h.rows.slice(0, 8).map((r: any) => (
              <View key={r.address} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 }}>
                <T small mono>{r.rank}. {short(r.address, 4)}{r.class === 'pool' ? ' · liquidity pool' : r.label ? ` · ${r.label}` : ''}</T>
                <T small bold>{pct(r.pctBps)}</T>
              </View>
            ))}
            <T small muted>Showing {Math.min(8, h.rows.length)} of {h.rows.length} holders returned by CoinGecko. {h.note} CoinGecko top holders, as of {ago(h.sourceTime ?? h.fetchedAt)}.</T>
          </>
        ) : <T small muted>{h?.status === 'empty' ? 'CoinGecko returned no holder list for this token.' : 'Holder data is unavailable right now. Unknown is not safe.'}</T>}
      </Card>

      <SectionTitle>Developer exposure</SectionTitle>
      <Card>
        {dev?.status === 'attributed' ? (
          <>
            <T small muted>CoinGecko attributes this address to the developer: {short(dev.address, 5)}</T>
            <T bold>{dev.holding?.state === 'verified' ? `Holds ${Number(dev.holding.rpcPct).toFixed(2)}% of supply (verified on-chain)${dev.holding.zero ? ' — verified zero' : ''}` : dev.providerPct != null ? `CoinGecko reports ${dev.providerPct}% (not independently verified)` : 'Holding unavailable'}</T>
            {dev.holding?.material ? <Notice tone="warn">CoinGecko and the Solana RPC disagree about this holding. Treat the figure as uncertain.</Notice> : null}
            <T small muted>{sales?.status === 'unavailable' ? sales.note : sales?.count ? `${sales.count} token sale transaction(s) by this address in the last 24 h${sales.usd != null ? ` (~$${Number(sales.usd).toFixed(2)})` : ''}. ${sales.note}` : sales?.coverage === 'covers-window' ? 'No sales by this address in the CoinGecko-indexed swaps covering the last 24 h.' : 'No sales by this address in the swaps CoinGecko returned. That page does not cover the full 24 h, so this is not evidence that none occurred.'}</T>
            <T small muted>{dev.note}</T>
          </>
        ) : <T small muted>{dev?.note}</T>}
      </Card>

      {mv?.statements?.length ? (
        <>
          <SectionTitle>Recent movement</SectionTitle>
          <Card>
            {mv.statements.map((s: any, i: number) => (
              <View key={i} style={{ gap: 1, paddingVertical: 2 }}>
                <T small>{s.text}</T>
                <T small muted>{s.basis}</T>
              </View>
            ))}
            <T small muted>{mv.note}</T>
          </Card>
        </>
      ) : null}
      {d.gaps?.length ? <T small muted>Not loaded: {d.gaps.join(', ')}. Shown as unknown, never as zero.</T> : null}
    </>
  )
}

/** Read-only Seeker indicators. On-chain wallet facts only; says plainly that it is not a physical-device verification. */
export function SeekerCard({ address }: { address: string }) {
  const [d, setD] = useState<any>(null)
  useEffect(() => {
    let live = true
    get(`/v1/seeker/${address}`).then((x) => live && setD(x)).catch(() => live && setD({ status: 'unavailable' }))
    return () => { live = false }
  }, [address])
  if (!d || d.status === 'not-applicable') return null
  if (d.status === 'unavailable') return <T small muted>Seeker indicators could not be checked right now.</T>
  const sgt = d.seekerGenesisToken
  return (
    <>
      <SectionTitle action={sgt?.held ? <Pill label="Seeker Genesis Token" tone="ok" dot /> : undefined}>Seeker</SectionTitle>
      <Card>
        <T bold>{sgt?.held === true ? `Genesis Token held${sgt.memberNumbers?.length ? ` (member #${sgt.memberNumbers[0]})` : ''}` : sgt?.held === false ? 'No Seeker Genesis Token in this wallet' : 'Genesis Token could not be checked'}</T>
        <T small muted>{d.primarySkrDomain ? `Primary .skr name: ${d.primarySkrDomain}` : d.primarySkrDomainChecked ? 'No primary .skr name set for this wallet.' : '.skr name could not be checked.'}</T>
        <T small muted>Genesis Token: {sgt?.held === true ? 'verified on-chain' : sgt?.held === false ? 'not held' : 'unknown'}. Physical Seeker device: not verified (ASSAY does not perform Seed Vault attestation). A token in a wallet does not prove this phone is a Seeker.</T>
      </Card>
    </>
  )
}

const CAT: Record<string,{ label: string; tone: 'ok' | 'muted' }> = {
  'assay-verified': { label: 'ASSAY-verified', tone: 'ok' },
  'indexed-swap': { label: 'Indexed swap', tone: 'muted' },
  'indexed-transfer': { label: 'Indexed transfer', tone: 'muted' },
}
const SOL = 'So11111111111111111111111111111111111111112'

/** Portfolio observations + paginated activity. Lazy: nothing loads until the wallet screen has rendered; activity loads on request. */
export function WalletIntel({ address, onToken }: { address: string; onToken: (mint: string) => void }) {
  const [ins, setIns] = useState<any>(null)
  const [act, setAct] = useState<{ rows: any[]; page: number; status: string; note?: string; gaps?: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    get(`/v1/wallet/${address}/insights`).then((x) => live && setIns(x)).catch(() => live && setIns({ status: 'unavailable' }))
    return () => { live = false }
  }, [address])
  const load = async (page: number) => {
    setBusy(true)
    try {
      const r = await get(`/v1/wallet/${address}/activity?page=${page}`)
      setAct((p) => ({ rows: page === 1 ? r.rows : [...(p?.rows ?? []), ...r.rows], page, status: r.status, note: r.note, gaps: r.gaps }))
    } catch {
      setAct((p) => ({ rows: p?.rows ?? [], page, status: 'unavailable', note: 'Activity could not be loaded.' }))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <SectionTitle>Observations</SectionTitle>
      <Card>
        {!ins ? <Skeleton h={14} /> : ins.status === 'ok' ? (
          <>
            <T bold>{ins.complete ? `Known market value $${Number(ins.totalKnownUsd).toLocaleString()}` : `At least $${Number(ins.totalKnownUsd).toLocaleString()} (lower bound)`}</T>
            <T small muted>{ins.pricedCount} priced holding(s){ins.unpricedCount ? `, ${ins.unpricedCount} without a CoinGecko price (not counted as zero)` : ''}.</T>
            {ins.insights.length ? ins.insights.map((i: any) => (
              <View key={i.id + (i.mint ?? '')} style={{ paddingVertical: 2, gap: 1 }}>
                <T small>{i.text}</T>
                <T small muted>{i.basis}</T>
                {i.mint && i.mint !== SOL ? <Btn title="Inspect token" kind="ghost" small onPress={() => onToken(i.mint)} /> : null}
              </View>
            )) : <T small muted>No concentration or liquidity observations from the available data.</T>}
          </>
        ) : <T small muted>{ins.note ?? 'Observations are unavailable right now.'}</T>}
      </Card>
      <SectionTitle>Activity</SectionTitle>
      <Card>
        {!act ? <Btn title="Load recent activity" kind="secondary" onPress={() => load(1)} busy={busy} /> : (
          <>
            {act.rows.length === 0 ? <T small muted>{act.status === 'unavailable' ? 'Activity is unavailable right now.' : 'No indexed activity found.'}</T> : null}
            {act.rows.map((r) => (
              <View key={r.signature} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 }}>
                {r.mint ? <AssetIcon mint={r.mint} size={28} /> : null}
                <View style={{ flex: 1, gap: 1 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T small bold>{r.summary}</T>
                    <Pill label={CAT[r.category]?.label ?? r.category} tone={CAT[r.category]?.tone ?? 'muted'} />
                  </View>
                  <T small muted>{short(r.signature, 6)} · {ago(r.time)}{r.usd != null ? ` · ~$${Number(r.usd).toFixed(2)}` : ''}</T>
                </View>
              </View>
            ))}
            {act.gaps?.length ? <T small muted>Not loaded: {act.gaps.join(', ')}.</T> : null}
            <T small muted>{act.note}</T>
            {act.page < 5 && act.status !== 'unavailable' ? <Btn title="Load more" kind="ghost" small onPress={() => load(act.page + 1)} busy={busy} /> : null}
          </>
        )}
      </Card>
    </>
  )
}
