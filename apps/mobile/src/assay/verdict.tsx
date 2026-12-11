import { View } from 'react-native'
import { Text } from '@/assay/text'
import { Hero, Pill, Row, T } from './ui'
import { radius, space, type, useColors } from './theme'

const WORD: Record<string, string> = { eligible: 'Looks sound', review: 'Look closer', blocked: 'Blocked', unknown: 'Not enough evidence' }
const SUB: Record<string, string> = {
  eligible: 'Every check passed against independent evidence.',
  review: 'Some checks fell outside your policy. You decide.',
  blocked: 'A safety rule failed. ASSAY will not build this transaction.',
  unknown: 'Evidence is missing. Missing is never treated as safe.',
}

/** The decision, stated plainly: a stamp, a sentence, and the numbers behind it. */
export function Verdict({ decision, ablation }: { decision: any; ablation?: any }) {
  const c = useColors()
  const s: string = decision.status
  const col = s === 'eligible' ? '#5FE8BC' : s === 'review' ? '#FFD066' : s === 'blocked' ? '#FF8FA0' : c.onHeroMuted
  const reasons: any[] = decision.reasons ?? []
  const pass = reasons.filter((r) => r.outcome === 'pass').length
  const fail = reasons.filter((r) => r.outcome === 'fail').length
  const unk = reasons.filter((r) => r.outcome === 'unknown').length
  const wo = ablation ? String(ablation.status ?? ablation) : null
  return (
    <Hero>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 54, height: 54, borderRadius: 27, borderWidth: 3, borderColor: col, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 20, height: 20, borderWidth: 3, borderColor: col, borderRadius: s === 'blocked' ? 10 : 4, transform: [{ rotate: s === 'blocked' ? '0deg' : '45deg' }] }} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.caption, { color: c.onHeroMuted, textTransform: 'uppercase', letterSpacing: 1.2 }]}>ASSAY verdict</Text>
          <Text accessibilityRole="header" style={{ color: c.onHero, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 }}>{WORD[s] ?? s}</Text>
        </View>
      </View>
      <Text style={[type.body, { color: c.onHeroMuted }]}>{SUB[s]}</Text>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
        <Tally n={pass} label="passed" color={c.ok} />
        <Tally n={fail} label="failed" color={fail ? '#FFD066' : c.onHeroMuted} />
        <Tally n={unk} label="unknown" color={c.onHeroMuted} />
      </View>
      {wo ? (
        <View style={{ marginTop: space.sm, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: radius.md, padding: space.md, gap: 4 }}>
          <Text style={[type.caption, { color: c.onHeroMuted }]}>Without CoinGecko's independent data</Text>
          <Text style={{ color: c.onHero, fontSize: 15, fontWeight: '700' }}>{s === wo ? `Same result: ${WORD[wo] ?? wo}` : `This would be: ${WORD[wo] ?? wo}`}</Text>
          {s !== wo ? <Text style={[type.caption, { color: c.onHeroMuted }]}>The market evidence changed this decision.</Text> : null}
        </View>
      ) : null}
    </Hero>
  )
}

function Tally({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: radius.md, paddingVertical: space.sm, alignItems: 'center' }}>
      <Text style={{ color, fontSize: 22, fontWeight: '800' }}>{n}</Text>
      <Text style={{ color: '#9FB6CC', fontSize: 11, fontWeight: '600' }}>{label}</Text>
    </View>
  )
}

export function Premium({ premium, gapBps }: { premium?: any; gapBps?: number }) {
  if (!premium && typeof gapBps !== 'number') return null
  const pct = (b: number) => `${(b / 100).toFixed(2)}%`
  return (
    <View style={{ gap: 2 }}>
      {premium ? (
        <>
          <Row k="Conversion premium (gross)" v={pct(premium.grossBps)} />
          <Row k="Expected net cost" v={pct(premium.expectedNetBps)} />
          <Row k="Worst-case net cost" v={pct(premium.worstCaseNetBps)} strong />
        </>
      ) : null}
      {typeof gapBps === 'number' ? <Row k="CoinGecko vs executable quote" v={pct(gapBps)} /> : null}
    </View>
  )
}

const STEPS = ['Decide', 'Review', 'Sign', 'Verify']
/** 0 decide · 1 review (prepared) · 2 sign · 3 verify on chain */
export function Stepper({ step }: { step: number }) {
  const c = useColors()
  return (
    <View accessibilityLabel={`Step ${step + 1} of 4: ${STEPS[step]}`} style={{ flexDirection: 'row', gap: 6 }}>
      {STEPS.map((s, i) => (
        <View key={s} style={{ flex: 1, gap: 4 }}>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= step ? c.accent : c.border }} />
          <Text style={[type.caption, { color: i === step ? c.text : c.faint, fontWeight: i === step ? '700' : '500' }]}>{s}</Text>
        </View>
      ))}
    </View>
  )
}

export function ReasonList({ reasons, ack, onAck, canAck }: { reasons: any[]; ack: Record<string, boolean>; onAck: (code: string, v: boolean) => void; canAck: boolean }) {
  const c = useColors()
  const order = (r: any) => (r.outcome === 'fail' ? (r.kind === 'hard' ? 0 : 1) : r.outcome === 'unknown' ? 2 : 3)
  const sorted = [...reasons].sort((a, b) => order(a) - order(b))
  return (
    <View style={{ gap: space.md }}>
      {sorted.map((r) => {
        const tone = r.outcome === 'pass' ? 'ok' : r.outcome === 'fail' ? (r.kind === 'hard' ? 'bad' : 'warn') : 'muted'
        const col = tone === 'ok' ? c.ok : tone === 'bad' ? c.bad : tone === 'warn' ? c.warn : c.muted
        const needsAck = canAck && r.kind === 'soft' && r.outcome === 'fail'
        return (
          <View key={r.code} style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: col, marginTop: 5 }} />
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', flexWrap: 'wrap' }}>
                <T bold>{String(r.code).replace(/_/g, ' ').toLowerCase().replace(/^./, (x: string) => x.toUpperCase())}</T>
                <Pill label={r.kind === 'hard' ? 'safety rule' : r.kind === 'soft' ? 'your policy' : 'info'} tone="muted" />
              </View>
              <T small muted>{r.message}</T>
              {needsAck ? (
                <Ack on={!!ack[r.code]} onChange={(v) => onAck(r.code, v)} />
              ) : null}
            </View>
          </View>
        )
      })}
    </View>
  )
}

import { Pressable } from 'react-native'
function Ack({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => onChange(!on)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on ? <Text style={{ color: c.onAccent, fontWeight: '900', fontSize: 14 }}>✓</Text> : null}
      </View>
      <T small bold color={c.warn}>I understand and accept this risk</T>
    </Pressable>
  )
}
